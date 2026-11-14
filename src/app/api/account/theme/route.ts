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
    const patch = updateThemeSchema.parse(await req.json());

    // Chỉ gửi đi những khoá THỰC SỰ có trong payload. Trải cả object vào body
    // sẽ đẩy `undefined` cho khoá vắng mặt, và Better Auth ghi nó thành NULL ⇒
    // đổi hoa văn sẽ xoá mất skin đang chọn (và ngược lại).
    const body: { themePreset?: string | null; patternIntensity?: string } = {};
    if (patch.themePreset !== undefined) body.themePreset = patch.themePreset;
    if (patch.patternIntensity !== undefined) body.patternIntensity = patch.patternIntensity;

    await auth.api.updateUser({ body, headers: req.headers });
    return jsonOk(body);
  } catch (error) {
    return handleApiError(error, "PATCH /api/account/theme", req);
  }
}
