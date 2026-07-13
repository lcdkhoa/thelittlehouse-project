import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { renderWithProviders } from "../../../../test/render";
import VideoLessonPlayer from "./VideoLessonPlayer";

// `useRouter` comes from nextjs-toploader/app (not next/navigation).
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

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
