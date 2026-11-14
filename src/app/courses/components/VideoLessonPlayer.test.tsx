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
    // attachHls reads Events/DefaultConfig statics and picks a start level off
    // `levels` on MANIFEST_PARSED — the stub must carry them or it throws.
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

const IMG = "https://cdn.example.com/bang-thong-ke.png";

/** Serve one in-video checkpoint question from GET /api/lessons/:id/quiz. */
function mockQuiz(question: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("/quiz")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { passingScore: 70, required: true, questions: [question], userProgress: null },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }),
  );
}

// Fires once the questions have loaded — the signal that the player's refs are
// populated, so firing "ended" will actually open a checkpoint.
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

/** Reaching the end of the video opens the first unanswered required question. */
async function openCheckpoint(container: HTMLElement) {
  const video = container.querySelector("video");
  expect(video).not.toBeNull();
  await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));
  fireEvent.ended(video as HTMLVideoElement);
  expect(await screen.findByText("Quick question")).toBeInTheDocument();
}

beforeEach(() => {
  vi.clearAllMocks();
});

// The customer's report: a teacher attaches an image to an in-video question and
// the learner sees the question with no image. The checkpoint dialog used to be a
// second, choice-only renderer that dropped mediaUrl/mediaKind and `data` entirely.
describe("VideoLessonPlayer — in-video checkpoint dialog", () => {
  it("renders the image attached to a multiple-choice question's prompt", async () => {
    mockQuiz({
      id: "q1",
      prompt: "Tổng số quả cam đã được đóng gói là bao nhiêu quả?",
      type: "SINGLE_CHOICE",
      points: 10,
      atSeconds: 120,
      mediaUrl: IMG,
      mediaKind: "IMAGE",
      data: null,
      options: [
        { id: "o1", text: "99 quả" },
        { id: "o2", text: "100 quả" },
      ],
    });

    const { container } = renderPlayer();
    await openCheckpoint(container);

    const img = document.querySelector(`img[src="${IMG}"]`);
    expect(img).not.toBeNull();
    expect(screen.getByText("100 quả")).toBeInTheDocument();
  });

  it("renders an image attached to an ANSWER option", async () => {
    mockQuiz({
      id: "q1",
      prompt: "Chọn biểu đồ đúng",
      type: "SINGLE_CHOICE",
      points: 10,
      atSeconds: 60,
      mediaUrl: null,
      mediaKind: null,
      data: null,
      options: [
        { id: "o1", text: "Biểu đồ A", mediaUrl: IMG, mediaKind: "IMAGE" },
        { id: "o2", text: "Biểu đồ B" },
      ],
    });

    const { container } = renderPlayer();
    await openCheckpoint(container);

    expect(document.querySelector(`img[src="${IMG}"]`)).not.toBeNull();
  });

  // The worse half of the bug: a FILL_BLANK checkpoint rendered the raw "<1>"/"<2>"
  // markers with NO inputs at all, so `answers` stayed empty, the "Trả lời" button
  // never enabled, and a required quiz hard-blocked the learner.
  it("renders a FILL_BLANK question's image and one input per blank", async () => {
    mockQuiz({
      id: "q1",
      prompt: "Tháng 1 cửa hàng bán được <1> quyển truyện tranh và <2> quyển sách khoa học",
      type: "FILL_BLANK",
      points: 10,
      atSeconds: 220,
      mediaUrl: IMG,
      mediaKind: "IMAGE",
      data: { blankCount: 2 },
      options: [],
    });

    const { container } = renderPlayer();
    await openCheckpoint(container);

    // The image the teacher attached.
    expect(document.querySelector(`img[src="${IMG}"]`)).not.toBeNull();

    // One input per blank — and the raw markers are gone from the rendered text.
    expect(screen.getByLabelText("blank 1")).toBeInTheDocument();
    expect(screen.getByLabelText("blank 2")).toBeInTheDocument();
    expect(screen.queryByText(/<1>/)).toBeNull();
  });

  it("keeps the answer button disabled until every blank is filled", async () => {
    mockQuiz({
      id: "q1",
      prompt: "Tháng 1 bán được <1> quyển truyện tranh và <2> quyển sách khoa học",
      type: "FILL_BLANK",
      points: 10,
      atSeconds: 220,
      mediaUrl: null,
      mediaKind: null,
      data: { blankCount: 2 },
      options: [],
    });

    const { container } = renderPlayer();
    await openCheckpoint(container);

    const answerBtn = screen.getByRole("button", { name: "Answer" });
    expect(answerBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText("blank 1"), { target: { value: "500" } });
    expect(answerBtn).toBeDisabled(); // still one blank short

    fireEvent.change(screen.getByLabelText("blank 2"), { target: { value: "270" } });
    await waitFor(() => expect(answerBtn).toBeEnabled());
  });
});

