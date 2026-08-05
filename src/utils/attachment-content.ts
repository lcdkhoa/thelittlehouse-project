import "server-only";
import { randomUUID } from "crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { contentDispositionAttachment } from "@/lib/attachment-mime";
import {
  buildObjectKey,
  deleteObject,
  getR2Bucket,
  getR2Client,
  objectExists,
  objectSize,
} from "./cloudflare-bucket";

/**
 * Truy cập R2 cho tệp đính kèm bài học/khoá học (D-329).
 *
 * Object nằm ở `courses/<courseId>/attachments/<uuid>.<ext>`. Tên file do giáo
 * viên đặt KHÔNG vào key — nó được lưu ở cột `fileName` trong DB và chỉ xuất
 * hiện lại ở header Content-Disposition lúc tải về. Như vậy key luôn phẳng, an
 * toàn, không có path traversal và không đụng giới hạn ký tự của S3.
 *
 * KHÔNG có hàm publicUrlFor tương ứng — CỐ Ý. Tệp đính kèm không bao giờ được
 * serve qua public R2 domain; mọi lượt tải đều qua presigned GET ngắn hạn do
 * route download phát ra sau khi đã kiểm quyền.
 */

/** Object key không đoán được cho một tệp đính kèm của khoá học. */
export function buildAttachmentKey(opts: { courseId: string; ext: string }): string {
  const id = randomUUID().replace(/-/g, "");
  return buildObjectKey(`courses/${opts.courseId}/attachments`, `${id}.${opts.ext}`);
}

/** Presigned PUT cho upload trực tiếp client→R2 (10 phút). */
export function presignAttachmentPut(key: string, contentType: string): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new PutObjectCommand({ Bucket: getR2Bucket(), Key: key, ContentType: contentType }),
    { expiresIn: 600 },
  );
}

/**
 * Presigned GET buộc tải về (5 phút).
 *
 * Vòng đời ngắn có chủ đích: URL này là "phiếu" duy nhất bỏ qua kiểm quyền, nên
 * nó chỉ nên sống đủ để trình duyệt bắt đầu tải. Route download 302 sang đây
 * ngay, nên người dùng không bao giờ thấy nó hết hạn.
 */
export function presignAttachmentGet(key: string, fileName: string): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new GetObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      ResponseContentDisposition: contentDispositionAttachment(fileName),
    }),
    { expiresIn: 300 },
  );
}

/** Object đã thực sự nằm trên R2 chưa (dùng trước khi tạo row DB). */
export function attachmentObjectExists(key: string): Promise<boolean> {
  return objectExists(key);
}

/**
 * Kích cỡ THẬT của object (byte), null nếu chưa có. Route register dùng con số
 * này làm chân lý thay cho `sizeBytes` client gửi (H3).
 */
export function attachmentObjectSize(key: string): Promise<number | null> {
  return objectSize(key);
}

/** Xoá bits trên R2. Idempotent. */
export function deleteAttachmentObject(key: string): Promise<void> {
  return deleteObject(key);
}
