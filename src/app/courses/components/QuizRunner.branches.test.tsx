import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { QuizTimerProvider, useQuizTimer } from "@/contexts/QuizTimerContext";
import QuizRunner from "./QuizRunner";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}));
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => routerMock,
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
      <QuizRunner
        lessonId="lesson1"
        userId="u1"
        isAuthenticated={true}
        preview={false}
        {...props}
      />
    </QuizTimerProvider>,
  );
}

/** Every quiz now opens on a start gate (D-225); click through it to the questions. */
async function startGate() {
  fireEvent.click(await screen.findByRole("button", { name: "Start Quiz" }));
}

beforeEach(() => {
  localStorage.clear();
  authState.user = { id: "u1", email: "student@example.com", name: "Student", role: "student" };
  routerMock.push.mockClear();
  routerMock.replace.mockClear();
  routerMock.refresh.mockClear();
  routerMock.back.mockClear();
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
    await startGate();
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
    await startGate();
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
    await startGate();
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Submit blew up")).toBeInTheDocument();
  });
});

describe("QuizRunner — per-question result lookup", () => {
  it("resultFor locates this question's grading detail in a non-empty results array", async () => {
    // Every other test's submit mock uses `results: []`, which never exercises
    // resultFor's `.find()` predicate. A real per-question result here does.
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: {
          score: 100,
          passed: true,
          passingScore: 70,
          results: [
            {
              questionId: "q1",
              correct: true,
              correctOptionIds: ["o1"],
              explanation: null,
            },
          ],
        },
      }),
    });
    renderRunner();
    await startGate();
    fireEvent.click(await screen.findByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    // The answer review is hidden until the (passing) learner opts in (D-228).
    expect(screen.queryByText("Correct")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review your answers" }));
    expect(await screen.findByText("Correct")).toBeInTheDocument();
  });
});

describe("QuizRunner — attempts cap caption (teacher-set, D-226)", () => {
  it("shows the max-attempts caption when the teacher set a finite cap", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", { maxAttempts: 3 }),
      }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Option A");
    // The caption reflects the quiz's own maxAttempts, not any plan limit.
    expect(screen.getByText(/up to 3 attempts/i)).toBeInTheDocument();
  });

  it("hides the max-attempts caption when the quiz is unlimited (maxAttempts null)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", { maxAttempts: null }),
      }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Option A");
    expect(screen.queryByText(/up to \d+ attempts/i)).toBeNull();
  });
});