/** Serve several checkpoints, and always grade `/quiz/check` correct. */
function mockQuizMulti(questions: Record<string, unknown>[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/quiz/check")) {
        return { ok: true, json: async () => ({ success: true, data: { correct: true } }) };
      }
      if (u.includes("/quiz/submit")) {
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
            data: { passingScore: 70, required: true, questions, userProgress: null },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }),
  );
}

/** Set the <video>'s clock and fire the timeupdate that drives the tick. */
function seekTo(video: HTMLVideoElement, time: number, duration: number) {
  Object.defineProperty(video, "currentTime", { value: time, configurable: true });
  Object.defineProperty(video, "duration", { value: duration, configurable: true });
  fireEvent.timeUpdate(video);
}

function choice(id: string, atSeconds: number, prompt: string) {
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

// The customer's report: only the first checkpoint fired at its second; every
// later checkpoint popped up immediately after it was answered, ignoring its own
// timestamp — because answering chained blindly to the next unanswered question.
describe("VideoLessonPlayer — checkpoints fire at their own timestamp", () => {
  it("does not open a later checkpoint until playback reaches its second", async () => {
    mockQuizMulti([choice("q1", 60, "Câu một"), choice("q2", 120, "Câu hai")]);

    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    // play()/pause() aren't implemented in jsdom — the resumed controller needs them.
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    // Reach 60s → Q1 opens, Q2 stays closed.
    seekTo(video, 60, 300);
    expect(await screen.findByText("Câu một")).toBeInTheDocument();
    expect(screen.queryByText("Câu hai")).toBeNull();

    // Answer Q1 correctly.
    fireEvent.click(screen.getAllByRole("radio")[0]);
    const answerBtn = screen.getByRole("button", { name: "Answer" });
    await waitFor(() => expect(answerBtn).toBeEnabled());
    fireEvent.click(answerBtn);

    // Q1 closes — and Q2 must NOT cascade in (playback is still at 60s < 120s).
    await waitFor(() => expect(screen.queryByText("Câu một")).toBeNull());
    expect(screen.queryByText("Câu hai")).toBeNull();

    // Only once playback reaches 120s does Q2 open.
    seekTo(video, 120, 300);
    expect(await screen.findByText("Câu hai")).toBeInTheDocument();
  });
});

// D-fullscreen fix: a fullscreen video paints in the browser's top layer, above
// every portaled element regardless of z-index, so the checkpoint dialog (which
// portals into document.body) used to render hidden behind it. The fix drops out
// of fullscreen right before the dialog opens and offers to restore it after.
describe("VideoLessonPlayer — exits fullscreen so the checkpoint dialog is visible", () => {
  beforeEach(() => {
    Object.defineProperty(document, "fullscreenElement", { value: null, configurable: true });
    document.exitFullscreen = vi.fn().mockResolvedValue(undefined);
  });

  it("calls exitFullscreen and shows the notice when a checkpoint opens while fullscreen", async () => {
    mockQuizMulti([choice("q1", 30, "Câu một")]);
    const fakeFullscreenEl = document.createElement("div");
    document.body.appendChild(fakeFullscreenEl);
    Object.defineProperty(document, "fullscreenElement", {
      value: fakeFullscreenEl,
      configurable: true,
    });

    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    seekTo(video, 30, 300);

    expect(await screen.findByText("Câu một")).toBeInTheDocument();
    expect(document.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(
        "Exited fullscreen to show the question. You'll return to fullscreen after you answer.",
      ),
    ).toBeInTheDocument();
  });

  it("does not touch fullscreen when no element is fullscreen at checkpoint time", async () => {
    mockQuizMulti([choice("q1", 30, "Câu một")]);
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    seekTo(video, 30, 300);

    expect(await screen.findByText("Câu một")).toBeInTheDocument();
    expect(document.exitFullscreen).not.toHaveBeenCalled();
    expect(
      screen.queryByText(
        "Exited fullscreen to show the question. You'll return to fullscreen after you answer.",
      ),
    ).toBeNull();
  });
});

describe("VideoLessonPlayer — checkpoint grading feedback", () => {
  it("shows the wrong-answer message and keeps the dialog open on an incorrect required checkpoint", async () => {
    mockQuizMulti([choice("q1", 10, "Câu một")]);
    // Override /quiz/check to grade incorrect for this test.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("/quiz/check")) {
          return { ok: true, json: async () => ({ success: true, data: { correct: false } }) };
        }
        if (u.includes("/quiz")) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                passingScore: 70,
                required: true,
                questions: [choice("q1", 10, "Câu một")],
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
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    seekTo(video, 10, 300);
    await screen.findByText("Câu một");

    fireEvent.click(screen.getAllByRole("radio")[0]);
    const answerBtn = screen.getByRole("button", { name: "Answer" });
    await waitFor(() => expect(answerBtn).toBeEnabled());
    fireEvent.click(answerBtn);

    expect(
      await screen.findByText("Not quite. Think it over and answer again to keep watching."),
    ).toBeInTheDocument();
    // The dialog stays open on the same question so the learner can retry.
    expect(screen.getByText("Câu một")).toBeInTheDocument();
  });

  it("grades a correct final checkpoint and shows the passed result", async () => {
    mockQuizMulti([choice("q1", 10, "Câu một")]);

    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    seekTo(video, 10, 300);
    await screen.findByText("Câu một");

    fireEvent.click(screen.getAllByRole("radio")[0]);
    const answerBtn = screen.getByRole("button", { name: "Answer" });
    await waitFor(() => expect(answerBtn).toBeEnabled());
    fireEvent.click(answerBtn);

    expect(await screen.findByText(/100%/)).toBeInTheDocument();
    expect(screen.queryByText("Câu một")).toBeNull();
  });

  it("(M4) khách làm checkpoint bắt buộc: không thấy thông báo đăng nhập, fetch /check mang share= và sai thì bị chặn", async () => {
    const fetchSpy = vi.fn(async (url: string) => {
      const urlStr = String(url);
      if (urlStr.endsWith("/quiz") || urlStr.includes("/quiz?")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [
                {
                  id: "q_cp",
                  prompt: "Checkpoint question",
                  type: "SINGLE_CHOICE",
                  points: 10,
                  atSeconds: 30,
                  options: [
                    { id: "o1", text: "Answer 1" },
                    { id: "o2", text: "Answer 2" },
                  ],
                },
              ],
              userProgress: null,
            },
          }),
        };
      }
      if (urlStr.includes("/quiz/check")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { correct: false },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchSpy);

    const onWatched = vi.fn();
    const { container } = renderWithProviders(
      <VideoLessonPlayer
        lessonId="l1"
        url="https://cdn.example.com/lesson.mp4"
        title="Bài học"
        watchThresholdPct={90}
        watchEnforced={false}
        completed={false}
        isAuthenticated={false}
        preview={false}
        isGuest={true}
        shareToken="guest_tok"
        onWatchedEnough={onWatched}
        onRequiredQuizChange={quizLoaded}
      />,
    );

    const video = container.querySelector("video");
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    Object.defineProperty(video, "currentTime", { value: 30, configurable: true });
    Object.defineProperty(video, "duration", { value: 100, configurable: true });
    fireEvent.timeUpdate(video as HTMLVideoElement);

    expect(await screen.findByText("Quick question")).toBeInTheDocument();

    // Khách KHÔNG thấy thông báo "Đăng nhập để làm bài"
    expect(screen.queryByText(/sign in to take|đăng nhập để làm bài/i)).not.toBeInTheDocument();

    const answerBtn = screen.getByRole("button", { name: /answer|trả lời/i });
    expect(answerBtn).toBeInTheDocument();

    const opt = screen.getByText("Answer 1");
    fireEvent.click(opt);

    fireEvent.click(answerBtn);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/quiz/check?share=guest_tok"),
        expect.objectContaining({ method: "POST" }),
      );
    });

    expect(
      await screen.findByText(/not quite|chưa chính xác|checkpointwrong/i),
    ).toBeInTheDocument();
  });

  it("(D-444) khách học thử (isGuest, không shareToken) làm checkpoint bắt buộc: được chấm qua /quiz/check không có ?share=, không hiện signInToTake", async () => {
    const quizLoaded = vi.fn();
    const fetchSpy = vi.fn(async (url: string) => {
      const urlStr = String(url);
      if (urlStr.endsWith("/quiz") || urlStr.includes("/quiz?")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [
                {
                  id: "q_cp_trial",
                  prompt: "Quick trial question",
                  type: "SINGLE_CHOICE",
                  points: 10,
                  atSeconds: 30,
                  options: [
                    { id: "o1", text: "Answer 1" },
                    { id: "o2", text: "Answer 2" },
                  ],
                },
              ],
              userProgress: null,
            },
          }),
        };
      }
      if (urlStr.includes("/quiz/check")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { correct: false },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchSpy);

    const onWatched = vi.fn();
    const { container } = renderWithProviders(
      <VideoLessonPlayer
        lessonId="l1"
        url="https://cdn.example.com/lesson.mp4"
        title="Bài học"
        watchThresholdPct={90}
        watchEnforced={false}
        completed={false}
        isAuthenticated={false}
        preview={false}
        isGuest={true}
        shareToken={null}
        onWatchedEnough={onWatched}
        onRequiredQuizChange={quizLoaded}
      />,
    );

    const video = container.querySelector("video");
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    Object.defineProperty(video, "currentTime", { value: 30, configurable: true });
    Object.defineProperty(video, "duration", { value: 100, configurable: true });
    fireEvent.timeUpdate(video as HTMLVideoElement);

    expect(await screen.findByText("Quick trial question")).toBeInTheDocument();

    // Khách học thử KHÔNG thấy thông báo "Đăng nhập để làm bài"
    expect(screen.queryByText(/sign in to take|đăng nhập để làm bài/i)).not.toBeInTheDocument();

    const answerBtn = screen.getByRole("button", { name: /answer|trả lời/i });
    expect(answerBtn).toBeInTheDocument();

    const opt = screen.getByText("Answer 1");
    fireEvent.click(opt);
    fireEvent.click(answerBtn);

    await waitFor(() => {
      // Gọi /quiz/check KHÔNG có ?share=
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\/quiz\/check$/),
        expect.objectContaining({ method: "POST" }),
      );
    });

    expect(
      await screen.findByText(/not quite|chưa chính xác|checkpointwrong/i),
    ).toBeInTheDocument();
  });

  async function runEndQuizGuestTest(
    quizProps: Record<string, unknown>,
    expectStart: boolean,
    shareToken: string | null = "guest_tok",
  ) {
    let startCalled = false;
    let startUrl = "";
    let submitUrl = "";
    let submitPayload: Record<string, unknown> | null = null;
    const quizLoaded = vi.fn();
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.endsWith("/quiz") || urlStr.includes("/quiz?")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: true,
              questions: [
                {
                  id: "q_end",
                  prompt: "Final question",
                  type: "SINGLE_CHOICE",
                  points: 10,
                  atSeconds: null,
                  options: [{ id: "o1", text: "Answer 1" }],
                },
              ],
              userProgress: null,
              ...quizProps,
            },
          }),
        };
      }
      if (urlStr.includes("/quiz/start")) {
        startCalled = true;
        startUrl = urlStr;
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              guestTicket: "signed-guest-exam-ticket",
              questions: [],
            },
          }),
        };
      }
      if (urlStr.includes("/quiz/submit")) {
        submitPayload = JSON.parse(String(init?.body || "{}"));
        submitUrl = urlStr;
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              score: 100,
              passed: true,
              passingScore: 70,
              results: [],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchSpy);

    const onWatched = vi.fn();
    const { container } = renderWithProviders(
      <VideoLessonPlayer
        lessonId="l1"
        url="https://cdn.example.com/lesson.mp4"
        title="Bài học"
        watchThresholdPct={90}
        watchEnforced={false}
        completed={false}
        isAuthenticated={false}
        preview={false}
        isGuest={true}
        shareToken={shareToken}
        onWatchedEnough={onWatched}
        onRequiredQuizChange={quizLoaded}
      />,
    );

    const video = container.querySelector("video");
    await waitFor(() => expect(quizLoaded).toHaveBeenCalledWith(true));

    fireEvent.ended(video as HTMLVideoElement);
    expect(await screen.findByText("Quick question")).toBeInTheDocument();

    const opt = screen.getByText("Answer 1");
    fireEvent.click(opt);

    const continueBtn = screen.getByRole("button", { name: /continue|tiếp tục|answer|trả lời/i });
    fireEvent.click(continueBtn);

    if (expectStart) {
      await waitFor(() => {
        expect(startCalled).toBe(true);
        if (shareToken) {
          expect(startUrl).toContain(`/quiz/start?share=${encodeURIComponent(shareToken)}`);
        } else {
          expect(startUrl).toMatch(/\/quiz\/start$/);
          expect(startUrl).not.toContain("share=");
        }
      });
      await waitFor(() => {
        expect(submitPayload?.guestTicket).toBe("signed-guest-exam-ticket");
        if (shareToken) {
          expect(submitUrl).toContain(`share=${encodeURIComponent(shareToken)}`);
        } else {
          expect(submitUrl).not.toContain("share=");
        }
      });
    } else {
      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.stringContaining("/quiz/submit"),
          expect.anything(),
        );
      });
      expect(startCalled).toBe(false);
      expect(submitPayload?.guestTicket).toBeUndefined();
    }
  }

  it("(C4) quiz cuối video CHỈ có poolSize: 3 ⇒ gọi /start và gửi guestTicket", async () => {
    await runEndQuizGuestTest({ poolSize: 3 }, true);
  });

  it("(D-444 S2) khách học thử (isGuest true, shareToken null), quiz cuối video là bài thi ⇒ gọi /start không kèm share để lấy vé rồi nộp kèm vé", async () => {
    await runEndQuizGuestTest({ poolSize: 3 }, true, null);
  });

  it("(C4) quiz cuối video CHỈ có shuffleOptions: true ⇒ gọi /start và gửi guestTicket", async () => {
    await runEndQuizGuestTest({ shuffleOptions: true }, true);
  });

  it("(C4) quiz cuối video là quiz thường (không exam) ⇒ KHÔNG gọi /start", async () => {
    await runEndQuizGuestTest(
      {
        poolSize: 0,
        shuffleQuestions: false,
        shuffleOptions: false,
        timeLimitSeconds: null,
      },
      false,
    );
  });
});

