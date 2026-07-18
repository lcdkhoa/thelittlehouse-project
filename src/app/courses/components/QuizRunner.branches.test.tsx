import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { QuizTimerProvider } from "@/contexts/QuizTimerContext";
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

const limitMock = vi.hoisted(() => ({ value: 3 }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useLimit: () => limitMock.value,
}));

function choiceQuiz(
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE",
  overrides: Record<string, unknown> = {},
) {
  return {
    passingScore: 70,
    questions: [
      {
        id: "q1",
        prompt: "Pick",
        type,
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
      ok: (data as { __notOk?: boolean }).__notOk ? false : true,
      status: 200,
      json: async () => data,
      clone() {
        return this;
      },
    } as unknown as Response;
  }) as unknown as typeof fetch;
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
  limitMock.value = 3;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("QuizRunner — completed state", () => {
  it("shows the saved score immediately when userProgress is COMPLETED", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", {
          userProgress: { status: "COMPLETED", score: 88, completedAt: "2026-01-01" },
        }),
      }),
    });
    renderRunner();
    expect(await screen.findByText("88%")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retake" })).toBeInTheDocument();
  });

  it("shows a full score when the lesson status prop is COMPLETED", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
    });
    renderRunner({ status: "COMPLETED" });
    expect(await screen.findByText("100%")).toBeInTheDocument();
  });
});

describe("QuizRunner — multiple choice + result feedback", () => {
  it("toggles options on and off and submits only the still-selected ones", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("MULTIPLE_CHOICE"),
      }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await screen.findByText("Option A");

    await user.click(screen.getByText("Option A"));
    await user.click(screen.getByText("Option B"));
    await user.click(screen.getByText("Option A")); // toggle A back off
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await screen.findByText("100%");
    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    expect(body.answers.q1).toEqual(["o2"]);
  });

  it("renders the failed banner with the passing score when the learner fails", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 40, passed: false, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("40%")).toBeInTheDocument();
  });

  it("shows a submit error banner when the server rejects the submission", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        __notOk: true,
        success: false,
        error: "Submit blew up",
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Submit blew up")).toBeInTheDocument();
  });
});

describe("QuizRunner — attempts cap caption", () => {
  it("shows the max-attempts hint when a finite retry limit applies", async () => {
    limitMock.value = 3;
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
    });
    renderRunner();
    await screen.findByText("Option A");
    // 0 < 3 < 999 → caption is shown.
    expect(screen.getByText(/3/)).toBeInTheDocument();
  });

  it("hides the max-attempts hint for an unlimited (999) plan", async () => {
    limitMock.value = 999;
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
    });
    renderRunner();
    await screen.findByText("Option A");
    expect(screen.queryByText(/attempts left|attempts remaining/i)).toBeNull();
  });
});

describe("QuizRunner — restore + retake", () => {
  it("restores previously-saved answers from localStorage so submit is not blocked", async () => {
    localStorage.setItem("quiz_answers_lesson1", JSON.stringify({ q1: ["o1"] }));
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await screen.findByText("Option A");
    // No fresh click — the restored answer should satisfy validation.
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("100%")).toBeInTheDocument();
  });

  it("retake clears the result and shows the quiz again", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    await user.click(screen.getByRole("button", { name: "Retake" }));
    expect(screen.queryByText("100%")).toBeNull();
    expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
  });
});

describe("QuizRunner — timed start gate persists answers", () => {
  it("starts the timer then persists a selection to localStorage", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
    });
    const user = userEvent.setup();
    renderRunner({ durationMinutes: 5 });
    // Timed quiz → the start gate blocks the questions until Start is clicked.
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await user.click(screen.getByText("Option A"));
    await waitFor(() => expect(localStorage.getItem("quiz_answers_lesson1")).toContain("o1"));
  });
});

describe("QuizRunner — exam retake + start error", () => {
  it("retake in exam mode returns to the start gate", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", { timeLimitSeconds: 120 }),
      }),
      "POST /api/lessons/lesson1/quiz/start": () => ({
        success: true,
        data: {
          attemptId: "a1",
          questions: choiceQuiz("SINGLE_CHOICE").questions,
          timeLimitSeconds: 120,
        },
      }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    await user.click(screen.getByRole("button", { name: "Retake" }));
    // Back to the exam gate.
    expect(await screen.findByRole("button", { name: "Start Quiz" })).toBeInTheDocument();
  });

  it("surfaces an error when starting the exam attempt fails", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", { timeLimitSeconds: 120 }),
      }),
      "POST /api/lessons/lesson1/quiz/start": () => ({
        __notOk: true,
        success: false,
        error: "Cannot start",
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Cannot start")).toBeInTheDocument();
  });
});