describe("QuizRunner — restore + retake", () => {
  it("restores previously-saved answers from localStorage so submit is not blocked", async () => {
    localStorage.setItem("quiz_answers_u1_lesson1", JSON.stringify({ q1: ["o1"] }));
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await startGate();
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
    await startGate();
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    await user.click(screen.getByRole("button", { name: "Retake" }));
    expect(screen.queryByText("100%")).toBeNull();
    // Retake returns to the start gate.
    expect(screen.getByRole("button", { name: "Start Quiz" })).toBeInTheDocument();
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
    await waitFor(() => expect(localStorage.getItem("quiz_answers_u1_lesson1")).toContain("o1"));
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

/** Surfaces the shared quiz-timer state (no student-only in-body clock exists). */
function TimerProbe() {
  const { isActive, isStarted } = useQuizTimer();
  return <div>{`timer:active=${isActive} started=${isStarted}`}</div>;
}

function trueFalseQuiz(overrides: Record<string, unknown> = {}) {
  return {
    passingScore: 70,
    questions: [
      {
        id: "qtf",
        prompt: "True or false",
        type: "TRUE_FALSE",
        points: 1,
        options: [{ id: "o1", text: "Statement 1" }],
      },
    ],
    userProgress: null,
    ...overrides,
  };
}

function fillBlankAndClassificationQuiz(overrides: Record<string, unknown> = {}) {
  return {
    passingScore: 70,
    questions: [
      {
        id: "qfb",
        prompt: "Có <1> học sinh",
        type: "FILL_BLANK",
        points: 1,
        options: [],
        data: { blankCount: 1, mathBlanks: [false] },
      },
      {
        id: "qcl",
        prompt: "Sort the card",
        type: "CLASSIFICATION",
        points: 1,
        options: [],
        data: {
          classification: {
            categories: [{ id: "cat1", label: "Category 1" }],
            cards: [{ id: "card1", text: "Card A" }],
          },
        },
      },
    ],
    userProgress: null,
    ...overrides,
  };
}

function chartQuiz(overrides: Record<string, unknown> = {}) {
  return {
    passingScore: 70,
    questions: [
      {
        id: "qc",
        prompt: "Build the bar",
        type: "CHART",
        points: 1,
        options: [],
        data: {
          chart: {
            kind: "BAR",
            tasks: { values: true, labels: false },
            step: 1,
            initial: "equal",
            partCount: 1,
            fixedLabels: ["Part A"],
          },
        },
      },
    ],
    userProgress: null,
    ...overrides,
  };
}

describe("QuizRunner — proctoring studentName/studentEmail fallbacks + preview forces no proctor", () => {
  const proctoredQuiz = () =>
    choiceQuiz("SINGLE_CHOICE", {
      proctor: { enabled: true, awayGraceSeconds: 60, pledgeText: "I pledge" },
    });

  function fireCopyWithSelection(el: Element, setData: (k: string, v: string) => void) {
    const originalGetSelection = window.getSelection;
    window.getSelection = () => ({ toString: () => "copied text" }) as unknown as Selection;
    const event = new Event("copy", {
      bubbles: true,
      cancelable: true,
    }) as unknown as ClipboardEvent;
    Object.defineProperty(event, "clipboardData", { value: { setData, getData: vi.fn() } });
    fireEvent(el, event);
    window.getSelection = originalGetSelection;
  }

  it("falls back studentName to email when the user has no name", async () => {
    authState.user = {
      id: "u1",
      email: "student@example.com",
      name: undefined as never,
      role: "student",
    };
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Option A");
    const setData = vi.fn();
    fireCopyWithSelection(screen.getByText("Option A"), setData);
    expect(setData).toHaveBeenCalled();
    const poisoned = setData.mock.calls[0][1] as string;
    // studentName fell back to email (no name on the user object).
    expect(poisoned).toContain("student@example.com");
  });

  it("falls back both studentName and studentEmail to empty when the user has neither", async () => {
    authState.user = {
      id: "u1",
      email: undefined as never,
      name: undefined as never,
      role: "student",
    };
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Option A");
    const setData = vi.fn();
    fireCopyWithSelection(screen.getByText("Option A"), setData);
    expect(setData).toHaveBeenCalled();
    const poisoned = setData.mock.calls[0][1] as string;
    // Header format is "⚠️ [... — <name> · <email> · <stamp>]" — both empty, no crash.
    expect(poisoned).toContain(" ·  · ");
  });

  // Full-simulation preview (D-227) reverses the old "preview forces proctoring
  // off": the author must see exactly what the learner is told, so the notice
  // shows on the gate (client-side only — the preview submit persists nothing).
  it("preview surfaces the proctoring notice (full-simulation preview, D-227)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
    });
    renderRunner({ preview: true });
    expect(
      await screen.findByText(
        "This quiz is proctored: time away from the screen and copy actions are recorded.",
      ),
    ).toBeInTheDocument();
  });
});

/**
 * The pledge overlay is a modal with no escape (PledgeOverlay's onClose is a
 * no-op), so firing it outside a running attempt traps the learner on a quiz they
 * never opened. It must arm on start and disarm on result — for the student AND
 * for the teacher walking the same full-simulation preview (D-227).
 */
describe("QuizRunner — pledge overlay is bound to a running attempt", () => {
  const PLEDGE_TITLE = "You left the quiz";
  const proctoredQuiz = () =>
    choiceQuiz("SINGLE_CHOICE", {
      proctor: { enabled: true, awayGraceSeconds: 60, pledgeText: "I pledge" },
    });

  /** Drive the Page Visibility API. `awayMs` advances the mocked wall clock. */
  function goAwayAndBack(clock: { now: number }, awayMs: number) {
    const set = (hidden: boolean) => {
      Object.defineProperty(document, "visibilityState", {
        value: hidden ? "hidden" : "visible",
        configurable: true,
      });
      Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
      fireEvent(document, new Event("visibilitychange"));
    };
    set(true);
    clock.now += awayMs;
    set(false);
  }

  /** Real timers stay on (findBy* needs them); only Date.now is controlled. */
  function mockClock() {
    const clock = { now: 1_700_000_000_000 };
    vi.spyOn(Date, "now").mockImplementation(() => clock.now);
    return clock;
  }

  it("does not fire the pledge while the start gate is still up", async () => {
    const clock = mockClock();
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
    });
    renderRunner();
    await screen.findByRole("button", { name: "Start Quiz" });

    goAwayAndBack(clock, 120_000); // twice the grace, but nothing has started

    await waitFor(() => expect(screen.queryByText(PLEDGE_TITLE)).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Start Quiz" })).toBeInTheDocument();
  });

  it("teacher preview is gated the same way on the start gate", async () => {
    const clock = mockClock();
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
    });
    renderRunner({ preview: true });
    await screen.findByRole("button", { name: "Start Quiz" });

    goAwayAndBack(clock, 120_000);

    await waitFor(() => expect(screen.queryByText(PLEDGE_TITLE)).not.toBeInTheDocument());
  });

  it("fires the pledge once the learner has actually started", async () => {
    const clock = mockClock();
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Option A");

    goAwayAndBack(clock, 120_000);

    expect(await screen.findByText(PLEDGE_TITLE)).toBeInTheDocument();
  });

  it("does not fire the pledge after the attempt is submitted", async () => {
    const clock = mockClock();
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();
    await startGate();
    fireEvent.click(await screen.findByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");

    goAwayAndBack(clock, 120_000);

    await waitFor(() => expect(screen.queryByText(PLEDGE_TITLE)).not.toBeInTheDocument());
  });

  it("does not bill the first attempt's absences to a retake", async () => {
    const clock = mockClock();
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();

    // Attempt #1: one over-grace absence, pledged away, then submitted.
    await startGate();
    await screen.findByText("Option A");
    goAwayAndBack(clock, 120_000);
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "I pledge" } });
    fireEvent.click(screen.getByRole("button", { name: "Resume quiz" }));
    // MUI keeps the dialog mounted through its exit transition, and while it is
    // there it aria-hides the rest of the app — role queries would miss Submit.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(await screen.findByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");

    // Attempt #2 via Retake: a fresh report, not a running total.
    fireEvent.click(screen.getByRole("button", { name: "Retake" }));
    await startGate();
    fireEvent.click(await screen.findByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      const calls = vi
        .mocked(global.fetch)
        .mock.calls.filter(([url]) => String(url).includes("/quiz/submit"));
      expect(calls).toHaveLength(2);
    });
    const calls = vi
      .mocked(global.fetch)
      .mock.calls.filter(([url]) => String(url).includes("/quiz/submit"));
    const first = JSON.parse((calls[0][1] as RequestInit).body as string);
    const second = JSON.parse((calls[1][1] as RequestInit).body as string);
    expect(first.integrity.awayCount).toBe(1);
    expect(first.integrity.pledgeCount).toBe(1);
    expect(second.integrity.awayCount).toBe(0);
    expect(second.integrity.pledgeCount).toBe(0);
    expect(second.questionTimes).toEqual({});
  });

  it("leaves pre-start absences out of the submitted integrity report", async () => {
    const clock = mockClock();
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: proctoredQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();
    await screen.findByRole("button", { name: "Start Quiz" });

    goAwayAndBack(clock, 120_000); // on the gate — must not be counted
    await startGate();
    fireEvent.click(await screen.findByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");

    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    expect(body.integrity.awayCount).toBe(0);
    expect(body.integrity.awayTotalMs).toBe(0);
    expect(body.integrity.pledgeCount).toBe(0);
  });
});

