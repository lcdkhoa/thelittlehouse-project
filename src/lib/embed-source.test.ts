import { describe, expect, it } from "vitest";
import { embedHosts, resolveEmbedSource } from "./embed-source";

describe("resolveEmbedSource", () => {
  it("nhận URL PhET thật và giữ nguyên URL", () => {
    const url =
      "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";
    const r = resolveEmbedSource(url);
    expect(r?.source.id).toBe("phet");
    expect(r?.embedUrl).toBe(url);
  });

  it("chuẩn hoá URL project Scratch sang đường nhúng", () => {
    const r = resolveEmbedSource("https://scratch.mit.edu/projects/10128407");
    expect(r?.embedUrl).toBe("https://scratch.mit.edu/projects/10128407/embed");
  });

  it("giữ nguyên URL Scratch đã ở dạng /embed", () => {
    const r = resolveEmbedSource("https://scratch.mit.edu/projects/10128407/embed");
    expect(r?.embedUrl).toBe("https://scratch.mit.edu/projects/10128407/embed");
  });

  it("từ chối URL Scratch không phải trang project", () => {
    expect(resolveEmbedSource("https://scratch.mit.edu/search/projects?q=x")).toBeNull();
  });

  it("thêm ?embed cho Desmos", () => {
    const r = resolveEmbedSource("https://www.desmos.com/calculator/abc123");
    expect(r?.embedUrl).toBe("https://www.desmos.com/calculator/abc123?embed=");
  });

  it("từ chối http (mixed content)", () => {
    expect(resolveEmbedSource("http://phet.colorado.edu/sims/x.html")).toBeNull();
  });

  it("từ chối javascript: và data:", () => {
    expect(resolveEmbedSource("javascript:alert(1)")).toBeNull();
    expect(resolveEmbedSource("data:text/html,<h1>x</h1>")).toBeNull();
  });

  it("từ chối domain ngoài allowlist", () => {
    expect(resolveEmbedSource("https://evil.example.com/x")).toBeNull();
  });

  it("từ chối domain lừa hậu tố (phet.colorado.edu.evil.com)", () => {
    expect(resolveEmbedSource("https://phet.colorado.edu.evil.com/x")).toBeNull();
  });

  it("từ chối URL mang credentials (user:pass@host)", () => {
    expect(resolveEmbedSource("https://user:pass@phet.colorado.edu/sims/x.html")).toBeNull();
    expect(resolveEmbedSource("https://user@phet.colorado.edu/sims/x.html")).toBeNull();
  });

  it("chấp nhận subdomain hợp lệ", () => {
    expect(resolveEmbedSource("https://www.geogebra.org/classic")?.source.id).toBe("geogebra");
  });

  it("từ chối nguồn chưa xác minh (verified: false)", () => {
    expect(resolveEmbedSource("https://azota.vn/de-thi/abc")).toBeNull();
    expect(resolveEmbedSource("https://docs.google.com/presentation/d/e/x/embed")).toBeNull();
  });

  it("chuỗi rác không làm nổ hàm", () => {
    expect(resolveEmbedSource("")).toBeNull();
    expect(resolveEmbedSource("khong-phai-url")).toBeNull();
  });
});

describe("embedHosts", () => {
  it("chỉ trả host của nguồn đã xác minh", () => {
    const hosts = embedHosts();
    expect(hosts).toContain("phet.colorado.edu");
    expect(hosts).not.toContain("azota.vn");
    expect(hosts).not.toContain("docs.google.com");
  });
});
