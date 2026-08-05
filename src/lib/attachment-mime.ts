/**
 * Allowlist tệp đính kèm bài học (D-329) + header Content-Disposition an toàn.
 *
 * Vì sao khớp CẢ MIME lẫn đuôi file: `File.type` do trình duyệt/client gửi lên,
 * hoàn toàn giả được. Một request khai `application/pdf` cho `payload.exe` sẽ
 * qua nếu chỉ kiểm MIME.
 *
 * CỐ Ý KHÔNG có `text/html` và `image/svg+xml`: cả hai chạy script khi được serve
 * inline. Tệp đính kèm luôn phát ra với `attachment` disposition nên rủi ro đã
 * thấp, nhưng giữ chúng ngoài allowlist là lớp phòng thủ thứ hai.
 *
 * CỐ Ý KHÔNG dùng lại hằng ALLOWED_MIME trong
 * src/app/api/lessons/[id]/submissions/upload/route.ts: đó là allowlist của bài
 * NỘP (học sinh), có vòng đời và rủi ro khác. Gộp hai cái lại là thay đổi hành vi
 * đường submission — ngoài phạm vi lần này. Xem "Nợ kỹ thuật" ở cuối plan.
 */

/** MIME được phép → đuôi file chuẩn. */
export const ATTACHMENT_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/zip": "zip",
  // Bộ nén tích hợp của Windows Explorer khai MIME này cho cùng loại tệp
  // (M8, audit 2026-08-05) — kiến thức nền đã biết rộng rãi, không đo trên
  // máy Windows thật trong môi trường này.
  "application/x-zip-compressed": "zip",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Đuôi khác cũng chấp nhận cho cùng một MIME (Word/Excel cũ, jpeg, csv). */
const EXTRA_EXT: Record<string, string[]> = {
  "image/jpeg": ["jpeg"],
  "application/zip": [],
  "application/x-zip-compressed": [],
  // Excel cũ trên Windows liên kết .csv với chính nó nên khai MIME .xls cho
  // một tệp .csv thật (M8, audit 2026-08-05).
  "application/vnd.ms-excel": ["csv"],
};

/** Đuôi chuẩn của một MIME được phép; null nếu MIME không nằm trong allowlist. */
export function attachmentExt(mime: string): string | null {
  return ATTACHMENT_MIME[mime.trim().toLowerCase()] ?? null;
}

/** Đuôi file (không có dấu chấm), lowercase; null nếu tên không có đuôi. */
function extOf(fileName: string): string | null {
  const idx = fileName.lastIndexOf(".");
  if (idx <= 0 || idx === fileName.length - 1) return null;
  return fileName.slice(idx + 1).toLowerCase();
}

/** true khi MIME nằm trong allowlist VÀ đuôi file khớp với MIME đó. */
export function isAllowedAttachment(mime: string, fileName: string): boolean {
  const canonical = attachmentExt(mime);
  if (!canonical) return false;
  const actual = extOf(fileName);
  if (!actual) return false;
  const key = mime.trim().toLowerCase();
  return actual === canonical || (EXTRA_EXT[key]?.includes(actual) ?? false);
}

/**
 * Giá trị header `Content-Disposition` buộc tải về.
 *
 * Hai tham số theo RFC 6266/5987: `filename=` ASCII cho client cũ, và
 * `filename*=UTF-8''…` percent-encoded cho tên có dấu. Tên tiếng Việt nhét thô
 * vào `filename="…"` là header không hợp lệ (chỉ nhận ASCII), và một dấu `"`
 * trong tên sẽ đóng chuỗi sớm làm vỡ cả header.
 */
export function contentDispositionAttachment(fileName: string): string {
  const raw = fileName.trim() || "file";
  // Fallback ASCII: bỏ mọi ký tự ngoài ASCII in được, và mọi ký tự có ý nghĩa
  // cú pháp trong header (dấu ngoặc kép, backslash, dấu chấm phẩy).
  const ascii = raw.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_") || "file";
  const encoded = encodeURIComponent(raw);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
