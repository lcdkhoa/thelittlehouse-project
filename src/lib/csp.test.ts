import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, buildScriptPolicy } from "./csp";

const NONCE = "AAAAAAAAAAAAAAAAAAAAAA==";

describe("buildScriptPolicy (D-457 H4, Report-Only)", () => {
  it("returns exactly the production shape", () => {
    expect(buildScriptPolicy(NONCE, { dev: false })).toBe(
      "script-src 'nonce-AAAAAAAAAAAAAAAAAAAAAA==' 'strict-dynamic' https: 'unsafe-inline'; object-src 'none'; base-uri 'self'; report-uri /api/csp-report",
    );
  });

  it("adds 'unsafe-eval' inside script-src only when dev", () => {
    const dev = buildScriptPolicy(NONCE, { dev: true });
    expect(dev).toBe(
      "script-src 'nonce-AAAAAAAAAAAAAAAAAAAAAA==' 'strict-dynamic' https: 'unsafe-inline' 'unsafe-eval'; object-src 'none'; base-uri 'self'; report-uri /api/csp-report",
    );
    const directives = dev.split(";").map((d) => d.trim());
    expect(directives.filter((d) => d.includes("'unsafe-eval'"))).toEqual([
      "script-src 'nonce-AAAAAAAAAAAAAAAAAAAAAA==' 'strict-dynamic' https: 'unsafe-inline' 'unsafe-eval'",
    ]);
  });

  it.each(["a'b", "", "short", "AAAAAAAAAAAAAAAAAAAA AA", "AAAAAAAAAAAAAAAAAAAAAA==; evil"])(
    "throws on a nonce that is not base64 of 16+ chars: %j",
    (bad) => {
      expect(() => buildScriptPolicy(bad, { dev: false })).toThrow();
    },
  );

  it("never emits an unsafe-eval in production", () => {
    expect(buildScriptPolicy(NONCE, { dev: false })).not.toContain("unsafe-eval");
  });
});

describe("buildContentSecurityPolicy", () => {
  const csp = buildContentSecurityPolicy();

  // Snapshot trước khi H4 đụng file này: enforced CSP không được đổi (D-457 H4).
  it("is byte-identical to the wave-1 enforced policy", () => {
    expect(csp).toBe(
      "frame-src 'self' blob: https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com https://phet.colorado.edu https://geogebra.org https://desmos.com https://scratch.mit.edu https://padlet.com https://*.phet.colorado.edu https://*.geogebra.org https://*.desmos.com https://*.scratch.mit.edu https://*.padlet.com; frame-ancestors 'self'",
    );
  });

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

  /**
   * Bug production 2026-08-04: bài học loại VIDEO hiện "This content is blocked".
   * VideoLessonPlayer.tsx:724-729 KHÔNG dùng VideoEmbed mà dùng **YouTube IFrame
   * API** (`https://www.youtube.com/iframe_api` → `new YT.Player`), và API đó
   * dựng iframe ở `https://www.youtube.com` — KHÔNG phải nocookie. Bản CSP đầu
   * chỉ cho nocookie nên chặn đúng đường xem video của học sinh.
   */
  it("cho phép www.youtube.com — YouTube IFrame API của VideoLessonPlayer", () => {
    expect(csp).toContain("https://www.youtube.com");
  });

  /**
   * Cùng đợt bug: CertificateSettings.tsx:166-169 xem trước chứng chỉ bằng
   * `URL.createObjectURL(blob)` ⇒ iframe scheme `blob:`, mà frame-src không cho
   * blob: nếu không khai tường minh.
   */
  it("cho phép blob: — xem trước chứng chỉ ở /teach", () => {
    expect(csp).toContain("blob:");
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
