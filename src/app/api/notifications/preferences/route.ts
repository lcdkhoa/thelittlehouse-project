import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getPreference, setPreference } from "@/lib/notifications";
import { enforceRateLimit } from "@/lib/rate-limit";
import { notificationPreferenceSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/notifications/preferences ───────────────────────────────────────
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    return jsonOk(await getPreference(user.id));
  } catch (error) {
    return handleApiError(error, "GET /api/notifications/preferences", req);
  }
}

// ─── PATCH /api/notifications/preferences ─────────────────────────────────────
// Toggle marketing consent (opt-in/out for ads + sale campaigns).
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "notif-write", limit: 120, windowSec: 60 });
    const { marketingOptIn } = notificationPreferenceSchema.parse(await req.json());
    await setPreference(user.id, marketingOptIn);
    return jsonOk({ marketingOptIn });
  } catch (error) {
    return handleApiError(error, "PATCH /api/notifications/preferences", req);
  }
}