describe("QuizRunner — TRUE_FALSE real select flow (filter true/false)", () => {
  it("switching a statement from true to false updates the submitted answer", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: trueFalseQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Statement 1");
    const radios = screen.getAllByRole("radio");
    fireEvent.click(radios[0]); // "true"
    fireEvent.click(radios[1]); // "false" — should replace, not add to, the true pick
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    // Grading treats TRUE_FALSE as a choice type (presence = "true"); the
    // ":false" tag is client-side-only bookkeeping and is stripped before the
    // submit payload is built, so a "false" pick submits as an empty array.
    expect(body.answers.qtf).toEqual([]);
  });

  it("filters an unrelated statement's answer out untouched when toggling a different statement (2-statement question)", async () => {
    const twoStatementQuiz = {
      passingScore: 70,
      questions: [
        {
          id: "qtf",
          prompt: "True or false",
          type: "TRUE_FALSE",
          points: 1,
          options: [
            { id: "o1", text: "Statement 1" },
            { id: "o2", text: "Statement 2" },
          ],
        },
      ],
      userProgress: null,
    };
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: twoStatementQuiz }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Statement 1");
    const radios = screen.getAllByRole("radio"); // [s1-true, s1-false, s2-true, s2-false]
    fireEvent.click(radios[0]); // statement 1 → true
    fireEvent.click(radios[1]); // statement 1 → false (self-transition, filter removes its own prior entry)
    fireEvent.click(radios[2]); // statement 2 → true (filter must pass over statement 1's unrelated entry untouched)
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    // Statement 1 marked false → stripped; statement 2 marked true → kept.
    expect(body.answers.qtf).toEqual(["o2"]);
  });
});

