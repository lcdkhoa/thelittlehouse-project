import type { NextRequest } from "next/server";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { adminGrantSeatsSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/admin/users/[id]/seats ────────────────────────────────────────
// Cấp thêm ghế cho một chủ khóa (§3.6). Bắt chước nguyên `grantTierByAdmin`:
//   1. `days` bắt buộc — không có giá trị vĩnh viễn (lý do D-184).
//   2. KHÔNG vào FEATURE_REGISTRY / Plan / PlanFeature: đây là NGOẠI LỆ, không
//      phải giá trị gói.
//   3. Hết hạn KHÔNG đuổi ai — trần chỉ chặn lúc nhận thêm người.
//   4. Cộng vào CẢ HAI trần (mỗi lớp và tài khoản) cùng một số: hai giá trị gốc
//      vốn bằng nhau nên cộng cùng số giữ chúng bằng nhau.
// Admin-only; audited (`reason` bắt buộc — hàng rào chống biến việc này thành lối
// mòn bán hàng, R5).
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { seats, days, reason } = adminGrantSeatsSchema.parse(await req.json().catch(() => ({})));

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, bonusSeats: true, bonusSeatsExpiresAt: true },
    });
    if (!target) return jsonError(404, "User not found");

    const expiresAt = new Date(Date.now() + days * 86_400_000);
    const updated = await prisma.user.update({
      where: { id },
      // Absolute assign: seats: 0 is a revoke.
      data: { bonusSeats: seats, bonusSeatsExpiresAt: seats > 0 ? expiresAt : null },
      select: { bonusSeats: true, bonusSeatsExpiresAt: true },
    });

    await logAdminAction({
      actor: admin,
      action: "user.seats",
      resource: "seat_grant",
      targetId: id,
      targetLabel: target.email,
      detail: {
        from: target.bonusSeats,
        to: updated.bonusSeats,
        days,
        reason,
        expiresAt: updated.bonusSeatsExpiresAt?.toISOString() ?? null,
      },
    });

    return jsonOk({
      bonusSeats: updated.bonusSeats,
      bonusSeatsExpiresAt: updated.bonusSeatsExpiresAt?.toISOString() ?? null,
    });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/users/[id]/seats", req);
  }
}
