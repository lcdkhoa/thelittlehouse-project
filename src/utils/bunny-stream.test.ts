import { createHash } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bunnyHlsUrl, signTusUpload } from "./bunny-stream";

describe("bunny-stream pure helpers", () => {
  beforeEach(() => {
    vi.stubEnv("BUNNY_STREAM_LIBRARY_ID", "12345");
    vi.stubEnv("BUNNY_STREAM_API_KEY", "test-api-key");
    vi.stubEnv("BUNNY_STREAM_PULL_ZONE", "vz-test.b-cdn.net");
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
