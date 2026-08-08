/**
 * @vitest-environment jsdom
 *
 * `src/lib/**` mặc định chạy ở môi trường node (vitest.config.ts), nhưng module
 * này là code CHẠY TRÊN TRÌNH DUYỆT: nó cần `document.createElement("canvas")`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { IMAGE_MAX_BYTES, IMAGE_MAX_EDGE, compressImageIfNeeded } from "./image-compress";

/** File có `size` giả — jsdom không dựng nổi một tấm ảnh 5 MB thật. */
function fakeFile(name: string, type: string, size: number): File {
  const f = new File([new Uint8Array(1)], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("IMAGE_MAX_BYTES", () => {
  it("dưới trần body 4.5 MB của Vercel — body multipart còn cõng boundary + header", () => {
    expect(IMAGE_MAX_BYTES).toBe(4 * 1024 * 1024);
    expect(IMAGE_MAX_BYTES).toBeLessThan(4.5 * 1024 * 1024);
  });
});

describe("compressImageIfNeeded", () => {
  it("file đã nhỏ ⇒ trả NGUYÊN file, không đụng canvas", async () => {
    const small = fakeFile("a.png", "image/png", 10);
    const createImageBitmap = vi.fn();
    vi.stubGlobal("createImageBitmap", createImageBitmap);

    await expect(compressImageIfNeeded(small)).resolves.toBe(small);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it("không phải ảnh ⇒ trả nguyên file (nơi gọi không cần phân biệt)", async () => {
    const pdf = fakeFile("a.pdf", "application/pdf", 99 * 1024 * 1024);
    await expect(compressImageIfNeeded(pdf)).resolves.toBe(pdf);
  });

  it("ảnh quá trần ⇒ thu nhỏ về JPEG, cạnh dài không quá IMAGE_MAX_EDGE", async () => {
    const big = fakeFile("ảnh chụp.HEIC.png", "image/png", 8 * 1024 * 1024);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })),
    );
    const drawImage = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob([new Uint8Array(16)])),
    };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);

    const out = await compressImageIfNeeded(big);

    expect(out).not.toBe(big);
    expect(out.type).toBe("image/jpeg");
    // Đổi đuôi theo định dạng thật, nếu không server/Cloudinary nhận .png chứa JPEG.
    expect(out.name).toBe("ảnh chụp.HEIC.jpg");
    expect(canvas.width).toBe(IMAGE_MAX_EDGE);
    expect(canvas.height).toBe(1500);
    expect(drawImage).toHaveBeenCalled();
  });

  it("ảnh quá trần nhưng cạnh đã nhỏ ⇒ giữ nguyên kích thước, chỉ nén lại", async () => {
    const big = fakeFile("a.png", "image/png", 8 * 1024 * 1024);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 800, height: 600, close: vi.fn() })),
    );
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: vi.fn() }),
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob([new Uint8Array(16)])),
    };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);

    await compressImageIfNeeded(big);
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
  });

  it("trình duyệt không nén được ⇒ trả nguyên file, KHÔNG ném (để server nói lỗi)", async () => {
    const big = fakeFile("a.png", "image/png", 8 * 1024 * 1024);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => {
        throw new Error("decode failed");
      }),
    );
    await expect(compressImageIfNeeded(big)).resolves.toBe(big);
  });

  it("toBlob trả null ⇒ trả nguyên file", async () => {
    const big = fakeFile("a.png", "image/png", 8 * 1024 * 1024);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 100, height: 100, close: vi.fn() })),
    );
    vi.spyOn(document, "createElement").mockReturnValue({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: vi.fn() }),
      toBlob: (cb: (b: Blob | null) => void) => cb(null),
    } as unknown as HTMLElement);

    await expect(compressImageIfNeeded(big)).resolves.toBe(big);
  });

  it("không lấy được context 2d ⇒ trả nguyên file", async () => {
    const big = fakeFile("a.png", "image/png", 8 * 1024 * 1024);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 100, height: 100, close: vi.fn() })),
    );
    vi.spyOn(document, "createElement").mockReturnValue({
      width: 0,
      height: 0,
      getContext: () => null,
      toBlob: vi.fn(),
    } as unknown as HTMLElement);

    await expect(compressImageIfNeeded(big)).resolves.toBe(big);
  });
});
