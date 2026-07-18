import { describe, expect, it } from "vitest";
import { isHlsUrl } from "./attach-hls";

describe("isHlsUrl", () => {
  it("matches an .m3u8 playlist URL", () => {
    expect(isHlsUrl("https://cdn.example.com/v/playlist.m3u8")).toBe(true);
  });

  it("matches an .m3u8 URL that carries a query string (Bunny token)", () => {
    expect(isHlsUrl("https://cdn.example.com/v/playlist.m3u8?token=abc&expires=1")).toBe(true);
  });

  it("is case-insensitive on the extension", () => {
    expect(isHlsUrl("https://cdn.example.com/v/PLAYLIST.M3U8")).toBe(true);
  });

  it("does not match a plain mp4 or a segment URL", () => {
    expect(isHlsUrl("https://cdn.example.com/v/video.mp4")).toBe(false);
    expect(isHlsUrl("https://cdn.example.com/v/segment.m4s")).toBe(false);
    expect(isHlsUrl("https://cdn.example.com/v/video.m3u8.mp4")).toBe(false);
  });

  it("does not match when m3u8 appears only in the middle of the path", () => {
    expect(isHlsUrl("https://cdn.example.com/m3u8/video")).toBe(false);
  });
});
