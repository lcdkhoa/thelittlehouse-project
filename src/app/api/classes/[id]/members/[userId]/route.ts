import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { removeFromClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; userId: string }> };

// ─── DELETE /api/classes/[id]/members/[userId] ────────────────────────────────
// GỠ KHỎI LỚP ≠ HỦY GHI DANH. Ở đây học viên chuyển về lớp OPEN: VẪN xem lại được
// bài, mất chấm bài / roster / thông báo lớp, ghế trả về ngay. Muốn xoá hẳn quyền
// xem thì dùng `DELETE /api/courses/[id]/enroll?userId=`.
// Chứng chỉ đã cấp KHÔNG bị thu hồi (§13.8 luật 7).
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id: classId, userId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "delete", "class", { courseId });
    return jsonOk(await removeFromClass({ classId, userId }));
  } catch (error) {
    return handleApiError(error, "DELETE /api/classes/[id]/members/[userId]", req);
  }
}
