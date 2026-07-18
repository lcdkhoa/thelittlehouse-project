import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { QuizTimerProvider, useQuizTimer } from "@/contexts/QuizTimerContext";
import QuizRunner from "./QuizRunner";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const authState = vi.hoisted(() => ({
  user: { id: "u1", email: "student@example.com", name: "Student", role: "student" as const },
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: authState.user,
    isAuthenticated: !!authState.user,
    isLoading: false,
    signOut: vi.fn(),
  }),
}));

vi.mock("@/contexts/EntitlementContext", () => ({
  useLimit: () => 3,
}));

function simpleQuiz(overrides: Record<string, unknown> = {}) {
  return {
    passingScore: 70,
    questions: [
      {
        id: "q1",
        prompt: "Pick the right one",
        type: "SINGLE_CHOICE",
        points: 1,
        options: [
          { id: "o1", text: "Option A" },
          { id: "o2", text: "Option B" },
        ],
      },
    ],
    userProgress: null,
    ...overrides,
  };
}

function mockFetchSequence(handlers: Record<string, () => unknown>) {
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";
    const key = `${method} ${url.split("?")[0]}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`Unhandled fetch: ${key}`);
    const data = handler();
    return {
      ok: true,
      status: 200,
      json: async () => data,
      clone() {
        return this;
      },
    } as unknown as Response;
  }) as unknown as typeof fetch;
}

/** Surfaces the shared quiz-timer state so tests can assert the player header
 *  (PlayerShell) would show the countdown — without rendering the whole shell. */
function TimerProbe() {
  const { isActive, isStarted } = useQuizTimer();
  return <div>{`timer:active=${isActive} started=${isStarted}`}</div>;
}

function renderRunner(props: Partial<Parameters<typeof QuizRunner>[0]> = {}) {
  return renderWithProviders(
    <QuizTimerProvider>
      <QuizRunner lessonId="lesson1" isAuthenticated={true} preview={false} {...props} />
    </QuizTimerProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  authState.user = { id: "u1", email: "student@example.com", name: "Student", role: "student" };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("QuizRunner", () => {
  it("loads the quiz and renders questions", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    renderRunner();
    expect(await screen.findByText("Option A")).toBeInTheDocument();
    expect(screen.getByText("Option B")).toBeInTheDocument();
  });

  it("blocks submit and shows an error when a question is unanswered", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    const user = userEvent.setup();
    renderRunner();
    await screen.findByText("Option A");

    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Please answer all questions.")).toBeInTheDocument();
  });

  it("selects an option, submits, and shows the score", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await screen.findByText("Option A");

    await user.click(screen.getByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("100%")).toBeInTheDocument();
    expect(screen.getByText("Passed")).toBeInTheDocument();

    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => url === "/api/lessons/lesson1/quiz/submit");
    expect(submitCall).toBeTruthy();
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    expect(body.answers.q1).toEqual(["o1"]);
  });

  it("shows the sign-in notice and disables submit for anonymous learners", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    renderRunner({ isAuthenticated: false });
    await screen.findByText("Option A");
    expect(screen.getByText("Sign in to take the quiz and save your results.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  });

  it("retake resets the result and shows the quiz again", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 50, passed: false, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await screen.findByText("Option A");
    await user.click(screen.getByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("50%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retake" }));
    expect(screen.queryByText("50%")).toBeNull();
    expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
  });

  it("exam mode shows a start gate, then serves questions after starting", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz({ timeLimitSeconds: 120 }),
      }),
      "POST /api/lessons/lesson1/quiz/start": () => ({
        success: true,
        data: {
          attemptId: "att1",
          questions: simpleQuiz().questions,
          timeLimitSeconds: 120,
        },
      }),
    });
    const user = userEvent.setup();
    renderRunner();

    expect(await screen.findByText("Time Limit: 2 minutes")).toBeInTheDocument();
    expect(screen.queryByText("Option A")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Start Quiz" }));

    expect(await screen.findByText("Option A")).toBeInTheDocument();
  });

  // Regression: the countdown must behave the SAME for a student (exam attempt)
  // as for a teacher (preview) — driven by the shared QuizTimerContext (rendered
  // in the player header), never a separate student-only in-body chip.
  it("exam mode drives the shared player timer, with no student-only in-body clock", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz({ timeLimitSeconds: 120 }),
      }),
      "POST /api/lessons/lesson1/quiz/start": () => ({
        success: true,
        data: { attemptId: "att1", questions: simpleQuiz().questions, timeLimitSeconds: 120 },
      }),
    });
    const user = userEvent.setup();
    renderWithProviders(
      <QuizTimerProvider>
        <QuizRunner lessonId="lesson1" isAuthenticated={true} preview={false} />
        <TimerProbe />
      </QuizTimerProvider>,
    );

    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Option A")).toBeInTheDocument();

    // No student-only body countdown chip.
    expect(screen.queryByText(/Time remaining/)).toBeNull();
    // The shared timer context is now active + started (so PlayerShell renders the
    // header countdown — identical to the teacher preview experience).
    expect(await screen.findByText("timer:active=true started=true")).toBeInTheDocument();
  });

  it("shows the proctoring notice when the quiz is proctored", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz({
          proctor: { enabled: true, awayGraceSeconds: 60, pledgeText: "I pledge" },
        }),
      }),
    });
    renderRunner();
    expect(
      await screen.findByText(
        "This quiz is proctored: time away from the screen and copy actions are recorded.",
      ),
    ).toBeInTheDocument();
  });
});