describe("QuizRunner — real setIndexed/setByKey flow (FILL_BLANK + CLASSIFICATION)", () => {
  it("non-timed quiz: typing/classifying doesn't persist to localStorage (isActive=false)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: fillBlankAndClassificationQuiz(),
      }),
    });
    renderRunner();
    await startGate();
    await screen.findByLabelText("blank 1");
    fireEvent.change(screen.getByLabelText("blank 1"), { target: { value: "30" } });
    fireEvent.click(screen.getByText("Card A"));
    fireEvent.click(screen.getByText("Category 1"));
    expect(localStorage.getItem("quiz_answers_u1_lesson1")).toBeNull();
  });

  it("timed + started quiz: typing/classifying persists to localStorage (isActive=true)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: fillBlankAndClassificationQuiz(),
      }),
    });
    const user = userEvent.setup();
    renderRunner({ durationMinutes: 5 });
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await screen.findByLabelText("blank 1");
    fireEvent.change(screen.getByLabelText("blank 1"), { target: { value: "30" } });
    fireEvent.click(screen.getByText("Card A"));
    fireEvent.click(screen.getByText("Category 1"));
    await waitFor(() => expect(localStorage.getItem("quiz_answers_u1_lesson1")).toContain("30"));
    expect(localStorage.getItem("quiz_answers_u1_lesson1")).toContain("card1");
  });
});

describe("QuizRunner — CHART submit serialization", () => {
  it("serializes the untouched chart's initial parts when the learner never touched it", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: chartQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Build the bar");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    expect(body.answers.qc).toHaveLength(1);
    const part = JSON.parse(body.answers.qc[0]);
    expect(part.label).toBe("Part A");
  });

  it("keeps the learner's own entered value instead of re-serializing", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: chartQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();
    await startGate();
    // "Part A" labels both the SVG slider handle and the numeric spinbutton —
    // scope to the input specifically.
    const input = await screen.findByRole("spinbutton", { name: "Part A" });
    fireEvent.change(input, { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    const part = JSON.parse(body.answers.qc[0]);
    expect(part.values).toEqual([70]);
  });

  it("skips serialization for a CHART question missing its chart payload (no crash)", async () => {
    const quiz = chartQuiz();
    (quiz.questions[0].data as { chart: unknown }).chart = null as never;
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: quiz }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Build the bar");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("100%")).toBeInTheDocument();
  });
});

