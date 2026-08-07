import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { renderWithProviders } from "../../../../test/render";
import VideoLessonPlayer from "./VideoLessonPlayer";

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

/** Serve `questions` (default none) from the quiz endpoint. */
function mockQuiz(questions: Record<string, unknown>[] = [], required = true) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("/quiz")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { passingScore: 70, required, questions, userProgress: null },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }),
  );
}

const quizLoaded = vi.fn();

function renderPlayer(props: Partial<Parameters<typeof VideoLessonPlayer>[0]> = {}) {
  return renderWithProviders(
    <VideoLessonPlayer
      lessonId="l1"
      url="https://cdn.example.com/lesson.mp4"
      title="Bài học"
      watchThresholdPct={90}
      watchEnforced={false}
      completed={false}
      isAuthenticated
      preview={false}
      onWatchedEnough={vi.fn()}
      onRequiredQuizChange={quizLoaded}
      {...props}
    />,
  );
}

/** Install a settable clock + a seek-recorder on a media element. */
function instrument(el: HTMLMediaElement, duration: number) {
  let now = 0;
  const seeks: number[] = [];
  Object.defineProperty(el, "currentTime", {
    configurable: true,
    get: () => now,
    set: (v: number) => {
      seeks.push(v);
      now = v;
    },
  });
  Object.defineProperty(el, "duration", { value: duration, configurable: true });
  el.play = vi.fn(() => Promise.resolve());
  el.pause = vi.fn();
  return {
    seeks,
    set: (v: number) => {
      now = v;
    },
    tick: (v: number) => {
      now = v;
      fireEvent.timeUpdate(el);
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("VideoLessonPlayer — watch threshold (non-strict)", () => {
  it("fires onWatchedEnough once playback passes the threshold", async () => {
    mockQuiz([]);
    const onWatched = vi.fn();
    const { container } = renderPlayer({
      onWatchedEnough: onWatched,
      onRequiredQuizChange: undefined,
    });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video, 300);

    clock.tick(280); // 280/300 ≈ 93% ≥ 90% − tolerance
    expect(onWatched).toHaveBeenCalled();
  });

  it("does not fire before the threshold is reached", async () => {
    mockQuiz([]);
    const onWatched = vi.fn();
    const { container } = renderPlayer({
      onWatchedEnough: onWatched,
      onRequiredQuizChange: undefined,
    });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video, 300);

    clock.tick(100); // 33%
    expect(onWatched).not.toHaveBeenCalled();
  });
});

describe("VideoLessonPlayer — anti-seek (strict, D-143)", () => {
  it("snaps back and warns when the learner jumps past the furthest-watched point", async () => {
    mockQuiz([]);
    const { container } = renderPlayer({
      watchEnforced: true,
      onRequiredQuizChange: undefined,
    });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video, 300);

    // Advance continuously (deltas ≤ 2s) so the furthest-watched marker grows.
    clock.tick(1);
    clock.tick(2);
    clock.tick(3);
    clock.tick(4);
    clock.seeks.length = 0;

    // Jump far ahead → snap back to the marker (~4) and show the notice.
    clock.tick(100);
    expect(clock.seeks.some((s) => s <= 5)).toBe(true);
    expect(
      await screen.findByText(
        "Please watch in order — you can't skip ahead past what you've watched.",
      ),
    ).toBeInTheDocument();
  });
});

// ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────────
describe("VideoLessonPlayer — chống tua khi mô phỏng (D-349)", () => {
  /** Tua thẳng tới `to` sau khi đã xem liên tục tới ~4s; trả về danh sách seek. */
  function jumpAhead(props: Partial<Parameters<typeof VideoLessonPlayer>[0]>) {
    mockQuiz([]);
    const { container } = renderPlayer({
      watchEnforced: true,
      onRequiredQuizChange: undefined,
      ...props,
    });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video, 300);
    clock.tick(1);
    clock.tick(2);
    clock.tick(3);
    clock.tick(4);
    clock.seeks.length = 0;
    clock.tick(100);
    return clock;
  }

  it("XEM THỬ LỎNG vẫn cho tua tự do (D-227 không hồi quy)", () => {
    const clock = jumpAhead({ preview: true, simulate: false });
    expect(clock.seeks).toHaveLength(0);
  });

  it("MÔ PHỎNG thì chống tua bật lại: bị kéo về mốc đã xem", () => {
    const clock = jumpAhead({ preview: true, simulate: true });
    expect(clock.seeks.some((s) => s <= 5)).toBe(true);
  });

  it("bài đã HOÀN THÀNH vẫn tua tự do dù đang mô phỏng — đúng luật của học sinh", () => {
    const clock = jumpAhead({ preview: true, simulate: true, completed: true });
    expect(clock.seeks).toHaveLength(0);
  });
});

describe("VideoLessonPlayer — ended without questions", () => {
  it("marks the lesson watched when a plain video ends", async () => {
    mockQuiz([]);
    const onWatched = vi.fn();
    const { container } = renderPlayer({
      onWatchedEnough: onWatched,
      onRequiredQuizChange: undefined,
    });
    const video = container.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "duration", { value: 300, configurable: true });
    fireEvent.ended(video);
    expect(onWatched).toHaveBeenCalled();
  });
});

describe("VideoLessonPlayer — A-B loop (audio)", () => {
  it("jumps back to A once playback passes a valid B", () => {
    mockQuiz([]);
    const { container } = renderPlayer({
      url: "https://media.example.com/audio/a.mp3",
      mediaTag: "audio",
      onRequiredQuizChange: undefined,
    });
    const audio = container.querySelector("audio") as HTMLAudioElement;
    const clock = instrument(audio, 300);

    clock.set(10);
    fireEvent.click(screen.getByText("Set A"));
    clock.set(60);
    fireEvent.click(screen.getByText("Set B")); // B (60) after A (10) → valid loop

    clock.seeks.length = 0;
    clock.tick(61); // past B → jump back to A (10)
    expect(clock.seeks).toContain(10);
  });
});
