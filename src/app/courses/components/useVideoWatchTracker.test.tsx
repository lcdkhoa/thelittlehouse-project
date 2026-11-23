import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVideoWatchTracker, WATCH_BEAT_MS } from "./useVideoWatchTracker";

let fetchMock: ReturnType<typeof vi.fn>;

function calls(event?: string) {
  return fetchMock.mock.calls
    .map((call) => {
      const init = call[1] as RequestInit;
      return {
        init,
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
      };
    })
    .filter((call) => !event || call.body.event === event);
}

function last(event: string) {
  const arr = calls(event);
  return arr[arr.length - 1];
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: { maxWatchedSec: 0, durationSec: 600 } }),
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function render(enabled = true) {
  return renderHook(() => useVideoWatchTracker({ lessonId: "l1", enabled }));
}

describe("useVideoWatchTracker", () => {
  it("enabled=false ⇒ không bao giờ gọi fetch", () => {
    const { result } = render(false);
    act(() => {
      result.current.onPlay();
      result.current.onTick(0.4, 600);
      result.current.onEnded();
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("pagehide khi mốc = 0 ⇒ không gửi", () => {
    render();
    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tua từ 10 lên 300 không nâng mốc; phát liên tục thì nâng", () => {
    const { result } = render();
    act(() => {
      result.current.onTick(0, 600);
      for (let i = 1; i <= 25; i++) result.current.onTick(i * 0.4, 600);
    });
    act(() => {
      vi.advanceTimersByTime(WATCH_BEAT_MS);
      result.current.onTick(10.4, 600);
    });
    const firstBeat = last("beat");
    expect(Number(firstBeat?.body.position)).toBeCloseTo(10.4);
    act(() => {
      vi.advanceTimersByTime(WATCH_BEAT_MS);
      result.current.onTick(300, 600);
    });
    const secondBeat = last("beat");
    expect(Number(secondBeat?.body.position)).toBeCloseTo(10.4);
  });

  it("đang phát 15 giây ⇒ đúng 1 beat; dừng tại mốc mới ⇒ thêm đúng 1 beat; đứng yên ⇒ không gửi thêm", () => {
    const { result } = render();
    act(() => result.current.onTick(0, 600));
    act(() => {
      vi.advanceTimersByTime(WATCH_BEAT_MS);
      result.current.onTick(0.4, 600);
    });
    expect(calls("beat")).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(1000);
      result.current.onTick(0.8, 600);
      result.current.onTick(0.8, 600);
    });
    expect(calls("beat")).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(1000);
      result.current.onTick(0.8, 600);
    });
    expect(calls("beat")).toHaveLength(2);
  });

  it("mạng khựng nhiều lần mà mốc không tăng ⇒ không gửi beat thừa", () => {
    const { result } = render();
    act(() => {
      for (let i = 0; i <= 10; i++) result.current.onTick(i * 0.4, 600);
    });
    expect(calls("beat")).toHaveLength(0);
    act(() => result.current.onTick(4, 600));
    expect(calls("beat")).toHaveLength(1);
    act(() => {
      for (const t of [50, 50, 60, 60, 70, 70]) result.current.onTick(t, 600);
    });
    expect(calls("beat")).toHaveLength(1);
    act(() => {
      result.current.onTick(4.5, 600);
      result.current.onTick(5, 600);
      result.current.onTick(5, 600);
    });
    expect(calls("beat")).toHaveLength(2);
    expect(Number(last("beat").body.position)).toBeCloseTo(5);
  });

  it("phản hồi play mồi mốc từ server", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { maxWatchedSec: 120, durationSec: 600 } }),
    });
    const { result } = render();
    await act(async () => {
      result.current.onPlay();
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(WATCH_BEAT_MS);
      result.current.onTick(0.4, 600);
    });
    const beat = last("beat");
    expect(Number(beat?.body.position)).toBeGreaterThanOrEqual(120);
  });

  it("ended rồi play ⇒ fromEnded true; play sau đó ⇒ không có fromEnded", () => {
    const { result } = render();
    act(() => {
      result.current.onPlay();
      result.current.onEnded();
      result.current.onPlay();
    });
    act(() => {
      vi.advanceTimersByTime(3000);
      result.current.onPlay();
    });
    const plays = calls("play");
    expect(plays).toHaveLength(3);
    expect(plays[0].body.fromEnded).toBeUndefined();
    expect(plays[1].body.fromEnded).toBe(true);
    expect(plays[2].body.fromEnded).toBeUndefined();
  });

  it("play lặp lại trong 3 giây chỉ gửi một lần; play fromEnded luôn được gửi", () => {
    const { result } = render();
    act(() => result.current.onPlay());
    expect(calls("play")).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(2999);
      result.current.onPlay();
    });
    expect(calls("play")).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(1);
      result.current.onPlay();
    });
    expect(calls("play")).toHaveLength(2);
    act(() => {
      result.current.onEnded();
      result.current.onPlay();
    });
    expect(calls("play")).toHaveLength(3);
    expect(last("play").body.fromEnded).toBe(true);
  });

  it("pagehide ⇒ fetch có keepalive true", () => {
    const { result } = render();
    act(() => {
      result.current.onTick(0.4, 600);
      window.dispatchEvent(new Event("pagehide"));
    });
    const beat = calls("beat")[0];
    expect(beat.init.keepalive).toBe(true);
  });

  it("ended khi mốc cách cuối ≤ 2s ⇒ gửi position = duration", () => {
    const { result } = render();
    act(() => {
      result.current.onTick(0, 4);
      result.current.onTick(1.6, 4);
      result.current.onTick(2, 4);
      result.current.onTick(2.4, 4);
    });
    act(() => result.current.onEnded());

    const ended = last("ended");
    expect(Number(ended?.body.position)).toBe(4);
    expect(Number(ended?.body.duration)).toBe(4);
  });

  it("ended khi mốc còn xa cuối (tua tới) ⇒ không nhảy mốc", () => {
    const { result } = render();
    act(() => {
      result.current.onTick(0, 100);
      result.current.onTick(0.4, 100);
      result.current.onTick(50, 100);
    });
    act(() => result.current.onEnded());

    const ended = last("ended");
    expect(Number(ended?.body.position)).toBeCloseTo(0.4);
  });

  it("ẩn tab hai lần liên tiếp không có tiến độ mới ⇒ chỉ gửi một lần", () => {
    const { result } = render();
    act(() => result.current.onTick(0.4, 600));

    const hideTab = () => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    };

    act(hideTab);
    expect(calls("beat")).toHaveLength(1);
    act(hideTab);
    expect(calls("beat")).toHaveLength(1);

    delete (document as unknown as Record<string, unknown>).visibilityState;
  });

  it("fetch reject hoặc 429 ⇒ không throw, không console.error", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("boom"));
    const { result } = render();
    expect(() => {
      act(() => {
        result.current.onPlay();
        result.current.onTick(0.4, 600);
        result.current.onEnded();
        window.dispatchEvent(new Event("pagehide"));
      });
    }).not.toThrow();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("các hàm trả về giữ nguyên tham chiếu qua rerender", () => {
    const { result, rerender } = renderHook(
      ({ enabled }) => useVideoWatchTracker({ lessonId: "l1", enabled }),
      { initialProps: { enabled: true } },
    );
    const first = result.current;
    rerender({ enabled: false });
    expect(result.current).toBe(first);
    expect(result.current.onTick).toBe(first.onTick);
    expect(result.current.onPlay).toBe(first.onPlay);
    expect(result.current.onEnded).toBe(first.onEnded);
  });

  it("sessionId giống nhau trong một mount, khác giữa hai mount", () => {
    const first = render();
    act(() => first.result.current.onPlay());
    const firstId = calls("play")[0].body.sessionId;
    expect(String(firstId).length).toBeGreaterThanOrEqual(8);
    first.unmount();
    fetchMock.mockClear();
    const second = render();
    act(() => second.result.current.onPlay());
    const secondId = calls("play")[0].body.sessionId;
    expect(secondId).not.toBe(firstId);
  });
});
