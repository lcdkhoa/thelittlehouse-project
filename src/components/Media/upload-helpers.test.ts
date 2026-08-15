import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUDIO_ACCEPT,
  IMAGE_ACCEPT,
  uploadAudioFile,
  uploadImageFile,
  VIDEO_ACCEPT,
} from "./upload-helpers";

vi.mock("@/utils/probe-video-height", () => ({
  probeVideoHeight: vi.fn(),
}));

describe("upload accept constants", () => {
  it("exports expected MIME filters for each media kind", () => {
    expect(VIDEO_ACCEPT).toContain("video/mp4");
    expect(AUDIO_ACCEPT).toContain("audio/mpeg");
    expect(IMAGE_ACCEPT).toBe("image/*");
  });
});

describe("uploadImageFile", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { url: "https://cdn/img.png" } }),
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the uploaded image URL on success", async () => {
    const file = new File(["x"], "photo.png", { type: "image/png" });
    const result = await uploadImageFile(file);
    expect(result).toEqual({
      url: "https://cdn/img.png",
      bunnyVideoId: null,
      durationSec: null,
      assetId: null,
    });
    expect(fetch).toHaveBeenCalledWith(
      "/api/media/upload-image",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("throws when the server rejects the upload (e.g. quota exceeded)", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: "quota exceeded" }),
    } as Response);

    const file = new File(["x"], "photo.png", { type: "image/png" });
    await expect(uploadImageFile(file)).rejects.toThrow("quota exceeded");
  });
});

describe("uploadAudioFile", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/media/audio-upload-url") {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                uploadUrl: "https://r2.example/put",
                publicUrl: "https://cdn/audio.mp3",
                assetId: "asset-1",
              },
            }),
          } as Response;
        }
        if (url === "https://r2.example/put" && init?.method === "PUT") {
          return { ok: true } as Response;
        }
        throw new Error(`unexpected fetch: ${url}`);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("presigns, PUTs bytes, and returns the public URL + asset id", async () => {
    const file = new File(["audio"], "clip.mp3", { type: "audio/mpeg" });
    const result = await uploadAudioFile(file, "c1");
    expect(result).toEqual({
      url: "https://cdn/audio.mp3",
      bunnyVideoId: null,
      durationSec: null,
      assetId: "asset-1",
    });
    expect(fetch).toHaveBeenCalledWith(
      "/api/media/audio-upload-url",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          fileName: "clip.mp3",
          contentType: "audio/mpeg",
          size: file.size,
          courseId: "c1",
        }),
      }),
    );
  });
});