describe("QuizRunner — proctored submit collects signals", () => {
  it("includes proctoring signals in the submitted payload", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", {
          proctor: { enabled: true, awayGraceSeconds: 60, pledgeText: "I pledge" },
        }),
      }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await startGate();
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    expect(body.integrity).toBeDefined();
    expect(body.questionTimes).toBeDefined();
  });

  it("tracks per-question time via the proctored focus/pointerdown handlers", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", {
          proctor: { enabled: true, awayGraceSeconds: 60, pledgeText: "I pledge" },
        }),
      }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner();
    await startGate();
    await screen.findByText("Option A");
    fireEvent.focus(screen.getByText("Option A"));
    fireEvent.pointerDown(screen.getByText("Option A"));
    fireEvent.click(screen.getByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    const body = JSON.parse((submitCall![1] as RequestInit).body as string);
    expect(Object.keys(body.questionTimes)).toContain("q1");
  });
});

describe("QuizRunner — preview submit (teacher preview)", () => {
  it("posts ?preview=1 and does not refresh the router", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [] },
      }),
    });
    renderRunner({ preview: true });
    // Full-simulation preview (D-227): the author walks the learner flow — start
    // gate first, then the questions.
    await startGate();
    fireEvent.click(await screen.findByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("100%");
    const submitCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/submit"));
    expect(String(submitCall![0])).toContain("?preview=1");
    expect(routerMock.refresh).not.toHaveBeenCalled();
  });
});

describe("QuizRunner — submit error edge cases", () => {
  it("falls back to the generic submit-error message when the server sends none", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({ __notOk: true, success: false }),
    });
    renderRunner();
    await startGate();
    fireEvent.click(await screen.findByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Submission failed.")).toBeInTheDocument();
  });

  it("falls back to the generic short message when submit rejects with a non-Error", async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      if (method === "POST" && url.includes("/quiz/submit")) {
        throw "boom";
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
        clone() {
          return this;
        },
      } as unknown as Response;
    }) as unknown as typeof fetch;
    renderRunner();
    await startGate();
    fireEvent.click(await screen.findByText("Option A"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Submission error.")).toBeInTheDocument();
  });
});

describe("QuizRunner — force auto-submit on timer expiry", () => {
  it("auto-submits with an incomplete answer set when time already expired on mount", async () => {
    // Simulate: the student started 10 minutes ago on a 5-minute quiz and comes
    // back after time ran out. initTimer detects elapsed >= total → isExpired
    // immediately, and registerSubmit auto-fires submit(saved, force=true),
    // which must skip the "answer every question" validation.
    const startedAt = Date.now() - 10 * 60 * 1000;
    localStorage.setItem("quiz_start_lesson1", String(startedAt));
    localStorage.setItem("quiz_answers_u1_lesson1", JSON.stringify({})); // incomplete
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 0, passed: false, passingScore: 70, results: [] },
      }),
    });
    renderRunner({ durationMinutes: 5 });
    // No "please answer all questions" block — force bypassed validation.
    expect(await screen.findByText("0%")).toBeInTheDocument();
  });
});

