import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_BEAT_MS, useLessonActivity } from "./useLessonActivity";

let fetchMock: ReturnType<typeof vi.fn>;
let visibilityState: DocumentVisibilityState = "visible";

function calls(kind?: "open" | "beat") {
  return fetchMock.mock.calls
    .map((call) => {
      const [url, init] = call as [string, RequestInit];
      return {
        url,
        init,
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
      };
    })
    .filter((call) => !kind || call.body.kind === kind);
}

function setVisibility(state: DocumentVisibilityState, dispatch = true) {
  visibilityState = state;
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibilityState,
  });
  if (dispatch) document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  fetchMock = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
  visibilityState = "visible";
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibilityState,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (document as unknown as Record<string, unknown>).visibilityState;
});

function render(lessonId: string | null = "l1", enabled = true) {
  return renderHook(() => useLessonActivity({ lessonId, enabled }));
}

describe("useLessonActivity", () => {
  it("gửi open khi mount", () => {
    render();
    const first = calls()[0];
    expect(first?.url).toBe("/api/lessons/l1/activity");
    expect(first?.body.kind).toBe("open");
  });

  it("gửi open cho bài mới khi lessonId đổi", () => {
    const { rerender } = renderHook(
      ({ lessonId }: { lessonId: string }) => useLessonActivity({ lessonId, enabled: true }),
      { initialProps: { lessonId: "l1" } },
    );
    expect(calls("open").map((call) => call.url)).toEqual(["/api/lessons/l1/activity"]);

    rerender({ lessonId: "l2" });

    expect(calls("open").map((call) => call.url)).toEqual([
      "/api/lessons/l1/activity",
      "/api/lessons/l2/activity",
    ]);
    expect(calls("open").map((call) => call.body.kind)).toEqual(["open", "open"]);
  });

  it("gửi beat mỗi 30s khi visible", () => {
    render();
    act(() => vi.advanceTimersByTime(ACTIVITY_BEAT_MS * 2));

    const beats = calls("beat");
    expect(beats).toHaveLength(2);
    expect(beats.every((call) => call.url === "/api/lessons/l1/activity")).toBe(true);
    expect(beats.map((call) => call.body.kind)).toEqual(["beat", "beat"]);
  });

  it("không gửi beat khi hidden; hiện lại thì gửi beat ngay", () => {
    setVisibility("hidden", false);
    render();
    act(() => vi.advanceTimersByTime(ACTIVITY_BEAT_MS * 2));
    expect(calls("beat")).toHaveLength(0);

    act(() => setVisibility("visible"));
    expect(calls("beat")).toHaveLength(1);
    expect(calls("beat")[0]?.body.kind).toBe("beat");

    act(() => vi.advanceTimersByTime(ACTIVITY_BEAT_MS));
    expect(calls("beat")).toHaveLength(2);
  });

  it("ngừng beat khi tab chuyển sang hidden trong lúc đang chạy", () => {
    render();
    expect(calls()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(ACTIVITY_BEAT_MS));
    expect(calls("beat")).toHaveLength(1);

    const beforeHidden = fetchMock.mock.calls.length;
    act(() => setVisibility("hidden"));
    expect(fetchMock.mock.calls).toHaveLength(beforeHidden);

    act(() => vi.advanceTimersByTime(ACTIVITY_BEAT_MS * 4));
    expect(fetchMock.mock.calls).toHaveLength(beforeHidden);
    expect(calls("beat")).toHaveLength(1);
  });

  it("enabled=false không gửi gì", () => {
    render("l1", false);
    act(() => {
      vi.advanceTimersByTime(ACTIVITY_BEAT_MS * 2);
      setVisibility("visible");
      setVisibility("hidden");
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lessonId=null không gửi gì", () => {
    render(null, true);
    act(() => {
      vi.advanceTimersByTime(ACTIVITY_BEAT_MS * 2);
      setVisibility("visible");
      setVisibility("hidden");
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetch reject không ném lỗi ra ngoài", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockImplementation(() => Promise.reject(new Error("boom")));
    render();

    expect(() => act(() => vi.advanceTimersByTime(ACTIVITY_BEAT_MS))).not.toThrow();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("unmount dọn interval + listener", () => {
    const { unmount } = render();
    expect(calls()).toHaveLength(1);
    unmount();
    fetchMock.mockClear();

    act(() => {
      vi.advanceTimersByTime(ACTIVITY_BEAT_MS * 2);
      setVisibility("visible");
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
