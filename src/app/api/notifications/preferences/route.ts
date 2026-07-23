import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getPreference, setPreference } from "@/lib/notifications";
import { enforceRateLimit } from "@/lib/rate-limit";
import { notificationPreferenceSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/notifications/preferences ───────────────────────────────────────
async function GET$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    return jsonOk(await getPreference(user.id));
  } catch (error) {
    return handleApiError(error, "GET /api/notifications/preferences");
  }
}

// ─── PATCH /api/notifications/preferences ─────────────────────────────────────
// Toggle marketing consent (opt-in/out for ads + sale campaigns).
async function PATCH$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "notif-write", limit: 120, windowSec: 60 });
    const { marketingOptIn } = notificationPreferenceSchema.parse(await req.json());
    await setPreference(user.id, marketingOptIn);
    return jsonOk({ marketingOptIn });
  } catch (error) {
    return handleApiError(error, "PATCH /api/notifications/preferences");
  }
}

export const GET = withTenant(GET$route);
export const PATCH = withTenant(PATCH$route);
