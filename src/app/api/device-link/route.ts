import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { pollCookieName } from "@/lib/device-link";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TTL_MS = 3 * 60 * 1000; // 3 minutes

// ─── POST /api/device-link ────────────────────────────────────────────────────
// Unauthenticated. Creates a pending login request for a device showing a QR.
// `requestId` is the high-entropy secret encoded in the QR; `pollSecret` is a
// separate secret set as an httpOnly cookie so ONLY this device can later read
// the minted login token (see SEC-H3 / docs/auth.md §7).
async function POST$route(req: NextRequest) {
  try {
    const requestId = randomBytes(24).toString("base64url");
    const pollSecret = randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + TTL_MS);
    await getTenantDb().deviceLoginRequest.create({
      data: {
        requestId,
        pollSecret,
        expiresAt,
        userAgent: req.headers.get("user-agent"),
        ipAddress: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      },
    });

    (await cookies()).set(pollCookieName(requestId), pollSecret, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/device-link",
      maxAge: Math.floor(TTL_MS / 1000),
    });

    return jsonOk({ requestId, expiresAt }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/device-link");
  }
}

export const POST = withTenant(POST$route);
