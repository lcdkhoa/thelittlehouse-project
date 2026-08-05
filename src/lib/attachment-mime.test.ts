import { describe, it, expect } from "vitest";
import {
  isAllowedAttachment,
  attachmentExt,
  contentDispositionAttachment,
} from "./attachment-mime";

describe("isAllowedAttachment", () => {
  it("nhận tài liệu văn phòng thông dụng", () => {
    expect(isAllowedAttachment("application/pdf", "syllabus.pdf")).toBe(true);
    expect(
      isAllowedAttachment(
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "slide.pptx",
      ),
    ).toBe(true);
    expect(isAllowedAttachment("application/zip", "bai-tap.zip")).toBe(true);
  });

  it("từ chối HTML và SVG — hai kênh XSS", () => {
    expect(isAllowedAttachment("text/html", "x.html")).toBe(false);
    expect(isAllowedAttachment("image/svg+xml", "x.svg")).toBe(false);
  });

  it("từ chối khi MIME hợp lệ nhưng đuôi không khớp (client khai gian)", () => {
    expect(isAllowedAttachment("application/pdf", "malware.exe")).toBe(false);
  });

  it("không phân biệt hoa thường ở MIME và đuôi", () => {
    expect(isAllowedAttachment("APPLICATION/PDF", "Syllabus.PDF")).toBe(true);
  });

  it("từ chối tên file không có đuôi", () => {
    expect(isAllowedAttachment("application/pdf", "syllabus")).toBe(false);
  });
});

describe("attachmentExt", () => {
  it("trả đuôi chuẩn cho một MIME được phép", () => {
    expect(attachmentExt("application/pdf")).toBe("pdf");
  });
  it("trả null cho MIME không được phép", () => {
    expect(attachmentExt("text/html")).toBeNull();
  });
});

describe("contentDispositionAttachment", () => {
  it("luôn là attachment, không bao giờ inline", () => {
    expect(contentDispositionAttachment("a.pdf")).toContain("attachment");
    expect(contentDispositionAttachment("a.pdf")).not.toContain("inline");
  });

  it("mã hoá tên tiếng Việt bằng filename*=UTF-8'' thay vì nhét thô vào header", () => {
    const v = contentDispositionAttachment("bài giảng.pdf");
    expect(v).toContain("filename*=UTF-8''");
    expect(v).toContain("b%C3%A0i%20gi%E1%BA%A3ng.pdf");
    // Phần ASCII fallback không được chứa ký tự ngoài ASCII.
    expect(/[^\x20-\x7e]/.test(v)).toBe(false);
  });

  it("không để dấu ngoặc kép trong tên làm vỡ header", () => {
    const v = contentDispositionAttachment('he"llo.pdf');
    expect(v).not.toContain('"he"llo.pdf"');
    expect(v).toContain("filename*=UTF-8''");
  });

  it("thay tên rỗng bằng một tên mặc định", () => {
    expect(contentDispositionAttachment("")).toContain('filename="file"');
  });
});

describe("isAllowedAttachment — quirk MIME của Windows/Excel (M8)", () => {
  it("chấp nhận .csv khai application/vnd.ms-excel (Excel cũ trên Windows)", () => {
    expect(isAllowedAttachment("application/vnd.ms-excel", "data.csv")).toBe(true);
  });

  it("vẫn chấp nhận .xls khai application/vnd.ms-excel như trước — không đổi hành vi cũ", () => {
    expect(isAllowedAttachment("application/vnd.ms-excel", "so-lieu.xls")).toBe(true);
  });

  it("chấp nhận .zip khai application/x-zip-compressed (bộ nén Windows)", () => {
    expect(isAllowedAttachment("application/x-zip-compressed", "bai.zip")).toBe(true);
  });

  it("KHÔNG nới lỏng thành chặn theo đuôi bất kỳ — đuôi lạ với hai MIME trên vẫn bị từ chối", () => {
    expect(isAllowedAttachment("application/vnd.ms-excel", "payload.exe")).toBe(false);
    expect(isAllowedAttachment("application/x-zip-compressed", "payload.exe")).toBe(false);
  });
});
