import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { deleteClass, endClass, updateClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { classEndSchema, classUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/classes/[id] ──────────────────────────────────────────────────
// Hai việc trong một verb, phân biệt bằng có `status` hay không:
//   { status: "ENDED", mode }         → kết thúc lớp (chuyển ghi danh + đóng lịch sử)
//   { title?, note?, startsAt?, … }   → sửa thông tin
// Lớp OPEN không bao giờ sửa/kết thúc được → 403 (từ class-lifecycle).
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "update", "class", { courseId });

    const body = await req.json();
    if (body && typeof body === "object" && "status" in body) {
      const { mode } = classEndSchema.parse(body);
      return jsonOk(await endClass(classId, mode));
    }
    await updateClass(classId, classUpdateSchema.parse(body));
    return jsonOk({ updated: true });
  } catch (error) {
    return handleApiError(error, "PATCH /api/classes/[id]");
  }
}

// ─── DELETE /api/classes/[id] ─────────────────────────────────────────────────
// Chỉ xoá được lớp CHƯA có ClassMembership (409 nếu đã có) — lịch sử tham gia là
// dữ liệu tính tiền. Lớp OPEN → 403.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "delete", "class", { courseId });
    await deleteClass(classId);
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/classes/[id]");
  }
}
