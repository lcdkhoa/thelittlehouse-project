import { attachmentExt } from "@/lib/attachment-mime";
import type { Translator } from "@/i18n";

/**
 * Cách hiển thị một tệp đính kèm — dùng chung cho panel soạn bài, Trung tâm tệp
 * và danh sách phía học sinh (D-331).
 *
 * CỐ Ý không trả mã màu: chỉ trả một "tông", để component tự map sang khoá
 * palette của theme đang chạy. Trả hex ở đây là đóng băng brand Nhà Nhỏ vào
 * code, làm hỏng multi-brand (D-154) và theme skin (D-181).
 *
 * CỐ Ý không dùng icon riêng cho từng định dạng: nhãn chữ ("PDF", "DOCX") đọc
 * được ngay, không cần học bộ icon, và không mượn màu thương hiệu của hãng khác.
 */

export type AttachmentTone = "pdf" | "doc" | "sheet" | "slides" | "archive" | "image" | "plain";

const TONE_BY_MIME: Record<string, AttachmentTone> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "doc",
  "application/vnd.ms-excel": "sheet",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "sheet",
  "text/csv": "sheet",
  "application/vnd.ms-powerpoint": "slides",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "slides",
  "application/zip": "archive",
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "text/plain": "plain",
};

/** Tông màu của một MIME. MIME lạ vẫn có tông trung tính, không bao giờ undefined. */
export function attachmentTone(mime: string): AttachmentTone {
  return TONE_BY_MIME[mime.trim().toLowerCase()] ?? "plain";
}

/**
 * Nhãn ngắn in trên thẻ loại tệp. Ưu tiên đuôi thật của tên file (giáo viên
 * nhận ra "DOCX" nhanh hơn "Word"), lùi về đuôi chuẩn của MIME khi tên không có
 * đuôi, và cuối cùng là "FILE" — không bao giờ trả chuỗi rỗng, vì một cái thẻ
 * trống trông như lỗi render.
 */
export function attachmentLabel(mime: string, fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  const fromName = idx > 0 && idx < fileName.length - 1 ? fileName.slice(idx + 1) : "";
  const raw = fromName || attachmentExt(mime) || "file";
  return raw.toUpperCase().slice(0, 4);
}

/**
 * KB dưới 1 MB, còn lại MB — làm tròn cho gọn trong rail hẹp.
 * Chuyển nguyên từ AttachmentList (D-329), giữ y hệt hành vi để con số hiển thị
 * ở ba màn không lệch nhau.
 */
export function formatSize(bytes: number, t: Translator): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1)
    return t("courses.attachments.sizeKb", { size: Math.max(1, Math.round(bytes / 1024)) });
  return t("courses.attachments.sizeMb", { size: Math.round(mb * 10) / 10 });
}
