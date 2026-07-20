import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { renderWithProviders } from "../../../../test/render";
import VideoLessonPlayer from "./VideoLessonPlayer";

// `useRouter` comes from nextjs-toploader/app (not next/navigation).
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// hls.js is dynamically imported by the HLS (Bunny) branch — stub it so the
// component mounts without a real HLS engine.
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

function renderPlayer() {
  return renderWithProviders(
    <VideoLessonPlayer
      lessonId="l1"
      // A direct (non-YouTube/Vimeo) source renders a plain <video>, so no SDK loads.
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

// An end-of-video (atSeconds: null) FILL_BLANK checkpoint: it only opens via
// `handleEnded`'s "any unanswered question" scan, never mid-video via `tick`,
// and — since it has no timestamp — is never a "graded checkpoint" (which only
// applies to `atSeconds != null` questions per VideoLessonPlayer's
// `gradedCheckpoint`), so any typed answer is accepted and the whole quiz is
// only graded once, via `/quiz/submit`, when finalize() runs.
const fillBlankQuestion = {
  id: "q1",
  prompt: "Kết quả là <1>.",
  type: "FILL_BLANK",
  points: 10,
  atSeconds: null,
  mediaUrl: null,
  mediaKind: null,
  data: { blankCount: 1 },
  options: [],
};

function mockFillBlankFlow() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/quiz/submit")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              score: 0,
              passed: false,
              passingScore: 70,
              earned: 0,
              totalPoints: 10,
              // Real /quiz/submit shape (route.ts:210): a per-question `results`
              // array carrying the answer key, even for a VIDEO lesson.
              results: [
                {
                  questionId: "q1",
                  correct: false,
                  earned: 0,
                  points: 10,
                  correctOptionIds: [],
                  correctBlanks: [["270"]],
                  explanation: null,
                },
              ],
            },
          }),
        };
      }
      if (u.includes("/quiz")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [fillBlankQuestion],
              userProgress: null,
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

// Owner directive (opt 3): after a video-lesson quiz is finalized, reveal each
// question's correct answer next to the learner's own — reusing the shared
// QuizQuestionItem renderer, same as the full-page QuizRunner's post-submit
// review. The checkpoint dialog itself must keep showing NO answer key.
describe("VideoLessonPlayer — per-question review after finalize", () => {
  it("reveals the correct fill-blank answer for a question the learner got wrong", async () => {
    mockFillBlankFlow();
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    // atSeconds is null, so the checkpoint only opens once the video ends.
    fireEvent.ended(video);
    await screen.findByLabelText("blank 1");

    // Before finalize: no answer key is shown (the checkpoint stays blind).
    expect(screen.queryByText("270")).toBeNull();

    fireEvent.change(screen.getByLabelText("blank 1"), { target: { value: "999" } });
    const continueBtn = await screen.findByRole("button", { name: "Continue" });
    await waitFor(() => expect(continueBtn).toBeEnabled());
    fireEvent.click(continueBtn);

    // Existing behavior: the total-score alert. Exact match — a regex /0%/
    // would ambiguously also match "Not passed (need 70%)".
    expect(await screen.findByText("0%")).toBeInTheDocument();

    // NEW: the per-question review reveals the accepted answer ("270") for the
    // blank the learner answered wrong ("999"). The answer-key line renders as
    // "(1) 270" in one text node (FillBlankAnswerKey), so match by substring.
    expect(await screen.findByText(/270/)).toBeInTheDocument();
  });
});