describe("QuizRunner — load failure edge cases", () => {
  it("shows the no-questions state when the quiz fails to load", async () => {
    // NEEDS-OWNER-DECISION: the `if (!quiz) return <noQuestions alert>` early
    // return (QuizRunner.tsx ~line 389) fires before the `{error ? ... }` block
    // ever renders, so the actual server error message ("Not found" here) is
    // captured in state but never shown to the learner — only the generic
    // "no questions" copy is visible. Asserting the real rendered state.
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        __notOk: true,
        success: false,
        error: "Not found",
      }),
    });
    renderRunner();
    expect(await screen.findByText("This quiz has no questions yet.")).toBeInTheDocument();
    expect(screen.queryByText("Not found")).toBeNull();
  });

  it("falls back to the generic load-error message when load rejects with a non-Error", async () => {
    // Same early-return gap as above: the derived error string ("Load error.")
    // never reaches the DOM because `!quiz` short-circuits before the error
    // Alert. Assert the actually-rendered no-questions fallback instead.
    global.fetch = vi.fn(async () => {
      throw "network down";
    }) as unknown as typeof fetch;
    renderRunner();
    expect(await screen.findByText("This quiz has no questions yet.")).toBeInTheDocument();
    expect(screen.queryByText("Load error.")).toBeNull();
  });

  it("falls back to the generic load-error message (still swallowed by the noQuestions gate) when the server sends a not-ok response with no error field", async () => {
    // Covers the `json.error ?? t("courses.quiz.loadError")` fallback branch on
    // the initial GET (distinct from submit's own fallback, already covered).
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ __notOk: true, success: false }),
    });
    renderRunner();
    expect(await screen.findByText("This quiz has no questions yet.")).toBeInTheDocument();
  });

  it("falls back the completed score to 0 when userProgress.score is null", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", {
          userProgress: { status: "COMPLETED", score: null, completedAt: "2026-01-01" },
        }),
      }),
    });
    renderRunner();
    expect(await screen.findByText("0%")).toBeInTheDocument();
  });

  it("recovers from malformed localStorage answers instead of crashing", async () => {
    localStorage.setItem("quiz_answers_u1_lesson1", "{not valid json");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
    });
    renderRunner();
    await startGate();
    expect(await screen.findByText("Option A")).toBeInTheDocument();
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe("QuizRunner — client-side validation blocks an incomplete submit", () => {
  it("shows the unanswered-question error and does not submit when nothing is selected", async () => {
    const fetchMock = vi.fn(async () => {
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
        clone() {
          return this;
        },
      } as unknown as Response;
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    renderRunner();
    await startGate();
    await screen.findByText("Option A");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Please answer all questions.")).toBeInTheDocument();
    // No submit call fired — only the GET load call happened.
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/quiz/submit"))).toBe(false);
  });
});

describe("QuizRunner — unauthenticated visitor", () => {
  it("clears any stale answers and shows the sign-in prompt instead of restoring localStorage", async () => {
    localStorage.setItem("quiz_answers_lesson1", JSON.stringify({ q1: ["o1"] }));
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: choiceQuiz("SINGLE_CHOICE") }),
    });
    renderRunner({ isAuthenticated: false, userId: null });
    expect(
      await screen.findByText("Sign in to take the quiz and save your results."),
    ).toBeInTheDocument();
    await startGate();
    await screen.findByText("Option A");
    // Submit is disabled while unauthenticated (answers were cleared, not restored).
    expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  });
});

describe("QuizRunner — exam start edge cases", () => {
  it("falls back to the generic start-error message when the server sends none", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", { timeLimitSeconds: 120 }),
      }),
      "POST /api/lessons/lesson1/quiz/start": () => ({ __notOk: true, success: false }),
    });
    renderRunner();
    fireEvent.click(await screen.findByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Submission failed.")).toBeInTheDocument();
  });

  it("falls back to the generic short message when start rejects with a non-Error", async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      if (method === "POST" && url.includes("/quiz/start")) {
        throw "boom";
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: choiceQuiz("SINGLE_CHOICE", { timeLimitSeconds: 120 }),
        }),
        clone() {
          return this;
        },
      } as unknown as Response;
    }) as unknown as typeof fetch;
    renderRunner();
    fireEvent.click(await screen.findByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Submission error.")).toBeInTheDocument();
  });

  it("pool-only exam (no time limit): shows the generic exam-start copy and drives no timer", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: choiceQuiz("SINGLE_CHOICE", { poolSize: 5 }),
      }),
      "POST /api/lessons/lesson1/quiz/start": () => ({
        success: true,
        data: { attemptId: "att1", questions: choiceQuiz("SINGLE_CHOICE").questions },
      }),
    });
    renderWithProviders(
      <QuizTimerProvider>
        <QuizRunner lessonId="lesson1" isAuthenticated={true} preview={false} />
        <TimerProbe />
      </QuizTimerProvider>,
    );
    expect(await screen.findByText("Ready to begin?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Starting counts as one attempt. Your question set is drawn and ordered just for this attempt.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Option A")).toBeInTheDocument();
    // No time limit was returned → startExamTimer never armed an active countdown
    // (isActive stays false — the duration-less initTimer path, D-183's exam path).
    expect(screen.getByText("timer:active=false started=true")).toBeInTheDocument();
  });
});
