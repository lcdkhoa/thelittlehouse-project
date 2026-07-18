import { beforeEach, describe, expect, it, vi } from "vitest";
import { attachHls, isHlsUrl } from "./attach-hls";

/**
 * `attach-hls.ts` is the single HLS attachment shared by the player and the
 * teacher preview (D-194). The token-rewriting loader and the initial-level
 * pick are exercised here through a mocked hls.js so the Bunny signing rule
 * can't silently drift.
 */

const h = vi.hoisted(() => {
  const state: {
    manifestHandlers: Array<() => void>;
    instances: Array<{ config: { loader?: unknown }; levels: Array<{ height: number }> }>;
    supported: boolean;
  } = { manifestHandlers: [], instances: [], supported: true };

  class MockLoader {
    load(_c: unknown, _cfg: unknown, _cb: unknown) {}
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const HlsMock: any = vi.fn(function (this: any, config: any) {
    this.config = config;
    this.levels = [];
    this.currentLevel = -1;
    this.on = (event: string, cb: () => void) => {
      if (event === "MANIFEST_PARSED") state.manifestHandlers.push(cb);
    };
    this.loadSource = vi.fn();
    this.attachMedia = vi.fn();
    state.instances.push(this);
  });
  HlsMock.isSupported = vi.fn(() => state.supported);
  HlsMock.DefaultConfig = { loader: MockLoader };
  HlsMock.Events = { MANIFEST_PARSED: "MANIFEST_PARSED" };
  return { state, HlsMock };
});

vi.mock("hls.js", () => ({ default: h.HlsMock }));

function fakeVideo(): HTMLMediaElement {
  return { src: "" } as unknown as HTMLMediaElement;
}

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

describe("attachHls", () => {
  beforeEach(() => {
    h.state.manifestHandlers = [];
    h.state.instances = [];
    h.state.supported = true;
    vi.clearAllMocks();
  });

  it("falls back to native src when MSE is unsupported (returns null)", async () => {
    h.state.supported = false;
    const video = fakeVideo();
    const result = await attachHls(video, "https://cdn/x.m3u8?token=t");
    expect(result).toBeNull();
    expect(video.src).toBe("https://cdn/x.m3u8?token=t");
    expect(h.state.instances).toHaveLength(0);
  });

  it("constructs hls.js with no custom loader for an unsigned URL", async () => {
    const hls = await attachHls(fakeVideo(), "https://cdn/x.m3u8");
    expect(hls).not.toBeNull();
    expect(h.state.instances[0].config.loader).toBeUndefined();
  });

  it("loads the source and attaches media", async () => {
    const video = fakeVideo();
    const hls = (await attachHls(video, "https://cdn/x.m3u8")) as unknown as {
      loadSource: ReturnType<typeof vi.fn>;
      attachMedia: ReturnType<typeof vi.fn>;
    };
    expect(hls.loadSource).toHaveBeenCalledWith("https://cdn/x.m3u8");
    expect(hls.attachMedia).toHaveBeenCalledWith(video);
  });

  describe("authLoader token rewriting (signed URL)", () => {
    async function getLoaderClass(src: string) {
      await attachHls(fakeVideo(), src);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return h.state.instances[0].config.loader as any;
    }

    it("appends the token with '?' when the sub-request has no query", async () => {
      const LoaderClass = await getLoaderClass("https://cdn/master.m3u8?token=abc&e=1");
      const inst = new LoaderClass({});
      const ctx = { url: "https://cdn/1080p/video.m3u8" };
      inst.load(ctx, {}, {});
      expect(ctx.url).toBe("https://cdn/1080p/video.m3u8?token=abc&e=1");
    });

    it("appends the token with '&' when the sub-request already has a query", async () => {
      const LoaderClass = await getLoaderClass("https://cdn/master.m3u8?token=abc&e=1");
      const inst = new LoaderClass({});
      const ctx = { url: "https://cdn/seg.m4s?foo=bar" };
      inst.load(ctx, {}, {});
      expect(ctx.url).toBe("https://cdn/seg.m4s?foo=bar&token=abc&e=1");
    });

    it("does NOT double-append when the sub-request already carries a token", async () => {
      const LoaderClass = await getLoaderClass("https://cdn/master.m3u8?token=abc");
      const inst = new LoaderClass({});
      const ctx = { url: "https://cdn/seg.m4s?token=already" };
      inst.load(ctx, {}, {});
      expect(ctx.url).toBe("https://cdn/seg.m4s?token=already");
    });
  });

  describe("initial level selection on MANIFEST_PARSED", () => {
    async function attachWithLevels(
      levels: Array<{ height: number }>,
      opts?: { preferredHeight?: number },
    ) {
      const hls = await attachHls(fakeVideo(), "https://cdn/x.m3u8", opts);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (hls as any).levels = levels;
      h.state.manifestHandlers.forEach((cb) => cb());
      return hls as unknown as { currentLevel: number };
    }

    it("picks the highest rendition <= 720 by default", async () => {
      const hls = await attachWithLevels([{ height: 480 }, { height: 720 }, { height: 1080 }]);
      expect(hls.currentLevel).toBe(1);
    });

    it("respects a custom preferredHeight", async () => {
      const hls = await attachWithLevels([{ height: 480 }, { height: 720 }], {
        preferredHeight: 480,
      });
      expect(hls.currentLevel).toBe(0);
    });

    it("leaves currentLevel untouched when no rendition is <= preferred", async () => {
      const hls = await attachWithLevels([{ height: 1080 }]);
      expect(hls.currentLevel).toBe(-1);
    });

    it("returns early (no crash) when there are no levels", async () => {
      const hls = await attachWithLevels([]);
      expect(hls.currentLevel).toBe(-1);
    });
  });
});
