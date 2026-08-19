import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUDIO_ACCEPT,
  IMAGE_ACCEPT,
  uploadAudioFile,
  uploadImageFile,
  VIDEO_ACCEPT,
} from "./upload-helpers";
import { probeAudioDuration } from "@/utils/probe-audio-duration";

vi.mock("@/utils/probe-video-height", () => ({
  probeVideoHeight: vi.fn(),
}));
// Cùng lý do với `probeVideoHeight`: jsdom KHÔNG bắn `loadedmetadata` lẫn `error` cho
// `<audio>`, nên không chặn mối nối này thì mọi test của luồng upload audio treo tới
// khi hết timeout. Đây chính là điều chú thích trong `probe-audio-duration.ts` báo trước.
vi.mock("@/utils/probe-audio-duration", () => ({
  probeAudioDuration: vi.fn(async () => 42),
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
        // Bước hoàn tất (D-394): audio không có ai báo lại như video, nên client tự
        // đóng dấu READY sau khi PUT xong.
        if (url === "/api/media/assets/asset-1/complete") {
          return { ok: true, json: async () => ({ success: true }) } as Response;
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
      // D-394: độ dài nay đo ở trình duyệt TRƯỚC khi upload và đi cùng row ngay từ
      // lúc tạo. Trước đây luôn null, và đó là gốc của việc 3/3 tệp thật thiếu
      // `durationSec`. 42 là giá trị của `probeAudioDuration` bị chặn ở đầu file.
      durationSec: 42,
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
          durationSec: 42,
        }),
      }),
    );
  });

  it("đóng dấu READY sau khi PUT xong", async () => {
    const file = new File(["audio"], "clip.mp3", { type: "audio/mpeg" });
    await uploadAudioFile(file, "c1");
    expect(fetch).toHaveBeenCalledWith("/api/media/assets/asset-1/complete", { method: "POST" });
  });

  it("gửi durationSec: null khi không đo được độ dài", async () => {
    vi.mocked(probeAudioDuration).mockResolvedValueOnce(0);
    const file = new File(["audio"], "clip.mp3", { type: "audio/mpeg" });
    const result = await uploadAudioFile(file, "c1");
    expect(result.durationSec).toBeNull();
    expect(fetch).toHaveBeenCalledWith(
      "/api/media/audio-upload-url",
      expect.objectContaining({ body: expect.stringContaining('"durationSec":null') }),
    );
  });

  // Bits đã lên R2 rồi. Bắt giáo viên upload lại chỉ vì cú ping hoàn tất trượt là tệ
  // hơn hẳn việc để cron/backfill dọn sau.
  it("cú ping hoàn tất thất bại KHÔNG làm hỏng cả lần upload", async () => {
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
        throw new Error("mat mang");
      }),
    );

    const file = new File(["audio"], "clip.mp3", { type: "audio/mpeg" });
    await expect(uploadAudioFile(file, "c1")).resolves.toMatchObject({
      url: "https://cdn/audio.mp3",
      assetId: "asset-1",
    });
  });
});
