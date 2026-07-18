import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { probeVideoHeight } from "./probe-video-height";

/**
 * Runs in the node-env `unit` project, and jsdom fires neither `loadedmetadata`
 * nor `error` anyway — so we stub `document`/`URL` and drive the detached
 * <video>'s callbacks by hand.
 */
function stubVideoElement() {
  const el = {
    preload: "",
    src: "",
    videoHeight: 0,
    onloadedmetadata: null as null | (() => void),
    onerror: null as null | (() => void),
  };
  vi.stubGlobal("document", { createElement: vi.fn(() => el) });
  return el;
}

beforeEach(() => {
  vi.stubGlobal("URL", {
    createObjectURL: vi.fn(() => "blob:vid"),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("probeVideoHeight", () => {
  const file = new File(["x"], "clip.mp4", { type: "video/mp4" });

  it("resolves the decoded videoHeight once metadata loads", async () => {
    const el = stubVideoElement();
    const p = probeVideoHeight(file);
    el.videoHeight = 2160;
    el.onloadedmetadata?.();
    await expect(p).resolves.toBe(2160);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:vid");
  });

  it("resolves 0 when the height is unknown", async () => {
    const el = stubVideoElement();
    const p = probeVideoHeight(file);
    el.videoHeight = 0;
    el.onloadedmetadata?.();
    await expect(p).resolves.toBe(0);
  });

  it("resolves 0 when the file cannot be decoded", async () => {
    const el = stubVideoElement();
    const p = probeVideoHeight(file);
    el.onerror?.();
    await expect(p).resolves.toBe(0);
  });
});
