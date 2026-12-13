import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { prisma } from "@/lib/prisma";
import { deleteAttachmentObject } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bulkAttachmentsBodySchema = z.object({
  // Trần 200: đủ cho mọi khoá thật, mà vẫn chặn một request quét cả bảng.
  ids: z.array(z.string().min(1)).min(1).max(200),
  action: z.enum(["delete", "move"]),
  /** Chỉ dùng cho action "move". null = chuyển lên cấp khoá. */
  lessonId: z.string().min(1).nullable().optional(),
});

// ─── POST /api/attachments/bulk ──────────────────────────────────────────────
// Xoá hoặc đổi phạm vi nhiều tệp trong MỘT lượt (D-331).
//
// CỐ Ý làm ở server thay vì để client gọi lặp: 20 tệp là 20 request và 20 cơ hội
// hỏng giữa chừng, để lại trạng thái nửa vời. Quan trọng hơn — kiểm quyền phải
// chạy trên khoá của CHÍNH các tệp đó, và làm ở đây thì không thể quên.
//
// Hai chốt an toàn, cả hai đều phải chạy TRƯỚC khi ghi:
//   1. Mọi id phải tìm thấy — thiếu một cái là 404, không âm thầm làm phần còn
//      lại. Người dùng chọn 5 tệp mà chỉ xoá 4 thì không ai biết cái nào trượt.
//   2. Mọi tệp phải thuộc CÙNG một khoá — nếu không, một request trộn tệp khoá
//      mình với tệp khoá người khác chỉ bị kiểm quyền một lần.
export async function POST(req: NextRequest) {
  try {
    const { ids, action, lessonId } = bulkAttachmentsBodySchema.parse(await req.json());

    const scopeRows = await prisma.lessonAttachment.findMany({
      where: { id: { in: ids } },
      select: { id: true, courseId: true },
    });
    if (scopeRows.length !== ids.length) return jsonError(404, "Attachment not found");

    const courseIds = new Set(scopeRows.map((r) => r.courseId));
    if (courseIds.size !== 1) return jsonError(400, "errors.validation");
    const courseId = scopeRows[0].courseId;

    const perm = await requirePermission(req, action === "delete" ? "delete" : "update", "lesson", {
      courseId,
    });

    const rows = await prisma.lessonAttachment.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, lessonId: true, courseId: true, r2Key: true },
    });

    if (action === "move") {
      // Bài đích phải thuộc đúng khoá này — cùng chốt như PATCH đơn lẻ.
      if (typeof lessonId === "string") {
        const lesson = await prisma.lesson.findUnique({
          where: { id: lessonId },
          select: { module: { select: { courseId: true } } },
        });
        if (lesson?.module.courseId !== courseId) {
          return jsonError(400, "errors.validation", { field: "lessonId" });
        }
      }
      const targetLessonId = lessonId ?? null;
      const res = await prisma.lessonAttachment.updateMany({
        where: { id: { in: ids } },
        data: { lessonId: targetLessonId },
      });
      if (perm?.user) {
        for (const file of rows) {
          if (file.lessonId === targetLessonId) continue;
          await recordCourseEdit({
            courseId,
            actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
            targetType: "ATTACHMENT",
            targetId: file.id,
            targetLabel: file.name,
            action: "UPDATE",
            fields: ["lessonId"],
            ...(targetLessonId ? { lessonId: targetLessonId } : {}),
          });
        }
      }
      return jsonOk({ affected: res.count });
    }

    // Gỡ bits trước, rồi xoá row. R2 hỏng thì VẪN xoá row — cùng lý lẽ với
    // DELETE đơn lẻ (attachments/[id]/route.ts:41-44): để row lại sẽ khiến giáo
    // viên thấy một tệp không xoá được và vẫn bị tính quota mãi.
    await Promise.allSettled(rows.map((r) => deleteAttachmentObject(r.r2Key)));
    const res = await prisma.lessonAttachment.deleteMany({ where: { id: { in: ids } } });
    if (perm?.user) {
      for (const file of rows) {
        await recordCourseEdit({
          courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "ATTACHMENT",
          targetId: file.id,
          targetLabel: file.name,
          action: "DELETE",
          ...(file.lessonId ? { lessonId: file.lessonId } : {}),
        });
      }
    }
    return jsonOk({ affected: res.count });
  } catch (error) {
    return handleApiError(error, "POST /api/attachments/bulk", req);
  }
}
