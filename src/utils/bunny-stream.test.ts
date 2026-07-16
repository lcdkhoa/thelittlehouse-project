import { createHash } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bunnyHlsUrl, bunnySignedHlsUrl, signTusUpload } from "./bunny-stream";

describe("bunny-stream pure helpers", () => {
  beforeEach(() => {
    vi.stubEnv("BUNNY_STREAM_LIBRARY_ID", "12345");
    vi.stubEnv("BUNNY_STREAM_API_KEY", "test-api-key");
    vi.stubEnv("BUNNY_STREAM_PULL_ZONE", "vz-test.b-cdn.net");
    vi.stubEnv("BUNNY_STREAM_TOKEN_AUTH_KEY", "");
  });

  it("builds the HLS playlist URL from the pull zone and video id", () => {
    expect(bunnyHlsUrl("abc-guid")).toBe("https://vz-test.b-cdn.net/abc-guid/playlist.m3u8");
  });

  it("strips a trailing slash / protocol from the pull zone", () => {
    vi.stubEnv("BUNNY_STREAM_PULL_ZONE", "https://vz-test.b-cdn.net/");
    expect(bunnyHlsUrl("g")).toBe("https://vz-test.b-cdn.net/g/playlist.m3u8");
  });

  it("signs a TUS upload as sha256(libraryId + apiKey + expiration + videoId)", () => {
    const now = 1_000_000;
    vi.spyOn(Date, "now").mockReturnValue(now * 1000);
    const { signature, expiration, libraryId } = signTusUpload("vid-1", 3600);
    expect(libraryId).toBe("12345");
    expect(expiration).toBe(now + 3600);
    const expected = createHash("sha256")
      .update("12345" + "test-api-key" + expiration + "vid-1")
      .digest("hex");
    expect(signature).toBe(expected);
  });
});

describe("bunnySignedHlsUrl", () => {
  beforeEach(() => {
    vi.stubEnv("BUNNY_STREAM_PULL_ZONE", "vz-test.b-cdn.net");
  });

  it("returns a plain URL when the pull zone has no token auth key", () => {
    vi.stubEnv("BUNNY_STREAM_TOKEN_AUTH_KEY", "");
    expect(bunnySignedHlsUrl("g")).toBe("https://vz-test.b-cdn.net/g/playlist.m3u8");
  });

  it("signs a DIRECTORY-scoped token: base64url(sha256(key + dir + expires + token_path=dir))", () => {
    // The exact scheme Bunny accepts — verified against the live CDN (D-193).
    // Every other documented variant (per-file, hex, unencoded token_path) 403s.
    vi.stubEnv("BUNNY_STREAM_TOKEN_AUTH_KEY", "sec-key");
    const now = 1_000_000;
    vi.spyOn(Date, "now").mockReturnValue(now * 1000);

    const url = new URL(bunnySignedHlsUrl("g", 3600));
    const expires = now + 3600;
    const dir = "/g/";
    const expected = createHash("sha256")
      .update(`sec-key${dir}${expires}token_path=${dir}`)
      .digest("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=/g, "");

    expect(url.origin + url.pathname).toBe("https://vz-test.b-cdn.net/g/playlist.m3u8");
    expect(url.searchParams.get("token")).toBe(expected);
    expect(url.searchParams.get("expires")).toBe(String(expires));
    // Directory-scoped, so the one token also covers 1080p/video.m3u8 + segments.
    expect(url.searchParams.get("token_path")).toBe(dir);
  });

  it("produces a url-safe token (no +, / or = that would break the query)", () => {
    vi.stubEnv("BUNNY_STREAM_TOKEN_AUTH_KEY", "sec-key");
    for (const id of ["a", "b-c", "d5386e4b-f014-4269-9ee0-f6222be01e22"]) {
      const token = new URL(bunnySignedHlsUrl(id)).searchParams.get("token") ?? "";
      expect(token).not.toMatch(/[+/=]/);
    }
  });
});