describe("audio media (D-192)", () => {
  it("renders an <audio> element when mediaTag=audio", () => {
    mockQuiz(choice("q1", 10, "Câu một"));
    const { container } = renderWithProviders(
      <VideoLessonPlayer
        lessonId="l1"
        url="https://media.example.com/audio/a.mp3"
        title="Listening 1"
        watchThresholdPct={90}
        watchEnforced={false}
        completed={false}
        isAuthenticated
        preview={false}
        onWatchedEnough={vi.fn()}
        mediaTag="audio"
      />,
    );
    expect(container.querySelector("audio")).toBeTruthy();
    expect(container.querySelector("video")).toBeNull();
  });

  /**
   * Set B is enabled the moment a loop A exists and never checks `b > a`, so a
   * learner could Set A at 60s, rewind (backward seeks are always allowed), then
   * Set B at 10s. The tick then matched `time >= loop.b` on EVERY tick and seeked
   * back to A forever — pinning playback at 60s. Worse, that guard early-returns,
   * so the checkpoint and watch-threshold logic below it never ran and the lesson
   * could never be completed. `a === b` (double-click) did the same.
   */
  it("ignores a loop B that is not after A, so playback is never pinned", () => {
    mockQuiz(choice("q1", 10, "Câu một"));
    const { container } = renderWithProviders(
      <VideoLessonPlayer
        lessonId="l1"
        url="https://media.example.com/audio/a.mp3"
        title="Listening 1"
        watchThresholdPct={90}
        watchEnforced={false}
        completed={false}
        isAuthenticated
        preview={false}
        onWatchedEnough={vi.fn()}
        mediaTag="audio"
      />,
    );
    const audio = container.querySelector("audio") as HTMLAudioElement;

    // A settable clock, so we can observe the seek the tick would perform.
    let now = 0;
    const seeks: number[] = [];
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      get: () => now,
      set: (v: number) => {
        seeks.push(v);
        now = v;
      },
    });
    Object.defineProperty(audio, "duration", { value: 300, configurable: true });

    now = 60;
    fireEvent.click(screen.getByText("Set A"));
    now = 10; // learner rewinds, then marks B behind A
    fireEvent.click(screen.getByText("Set B"));

    seeks.length = 0;
    now = 11;
    fireEvent.timeUpdate(audio);

    expect(seeks).toEqual([]); // must NOT be yanked back to 60
  });

  it("allows free seeking when completed=true even if watchEnforced=true (test #13)", () => {
    mockQuiz(choice("q1", 10, "Câu một"));
    const { container } = renderWithProviders(
      <VideoLessonPlayer
        lessonId="l1"
        url="https://media.example.com/audio/a.mp3"
        title="Listening 1"
        watchThresholdPct={90}
        watchEnforced={true}
        completed={true}
        isAuthenticated
        preview={false}
        onWatchedEnough={vi.fn()}
        mediaTag="audio"
      />,
    );
    const audio = container.querySelector("audio") as HTMLAudioElement;
    let now = 0;
    const seeks: number[] = [];
    Object.defineProperty(audio, "currentTime", {
      configurable: true,
      get: () => now,
      set: (v: number) => {
        seeks.push(v);
        now = v;
      },
    });
    Object.defineProperty(audio, "duration", { value: 300, configurable: true });

    // Tua tự do về phía trước khi bài đã xong (free seek forward past watched position)
    now = 200;
    fireEvent.timeUpdate(audio);

    expect(seeks).toEqual([]);
  });
});

describe("VideoLessonPlayer — HLS (Bunny) source", () => {
  it("renders a <video> element for an .m3u8 URL (not the iframe host)", () => {
    mockQuiz(choice("q1", 10, "Câu một"));
    const { container } = renderWithProviders(
      <VideoLessonPlayer
        lessonId="l1"
        url="https://vz-test.b-cdn.net/guid/playlist.m3u8"
        title="Uploaded lesson"
        watchThresholdPct={90}
        watchEnforced={false}
        completed={false}
        isAuthenticated
        preview={false}
        onWatchedEnough={vi.fn()}
      />,
    );
    expect(container.querySelector("video")).toBeTruthy();
    // HLS plays through <video>, never the YouTube/Vimeo iframe host.
    expect(container.querySelector("iframe")).toBeNull();
  });
});
