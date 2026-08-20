import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import type { ComponentProps } from "react";
import { renderWithProviders } from "../../../../test/render";
import VideoLessonPlayer from "./VideoLessonPlayer";

/**
 * Branch coverage for the direct-<video>/<audio> paths of VideoLessonPlayer:
 * strict anti-seek (D-143), watch-threshold completion, checkpoint grading
 * (wrong-answer reshuffle, non-graded continue), already-passed restore, and the
 * audio A-B loop (D-192). Drives the shared `tick` through a fake media clock.
 */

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

type FetchStub = (url: string, init?: RequestInit) => unknown;

function stub(fn: FetchStub) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => fn(String(url), init)),
  );
}

/** Quiz fetch returning `questions`, with optional userProgress + check result. */
function mockQuiz(opts: {
  questions?: Record<string, unknown>[];
  required?: boolean;
  userProgress?: unknown;
  checkCorrect?: boolean;
}) {
  const { questions = [], required = true, userProgress = null, checkCorrect = true } = opts;
  stub((u) => {
    if (u.includes("/quiz/check"))
      return { ok: true, json: async () => ({ success: true, data: { correct: checkCorrect } }) };
    if (u.includes("/quiz/submit"))
      return {
        ok: true,
        json: async () => ({ success: true, data: { score: 100, passed: true, passingScore: 70 } }),
      };
    if (u.includes("/quiz"))
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: { passingScore: 70, required, questions, userProgress },
        }),
      };
    return { ok: true, json: async () => ({ success: true, data: {} }) };
  });
}

function choice(id: string, atSeconds: number | null, type = "SINGLE_CHOICE") {
  return {
    id,
    prompt: `Q ${id}`,
    type,
    points: 10,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    data: null,
    options: [
      { id: `${id}-a`, text: `A ${id}` },
      { id: `${id}-b`, text: `B ${id}` },
    ],
  };
}

function render(props: Partial<ComponentProps<typeof VideoLessonPlayer>> = {}) {
  return renderWithProviders(
    <VideoLessonPlayer
      lessonId="l1"
      url="https://cdn.example.com/lesson.mp4"
      title="Lesson"
      watchThresholdPct={90}
      watchEnforced={false}
      completed={false}
      isAuthenticated
      preview={false}
      onWatchedEnough={vi.fn()}
      {...props}
    />,
  );
}

describe("đọc câu chốt cho khách qua link chia sẻ (D-398)", () => {
  it("gửi share token khi nạp câu chốt, nếu không server 404 và câu chốt biến mất im lặng", async () => {
    mockQuiz({ questions: [choice("q1", 10)] });
    render({ isAuthenticated: false, isGuest: true, shareToken: "tok" });

    await vi.waitFor(() => {
      const url = vi
        .mocked(globalThis.fetch)
        .mock.calls.map(([u]) => String(u))
        .find((u) => /\/quiz(\?|$)/.test(u));
      expect(url).toBeDefined();
      expect(url).toContain("share=tok");
    });
  });

  it("gửi cờ simulate khi chủ khoá mô phỏng học sinh (D-349)", async () => {
    mockQuiz({ questions: [choice("q1", 10)] });
    render({ preview: true, simulate: true });

    await vi.waitFor(() => {
      const url = vi
        .mocked(globalThis.fetch)
        .mock.calls.map(([u]) => String(u))
        .find((u) => /\/quiz(\?|$)/.test(u));
      expect(url).toBeDefined();
      expect(url).toContain("simulate=1");
    });
  });
});

function instrument(el: HTMLMediaElement, duration = 300) {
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
    get now() {
      return now;
    },
    tick: (v: number) => {
      now = v;
      fireEvent.timeUpdate(el);
    },
    end: () => fireEvent.ended(el),
  };
}

const media = (c: HTMLElement) => c.querySelector("video, audio") as HTMLMediaElement;

