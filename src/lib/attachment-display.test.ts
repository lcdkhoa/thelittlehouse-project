import { describe, it, expect } from "vitest";
import { attachmentLabel, attachmentTone, formatSize } from "./attachment-display";

const t = ((key: string, vars?: Record<string, unknown>) => `${key}:${vars?.size}`) as never;

describe("attachmentLabel", () => {
  it("lấy đuôi file làm nhãn, viết hoa", () => {
    expect(attachmentLabel("application/pdf", "de-cuong.pdf")).toBe("PDF");
    expect(
      attachmentLabel(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "huong-dan.docx",
      ),
    ).toBe("DOCX");
  });

  it("tên nhiều dấu chấm thì lấy đoạn cuối cùng", () => {
    expect(attachmentLabel("application/zip", "de.thi.hk1.zip")).toBe("ZIP");
  });

  it("đuôi dài bất thường bị cắt còn 4 ký tự để không vỡ thẻ", () => {
    expect(attachmentLabel("application/pdf", "x.pdfffffff").length).toBeLessThanOrEqual(4);
  });

  it("tên không có đuôi thì lùi về đuôi chuẩn của MIME", () => {
    expect(attachmentLabel("application/pdf", "de-cuong")).toBe("PDF");
  });

  it("MIME lạ và tên không đuôi thì trả nhãn chung, không trả rỗng", () => {
    expect(attachmentLabel("application/x-unknown", "file")).toBe("FILE");
  });
});

describe("attachmentTone", () => {
  it("gộp các định dạng cùng họ về một tông", () => {
    expect(attachmentTone("application/pdf")).toBe("pdf");
    expect(attachmentTone("application/msword")).toBe("doc");
    expect(
      attachmentTone("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ).toBe("doc");
    expect(attachmentTone("application/vnd.ms-excel")).toBe("sheet");
    expect(
      attachmentTone("application/vnd.openxmlformats-officedocument.presentationml.presentation"),
    ).toBe("slides");
    expect(attachmentTone("application/zip")).toBe("archive");
    expect(attachmentTone("image/png")).toBe("image");
    expect(attachmentTone("text/plain")).toBe("plain");
  });

  it("MIME không nhận ra vẫn có tông, không undefined", () => {
    expect(attachmentTone("application/x-unknown")).toBe("plain");
  });

  it("không phân biệt hoa thường", () => {
    expect(attachmentTone("APPLICATION/PDF")).toBe("pdf");
  });
});

describe("formatSize", () => {
  it("dưới 1 MB thì tính bằng KB", () => {
    expect(formatSize(2048, t)).toBe("courses.attachments.sizeKb:2");
  });

  it("từ 1 MB trở lên thì tính bằng MB, làm tròn 1 chữ số", () => {
    expect(formatSize(2.15 * 1024 * 1024, t)).toBe("courses.attachments.sizeMb:2.2");
  });

  it("tệp bé xíu vẫn hiện 1 KB chứ không phải 0", () => {
    expect(formatSize(10, t)).toBe("courses.attachments.sizeKb:1");
  });
});
