import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { requireFeature } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { refreshUserSessionCache } from "@/lib/session-cache";
import { updateThemeSchema } from "@/lib/validation";
import type { ThemeOverrides } from "@/themes/overrides";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── PATCH /api/account/theme ────────────────────────────────────────────────
// Self-service theme-skin preference (D-356 Phase 3). Setting a theme skin or
// patternIntensity is available to all users across all tiers.
// Personal shape/layout `themeOverrides` (D-505) is gated on
// `customize_appearance` when non-null; `null` (Restore defaults) is ungated.
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const patch = updateThemeSchema.parse(await req.json());

    // Gate non-null themeOverrides before any write so a 403 leaves everything untouched.
    if (patch.themeOverrides !== undefined && patch.themeOverrides !== null) {
      await requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE);
    }

    const result: {
      themePreset?: string | null;
      patternIntensity?: string;
      themeOverrides?: ThemeOverrides | null;
    } = {};

    // Chỉ gửi đi những khoá THỰC SỰ có trong payload. Trải cả object vào body
    // sẽ đẩy `undefined` cho khoá vắng mặt, và Better Auth ghi nó thành NULL ⇒
    // đổi hoa văn sẽ xoá mất skin đang chọn (và ngược lại).
    const authBody: { themePreset?: string | null; patternIntensity?: string } = {};
    if (patch.themePreset !== undefined) {
      authBody.themePreset = patch.themePreset;
      result.themePreset = patch.themePreset;
    }
    if (patch.patternIntensity !== undefined) {
      authBody.patternIntensity = patch.patternIntensity;
      result.patternIntensity = patch.patternIntensity;
    }

    if (Object.keys(authBody).length > 0) {
      await auth.api.updateUser({ body: authBody, headers: req.headers });
    }

    if (patch.themeOverrides !== undefined) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          themeOverrides: patch.themeOverrides === null ? Prisma.DbNull : patch.themeOverrides,
        },
      });
      await refreshUserSessionCache(user.id);
      result.themeOverrides = patch.themeOverrides;
    }

    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "PATCH /api/account/theme", req);
  }
}
