import { act, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { renderWithProviders } from "../../../../test/render";
import VideoLessonPlayer from "./VideoLessonPlayer";
import { useVideoWatchTracker } from "./useVideoWatchTracker";
import { useAuth } from "@/contexts/AuthContext";

vi.mock("./useVideoWatchTracker", () => ({ useVideoWatchTracker: vi.fn() }));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("hls.js", () => {
  class Hls {
    static isSupported() {
      return true;
    }
    static Events = { MANIFEST_PARSED: "hlsManifestParsed" };
    static DefaultConfig = { loader: class {} };
    levels: { height: number }[] = [];
    currentLevel = -1;
    on() {}
    loadSource() {}
    attachMedia() {}
    destroy() {}
  }
  return { default: Hls };
});

vi.mock("@/contexts/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/contexts/AuthContext")>();
  return { ...actual, useAuth: vi.fn() };
});

const LESSON_ID = "l1";

type Tracker = {
  onTick: ReturnType<typeof vi.fn>;
  onPlay: ReturnType<typeof vi.fn>;
  onEnded: ReturnType<typeof vi.fn>;
};

let tracker: Tracker;

function mockFetch(options: { required?: boolean; questions?: Record<string, unknown>[] } = {}) {
  const fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.includes("/quiz/check")) {
      return { ok: true, json: async () => ({ success: true, data: { correct: true } }) };
    }
    if (u.includes("/quiz")) {
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            passingScore: 70,
            required: options.required ?? true,
            questions: options.questions ?? [],
            userProgress: null,
          },
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({ success: true, data: { maxWatchedSec: 0, durationSec: 600 } }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderPlayer(overrides: Record<string, unknown> = {}) {
  return renderWithProviders(
    <VideoLessonPlayer
      lessonId={LESSON_ID}
      url="https://cdn.example.com/lesson.mp4"
      title="Bài học"
      watchThresholdPct={90}
      watchEnforced={false}
      completed={false}
      isAuthenticated
      preview={false}
      onWatchedEnough={vi.fn()}
      {...(overrides as Partial<ComponentProps<typeof VideoLessonPlayer>>)}
    />,
  );
}

function latestHookArg() {
  const calls = vi.mocked(useVideoWatchTracker).mock.calls;
  return calls[calls.length - 1]?.[0] as { lessonId: string; enabled: boolean } | undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "u1", role: "student" },
  } as unknown as ReturnType<typeof useAuth>);
  localStorage.clear();
  tracker = {
    onTick: vi.fn(),
    onPlay: vi.fn(),
    onEnded: vi.fn(),
  };
  vi.mocked(useVideoWatchTracker).mockReturnValue(
    tracker as unknown as ReturnType<typeof useVideoWatchTracker>,
  );
});

