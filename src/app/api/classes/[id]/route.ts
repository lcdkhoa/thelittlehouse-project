import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { deleteClass, endClass, updateClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { classEndSchema, classUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const INFO_KEYS = ["title", "note", "startsAt", "endsAt", "anchor"] as const;

// ─── PATCH /api/classes/[id] ──────────────────────────────────────────────────
// Hai việc trong một verb, phân biệt bằng có `status` hay không:
//   { status: "ENDED", mode }         → kết thúc lớp (chuyển ghi danh + đóng lịch sử)
//   { title?, note?, startsAt?, … }   → sửa thông tin
// Lớp OPEN không bao giờ sửa/kết thúc được → 403 (từ class-lifecycle).
// Trộn status với field sửa thông tin → 400 (F6): không nuốt title im lặng.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "update", "class", { courseId });

    const body = await req.json().catch(() => null);
    if (body == null || typeof body !== "object") {
      return jsonError(400, "Invalid JSON body");
    }
    if ("status" in body) {
      const mixed = INFO_KEYS.some((k) => k in body);
      if (mixed) {
        return jsonError(400, "Cannot mix status with class info fields");
      }
      const { mode } = classEndSchema.parse(body);
      return jsonOk(await endClass(classId, mode));
    }
    await updateClass(classId, classUpdateSchema.parse(body));
    return jsonOk({ updated: true });
  } catch (error) {
    return handleApiError(error, "PATCH /api/classes/[id]", req);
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
    return handleApiError(error, "DELETE /api/classes/[id]", req);
  }
}
