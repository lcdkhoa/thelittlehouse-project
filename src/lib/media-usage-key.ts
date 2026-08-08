/**
 * Khoá chuẩn hoá của một tham chiếu media (spec 2026-08-08 §7).
 *
 * MỘT nơi duy nhất biến URL thành khoá index — `MediaBodyRef.usageKey` và
 * `MediaAsset.usageKey` phải luôn được tính bằng hàm này, nếu không hai bên lệch
 * khoá và ảnh đang dùng sẽ bị báo "Chưa dùng" ⇒ vào được thùng rác ⇒ mất.
 *
 * Vì sao cần chuẩn hoá: đường upload chuẩn khớp tuyệt đối (`upload-image/route.ts`
 * lưu `secure_url`, `ImageNode` nhúng đúng chuỗi đó), nhưng tab "URL trực tiếp"
 * của `ImagePickerDialog` và `parseHTML: img[src]` của `ImageNode` (dán HTML từ
 * ngoài) đều tạo được URL lệch cho cùng một ảnh.
 *
 * Không `server-only`: script backfill chạy dưới tsx cũng dùng.
 */

// Khoá transformation của Cloudinary — danh sách ĐÓNG, cố ý. Nhận diện bằng mẫu
// `<chữ>_<giá trị>` chung sẽ nuốt nhầm một thư mục tên `my_folder`, và cắt nhầm
// là lệch khoá theo hướng NGUY HIỂM (báo chưa dùng cho ảnh đang dùng).
const TRANSFORM_KEYS = "a|ar|b|bo|c|co|d|dl|dn|dpr|e|f|fl|fn|g|h|if|l|o|p|pg|q|r|so|t|u|vc|w|x|y|z";
const TRANSFORM_PART = new RegExp(`^(?:${TRANSFORM_KEYS})_[^/]+$`);
const CLOUDINARY = /^https?:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video|raw)\/upload\/(.+)$/;

const isTransformSegment = (seg: string): boolean =>
  seg.split(",").every((part) => TRANSFORM_PART.test(part));

export function mediaUsageKey(urlOrKey: string | null | undefined): string | null {
  if (typeof urlOrKey !== "string") return null;
  const trimmed = urlOrKey.trim();
  if (!trimmed) return null;

  const match = CLOUDINARY.exec(trimmed);
  if (!match) return trimmed;

  // Sau `upload/`: [transformation…]/[v<số>/]<public_id>.<đuôi>
  const segments = match[1].split("/").filter(Boolean);
  // secure_url của chính ta LUÔN có đoạn version, nên nhánh này là nhánh tất định
  // cho ảnh mình upload; nhánh lọc bên dưới chỉ phục vụ URL dán tay.
  const versionAt = segments.findIndex((s) => /^v\d+$/.test(s));
  const rest =
    versionAt >= 0 ? segments.slice(versionAt + 1) : segments.filter((s) => !isTransformSegment(s));

  const publicId = rest.join("/");
  if (!publicId) return trimmed;
  return publicId.replace(/\.[a-z0-9]+$/i, "");
}