afterEach(() => {
  vi.useRealTimers();
  delete (window as unknown as { YT?: unknown }).YT;
  delete (window as unknown as { onYouTubeIframeAPIReady?: unknown }).onYouTubeIframeAPIReady;
  delete (window as unknown as { Vimeo?: unknown }).Vimeo;
  document.getElementById("yt-iframe-api")?.remove();
  document.getElementById("vimeo-sdk")?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("VideoLessonPlayer — tracker wiring", () => {
  it("direct video: sự kiện play ⇒ onPlay; ended ⇒ onEnded", () => {
    mockFetch({ questions: [] });
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    fireEvent.play(video);
    expect(tracker.onPlay).toHaveBeenCalledTimes(1);
    fireEvent.ended(video);
    expect(tracker.onEnded).toHaveBeenCalledTimes(1);
  });

  it("poll 400 ms ⇒ onTick(currentTime, duration)", () => {
    vi.useFakeTimers();
    mockFetch({ questions: [] });
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentTime", { value: 12, configurable: true });
    Object.defineProperty(video, "duration", { value: 300, configurable: true });
    act(() => vi.advanceTimersByTime(400));
    expect(tracker.onTick).toHaveBeenCalledWith(12, 300);
  });

  it("YouTube: onStateChange PLAYING (1) ⇒ onPlay; ENDED (0) ⇒ onEnded", async () => {
    mockFetch({ questions: [] });
    let capturedCfg: {
      events: {
        onReady: (e: { target: unknown }) => void;
        onStateChange: (e: { data: number }) => void;
      };
    } | null = null;
    class MockYTPlayer {
      constructor(_el: Element, cfg: typeof capturedCfg) {
        capturedCfg = cfg;
      }
    }
    (window as unknown as { YT: unknown }).YT = {
      Player: MockYTPlayer,
      PlayerState: { ENDED: 0 },
    };

    renderPlayer({ url: "https://www.youtube.com/watch?v=abc123" });
    const script = document.getElementById("yt-iframe-api") as HTMLScriptElement;
    expect(script).not.toBeNull();
    (script as unknown as { onload: () => void }).onload();
    await waitFor(() => expect(capturedCfg).not.toBeNull());

    const fakePlayer = {
      getCurrentTime: vi.fn(() => 0),
      getDuration: vi.fn(() => 300),
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      seekTo: vi.fn(),
      destroy: vi.fn(),
    };
    capturedCfg!.events.onReady({ target: fakePlayer });

    act(() => capturedCfg!.events.onStateChange({ data: 1 }));
    expect(tracker.onPlay).toHaveBeenCalled();
    act(() => capturedCfg!.events.onStateChange({ data: 0 }));
    expect(tracker.onEnded).toHaveBeenCalled();
  });

  it("Vimeo: player.on('play') ⇒ onPlay", async () => {
    mockFetch({ questions: [] });
    const handlers: Record<string, (d?: unknown) => void> = {};
    const fakePlayer = {
      pause: vi.fn(() => Promise.resolve()),
      play: vi.fn(() => Promise.resolve()),
      setCurrentTime: vi.fn(() => Promise.resolve()),
      on: vi.fn((event: string, cb: (d?: unknown) => void) => {
        handlers[event] = cb;
      }),
      destroy: vi.fn(() => Promise.resolve()),
    };
    class MockVimeoPlayer {
      constructor() {
        return fakePlayer as unknown as MockVimeoPlayer;
      }
    }
    (window as unknown as { Vimeo: unknown }).Vimeo = { Player: MockVimeoPlayer };

    renderPlayer({ url: "https://vimeo.com/123456789" });
    const script = document.getElementById("vimeo-sdk") as HTMLScriptElement;
    expect(script).not.toBeNull();
    (script as unknown as { onload: () => void }).onload();
    await waitFor(() => expect(handlers.play).toBeTypeOf("function"));
    act(() => handlers.play());
    expect(tracker.onPlay).toHaveBeenCalled();
  });

  it("hook nhận enabled=false cho preview/simulate/audio/chưa đăng nhập", () => {
    mockFetch({ questions: [] });
    const scenarios: Array<[string, Record<string, unknown>, boolean]> = [
      ["preview", { preview: true }, false],
      ["simulate", { simulate: true }, false],
      ["mediaTag audio", { mediaTag: "audio" }, false],
      ["chưa đăng nhập", { isAuthenticated: false }, false],
      ["học sinh xem video", {}, true],
    ];

    for (const [, overrides, expected] of scenarios) {
      const { unmount } = renderPlayer(overrides);
      const arg = latestHookArg();
      expect(arg?.lessonId).toBe(LESSON_ID);
      expect(arg?.enabled).toBe(expected);
      unmount();
    }
  });

  it("giáo viên không ở chế độ xem thử ⇒ hook nhận enabled=false", () => {
    mockFetch({ questions: [] });
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "t1", role: "teacher" },
    } as unknown as ReturnType<typeof useAuth>);
    const { unmount } = renderPlayer();
    expect(latestHookArg()?.enabled).toBe(false);
    unmount();
  });

  it("admin ⇒ hook nhận enabled=false", () => {
    mockFetch({ questions: [] });
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "a1", role: "admin" },
    } as unknown as ReturnType<typeof useAuth>);
    const { unmount } = renderPlayer();
    expect(latestHookArg()?.enabled).toBe(false);
    unmount();
  });

  it("học sinh ⇒ hook nhận enabled=true", () => {
    mockFetch({ questions: [] });
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "s1", role: "student" },
    } as unknown as ReturnType<typeof useAuth>);
    const { unmount } = renderPlayer();
    expect(latestHookArg()?.enabled).toBe(true);
    unmount();
  });
});
