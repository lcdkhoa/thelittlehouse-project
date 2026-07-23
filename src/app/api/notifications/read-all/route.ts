import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { markAllRead } from "@/lib/notifications";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/notifications/read-all ─────────────────────────────────────────
// Mark every currently-unread visible notification read for the current user.
async function POST$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "notif-write", limit: 120, windowSec: 60 });
    await markAllRead(user.id);
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "POST /api/notifications/read-all");
  }
}

export const POST = withTenant(POST$route);
