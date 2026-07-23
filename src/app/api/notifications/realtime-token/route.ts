import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { mintSupabaseToken } from "@/lib/supabase-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/notifications/realtime-token ────────────────────────────────────
// Issue a short-lived Supabase JWT scoped to the signed-in user, so the client
// can authenticate its Realtime subscription (RLS then filters to their rows).
// 503 when SUPABASE_JWT_SECRET isn't configured → client falls back to polling.
async function GET$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "notif-rt-token", limit: 30, windowSec: 60 });
    const token = mintSupabaseToken(user.id);
    if (!token) return jsonError(503, "Realtime not configured");
    return jsonOk({ token });
  } catch (error) {
    return handleApiError(error, "GET /api/notifications/realtime-token");
  }
}

export const GET = withTenant(GET$route);
