import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./csp";

describe("buildContentSecurityPolicy", () => {
  const csp = buildContentSecurityPolicy();

  it("cho phép host nhúng đã xác minh", () => {
    expect(csp).toContain("frame-src");
    expect(csp).toContain("https://phet.colorado.edu");
    expect(csp).toContain("https://scratch.mit.edu");
  });

  it("KHÔNG cho phép nguồn chưa xác minh", () => {
    expect(csp).not.toContain("azota.vn");
    expect(csp).not.toContain("docs.google.com");
  });

  it("chặn người khác nhúng ngược app", () => {
    expect(csp).toContain("frame-ancestors 'self'");
  });

  it("KHÔNG khai script-src/style-src/default-src (sẽ vỡ Emotion + Next inline)", () => {
    expect(csp).not.toContain("script-src");
    expect(csp).not.toContain("style-src");
    expect(csp).not.toContain("default-src");
  });

  /**
   * HỒI QUY THẬT, không phải test hình thức: VideoEmbed.tsx:26,31 nhúng
   * YouTube/Vimeo bằng iframe từ trước. Thiếu chúng trong frame-src thì CSP mới
   * sẽ GIẾT khối video đang chạy production.
   */
  it("giữ được YouTube/Vimeo — khối video sẵn có cũng là iframe", () => {
    expect(csp).toContain("https://www.youtube-nocookie.com");
    expect(csp).toContain("https://player.vimeo.com");
  });

  it("cho phép chính mình (blob/self) để không chặn iframe nội bộ", () => {
    expect(csp).toContain("frame-src 'self'");
  });

  it("là một chuỗi chỉ thị phân tách bằng dấu ;", () => {
    const directives = csp.split(";").map((d) => d.trim());
    expect(directives.length).toBe(2);
    expect(directives.every((d) => d.length > 0)).toBe(true);
  });
});