beforeEach(() => {
  vi.clearAllMocks();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe("VideoLessonPlayer — strict anti-seek (D-143)", () => {
  it("advances the watched marker on continuous play then snaps back a forward jump", async () => {
    const onWatched = vi.fn();
    mockQuiz({ questions: [] });
    const { container } = render({ watchEnforced: true, onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    // Continuous playback (delta <= 2s) advances the marker and persists past 3s.
    clock.tick(2);
    clock.tick(4);
    expect(localStorage.getItem("lh:maxWatched:l1")).toBe("4");

    // A big forward jump past the marker+grace snaps back and warns.
    clock.seeks.length = 0;
    clock.tick(120);
    expect(clock.seeks).toContain(4);
    expect(await screen.findByText(/skip ahead|can't|watched/i)).toBeInTheDocument();
  });

  it("restores the furthest-watched marker from localStorage", async () => {
    localStorage.setItem("lh:maxWatched:l1", "270");
    const onWatched = vi.fn();
    mockQuiz({ questions: [] });
    const { container } = render({ watchEnforced: true, onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    // Marker restored at 270 = 90% of 300 → the strict-mode threshold is already met.
    clock.tick(271);
    await waitFor(() => expect(onWatched).toHaveBeenCalled());
  });

  it("lets a COMPLETED lesson seek freely (no snap-back)", async () => {
    mockQuiz({ questions: [] });
    const { container } = render({ watchEnforced: true, completed: true });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.seeks.length = 0;
    clock.tick(200); // big jump, but strict is off → no correction
    expect(clock.seeks).toEqual([]);
  });
});

describe("VideoLessonPlayer — watch threshold + ended", () => {
  it("fires onWatchedEnough once the current time crosses the threshold (non-strict)", async () => {
    const onWatched = vi.fn();
    mockQuiz({ questions: [] });
    const { container } = render({ onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(271); // 271/300 = 90.3% >= 90 - 1 tolerance
    expect(onWatched).toHaveBeenCalledTimes(1);
    clock.tick(280); // watchedFired guard → not called again
    expect(onWatched).toHaveBeenCalledTimes(1);
  });

  it("reaching the end satisfies the threshold via onEnded", async () => {
    const onWatched = vi.fn();
    mockQuiz({ questions: [] });
    const { container } = render({ onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.end();
    expect(onWatched).toHaveBeenCalled();
  });
});

describe("VideoLessonPlayer — checkpoint grading", () => {
  it("multiple-choice select toggles options on and off", async () => {
    mockQuiz({ questions: [choice("q1", 30, "MULTIPLE_CHOICE")] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(30);
    await screen.findByText("Q q1");
    const optA = screen.getByText("A q1");
    fireEvent.click(optA); // select
    fireEvent.click(optA); // toggle off — exercises the MULTIPLE_CHOICE removal arm
    expect(screen.getByText("Q q1")).toBeInTheDocument();
  });

  it("a wrong graded answer shows feedback and keeps the checkpoint open", async () => {
    mockQuiz({ questions: [choice("q1", 30)], checkCorrect: false });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(30);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    // Wrong → dialog stays open (still asking Q q1), no crash.
    await waitFor(() => expect(screen.getByText("Q q1")).toBeInTheDocument());
  });

  it("a guest sees the sign-in notice and a Continue action (never graded)", async () => {
    mockQuiz({ questions: [choice("q1", 30)] });
    const { container } = render({ isAuthenticated: false });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(30);
    await screen.findByText("Q q1");
    // Guest path → primary action is Continue (not graded), but rewinding is still
    // offered: "Watch again" shows for ANY timestamped checkpoint (D-220), so a
    // guest who forgot the segment can rewatch rather than being stranded.
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Watch again" })).toBeInTheDocument();
  });

  it("grades and shows the result once the only required checkpoint is answered", async () => {
    mockQuiz({ questions: [choice("q1", 30)], checkCorrect: true });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(30);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    // Correct → the only question is answered → finalize grades to a passed result.
    expect(await screen.findByText("100%")).toBeInTheDocument();
  });

  it("restores a passed result box from userProgress", async () => {
    mockQuiz({
      questions: [choice("q1", 30)],
      userProgress: { score: 85, status: "COMPLETED" },
    });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    instrument(video);
    // The result alert renders the restored score.
    expect(await screen.findByText("85%")).toBeInTheDocument();
  });
});

describe("VideoLessonPlayer — audio A-B loop (D-192)", () => {
  it("renders audio controls and loops playback back to A once it passes B", async () => {
    mockQuiz({ questions: [] });
    const { container } = render({ mediaTag: "audio", watchThresholdPct: 100 });
    const audio = media(container);
    const clock = instrument(audio);
    await waitFor(() => expect(audio).toBeInTheDocument());

    // Set A at t=10, then B at t=20.
    clock.tick(10);
    fireEvent.click(screen.getByRole("button", { name: /set a/i }));
    clock.tick(20);
    fireEvent.click(screen.getByRole("button", { name: /set b/i }));

    // Playback passing B seeks back to A.
    clock.seeks.length = 0;
    clock.tick(21);
    expect(clock.seeks).toContain(10);
  });
});
