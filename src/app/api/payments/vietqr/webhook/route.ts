import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { applySubscriptionForOrder } from "@/lib/subscription";
import { refreshUserSessionCache } from "@/lib/session-cache";
import { logAdminAction } from "@/lib/admin-audit";
import { sendEmail } from "@/lib/email";
import { adminOrderAutoActivatedEmail } from "@/lib/email/templates";
import { jsonOk, jsonError, handleApiError } from "@/lib/api-helpers";
import { logEvent } from "@/lib/observability";
import { vietqrWebhookSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * VietQR auto-confirm webhook (D-134). The owner's phone app forwards VCB
 * balance notifications here; a notification that matches a PENDING VietQR
 * order (exact amount + orderCode in the transfer memo) activates it, so the
 * admin audits activations instead of approving each one. The manual admin
 * route stays as the fallback — the atomic PENDING→PAID claim makes the two
 * paths race-safe.
 *
 * The payload carries no bank signature, so authentication rests entirely on
 * an HMAC shared with the phone app:
 *   X-LH-Signature: t=<unix seconds>,v1=hex(HMAC_SHA256(secret, `${t}.${rawBody}`))
 * Stale timestamps (>15 min skew) are rejected to bound replay.
 */

// Must match the receiving account rendered on /order (src/app/order/page.tsx).
const VIETQR_ACCOUNT = "1033229653";
const FRESHNESS_WINDOW_SEC = 15 * 60;

// The amount is parsed ONLY from the bank-generated prefix of the notification.
// The trailing `Ref …` segment contains the SENDER's free-text memo — an
// attacker can transfer 1,000 VND with a memo faking "+99,000 VND … LHxxx"
// inside a genuine notification, so a global "+xxx VND" scan would be spoofable.
const AMOUNT_ANCHOR = /^Số dư TK VCB (\d+) \+([\d.,]+) VND lúc /u;
// LH + Date.now() (13 digits) + 4 random digits (checkout route). Searched
// anywhere in the text: the memo's position inside `Ref` varies by sending bank.
const ORDER_CODE = /LH\d{17}/;

function verifySignature(header: string | null, rawBody: string, secret: string): boolean {
  const match = header?.match(/^t=(\d{1,12}),v1=([0-9a-f]{64})$/);
  if (!match) {
    // TEMP DEBUG (D-134 rollout) — remove once the webhook is verified on Vercel.
    console.log("[vietqr-webhook][debug] sig: missing or bad header format:", header);
    return false;
  }
  const t = Number(match[1]);
  if (Math.abs(Date.now() / 1000 - t) > FRESHNESS_WINDOW_SEC) {
    console.log(
      "[vietqr-webhook][debug] sig: stale timestamp t=",
      t,
      "server now=",
      Math.floor(Date.now() / 1000),
    );
    return false;
  }
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  const provided = Buffer.from(match[2], "hex");
  const ok = expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
  if (!ok) console.log("[vietqr-webhook][debug] sig: hmac mismatch (secret or body bytes differ)");
  return ok;
}

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.VIETQR_WEBHOOK_SECRET;
    if (!secret) {
      // Never fail open: without a secret the endpoint is disabled, not public.
      return jsonError(503, "Webhook not configured");
    }

    // Per-IP brake before any crypto — bounds signature brute force.
    const clientIp =
      req.headers.get("x-forwarded-for")?.split(",")[0] ||
      req.headers.get("x-real-ip") ||
      "unknown";
    await enforceRateLimit(clientIp, { name: "vietqr-webhook", limit: 30, windowSec: 60 });

    const rawBody = await req.text();

    // TEMP DEBUG (D-134 rollout) — remove once the webhook is verified on Vercel.
    // Dumps exactly what the phone app sends so parse failures are diagnosable
    // from the Vercel function logs. The secret itself is never logged.
    console.log(
      "[vietqr-webhook][debug] headers:",
      JSON.stringify({
        "x-lh-signature": req.headers.get("x-lh-signature"),
        "content-type": req.headers.get("content-type"),
        "user-agent": req.headers.get("user-agent"),
        "content-length": req.headers.get("content-length"),
      }),
    );
    console.log("[vietqr-webhook][debug] raw body:", JSON.stringify(rawBody));

    if (!verifySignature(req.headers.get("x-lh-signature"), rawBody, secret)) {
      logEvent("warn", "payment", "vietqr signature invalid", { ip: clientIp });
      return jsonError(401, "Invalid signature");
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      console.log("[vietqr-webhook][debug] body is not valid JSON");
      return jsonError(400, "Invalid JSON body");
    }
    const payload = vietqrWebhookSchema.parse(parsedBody);

    // TEMP DEBUG helper — logs why a notification did not activate anything.
    const noMatch = (reason: string, extra?: Record<string, unknown>) => {
      console.log("[vietqr-webhook][debug] no-match:", reason, extra ? JSON.stringify(extra) : "");
      logEvent("info", "payment", `vietqr webhook ${reason.toLowerCase()}`, { reason, ...extra });
      return jsonOk({ matched: false, reason });
    };

    // Android sources may emit decomposed Unicode (NFD) for Vietnamese
    // diacritics, which would silently miss the anchor regex — normalize first.
    const text = payload.text.normalize("NFC");

    // From here on the caller is authenticated (the owner's own app), so
    // non-matches return a descriptive ack for debugging instead of an error.
    if (payload.package_name !== "com.VCB") {
      return noMatch("IGNORED_PACKAGE", { package_name: payload.package_name });
    }

    const anchor = text.match(AMOUNT_ANCHOR);
    if (!anchor || anchor[1] !== VIETQR_ACCOUNT) {
      // Debits, other accounts, or a reworded VCB template all land here —
      // degrade to the manual admin flow, never guess.
      return noMatch("NO_CREDIT_ANCHOR", {
        anchorMatched: Boolean(anchor),
        account: anchor?.[1],
        textStart: text.slice(0, 60),
      });
    }
    const amount = Number(anchor[2].replace(/[^\d]/g, ""));

    const codeMatch = text.match(ORDER_CODE);
    if (!codeMatch) {
      return noMatch("NO_ORDER_CODE", { textEnd: text.slice(-80) });
    }
    const orderCode = codeMatch[0];

    const order = await prisma.order.findUnique({
      where: { orderCode },
      include: { user: true },
    });
    if (!order || order.provider !== "VIETQR") {
      return noMatch("ORDER_NOT_FOUND", { orderCode, provider: order?.provider });
    }
    if (order.status === "PAID" || order.appliedAt !== null) {
      return noMatch("ALREADY_PAID", { orderCode });
    }
    if (order.status !== "PENDING") {
      return noMatch("ORDER_NOT_PENDING", { orderCode, status: order.status });
    }
    if (order.amount !== amount) {
      // Exact match only (owner decision): under/overpayment stays PENDING
      // for the admin to resolve manually.
      return noMatch("AMOUNT_MISMATCH", { orderCode, parsed: amount, expected: order.amount });
    }

    const prevPayload =
      order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)
        ? (order.rawPayload as Record<string, unknown>)
        : {};

    // Atomic claim PENDING → PAID + grant tier — same pattern as the gateway
    // IPN route; a concurrent admin confirmation loses the claim harmlessly.
    const claimed = await prisma.$transaction(async (tx) => {
      const updateRes = await tx.order.updateMany({
        where: { id: order.id, status: "PENDING" },
        data: {
          status: "PAID",
          paidAt: new Date(),
          rawPayload: {
            ...prevPayload,
            autoActivatedBy: "vietqr-webhook",
            bankNotification: payload,
          },
        },
      });
      if (updateRes.count === 1) {
        await applySubscriptionForOrder(order.id, tx);
        return true;
      }
      return false;
    });

    if (!claimed) {
      return noMatch("ORDER_NOT_PENDING", { orderCode, lostRace: true });
    }

    console.log("[vietqr-webhook][debug] activated:", orderCode, "amount:", amount);
    logEvent("info", "payment", "vietqr order activated", { orderCode, amount });

    // The buyer's sessions cache the old tier — refresh post-commit (D-122).
    await refreshUserSessionCache(order.userId);

    await logAdminAction({
      actor: { id: "system:vietqr-webhook", email: "vietqr-webhook@system" },
      action: "order.auto-activate",
      resource: "order",
      targetId: order.userId,
      targetLabel: order.user.email,
      detail: { orderCode, orderId: order.id, amount },
    });

    // Tripwire: the admin hears about every auto-activation. Best-effort —
    // an email failure must not undo a correct activation.
    try {
      const adminEmail = process.env.ADMIN_EMAIL;
      if (adminEmail) {
        await sendEmail(
          adminOrderAutoActivatedEmail(adminEmail, order, {
            name: order.user.name,
            email: order.user.email,
          }),
        );
      } else {
        console.warn("[vietqr-webhook] process.env.ADMIN_EMAIL is not configured");
      }
    } catch (emailErr) {
      console.error("[vietqr-webhook] failed to send admin email alert:", emailErr);
    }

    return jsonOk({ matched: true, orderCode });
  } catch (err) {
    return handleApiError(err, "payments:vietqr-webhook", req);
  }
}
