/**
 * Trần upload ảnh. Vercel cắt body của function ở **4.5 MB** và trả
 * 413 FUNCTION_PAYLOAD_TOO_LARGE (vercel.com/docs/functions/limitations), nên
 * trần cũ 5 MB là trần không thể đạt: ảnh 4.6–5 MB bị chặn TRƯỚC khi vào code
 * và người dùng chỉ thấy một lỗi 413 mơ hồ không phải câu chữ của mình. Lấy
 * 4 MB chứ không phải 4.5 vì body multipart còn cõng boundary + header.
 */
export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/** Cạnh dài tối đa sau khi thu nhỏ — ảnh chụp điện thoại 3–8 MB là bình thường. */
export const IMAGE_MAX_EDGE = 2000;
const JPEG_QUALITY = 0.85;

/**
 * Thu nhỏ ảnh về dưới trần TRƯỚC khi gửi. Trả về chính `file` khi đã đủ nhỏ,
 * khi không phải ảnh, hoặc khi trình duyệt không nén được — nơi gọi không cần
 * phân biệt, và server vẫn là chốt chặn cuối (`IMAGE_MAX_BYTES`).
 *
 * KHÔNG ném: một trình duyệt không dựng được bitmap (định dạng lạ, ảnh hỏng,
 * canvas bị chính sách chặn) phải dẫn tới câu lỗi tử tế của server chứ không
 * phải một exception giữa luồng upload.
 */
export async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  if (file.size <= IMAGE_MAX_BYTES) return file;

  try {
    const bitmap = await createImageBitmap(file);
    // Ảnh đã nhỏ cạnh nhưng nặng (PNG không nén) vẫn được mã hoá lại sang JPEG.
    const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) return file;
    // Đuôi phải theo định dạng THẬT: giữ ".png" cho một tệp JPEG sẽ làm mọi thứ
    // đọc đuôi (Cloudinary public_id, tên tệp trong thư viện) nói sai.
    const name = `${file.name.replace(/\.[^/.]+$/, "")}.jpg`;
    return new File([blob], name, { type: "image/jpeg" });
  } catch (err) {
    console.error("[image-compress] không nén được, gửi nguyên tệp:", err);
    return file;
  }
}
