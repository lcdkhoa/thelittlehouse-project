import type { NextRequest } from "next/server";
import { z } from "zod";
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { attachmentExt, isAllowedAttachment } from "@/lib/attachment-mime";
import { getLimitForTier } from "@/lib/entitlements";
import { assertStorageWithin } from "@/lib/media-storage";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";
import { buildAttachmentKey, presignAttachmentPut } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const attachmentUploadUrlBodySchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, "errors.field.attachmentFileNameRequired")
    .max(300, "errors.field.attachmentFileNameRequired"),
  contentType: z.string().trim().min(1),
  size: z.number().int().positive(),
  /** null/absent = tệp cấp khoá học. */
  lessonId: z.string().min(1).nullable().optional(),
});

// ─── POST /api/courses/[id]/attachments/upload-url ────────────────────────────
// Presign một PUT trực tiếp client→R2 cho tệp đính kèm (D-329). CỐ Ý không tạo
// row DB ở đây: row chỉ sinh ra ở POST /attachments sau khi object đã có thật
// trên R2, nên một upload dở dang không để lại gì ăn quota.
//
// Hạn mức mỗi tệp (lesson_attachment_max_mb) và quota tổng (storage_max_mb) đều
// resolve trên tier của course OWNER — co-teacher upload theo hạn mức của chủ
// khoá, không theo tier của chính mình (D-219). Admin bỏ qua cả hai.
//
// Lỗi tầng field (loại MIME/kích cỡ) ném qua DomainError(code, status, "file")
// để handleApiError trả `field` Ở CẤP GỐC của envelope — KHÔNG dùng
// jsonError(status, msg, {field}) vì tham số thứ ba của jsonError là `details`
// (nested), còn classifyApiError (src/lib/api-error.ts) chỉ đọc `body.field` ở
// cấp gốc để định tuyến lỗi vào đúng ô — lệch chỗ này là lỗi field rơi xuống
// tầng banner thay vì tô đỏ đúng ô.
//
// LƯU Ý: cổng ở đây chạy trên `size` do CLIENT khai (chỉ để chặn sớm, tiết kiệm
// một upload vô ích). Cổng THẬT nằm ở POST /attachments, chạy trên kích cỡ R2 báo
// về (H3, audit 2026-08-05).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    // requirePermission tự chặn student (không có quyền create) và người không
    // phải owner/co-teacher của khoá này.
    const { user } = await requirePermission(req, "create", "lesson", { courseId });

    const { fileName, contentType, size, lessonId } = attachmentUploadUrlBodySchema.parse(
      await req.json(),
    );

    if (!isAllowedAttachment(contentType, fileName)) {
      throw new DomainError("errors.field.attachmentTypeNotAllowed", 400, "file");
    }
    const ext = attachmentExt(contentType);
    // isAllowedAttachment đã bảo đảm có ext; nhánh này không tới được qua HTTP.
    /* v8 ignore next */
    if (!ext) throw new DomainError("errors.field.attachmentTypeNotAllowed", 400, "file");

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
    });
    if (!course) return jsonError(404, "Course not found");

    // Tệp gắn vào bài học phải là bài THUỘC khoá này — nếu không, một giáo viên
    // có quyền trên khoá A có thể nhét tệp vào bài của khoá B.
    if (lessonId) {
      const lesson = await prisma.lesson.findUnique({
        where: { id: lessonId },
        select: { module: { select: { courseId: true } } },
      });
      if (lesson?.module.courseId !== courseId) {
        throw new DomainError("errors.validation", 400, "file");
      }
    }

    if (user!.role !== "admin") {
      const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
      const capMb = await getLimitForTier(ownerTier, "lesson_attachment_max_mb");
      if (size > capMb * 1024 * 1024) {
        throw new DomainError("errors.field.attachmentTooLarge", 413, "file");
      }
      await assertStorageWithin({
        ownerId: course.ownerId!,
        ownerTier,
        addBytes: size,
      });
    }

    const key = buildAttachmentKey({ courseId, ext });
    const uploadUrl = await presignAttachmentPut(key, contentType);
    return jsonOk({ uploadUrl, key });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/attachments/upload-url", req);
  }
}
