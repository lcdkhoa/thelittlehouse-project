import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { updateThemeSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── PATCH /api/account/theme ────────────────────────────────────────────────
// Self-service theme-skin preference (D-356 Phase 3). Setting a theme skin is
// available to all users across all tiers (free/premium/ultra) and roles.
export async function PATCH(req: NextRequest) {
  try {
    await requireAuth(req);
    const { themePreset } = updateThemeSchema.parse(await req.json());

    await auth.api.updateUser({ body: { themePreset }, headers: req.headers });
    return jsonOk({ themePreset });
  } catch (error) {
    return handleApiError(error, "PATCH /api/account/theme");
  }
}
