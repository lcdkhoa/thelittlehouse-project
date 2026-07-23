import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { getInbox } from "@/lib/notifications";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { claimIdempotencyKey, enforceRateLimit } from "@/lib/rate-limit";
import { notificationBroadcastSchema, notificationQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/notifications ───────────────────────────────────────────────────
// The signed-in user's inbox (own + eligible broadcasts) + unread count.
async function GET$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "notif-read", limit: 120, windowSec: 60 });
    const { searchParams } = new URL(req.url);
    const { cursor, limit, unreadOnly } = notificationQuerySchema.parse({
      cursor: searchParams.get("cursor") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      unreadOnly: searchParams.get("unreadOnly") ?? undefined,
    });
    const inbox = await getInbox(user.id, { cursor, limit, unreadOnly });
    return jsonOk(inbox);
  } catch (error) {
    return handleApiError(error, "GET /api/notifications");
  }
}

// ─── POST /api/notifications ──────────────────────────────────────────────────
// Create a broadcast campaign / announcement (audience = ALL). Admin only —
// MARKETING reaches only opted-in users (enforced at read time). Transactional
// notifications are never created here; they come from app events server-side.
async function POST$route(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    await enforceRateLimit(admin.id, { name: "notif-broadcast", limit: 10, windowSec: 60 });
    const input = notificationBroadcastSchema.parse(await req.json());

    // Idempotency: a repeated key (e.g. a double-submit / retry) is rejected so a
    // campaign is never sent twice.
    if (input.idempotencyKey) {
      const fresh = await claimIdempotencyKey(`notif-broadcast:${input.idempotencyKey}`);
      if (!fresh) return jsonError(409, "Duplicate broadcast (idempotency key already used)");
    }

    const notification = await getTenantDb().notification.create({
      data: {
        type: input.type,
        audience: "ALL",
        title: input.title,
        body: input.body,
        ctaUrl: input.ctaUrl ?? null,
        icon: input.icon ?? null,
        publishAt: input.publishAt ?? undefined,
        expiresAt: input.expiresAt ?? null,
        createdBy: admin.id,
      },
      select: { id: true, type: true, title: true, publishAt: true },
    });
    return jsonOk(notification, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/notifications");
  }
}

export const GET = withTenant(GET$route);
export const POST = withTenant(POST$route);
