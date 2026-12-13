import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { changedFields, isReorderOnly, recordCourseEdit } from "@/lib/course-edit-log";
import { deleteAttachmentObject } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Cả ba trường đều tuỳ chọn, nhưng phải có ÍT NHẤT một — xem kiểm tra dưới.
// `lessonId: null` là giá trị có nghĩa (chuyển lên cấp khoá), nên không được
// dùng `?? undefined` ở đâu trong đường xử lý này.
const attachmentPatchSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "errors.field.attachmentNameRequired")
    .max(300, "errors.field.attachmentNameRequired")
    .optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  lessonId: z.string().min(1).nullable().optional(),
});

// ─── PATCH /api/attachments/[id] ─────────────────────────────────────────────
// Đổi tên HIỂN THỊ, thứ tự sắp xếp, hoặc phạm vi (bài ↔ khoá).
// `fileName` (tên lúc tải về) và `r2Key` KHÔNG đổi được: đổi fileName sẽ làm tên
// tải về lệch khỏi tệp thật, còn r2Key là handle nội bộ.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const scope = await prisma.lessonAttachment.findUnique({
      where: { id },
      select: { courseId: true },
    });
    if (!scope) return jsonError(404, "Attachment not found");
    const perm = await requirePermission(req, "update", "lesson", { courseId: scope.courseId });

    const body = attachmentPatchSchema.parse(await req.json());

    // Phân biệt "không gửi" với "gửi null": lessonId === null là chuyển lên cấp
    // khoá, còn vắng mặt là không đụng tới phạm vi.
    const data: { name?: string; sortOrder?: number; lessonId?: string | null } = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;
    if (body.lessonId !== undefined) data.lessonId = body.lessonId;

    if (Object.keys(data).length === 0) {
      return jsonError(400, "errors.validation", { field: "name" });
    }

    // Bài đích phải thuộc ĐÚNG khoá của tệp. Thiếu chốt này thì một giáo viên có
    // quyền trên khoá A đẩy được tệp sang bài của khoá B — POST register đã chặn
    // y hệt, PATCH là đường thứ hai đặt lessonId nên phải chặn lại.
    if (typeof data.lessonId === "string") {
      const lesson = await prisma.lesson.findUnique({
        where: { id: data.lessonId },
        select: { module: { select: { courseId: true } } },
      });
      if (lesson?.module.courseId !== scope.courseId) {
        return jsonError(400, "errors.validation", { field: "lessonId" });
      }
    }

    const row = await prisma.lessonAttachment.findUnique({
      where: { id },
      select: { name: true, sortOrder: true, lessonId: true },
    });
    if (!row) return jsonError(404, "Attachment not found");

    const attachment = await prisma.lessonAttachment.update({
      where: { id },
      data,
      select: { id: true, name: true, lessonId: true, sortOrder: true },
    });
    if (perm?.user) {
      if (isReorderOnly(data as Record<string, unknown>)) {
        await recordCourseEdit({
          courseId: scope.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "COURSE",
          targetId: scope.courseId,
          targetLabel: async () =>
            (
              await prisma.course.findUnique({
                where: { id: scope.courseId },
                select: { title: true },
              })
            )?.title,
          action: "REORDER",
          fields: [],
        });
      } else {
        const fields = changedFields(
          { name: row.name, sortOrder: row.sortOrder, lessonId: row.lessonId },
          data as Record<string, unknown>,
        );
        if (fields.length > 0) {
          const targetLessonId = attachment.lessonId ?? row.lessonId;
          try {
            await recordCourseEdit({
              courseId: scope.courseId,
              actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
              targetType: "ATTACHMENT",
              targetId: id,
              targetLabel: attachment.name,
              action: "UPDATE",
              fields,
              ...(targetLessonId ? { lessonId: targetLessonId } : {}),
            });
          } catch {
            /* best-effort */
          }
        }
      }
    }
    return jsonOk({ attachment });
  } catch (error) {
    return handleApiError(error, "PATCH /api/attachments/[id]", req);
  }
}

// ─── DELETE /api/attachments/[id] ────────────────────────────────────────────
// Xoá bits trên R2 TRƯỚC, rồi xoá row. Nếu R2 lỗi ta vẫn xoá row: để row lại sẽ
// khiến giáo viên thấy một tệp không xoá được và vẫn bị tính quota mãi. Đánh đổi
// là rò bits trên R2 — tốn tiền lưu trữ nhưng KHÔNG làm lệch quota (quota cộng
// theo row), và không rò dữ liệu vì key không đoán được và không có đường public.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const scope = await prisma.lessonAttachment.findUnique({
      where: { id },
      select: { courseId: true },
    });
    if (!scope) return jsonError(404, "Attachment not found");
    const perm = await requirePermission(req, "delete", "lesson", { courseId: scope.courseId });

    const row = await prisma.lessonAttachment.findUnique({
      where: { id },
      select: { r2Key: true, name: true, lessonId: true },
    });
    if (!row) return jsonError(404, "Attachment not found");

    try {
      await deleteAttachmentObject(row.r2Key);
    } catch (err) {
      console.error("[attachments] R2 delete failed, removing row anyway", row.r2Key, err);
    }
    await prisma.lessonAttachment.delete({ where: { id } });
    if (perm?.user) {
      try {
        await recordCourseEdit({
          courseId: scope.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "ATTACHMENT",
          targetId: id,
          targetLabel: row.name,
          action: "DELETE",
          ...(row.lessonId ? { lessonId: row.lessonId } : {}),
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/attachments/[id]", req);
  }
}
