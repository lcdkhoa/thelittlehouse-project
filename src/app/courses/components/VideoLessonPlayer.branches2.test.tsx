import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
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

const quizLoaded = vi.fn();

/** Serve one checkpoint; grade /quiz/check as requested. */
function mockQuiz(question: Record<string, unknown>, required = true) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/quiz/check")) {
        return { ok: true, json: async () => ({ success: true, data: { correct: true } }) };
      }
      if (u.includes("/quiz")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { passingScore: 70, required, questions: [question], userProgress: null },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }),
  );
}

function choice(id: string, atSeconds: number | null, prompt: string) {
  return {
    id,
    prompt,
    type: "SINGLE_CHOICE",
    points: 10,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    data: null,
    options: [
      { id: `${id}-a`, text: `Đúng ${id}` },
      { id: `${id}-b`, text: `Sai ${id}` },
    ],
  };
}

function renderPlayer() {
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
    />,
  );
}

function instrument(el: HTMLMediaElement) {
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
  Object.defineProperty(el, "duration", { value: 300, configurable: true });
  el.play = vi.fn(() => Promise.resolve());
  el.pause = vi.fn();
  return {
    seeks,
    tick: (v: number) => {
      now = v;
      fireEvent.timeUpdate(el);
    },
  };
}

beforeEach(() => vi.clearAllMocks());

describe("VideoLessonPlayer — rewatch a graded checkpoint", () => {
  it("rewinds ~10s before the checkpoint and resumes playback", async () => {
    mockQuiz(choice("q1", 60, "Câu một"), true);
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    clock.tick(60);
    await screen.findByText("Câu một");

    clock.seeks.length = 0;
    await screen.findByRole("button", { name: "Watch again" });
    fireEvent.click(screen.getByRole("button", { name: "Watch again" }));

    // Rewinds to atSeconds − 10 = 50 and resumes.
    expect(clock.seeks).toContain(50);
    expect(video.play).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("Câu một")).toBeNull());
  });
});

describe("VideoLessonPlayer — non-required checkpoint", () => {
  it("shows a Continue button (not Answer) and closes on continue", async () => {
    mockQuiz(choice("q1", 30, "Câu một"), false);
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(false));

    clock.tick(30);
    await screen.findByText("Câu một");
    // Not graded → the primary action stays "Continue" (not "Answer")…
    expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
    fireEvent.click(screen.getByText("Đúng q1"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.queryByText("Câu một")).toBeNull());
  });

  // Regression: the "Watch again" button used to be tied to `gradedCheckpoint`,
  // so an ungraded (non-required / preview / guest) checkpoint sitting at a
  // timestamp had no way to rewind — a learner who forgot the segment was stuck
  // (the fill-blank-in-preview bug). It must show for ANY timestamped checkpoint.
  it("still offers Watch again on a non-required timestamped checkpoint", async () => {
    mockQuiz(choice("q1", 30, "Câu một"), false);
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(false));

    clock.tick(30);
    await screen.findByText("Câu một");

    clock.seeks.length = 0;
    fireEvent.click(await screen.findByRole("button", { name: "Watch again" }));
    // Rewinds to atSeconds − 10 = 20 and closes.
    expect(clock.seeks).toContain(20);
    await waitFor(() => expect(screen.queryByText("Câu một")).toBeNull());
  });
});

describe("VideoLessonPlayer — checkpoint confirm spinner", () => {
  it("shows a spinner on the Answer button while /quiz/check is in flight", async () => {
    let resolveCheck!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("/quiz/check")) {
          return new Promise((resolve) => {
            resolveCheck = () =>
              resolve({ ok: true, json: async () => ({ success: true, data: { correct: true } }) });
          });
        }
        if (u.includes("/quiz")) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                passingScore: 70,
                required: true,
                questions: [choice("q1", 30, "Câu một")],
                userProgress: null,
              },
            }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }),
    );
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    clock.tick(30);
    await screen.findByText("Câu một");
    fireEvent.click(screen.getByText("Đúng q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveCheck(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });
});
