import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { prisma } from "@/lib/prisma";
import { getCodeContext, saveCodes, StudentCodeConflictError } from "@/lib/student-code-service";
import { studentCodesPutSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/classes/[id]/student-codes ──────────────────────────────────────
// Ngữ cảnh mã học sinh của lớp: thành viên kèm mã hiện có, cộng mã đang bị
// người ngoài lớp giữ (`reservedCodes`).
//
// CỐ Ý dùng "update" + requireOwner thay vì "read": `read` là công khai trong
// `requirePermission` — nó trả context rồi cho qua, kể cả khách chưa đăng nhập
// (rbac skill, luật 3), nên không bảo vệ được gì. Mã học sinh là việc của người
// chấm bài: chỉ chủ khoá và admin đọc; trợ giảng xem mã qua trang sổ điểm /
// danh sách học sinh, không qua route này.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "update", "class", { courseId, requireOwner: true });

    const klass = await prisma.class.findUnique({
      where: { id: classId },
      select: { kind: true },
    });
    // Lớp OPEN không có roster cố định (ai ghi danh cũng vào) ⇒ mã vô nghĩa.
    if (klass?.kind !== "MANAGED") return jsonError(400, "errors.studentCodes.openClass");

    return jsonOk(await getCodeContext(classId));
  } catch (error) {
    return handleApiError(error, "GET /api/classes/[id]/student-codes", req);
  }
}

// ─── PUT /api/classes/[id]/student-codes ──────────────────────────────────────
// Gán/bỏ mã cho MỘT LÔ học sinh — tất cả hoặc không.
//
// Route chỉ kiểm hình dạng và kích thước lô; luật định dạng mã, trùng trong lô,
// trùng với mã người ngoài lớp nằm ở `saveCodes` (`checkBatch`). Một dòng sai ⇒
// 409 kèm `details.conflicts` để hộp thoại đặt lỗi vào đúng ô, và KHÔNG dòng nào
// được ghi (service ghi cả lô trong một transaction Serializable).
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "update", "class", { courseId, requireOwner: true });

    const klass = await prisma.class.findUnique({
      where: { id: classId },
      select: { kind: true },
    });
    if (klass?.kind !== "MANAGED") return jsonError(400, "errors.studentCodes.openClass");

    // JSON hỏng ⇒ `{}` ⇒ zod trả 400 thay vì 500 (cùng cách route members).
    const body = studentCodesPutSchema.parse(await req.json().catch(() => ({})));

    try {
      return jsonOk(await saveCodes(classId, body.assignments, ctx.user?.id as string));
    } catch (e) {
      if (e instanceof StudentCodeConflictError) {
        return jsonError(409, "errors.studentCodes.conflict", { conflicts: e.conflicts });
      }
      throw e;
    }
  } catch (error) {
    return handleApiError(error, "PUT /api/classes/[id]/student-codes", req);
  }
}
