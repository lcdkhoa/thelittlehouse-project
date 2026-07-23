import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { requireFeature } from "@/lib/entitlements";
import { updateThemeSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── PATCH /api/account/theme ────────────────────────────────────────────────
// Self-service theme-skin preference. Setting a theme requires the
// customize_appearance feature (premium+); CLEARING (null) is never gated
// (revert-is-free, matching module_access_lock). The authoritative gate is at
// render time on the course owner's tier — this is best-effort UX.
async function PATCH$route(req: NextRequest) {
  try {
    await requireAuth(req);
    const { themePreset } = updateThemeSchema.parse(await req.json());

    if (themePreset !== null) {
      await requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE);
    }

    await auth.api.updateUser({ body: { themePreset }, headers: req.headers });
    return jsonOk({ themePreset });
  } catch (error) {
    return handleApiError(error, "PATCH /api/account/theme");
  }
}

export const PATCH = withTenant(PATCH$route);
