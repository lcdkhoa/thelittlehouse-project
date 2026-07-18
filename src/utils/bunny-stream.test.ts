import { createHash } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bunnyHlsUrl,
  bunnySignedHlsUrl,
  bunnySignedThumbUrl,
  createBunnyVideo,
  deleteBunnyVideo,
  getBunnyVideoStatus,
  listBunnyVideos,
  signTusUpload,
} from "./bunny-stream";

/** A minimal Response stand-in for the fetch mock. */
function fakeRes(body: unknown, init?: { ok?: boolean; status?: number }) {
  return {
    ok: init?.ok ?? true,
    status: init?.status ?? 200,
    json: async () => body,
  } as unknown as Response;
}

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

describe("bunnySignedThumbUrl", () => {
  beforeEach(() => vi.stubEnv("BUNNY_STREAM_PULL_ZONE", "vz-test.b-cdn.net"));

  it("returns a plain thumbnail URL when token auth is off", () => {
    vi.stubEnv("BUNNY_STREAM_TOKEN_AUTH_KEY", "");
    expect(bunnySignedThumbUrl("g")).toBe("https://vz-test.b-cdn.net/g/thumbnail.jpg");
  });

  it("appends the same directory token when token auth is on", () => {
    vi.stubEnv("BUNNY_STREAM_TOKEN_AUTH_KEY", "sec-key");
    const url = new URL(bunnySignedThumbUrl("g"));
    expect(url.origin + url.pathname).toBe("https://vz-test.b-cdn.net/g/thumbnail.jpg");
    expect(url.searchParams.get("token")).toBeTruthy();
    expect(url.searchParams.get("token_path")).toBe("/g/");
  });
});

describe("requireEnv (via a helper that reads it)", () => {
  it("throws a helpful error when a required var is missing", () => {
    vi.stubEnv("BUNNY_STREAM_LIBRARY_ID", "");
    expect(() => signTusUpload("v")).toThrow(/Missing required environment variable/);
  });
});

describe("bunny-stream API calls (mocked fetch)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("BUNNY_STREAM_LIBRARY_ID", "12345");
    vi.stubEnv("BUNNY_STREAM_API_KEY", "test-api-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("createBunnyVideo returns the guid on success", async () => {
    fetchMock.mockResolvedValue(fakeRes({ guid: "new-guid" }));
    await expect(createBunnyVideo("Title")).resolves.toEqual({
      videoId: "new-guid",
      libraryId: "12345",
    });
  });

  it("createBunnyVideo throws when the API is not ok", async () => {
    fetchMock.mockResolvedValue(fakeRes({}, { ok: false, status: 500 }));
    await expect(createBunnyVideo("Title")).rejects.toThrow(/Bunny create video failed: 500/);
  });

  it("createBunnyVideo throws when no guid comes back", async () => {
    fetchMock.mockResolvedValue(fakeRes({}));
    await expect(createBunnyVideo("Title")).rejects.toThrow(/no guid/);
  });

  it("getBunnyVideoStatus passes through numeric status + length", async () => {
    fetchMock.mockResolvedValue(fakeRes({ status: 4, length: 120 }));
    await expect(getBunnyVideoStatus("v")).resolves.toEqual({ status: 4, length: 120 });
  });

  it("getBunnyVideoStatus falls back to -1/0 for non-numeric fields", async () => {
    fetchMock.mockResolvedValue(fakeRes({}));
    await expect(getBunnyVideoStatus("v")).resolves.toEqual({ status: -1, length: 0 });
  });

  it("getBunnyVideoStatus throws when the API is not ok", async () => {
    fetchMock.mockResolvedValue(fakeRes({}, { ok: false, status: 404 }));
    await expect(getBunnyVideoStatus("v")).rejects.toThrow(/Bunny status failed: 404/);
  });

  it("listBunnyVideos pages until a short page, skipping items with no guid", async () => {
    const fullPage = Array.from({ length: 100 }, (_, i) => ({
      guid: `g${i}`,
      title: `T${i}`,
      storageSize: 10,
      length: 5,
    }));
    fetchMock
      .mockResolvedValueOnce(fakeRes({ items: fullPage }))
      // second page is short → loop breaks; one item has no guid (skipped);
      // one has non-numeric size/length → coerced to 0.
      .mockResolvedValueOnce(
        fakeRes({ items: [{ guid: "last", title: "L" }, { title: "no-guid" }] }),
      );

    const out = await listBunnyVideos();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(out).toHaveLength(101);
    const last = out.find((v) => v.guid === "last")!;
    expect(last).toEqual({ guid: "last", title: "L", storageSize: 0, length: 0 });
    expect(out.some((v) => v.title === "no-guid")).toBe(false);
  });

  it("listBunnyVideos defaults a missing title to the guid and throws on a bad page", async () => {
    fetchMock.mockResolvedValueOnce(fakeRes({ items: [{ guid: "solo" }] }));
    const out = await listBunnyVideos();
    expect(out).toEqual([{ guid: "solo", title: "solo", storageSize: 0, length: 0 }]);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(fakeRes({}, { ok: false, status: 502 }));
    await expect(listBunnyVideos()).rejects.toThrow(/Bunny list videos failed: 502/);
  });

  it("deleteBunnyVideo is idempotent: a 404 is not an error, other failures throw", async () => {
    fetchMock.mockResolvedValue(fakeRes({}, { ok: false, status: 404 }));
    await expect(deleteBunnyVideo("v")).resolves.toBeUndefined();

    fetchMock.mockResolvedValue(fakeRes({}, { ok: true }));
    await expect(deleteBunnyVideo("v")).resolves.toBeUndefined();

    fetchMock.mockResolvedValue(fakeRes({}, { ok: false, status: 500 }));
    await expect(deleteBunnyVideo("v")).rejects.toThrow(/Bunny delete failed: 500/);
  });
});
