import { afterEach, describe, expect, it, vi } from "vitest";
import { probeAudioDuration } from "./probe-audio-duration";

/**
 * File này nằm ở `src/utils/`, mà `vitest.config.ts` chỉ gom thư mục đó vào project
 * `unit` (env `node`) — không có `document`, không có `URL.createObjectURL`. Nên hai
 * thứ đó được dựng bằng `stubGlobal` thay vì trông chờ jsdom. Đây cũng đúng lý do
 * hàm được tách thành module riêng: nó là mối nối duy nhất cần bộ giải mã thật.
 */
type FakeAudio = {
  preload: string;
  src: string;
  duration?: number;
  onloadedmetadata?: () => void;
  onerror?: () => void;
};

const revoke = vi.fn();

function arrange(el: FakeAudio) {
  vi.stubGlobal("document", { createElement: () => el });
  vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: revoke });
  return el;
}

afterEach(() => {
  vi.unstubAllGlobals();
  revoke.mockClear();
});

describe("probeAudioDuration", () => {
  it("trả độ dài đọc được từ metadata", async () => {
    const el = arrange({ preload: "", src: "", duration: 12.4 });
    const p = probeAudioDuration(new File([], "a.mp3"));
    el.onloadedmetadata?.();
    await expect(p).resolves.toBe(12.4);
  });

  it("thu hồi object URL sau khi đọc xong", async () => {
    const el = arrange({ preload: "", src: "", duration: 3 });
    const p = probeAudioDuration(new File([], "a.mp3"));
    el.onloadedmetadata?.();
    await p;
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });

  it("trả 0 khi không giải mã được tệp", async () => {
    const el = arrange({ preload: "", src: "" });
    const p = probeAudioDuration(new File([], "a.mp3"));
    el.onerror?.();
    await expect(p).resolves.toBe(0);
  });

  // Trình duyệt trả Infinity cho luồng không biết độ dài. Ghi Infinity xuống DB rồi
  // đem cộng vào hạn mức là làm hỏng phép kế toán, nên nó phải hoá 0 = "chưa biết".
  it("trả 0 khi độ dài không hữu hạn", async () => {
    const el = arrange({ preload: "", src: "", duration: Infinity });
    const p = probeAudioDuration(new File([], "a.mp3"));
    el.onloadedmetadata?.();
    await expect(p).resolves.toBe(0);
  });

  it("trả 0 khi độ dài là NaN", async () => {
    const el = arrange({ preload: "", src: "", duration: NaN });
    const p = probeAudioDuration(new File([], "a.mp3"));
    el.onloadedmetadata?.();
    await expect(p).resolves.toBe(0);
  });

  it("trả 0 cho độ dài bằng 0 hoặc âm", async () => {
    const el = arrange({ preload: "", src: "", duration: 0 });
    const p = probeAudioDuration(new File([], "a.mp3"));
    el.onloadedmetadata?.();
    await expect(p).resolves.toBe(0);
  });

  it("đặt preload=metadata để không tải cả tệp chỉ vì muốn biết độ dài", async () => {
    const el = arrange({ preload: "", src: "", duration: 1 });
    const p = probeAudioDuration(new File([], "a.mp3"));
    el.onloadedmetadata?.();
    await p;
    expect(el.preload).toBe("metadata");
  });
});
