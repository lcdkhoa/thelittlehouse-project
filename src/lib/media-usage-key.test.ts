import { describe, expect, it } from "vitest";
import { mediaUsageKey } from "./media-usage-key";

describe("mediaUsageKey", () => {
  it("rút public_id từ secure_url của Cloudinary (đường upload chuẩn)", () => {
    expect(
      mediaUsageKey("https://res.cloudinary.com/demo/image/upload/v1754000000/courses/123-anh.png"),
    ).toBe("courses/123-anh");
  });

  it("URL có transformation ra CÙNG một khoá — đây là lý do hàm này tồn tại", () => {
    const plain = "https://res.cloudinary.com/demo/image/upload/v1754000000/courses/123-anh.png";
    const sized =
      "https://res.cloudinary.com/demo/image/upload/w_300,c_fill,f_auto/v1754000000/courses/123-anh.png";
    expect(mediaUsageKey(sized)).toBe(mediaUsageKey(plain));
  });

  it("giữ public_id có dấu chấm bên trong, chỉ cắt phần mở rộng cuối", () => {
    expect(
      mediaUsageKey("https://res.cloudinary.com/demo/image/upload/v1/courses/123-a.b.png"),
    ).toBe("courses/123-a.b");
  });

  it("KHÔNG cắt nhầm thư mục trông giống transformation khi không có đoạn version", () => {
    // `my_folder` khớp `<chữ>_<gì đó>` nhưng `my` không phải khoá transformation
    // của Cloudinary ⇒ phải giữ. Cắt nhầm = khoá của doc lệch khoá của asset =
    // ảnh đang dùng bị báo "Chưa dùng" ⇒ mất ảnh.
    expect(mediaUsageKey("https://res.cloudinary.com/demo/image/upload/my_folder/anh.png")).toBe(
      "my_folder/anh",
    );
  });

  it("URL không phải Cloudinary giữ nguyên (đã trim)", () => {
    expect(mediaUsageKey("  https://cdn.example.com/a/b.mp3  ")).toBe(
      "https://cdn.example.com/a/b.mp3",
    );
  });

  it("rỗng / null / không phải chuỗi ⇒ null (nơi gọi lọc bỏ)", () => {
    expect(mediaUsageKey(null)).toBeNull();
    expect(mediaUsageKey(undefined)).toBeNull();
    expect(mediaUsageKey("   ")).toBeNull();
  });
});
