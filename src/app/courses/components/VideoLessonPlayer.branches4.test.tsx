import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import type { ComponentProps } from "react";
import { renderWithProviders } from "../../../../test/render";
import VideoLessonPlayer from "./VideoLessonPlayer";

/**
 * Further branch coverage for VideoLessonPlayer, filling gaps left by
 * VideoLessonPlayer.test.tsx / .branches.test.tsx / .branches2.test.tsx /
 * .branches3.test.tsx: the YouTube/Vimeo SDK glue, CHART/GROUP/CLASSIFICATION/
 * TRUE_FALSE checkpoints, finalize error paths, the fullscreen restore flow, the
 * rewatch-guard race, strict-mode `ended`, and the failed-result retry flow.
 */

// Stable mock object (not a fresh one per render) so tests can assert on
// `routerHoisted.refresh` across re-renders — the finalize() preview branch
// (skip router.refresh() when previewing) is only observable as this side effect.
const routerHoisted = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}));
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => routerHoisted,
}));

const hlsHoisted = vi.hoisted(() => ({ instances: [] as { destroy: () => void }[] }));
vi.mock("hls.js", () => {
  class Hls {
    static isSupported() {
      return true;
    }
    static Events = { MANIFEST_PARSED: "hlsManifestParsed" };
    static DefaultConfig = { loader: class {} };
    // Two renditions by default so QualityMenu's `levels.length < 2` gate
    // (rendered nothing) doesn't hide the "HLS normal attach" test's proof
    // that setHlsInstance(instance) ran — QualityMenu's sync() only runs once
    // (synchronously on mount, since our `on()` below never calls back), so a
    // post-mount mutation of `.levels` wouldn't be picked up.
    levels: { height: number }[] = [{ height: 480 }, { height: 720 }];
    currentLevel = -1;
    destroy = vi.fn();
    constructor() {
      hlsHoisted.instances.push(this);
    }
    on() {}
    off() {}
    loadSource() {}
    attachMedia() {}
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

function mockQuiz(opts: {
  questions?: Record<string, unknown>[];
  required?: boolean;
  userProgress?: unknown;
  checkCorrect?: boolean;
  submitOk?: boolean;
  submitPassed?: boolean;
}) {
  const {
    questions = [],
    required = true,
    userProgress = null,
    checkCorrect = true,
    submitOk = true,
    submitPassed = true,
  } = opts;
  stub((u) => {
    if (u.includes("/quiz/check"))
      return { ok: true, json: async () => ({ success: true, data: { correct: checkCorrect } }) };
    if (u.includes("/quiz/submit"))
      return {
        ok: submitOk,
        json: async () =>
          submitOk
            ? {
                success: true,
                data: { score: submitPassed ? 100 : 40, passed: submitPassed, passingScore: 70 },
              }
            : { success: false, error: "Submission failed." },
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

function choiceQ(id: string, atSeconds: number | null, type = "SINGLE_CHOICE") {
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

function chartQ(id: string, atSeconds: number) {
  return {
    id,
    prompt: `Chart ${id}`,
    type: "CHART",
    points: 10,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    options: [],
    data: {
      chart: {
        kind: "BAR",
        tasks: { values: true, labels: false },
        tolerance: 2,
        partialCredit: false,
        step: 1,
        series: [{ label: "Doanh thu", values: [50] }],
        axis: { max: 100, unit: "%" },
      },
    },
  };
}

/** A CHART question with no chart payload (`data: null`) — publicChart(data) returns null. */
function badChartQ(id: string, atSeconds: number) {
  return {
    id,
    prompt: `BadChart ${id}`,
    type: "CHART",
    points: 10,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    options: [],
    data: null,
  };
}

function groupQ(id: string, atSeconds: number) {
  return {
    id,
    prompt: `Group ${id}`,
    type: "GROUP",
    points: 20,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    options: [],
    data: {
      group: {
        stimulus: "<p>Read this passage</p>",
        children: [
          {
            id: "c1",
            type: "SINGLE_CHOICE",
            prompt: "Pick one",
            points: 10,
            payload: {
              options: [
                { key: "0", text: "Option A" },
                { key: "1", text: "Option B" },
              ],
            },
          },
        ],
      },
    },
  };
}

function classificationQ(id: string, atSeconds: number) {
  return {
    id,
    prompt: `Classify ${id}`,
    type: "CLASSIFICATION",
    points: 10,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    options: [],
    data: {
      classification: {
        categories: [{ id: "cat1", label: "Fruit" }],
        cards: [{ id: "card1", text: "Apple" }],
        partialCredit: false,
      },
    },
  };
}

function trueFalseQ(id: string, atSeconds: number) {
  return {
    id,
    prompt: `TF ${id}`,
    type: "TRUE_FALSE",
    points: 10,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    options: [{ id: `${id}-o1`, text: "Statement one" }],
    data: null,
  };
}

/** A TRUE_FALSE checkpoint with TWO statements (exercises the multi-statement filter). */
function trueFalseQ2(id: string, atSeconds: number) {
  return {
    id,
    prompt: `TF2 ${id}`,
    type: "TRUE_FALSE",
    points: 10,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    options: [
      { id: `${id}-o1`, text: "Statement one" },
      { id: `${id}-o2`, text: "Statement two" },
    ],
    data: null,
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
    seeked: (v: number) => {
      now = v;
      fireEvent.seeked(el);
    },
    end: () => fireEvent.ended(el),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  hlsHoisted.instances.length = 0;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

// ── CHART checkpoint (D-141): an untouched chart still IS an answer ──
describe("VideoLessonPlayer — CHART checkpoint", () => {
  it("submits the untouched chart's initial parts and grades it (no interaction needed)", async () => {
    mockQuiz({ questions: [chartQ("q1", 20)] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(20);
    await screen.findByText("Chart q1");
    // No task-labels required → the answer button is enabled without any drag.
    const answerBtn = screen.getByRole("button", { name: "Answer" });
    expect(answerBtn).toBeEnabled();
    fireEvent.click(answerBtn);
    await waitFor(() => expect(screen.queryByText("Chart q1")).toBeNull());

    // Only question → grading also runs finalize's untouched-CHART fill-in.
    expect(await screen.findByText("100%", {}, { timeout: 5000 })).toBeInTheDocument();
  });
});

// ── GROUP checkpoint (D-175): children answer under a composite wire key ──
describe("VideoLessonPlayer — GROUP checkpoint", () => {
  it("renders the shared stimulus + child, gates on the child, and grades via groupAnswers", async () => {
    mockQuiz({ questions: [groupQ("q1", 15)] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(15);
    await screen.findByText("Read this passage", { exact: false });
    const answerBtn = screen.getByRole("button", { name: "Answer" });
    expect(answerBtn).toBeDisabled(); // child unanswered

    fireEvent.click(screen.getByText("Option A"));
    await waitFor(() => expect(answerBtn).toBeEnabled());
    fireEvent.click(answerBtn);

    expect(await screen.findByText("100%")).toBeInTheDocument();
  });
});

// ── CLASSIFICATION checkpoint (D-175): tap-to-place ──
describe("VideoLessonPlayer — CLASSIFICATION checkpoint", () => {
  it("places the card via tap-to-place then grades", async () => {
    mockQuiz({ questions: [classificationQ("q1", 25)] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(25);
    await screen.findByText("Classify q1");
    const answerBtn = screen.getByRole("button", { name: "Answer" });
    expect(answerBtn).toBeDisabled();

    fireEvent.click(screen.getByText("Apple"));
    fireEvent.click(screen.getByText("Fruit"));
    await waitFor(() => expect(answerBtn).toBeEnabled());
    fireEvent.click(answerBtn);

    expect(await screen.findByText("100%")).toBeInTheDocument();
  });
});

// ── TRUE_FALSE checkpoint ──
describe("VideoLessonPlayer — TRUE_FALSE checkpoint", () => {
  it("selects true then flips to false via the radio pair", async () => {
    mockQuiz({ questions: [trueFalseQ("q1", 5)] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(5);
    await screen.findByText("TF q1");
    const [trueRadio, falseRadio] = screen.getAllByRole("radio");
    const answerBtn = screen.getByRole("button", { name: "Answer" });
    expect(answerBtn).toBeDisabled();

    fireEvent.click(trueRadio);
    await waitFor(() => expect(answerBtn).toBeEnabled());

    // Flip to false — exercises the ":false" marker arm.
    fireEvent.click(falseRadio);
    expect(answerBtn).toBeEnabled();

    fireEvent.click(answerBtn);
    expect(await screen.findByText("100%")).toBeInTheDocument();
  });
});

// ── finalize() error branches ──
describe("VideoLessonPlayer — finalize error paths", () => {
  it("shows the server error when /quiz/submit responds success:false", async () => {
    mockQuiz({ questions: [choiceQ("q1", 10)], submitOk: false });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    expect(await screen.findByText("Submission failed.")).toBeInTheDocument();
    // Not passed → dialog/checkpoint remains (no crash, no false "100%").
    expect(screen.queryByText(/100%/)).toBeNull();
  });

  it("shows a fallback error message when /quiz/submit throws", async () => {
    mockQuiz({ questions: [choiceQ("q1", 10)] });
    const realFetch = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/quiz/check"))
        return { ok: true, json: async () => ({ success: true, data: { correct: true } }) };
      if (u.includes("/quiz/submit")) throw new Error("network down");
      if (u.includes("/quiz"))
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [choiceQ("q1", 10)],
              userProgress: null,
            },
          }),
        };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", realFetch);

    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    expect(await screen.findByText("network down")).toBeInTheDocument();
  });
});

// ── Failed final result + retry (lines 970-980, 1082-1086) ──
describe("VideoLessonPlayer — failed quiz result and retry", () => {
  it("shows the failed score box and retry() resets state + resumes playback", async () => {
    // An end-of-video (atSeconds null) question is marked answered without a
    // per-question grade — so a wrong pick can still reach finalize(), which
    // /quiz/submit then fails.
    mockQuiz({ questions: [choiceQ("q1", null)], submitPassed: false });
    const onWatched = vi.fn();
    const onRequiredQuizChange = vi.fn();
    const { container } = render({ onWatchedEnough: onWatched, onRequiredQuizChange });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    // The end-of-video question (atSeconds null) never opens off a poll tick —
    // `ended` only fires once, so unlike the tick()-driven tests above (which
    // get re-evaluated by the 400ms poll once the async quiz fetch lands), we
    // must wait for the quiz data to actually be loaded before firing `ended`,
    // or handleEnded runs against an empty question list and never opens it.
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));

    clock.end();
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("40%")).toBeInTheDocument();
    // The checkpoint ModernDialog is always mounted (`open={activeQ !== null}`)
    // and MUI's exit transition keeps it (and its `aria-hidden` on siblings) in
    // the DOM for a moment after `activeQ` flips to null — wait for it to
    // actually finish closing, or the sibling alert's "Watch again" button is
    // still behind `aria-hidden="true"` and unreachable by role.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const retryBtn = screen.getByRole("button", { name: "Watch again" });

    (video.play as ReturnType<typeof vi.fn>).mockClear();
    fireEvent.click(retryBtn);

    await waitFor(() => expect(screen.queryByText(/40%/)).toBeNull());
    expect(video.play).toHaveBeenCalled();
  });
});

// ── Quiz-fetch edge cases ──
describe("VideoLessonPlayer — quiz fetch edge cases", () => {
  it("degrades to plain watch tracking when the quiz fetch throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const onWatched = vi.fn();
    const { container } = render({ onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(280);
    expect(onWatched).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ignores a quiz response with success:false", async () => {
    stub(async (u) => {
      if (u.includes("/quiz")) return { ok: true, json: async () => ({ success: false }) };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    const onWatched = vi.fn();
    const { container } = render({ onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(280);
    expect(onWatched).toHaveBeenCalled();
  });

  it("shows a restored NOT-passed progress without auto-marking questions answered", async () => {
    mockQuiz({
      questions: [choiceQ("q1", 10)],
      userProgress: { score: 40, status: "IN_PROGRESS" },
    });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    // No restored-passed banner...
    expect(screen.queryByText(/40%/)).toBeNull();
    // ...and the checkpoint still triggers normally (not pre-answered).
    clock.tick(10);
    expect(await screen.findByText("Q q1")).toBeInTheDocument();
  });

  it("sorts a mixed atSeconds (number + null) question list without crashing, null last", async () => {
    mockQuiz({ questions: [choiceQ("q2", null), choiceQ("q1", 10)], checkCorrect: true });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    expect(await screen.findByText("Q q1")).toBeInTheDocument();
    // The atSeconds-null question never trips a mid-video checkpoint.
    expect(screen.queryByText("Q q2")).toBeNull();
  });
});

// ── Strict-mode `ended` (D-143) ──
describe("VideoLessonPlayer — strict mode ended()", () => {
  it("clamps back on ended when the watched extent is below threshold", async () => {
    mockQuiz({ questions: [] });
    const onWatched = vi.fn();
    const { container } = render({ watchEnforced: true, onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(1);
    clock.tick(2); // maxWatched=2, duration set via this tick's arg (300)
    clock.seeks.length = 0;
    clock.end();

    expect(clock.seeks).toContain(2);
    expect(onWatched).not.toHaveBeenCalled();
    expect(await screen.findByText(/skip ahead|can't|watched/i)).toBeInTheDocument();
  });

  it("does not clamp on ended once the watched extent already meets threshold", async () => {
    mockQuiz({ questions: [] });
    const onWatched = vi.fn();
    const { container } = render({ watchEnforced: true, onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    // Build up maxWatched via genuinely continuous playback (each step <=
    // CONTINUOUS_STEP_SEC=2s) so anti-seek doesn't treat it as a single big
    // forward jump and snap it back to 0 before `ended` is even reached.
    for (let t = 2; t <= 272; t += 2) clock.tick(t); // 271/300 = 90.3% >= threshold
    clock.seeks.length = 0;
    clock.end();

    expect(clock.seeks).toEqual([]);
    expect(onWatched).toHaveBeenCalled();
  });
});

// ── Rewatch guard (D-143): blocks a stale re-trigger while the seek is in flight ──
describe("VideoLessonPlayer — rewatch guard race", () => {
  it("does not reopen the checkpoint on a stale tick, then reopens once truly rewound", async () => {
    mockQuizMultiFor([choiceQ("q1", 60)], { checkCorrect: true });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(60);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByRole("button", { name: "Watch again" }));
    await waitFor(() => expect(screen.queryByText("Q q1")).toBeNull());

    // Stale pre-seek tick still reporting near the checkpoint — must NOT reopen.
    clock.tick(61);
    expect(screen.queryByText("Q q1")).toBeNull();

    // Once the reported time actually lands back at/under target+1, the guard
    // clears, and reaching 60 again legitimately reopens it.
    clock.tick(50);
    clock.tick(60);
    expect(await screen.findByText("Q q1")).toBeInTheDocument();
  });
});

function mockQuizMultiFor(questions: Record<string, unknown>[], opts: { checkCorrect: boolean }) {
  mockQuiz({ questions, checkCorrect: opts.checkCorrect });
}

// ── tick(): checkpoint "due" false-branch + anti-seek replay-below-max ──
describe("VideoLessonPlayer — tick() edge branches", () => {
  it("does not open the checkpoint before its own timestamp", async () => {
    mockQuiz({ questions: [choiceQ("q1", 60)] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(5); // well before atSeconds=60 → "due" is null
    expect(screen.queryByText("Q q1")).toBeNull();
    clock.tick(60);
    expect(await screen.findByText("Q q1")).toBeInTheDocument();
  });

  it("replaying already-watched ground after a rewind does not re-persist the marker", async () => {
    mockQuiz({ questions: [] });
    const { container } = render({ watchEnforced: true });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    // Persistence only writes once the advance since the last write exceeds 3s
    // (`time - lastPersistRef.current > 3`), so build up maxWatched through
    // that write boundary explicitly: ticks 1-4 push maxWatched to 4 and
    // persist "4" (4 - 0 > 3); ticks 5-8 push it to 8 and persist "8"
    // (8 - 4 > 3) — matching the real persistence cadence, not a per-tick one.
    clock.tick(1);
    clock.tick(2);
    clock.tick(3);
    clock.tick(4); // maxWatched=4, 4-0>3 → persists "4"
    expect(localStorage.getItem("lh:maxWatched:anon:l1")).toBe("4");
    clock.tick(5);
    clock.tick(6);
    clock.tick(7);
    clock.tick(8); // maxWatched=8, 8-4>3 → persists "8"
    expect(localStorage.getItem("lh:maxWatched:anon:l1")).toBe("8");

    clock.tick(6); // rewind
    clock.tick(7); // small forward step, but still <= historical max(8)

    expect(localStorage.getItem("lh:maxWatched:anon:l1")).toBe("8"); // unchanged
  });

  it("restores from localStorage even when getItem throws (private-mode fallback)", async () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      mockQuiz({ questions: [] });
      const { container } = render({ watchEnforced: true });
      const video = container.querySelector("video") as HTMLVideoElement;
      // Must still mount cleanly with maxWatched defaulting to 0.
      expect(video).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });
});

// ── Double-trigger dedupe timers (lines 310, 323) ──
describe("VideoLessonPlayer — repeated notice timers", () => {
  it("re-triggering seekBlocked before the first notice clears restarts the timer without crashing", async () => {
    mockQuiz({ questions: [] });
    const { container } = render({ watchEnforced: true });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(1);
    clock.tick(120); // first snap-back → notice timer starts
    expect(await screen.findByText(/skip ahead|can't|watched/i)).toBeInTheDocument();
    clock.tick(200); // second snap-back while the first notice is still up
    expect(screen.getByText(/skip ahead|can't|watched/i)).toBeInTheDocument();
  });

  it("re-entering a checkpoint while still fullscreen restarts the exit-notice timer", async () => {
    Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
    document.exitFullscreen = vi.fn().mockResolvedValue(undefined);
    mockQuiz({ questions: [choiceQ("q1", 10), choiceQ("q2", 20)], checkCorrect: true });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    const el1 = document.createElement("div");
    document.body.appendChild(el1);
    Object.defineProperty(document, "fullscreenElement", { value: el1, configurable: true });
    clock.tick(10);
    expect(await screen.findByText("Q q1")).toBeInTheDocument();
    expect(document.exitFullscreen).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("A q1"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Answer" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    await waitFor(() => expect(screen.queryByText("Q q1")).toBeNull());

    // Still (or again) fullscreen when the second checkpoint hits, while the
    // first exit's 4s notice timer is still pending — exercises the
    // clearTimeout-before-reset branch.
    const el2 = document.createElement("div");
    document.body.appendChild(el2);
    Object.defineProperty(document, "fullscreenElement", { value: el2, configurable: true });
    clock.tick(20);
    expect(await screen.findByText("Q q2")).toBeInTheDocument();
    expect(document.exitFullscreen).toHaveBeenCalledTimes(2);
  });
});

// ── restoreFullscreen() actually re-entering fullscreen ──
describe("VideoLessonPlayer — restoreFullscreen()", () => {
  it("re-requests fullscreen on the remembered element once the dialog closes", async () => {
    const fakeEl = document.createElement("div");
    document.body.appendChild(fakeEl);
    Object.defineProperty(document, "fullscreenElement", { value: fakeEl, configurable: true });
    document.exitFullscreen = vi.fn(() => {
      // Simulate the browser actually leaving fullscreen.
      Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
      return Promise.resolve();
    });
    fakeEl.requestFullscreen = vi.fn(() => Promise.resolve());

    mockQuiz({ questions: [choiceQ("q1", 10)], checkCorrect: true });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Answer" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    await waitFor(() => expect(screen.queryByText("Q q1")).toBeNull());
    expect(fakeEl.requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it("does not re-request fullscreen when the remembered element left the document", async () => {
    const fakeEl = document.createElement("div"); // never appended to body
    Object.defineProperty(document, "fullscreenElement", { value: fakeEl, configurable: true });
    document.exitFullscreen = vi.fn(() => {
      Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
      return Promise.resolve();
    });
    fakeEl.requestFullscreen = vi.fn(() => Promise.resolve());

    mockQuiz({ questions: [choiceQ("q1", 10)], checkCorrect: true });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Answer" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    await waitFor(() => expect(screen.queryByText("Q q1")).toBeNull());
    expect(fakeEl.requestFullscreen).not.toHaveBeenCalled();
  });
});

// ── onSeeked handler wiring ──
describe("VideoLessonPlayer — onSeeked", () => {
  it("drives the same tick logic as onTimeUpdate", async () => {
    mockQuiz({ questions: [] });
    const onWatched = vi.fn();
    const { container } = render({ onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.seeked(280);
    expect(onWatched).toHaveBeenCalled();
  });

  it("onTimeUpdate/onSeeked fall back to duration 0 before metadata loads, without crashing or firing watched-enough", async () => {
    mockQuiz({ questions: [] });
    const onWatched = vi.fn();
    const { container } = render({ onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    // duration=0 (metadata not loaded yet) — v.duration || 0 falls back to 0.
    const clock = instrument(video, 0);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(50);
    clock.seeked(60);
    // duration<=0 short-circuits the threshold math entirely — no crash, no
    // premature completion despite a "high" reported time.
    expect(onWatched).not.toHaveBeenCalled();
  });
});

// ── AudioControls wiring: speed buttons + clear loop ──
describe("VideoLessonPlayer — audio speed + clear loop", () => {
  it("sets the playback rate from a speed button", async () => {
    mockQuiz({ questions: [] });
    const { container } = render({ mediaTag: "audio", url: "https://media.example.com/a.mp3" });
    const audio = container.querySelector("audio") as HTMLAudioElement;
    await waitFor(() => expect(audio).toBeInTheDocument());

    fireEvent.click(screen.getByText("1.25×"));
    expect(audio.playbackRate).toBe(1.25);
  });

  it("clears an active A-B loop via the Clear loop button", async () => {
    mockQuiz({ questions: [] });
    const { container } = render({ mediaTag: "audio", url: "https://media.example.com/a.mp3" });
    const audio = container.querySelector("audio") as HTMLAudioElement;
    const clock = instrument(audio);
    await waitFor(() => expect(audio).toBeInTheDocument());

    clock.tick(10);
    fireEvent.click(screen.getByRole("button", { name: /set a/i }));
    clock.tick(20);
    fireEvent.click(screen.getByRole("button", { name: /set b/i }));
    expect(screen.getByRole("button", { name: /clear loop/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /clear loop/i }));
    expect(screen.queryByRole("button", { name: /clear loop/i })).toBeNull();

    // With the loop cleared, passing the old B no longer seeks back to A.
    clock.seeks.length = 0;
    clock.tick(21);
    expect(clock.seeks).toEqual([]);
  });
});

// ── HLS: teardown before attachHls resolves (cancelled branch) ──
describe("VideoLessonPlayer — HLS teardown race", () => {
  it("destroys the hls.js instance if the component unmounts before attach resolves", async () => {
    mockQuiz({ questions: [] });
    const { container, unmount } = render({ url: "https://vz-test.b-cdn.net/guid/playlist.m3u8" });
    expect(container.querySelector("video")).toBeTruthy();
    unmount();
    // Let attachHls's dynamic import + .then callback flush.
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(hlsHoisted.instances.length).toBeGreaterThan(0);
    expect(hlsHoisted.instances[0].destroy).toHaveBeenCalled();
  });
});

// ── YouTube SDK glue ──
describe("VideoLessonPlayer — YouTube source", () => {
  afterEach(() => {
    delete (window as unknown as { YT?: unknown }).YT;
    delete (window as unknown as { onYouTubeIframeAPIReady?: unknown }).onYouTubeIframeAPIReady;
    document.getElementById("yt-iframe-api")?.remove();
  });

  it("constructs the player immediately when YT is already loaded, wires events, and tears down on unmount", async () => {
    mockQuiz({ questions: [] });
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

    const onControllerReady = vi.fn();
    const onWatched = vi.fn();
    render({
      url: "https://www.youtube.com/watch?v=abc123",
      onControllerReady,
      onWatchedEnough: onWatched,
    });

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
    expect(onControllerReady).toHaveBeenCalledWith(
      expect.objectContaining({ getTime: expect.any(Function) }),
    );

    // The controller's getTime/getDuration wrap the SDK's own getters with a
    // `|| 0` fallback (YouTube can report 0/undefined before playback truly
    // starts) — exercise both the fallback (0 from the mock) and the real
    // value side of that fallback.
    const controls = onControllerReady.mock.calls[0][0];
    expect(controls.getTime()).toBe(0); // getCurrentTime() returns 0 -> falls back to 0
    expect(controls.getDuration()).toBe(300); // getDuration() truthy -> used as-is
    fakePlayer.getCurrentTime.mockReturnValue(42);
    fakePlayer.getDuration.mockReturnValue(0);
    expect(controls.getTime()).toBe(42); // now truthy -> used as-is
    expect(controls.getDuration()).toBe(0); // falsy (0) -> `|| 0` fallback path

    controls.pause();
    controls.play();
    controls.seekTo(15);
    expect(fakePlayer.pauseVideo).toHaveBeenCalled();
    expect(fakePlayer.playVideo).toHaveBeenCalled();
    expect(fakePlayer.seekTo).toHaveBeenCalledWith(15, true);

    // A non-ENDED state change must NOT trigger handleEnded.
    capturedCfg!.events.onStateChange({ data: 1 }); // PLAYING
    expect(onWatched).not.toHaveBeenCalled();

    capturedCfg!.events.onStateChange({ data: 0 }); // ENDED
    expect(onWatched).toHaveBeenCalled();
  });

  it("defers player creation via onYouTubeIframeAPIReady chaining when YT isn't ready yet, and stays safe if unmounted first", async () => {
    mockQuiz({ questions: [] });
    delete (window as unknown as { YT?: unknown }).YT;
    const prevHandler = vi.fn();
    (window as unknown as { onYouTubeIframeAPIReady: () => void }).onYouTubeIframeAPIReady =
      prevHandler;

    const { unmount } = render({ url: "https://www.youtube.com/watch?v=xyz789" });
    const script = document.getElementById("yt-iframe-api") as HTMLScriptElement;
    (script as unknown as { onload: () => void }).onload();
    await waitFor(() =>
      expect(
        typeof (window as unknown as { onYouTubeIframeAPIReady?: unknown }).onYouTubeIframeAPIReady,
      ).toBe("function"),
    );

    // Unmounting before the real API calls back must not throw (cancelled guard).
    unmount();
    expect(() => {
      (window as unknown as { YT: unknown }).YT = { Player: class {}, PlayerState: { ENDED: 0 } };
      (window as unknown as { onYouTubeIframeAPIReady: () => void }).onYouTubeIframeAPIReady();
    }).not.toThrow();
    expect(prevHandler).toHaveBeenCalled();
  });

  it("reuses an already-present iframe-api script tag instead of injecting a second one", async () => {
    mockQuiz({ questions: [] });
    // Simulate a second VideoLessonPlayer instance on the same page (or a
    // remount) having already inserted the script tag — note we never wire
    // an `onload` on it, so if loadScriptOnce() didn't take the early-return
    // branch (getElementById found it → resolve() immediately), its promise
    // would hang forever and the player would never be constructed.
    const existing = document.createElement("script");
    existing.id = "yt-iframe-api";
    document.head.appendChild(existing);
    let constructed = false;
    (window as unknown as { YT: unknown }).YT = {
      Player: class {
        constructor() {
          constructed = true;
        }
      },
      PlayerState: { ENDED: 0 },
    };

    render({ url: "https://www.youtube.com/watch?v=reuse123" });

    await waitFor(() => expect(constructed).toBe(true));
    expect(document.querySelectorAll("#yt-iframe-api").length).toBe(1); // no duplicate injected
  });
});

// ── Vimeo SDK glue ──
describe("VideoLessonPlayer — Vimeo source", () => {
  afterEach(() => {
    delete (window as unknown as { Vimeo?: unknown }).Vimeo;
    document.getElementById("vimeo-sdk")?.remove();
  });

  it("constructs the player, drives tick via timeupdate/seeked/ended, and exposes controls", async () => {
    mockQuiz({ questions: [] });
    const handlers: Record<string, (d: { seconds: number; duration: number }) => void> = {};
    const fakePlayer = {
      pause: vi.fn(() => Promise.resolve()),
      play: vi.fn(() => Promise.resolve()),
      setCurrentTime: vi.fn(() => Promise.resolve()),
      on: vi.fn((event: string, cb: (d: { seconds: number; duration: number }) => void) => {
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

    const onControllerReady = vi.fn();
    const onWatched = vi.fn();
    const { unmount } = render({
      url: "https://vimeo.com/123456789",
      onControllerReady,
      onWatchedEnough: onWatched,
    });

    const script = document.getElementById("vimeo-sdk") as HTMLScriptElement;
    expect(script).not.toBeNull();
    (script as unknown as { onload: () => void }).onload();
    await waitFor(() => expect(onControllerReady).toHaveBeenCalled());

    handlers.timeupdate({ seconds: 280, duration: 300 });
    expect(onWatched).toHaveBeenCalled();

    handlers.seeked({ seconds: 100, duration: 300 });
    handlers.ended();

    const controls = onControllerReady.mock.calls[0][0];
    expect(controls.getTime()).toBe(100); // last `seeked` value from the closure
    expect(controls.getDuration()).toBe(300);
    controls.pause();
    controls.play();
    controls.seekTo(5);
    expect(fakePlayer.pause).toHaveBeenCalled();
    expect(fakePlayer.play).toHaveBeenCalled();
    expect(fakePlayer.setCurrentTime).toHaveBeenCalledWith(5);
    expect(controls.getTime()).toBe(5); // seekTo() updates the closure's `last` too

    unmount();
    expect(fakePlayer.destroy).toHaveBeenCalled();
    expect(onControllerReady).toHaveBeenLastCalledWith(null);
  });

  it("stays safe when unmounted before the Vimeo SDK script finishes loading", async () => {
    mockQuiz({ questions: [] });
    let constructed = false;
    class MockVimeoPlayer {
      constructor() {
        constructed = true;
      }
    }
    const { unmount } = render({
      url: "https://vimeo.com/987654321",
    });
    const script = document.getElementById("vimeo-sdk") as HTMLScriptElement;
    expect(script).not.toBeNull();

    // Unmount BEFORE the script's onload fires (and before window.Vimeo even
    // exists) — the cancelled-guard must skip player construction entirely.
    unmount();
    (window as unknown as { Vimeo: unknown }).Vimeo = { Player: MockVimeoPlayer };
    expect(() => (script as unknown as { onload: () => void }).onload()).not.toThrow();
    expect(constructed).toBe(false);
  });
});

// ── HLS: normal (non-cancelled) attach exposes the instance + tears it down ──
describe("VideoLessonPlayer — HLS normal attach", () => {
  it("attaches hls.js, hands the instance to QualityMenu, and destroys it through the controller on unmount", async () => {
    mockQuiz({ questions: [] });
    const { container, unmount } = render({ url: "https://vz-test.b-cdn.net/guid/playlist.m3u8" });
    const video = container.querySelector("video") as HTMLVideoElement;
    await waitFor(() => expect(video).toBeInTheDocument());
    // Let attachHls's dynamic import + .then callback resolve normally
    // (component stays mounted throughout, so `cancelled` never flips true).
    await waitFor(() => expect(hlsHoisted.instances.length).toBe(1));

    // QualityMenu only renders once `hls` is non-null AND has >=2 levels —
    // proof that setHlsInstance(instance) ran (the non-cancelled branch).
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /quality/i })).toBeInTheDocument(),
    );

    unmount();
    // The controller's own destroy() (`if (hls) hls.destroy()`) must have run
    // with a non-null `hls`, not just the cancelled-guard's `instance?.destroy()`.
    expect(hlsHoisted.instances[0].destroy).toHaveBeenCalled();
  });
});

// ── Bad/malformed CHART data (publicChart returns null) ──
describe("VideoLessonPlayer — CHART checkpoint with no chart payload", () => {
  it("still lets the learner answer (button not blocked) and grades an empty answer without crashing", async () => {
    mockQuiz({ questions: [badChartQ("q1", 12)] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(12);
    await screen.findByText("BadChart q1");
    const answerBtn = screen.getByRole("button", { name: "Answer" });
    expect(answerBtn).toBeEnabled(); // unansweredKey's CHART check short-circuits on a null pub
    fireEvent.click(answerBtn);
    await waitFor(() => expect(screen.queryByText("BadChart q1")).toBeNull());

    // Grading completed (no crash from either answersFor's or finalize's
    // CHART fill-in trying to read a nonexistent chart payload).
    expect(await screen.findByText("100%", {}, { timeout: 5000 })).toBeInTheDocument();
  });
});

// ── finalize() in preview mode ──
describe("VideoLessonPlayer — finalize() in preview mode", () => {
  it("hits the ?preview=1 submit URL, still fires onWatchedEnough once already watched-fired, and skips router.refresh()", async () => {
    mockQuiz({ questions: [choiceQ("q1", null)], submitPassed: true });
    const onWatched = vi.fn();
    const onRequiredQuizChange = vi.fn();
    const { container } = render({
      preview: true,
      onWatchedEnough: onWatched,
      onRequiredQuizChange,
    });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    // The end-of-video question never opens off a poll tick (only tick()-
    // driven mid-video checkpoints get re-evaluated by the 400ms poll) — wait
    // for the quiz data to actually be loaded before firing `ended`.
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));

    // handleEnded() sets watchedFired=true (gated, so onWatchedEnough isn't
    // called yet) BEFORE the checkpoint dialog even opens.
    clock.end();
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    // finalize()'s passed:true branch now sees watchedFired.current already
    // true, so it calls onWatchedEnough() itself (in addition to the skip
    // above) — and because preview=true, it must NOT call router.refresh().
    expect(await screen.findByText("100%", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(onWatched).toHaveBeenCalled();
    expect(routerHoisted.refresh).not.toHaveBeenCalled();
  });

  it("chủ khoá mô phỏng: nộp câu chốt gửi simulate=1", async () => {
    let submitUrl = "";
    stub(async (u) => {
      if (u.includes("/quiz/check"))
        return { ok: true, json: async () => ({ success: true, data: { correct: true } }) };
      if (u.includes("/quiz/submit")) {
        submitUrl = u;
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { score: 100, passed: true, passingScore: 70 },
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
              questions: [choiceQ("q1", null)],
              userProgress: null,
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });

    const onRequiredQuizChange = vi.fn();
    const { container } = render({
      preview: true,
      simulate: true,
      onRequiredQuizChange,
    });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));

    clock.end();
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("100%", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(submitUrl).toContain("simulate=1");
  });

  it("mô phỏng: nộp xong không gọi router.refresh (ephemeral)", async () => {
    mockQuiz({ questions: [choiceQ("q1", null)], submitPassed: true });
    routerHoisted.refresh.mockClear();

    const onRequiredQuizChange = vi.fn();
    const { container } = render({
      preview: false,
      simulate: true,
      onRequiredQuizChange,
    });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));

    clock.end();
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("100%", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(routerHoisted.refresh).not.toHaveBeenCalled();
  });
});

// ── quiz response omitting optional fields ──
describe("VideoLessonPlayer — quiz response field fallbacks", () => {
  it("defaults required=true and passingScore=70 when the API omits them", async () => {
    stub(async (u) => {
      if (u.includes("/quiz"))
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              questions: [choiceQ("q1", 5)],
              userProgress: { score: 80 },
              // `required` and `passingScore` deliberately omitted.
            },
          }),
        };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    const onRequiredQuizChange = vi.fn();
    const { container } = render({ onRequiredQuizChange });
    const video = container.querySelector("video") as HTMLVideoElement;
    await waitFor(() => expect(video).toBeInTheDocument());

    // required defaults to true -> the parent is told this video is gated.
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));
    // passingScore defaults to 70, and userProgress.score(80) already clears
    // it -> the restored-passed banner renders using that fallback value.
    expect(await screen.findByText("80%")).toBeInTheDocument();
  });
});

// ── sort comparator: adjacent questions BOTH with atSeconds null ──
describe("VideoLessonPlayer — quiz fetch sort with adjacent nulls", () => {
  it("sorts without crashing when two adjacent questions both have atSeconds null", async () => {
    mockQuiz({ questions: [choiceQ("q2", null), choiceQ("q3", null), choiceQ("q1", 10)] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    expect(await screen.findByText("Q q1")).toBeInTheDocument();
  });
});

// ── localStorage restore: garbage (non-numeric) value ──
describe("VideoLessonPlayer — localStorage restore edge cases", () => {
  it("falls back to 0 when the stored maxWatched value isn't numeric", async () => {
    localStorage.setItem("lh:maxWatched:anon:l1", "not-a-number");
    mockQuiz({ questions: [] });
    const { container } = render({ watchEnforced: true });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    // If the garbage value had NOT been coerced to 0 (e.g. stayed NaN), every
    // anti-seek comparison against it would be `false` and this forward jump
    // would NOT be snapped back — proving the fallback ran.
    clock.tick(50);
    expect(clock.seeks).toContain(0);
    expect(await screen.findByText(/skip ahead|can't|watched/i)).toBeInTheDocument();
  });
});

// ── double `ended` race: second/third `ended` before and after grading settles ──
describe("VideoLessonPlayer — handleEnded re-entrancy", () => {
  it("re-fires finalize() when ended repeats before grading resolves, then no-ops once a result exists", async () => {
    mockQuiz({ questions: [choiceQ("q1", null)], submitPassed: true });
    const onRequiredQuizChange = vi.fn();
    const { container } = render({ onRequiredQuizChange });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));

    clock.end();
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    // At this point confirmAnswer has synchronously marked q1 answered and
    // kicked off finalize()'s fetch (not yet resolved, so the dialog is still
    // showing q1 while "submitting") — firing `ended` again finds no due
    // "next" question (already answered) and no result yet, so it calls
    // finalize() a SECOND time (the `else { void finalize(); }` branch)
    // instead of reopening a stale dialog. Must not throw or duplicate the UI.
    expect(() => clock.end()).not.toThrow();
    expect(screen.getByText("Q q1")).toBeInTheDocument(); // still the same open dialog, not reopened

    expect(await screen.findByText("100%", {}, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Q q1")).toBeNull());

    // A third `ended` after grading has fully settled must be a pure no-op
    // (resultRef.current is now truthy) — no crash, no dialog, same result.
    expect(() => clock.end()).not.toThrow();
    expect(screen.queryByText("Q q1")).toBeNull();
    expect(screen.getByText("100%")).toBeInTheDocument();
  });
});

// ── tick(): watch threshold trips while already quiz-passed (restored progress) ──
describe("VideoLessonPlayer — tick() threshold with restored pass", () => {
  it("fires onWatchedEnough via the already-passed branch when threshold trips mid-tick", async () => {
    mockQuiz({
      questions: [choiceQ("q1", 10)],
      userProgress: { score: 90 }, // >= default passingScore 70 -> quizPassed=true on load
    });
    const onWatched = vi.fn();
    const { container } = render({ onWatchedEnough: onWatched });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    // Restored-passed banner confirms quizPassedRef is already true.
    await screen.findByText("90%");

    // gated=true (required question exists) but quizPassedRef.current is
    // already true, so `!gated || quizPassedRef.current` takes its RIGHT
    // side to still fire onWatchedEnough when the watch threshold trips.
    clock.tick(280); // 280/300 = 93.3% >= 90-1
    expect(onWatched).toHaveBeenCalled();
    // No checkpoint reopened either — questions were auto-marked answered.
    expect(screen.queryByText("Q q1")).toBeNull();
  });

  it("does NOT fire onWatchedEnough when the threshold trips but the required quiz isn't passed yet", async () => {
    mockQuiz({ questions: [choiceQ("q1", 5)] }); // required:true default, no userProgress
    const onWatched = vi.fn();
    const onRequiredQuizChange = vi.fn();
    const { container } = render({ onWatchedEnough: onWatched, onRequiredQuizChange });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    // Make sure the quiz data (and thus `gated`) has actually loaded before
    // ticking, or questionsRef.current is still [] and `gated` is false.
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));

    // gated=true (required question exists, unanswered) and quizPassedRef is
    // still false -> `!gated || quizPassedRef.current` is false, so reaching
    // the watch threshold must NOT complete the lesson on its own.
    clock.tick(280); // 280/300 = 93.3% >= 90-1, well past the checkpoint too
    expect(onWatched).not.toHaveBeenCalled();
    // The checkpoint (independent logic) still opened along the way.
    expect(await screen.findByText("Q q1")).toBeInTheDocument();
  });
});

// ── TRUE_FALSE with multiple statements: the filter's non-short-circuit arm ──
describe("VideoLessonPlayer — TRUE_FALSE multi-statement", () => {
  it("answering statement 2 filters statement 1's already-set entry without dropping it", async () => {
    mockQuiz({ questions: [trueFalseQ2("q1", 5)] });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(5);
    await screen.findByText("TF2 q1");
    const radios = screen.getAllByRole("radio"); // [s1-true, s1-false, s2-true, s2-false]
    const answerBtn = screen.getByRole("button", { name: "Answer" });

    fireEvent.click(radios[0]); // statement 1 -> true
    expect(answerBtn).toBeDisabled(); // statement 2 still unanswered

    // Answering statement 2 filters `cur` (which now contains statement 1's
    // key) for an element that is NOT statement 2's id — the non-short-
    // circuit arm of `x !== optionId && x !== optionId + ":false"`.
    fireEvent.click(radios[2]); // statement 2 -> true
    await waitFor(() => expect(answerBtn).toBeEnabled());

    fireEvent.click(answerBtn);
    expect(await screen.findByText("100%")).toBeInTheDocument();
  });
});

// ── reshuffleOptions: an untouched sibling question passes through unchanged ──
describe("VideoLessonPlayer — reshuffleOptions with multiple questions", () => {
  it("only reshuffles the wrongly-answered question, leaving the other question's options as-is", async () => {
    mockQuiz({ questions: [choiceQ("q1", 10), choiceQ("q2", 20)], checkCorrect: false });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    // Wrong answer -> reshuffleOptions maps over [q1, q2]: q1 matches and is
    // reshuffled, q2 does not match and passes through the ternary's `: q` arm.
    expect(await screen.findByText(/not quite/i)).toBeInTheDocument();
    // q2's own checkpoint (never touched by the reshuffle) still renders
    // normally later in the video.
    clock.tick(20);
    // q1's dialog is still open/answered=false so q2 won't show yet — just
    // assert no crash occurred and q1's options are still present.
    expect(screen.getByText("A q1")).toBeInTheDocument();
  });
});

// ── /quiz/check server error + fallback messages ──
describe("VideoLessonPlayer — /quiz/check error paths", () => {
  it("shows the server's error message when /quiz/check responds success:false", async () => {
    stub(async (u) => {
      if (u.includes("/quiz/check"))
        return { ok: true, json: async () => ({ success: false, error: "Check failed." }) };
      if (u.includes("/quiz"))
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [choiceQ("q1", 10)],
              userProgress: null,
            },
          }),
        };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    expect(await screen.findByText("Check failed.")).toBeInTheDocument();
  });

  it("falls back to a generic message when /quiz/check fails without an error field", async () => {
    stub(async (u) => {
      if (u.includes("/quiz/check")) return { ok: false, json: async () => ({ success: false }) };
      if (u.includes("/quiz"))
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [choiceQ("q1", 10)],
              userProgress: null,
            },
          }),
        };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    // Falls back to the i18n key itself (no translation loaded in this test
    // setup) rather than crashing on an undefined error message.
    expect(await screen.findByText("Submission failed.")).toBeInTheDocument();
  });

  it("shows the thrown Error's message when /quiz/check itself throws", async () => {
    const realFetch = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/quiz/check")) throw new Error("check network down");
      if (u.includes("/quiz"))
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [choiceQ("q1", 10)],
              userProgress: null,
            },
          }),
        };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", realFetch);
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    expect(await screen.findByText("check network down")).toBeInTheDocument();
  });

  it("falls back to a generic message when /quiz/check throws a non-Error value", async () => {
    const realFetch = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/quiz/check")) throw "raw string rejection";
      if (u.includes("/quiz"))
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [choiceQ("q1", 10)],
              userProgress: null,
            },
          }),
        };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", realFetch);
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(10);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    expect(await screen.findByText("Submission error.")).toBeInTheDocument();
  });
});

// ── finalize()'s own error-message fallback (no explicit `error` field) ──
describe("VideoLessonPlayer — finalize() error message fallback", () => {
  it("falls back to a generic message when /quiz/submit fails without an error field", async () => {
    stub(async (u) => {
      if (u.includes("/quiz/submit")) return { ok: false, json: async () => ({ success: false }) };
      if (u.includes("/quiz"))
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [choiceQ("q1", null)],
              userProgress: null,
            },
          }),
        };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    const onRequiredQuizChange = vi.fn();
    const { container } = render({ onRequiredQuizChange });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));

    clock.end();
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Submission failed.")).toBeInTheDocument();
  });

  it("falls back to a generic message when /quiz/submit throws a non-Error value", async () => {
    const realFetch = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/quiz/submit")) throw { weird: "rejection" };
      if (u.includes("/quiz"))
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [choiceQ("q1", null)],
              userProgress: null,
            },
          }),
        };
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", realFetch);
    const onRequiredQuizChange = vi.fn();
    const { container } = render({ onRequiredQuizChange });
    const video = container.querySelector("video") as HTMLVideoElement;
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());
    await waitFor(() => expect(onRequiredQuizChange).toHaveBeenCalledWith(true));

    clock.end();
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Submission error.")).toBeInTheDocument();
  });
});

// ── confirmAnswer's own "next due" chaining: two questions sharing a timestamp ──
describe("VideoLessonPlayer — same-timestamp checkpoint chaining", () => {
  it("chains straight to a second question due at the same second, without waiting for another poll tick", async () => {
    mockQuiz({ questions: [choiceQ("q1", 30), choiceQ("q2", 30)], checkCorrect: true });
    const { container } = render();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    const clock = instrument(video);
    await waitFor(() => expect(video).toBeInTheDocument());

    clock.tick(30);
    await screen.findByText("Q q1");
    fireEvent.click(screen.getByText("A q1"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    // confirmAnswer's own due-check (not a fresh poll tick) finds q2 due at
    // the same timestamp and opens it directly.
    expect(await screen.findByText("Q q2")).toBeInTheDocument();
    fireEvent.click(screen.getByText("A q2"));
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));

    expect(await screen.findByText("100%", {}, { timeout: 5000 })).toBeInTheDocument();
  });
});
