import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { QuizTimerProvider, useQuizTimer } from "@/contexts/QuizTimerContext";
import { SimulationSessionProvider } from "@/contexts/SimulationSessionContext";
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
  // Every quiz now opens on a Coursera-style start gate (D-225): the questions
  // stay hidden until the learner clicks "Start Quiz".
  it("opens on a start gate, then reveals the questions after starting", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    const user = userEvent.setup();
    renderRunner();
    // Gate first: the ready heading + the "about this quiz" facts, no questions.
    expect(await screen.findByText("Ready to start?")).toBeInTheDocument();
    expect(screen.getByText("Passing score")).toBeInTheDocument();
    expect(screen.getByText("70% or higher")).toBeInTheDocument();
    expect(screen.queryByText("Option A")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Option A")).toBeInTheDocument();
    expect(screen.getByText("Option B")).toBeInTheDocument();
  });

  // Full-simulation preview (D-227): an author previewing walks the EXACT student
  // flow so they truly experience it — the start gate shows first, questions stay
  // hidden until "Start Quiz", just like a learner (reverses the D-213 note that
  // preview skipped the gate).
  it("teacher preview shows the start gate, then reveals questions after starting", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    const user = userEvent.setup();
    renderRunner({ preview: true });
    expect(await screen.findByText("Ready to start?")).toBeInTheDocument();
    expect(screen.queryByText("Option A")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Option A")).toBeInTheDocument();
  });

  // Full-simulation preview (D-227): a previewed exam draws its served set via
  // /quiz/start?preview=1 (owner path — no attempt persisted server-side).
  it("teacher preview runs the exam draw via /quiz/start?preview=1", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz({ timeLimitSeconds: 120 }),
      }),
      "POST /api/lessons/lesson1/quiz/start": () => ({
        success: true,
        data: { attemptId: null, questions: simpleQuiz().questions, timeLimitSeconds: 120 },
      }),
    });
    const user = userEvent.setup();
    renderRunner({ preview: true });

    // Gate first (not the questions), even in preview.
    expect(await screen.findByText("Time Limit: 2 minutes")).toBeInTheDocument();
    expect(screen.queryByText("Option A")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Option A")).toBeInTheDocument();

    // The start call carries preview=1 so the server draws without persisting.
    const startCall = vi
      .mocked(global.fetch)
      .mock.calls.find(([url]) => String(url).includes("/quiz/start"));
    expect(startCall).toBeTruthy();
    expect(String(startCall![0])).toContain("preview=1");
  });

  // Full-simulation preview (D-227): the proctoring notice must show in preview so
  // the teacher sees exactly what the student is told (client-side only; nothing
  // is persisted on the preview submit).
  it("teacher preview surfaces the proctoring notice", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz({
          proctor: { enabled: true, awayGraceSeconds: 60, pledgeText: "I pledge" },
        }),
      }),
    });
    renderRunner({ preview: true });
    expect(
      await screen.findByText(
        "This quiz is proctored: time away from the screen and copy actions are recorded.",
      ),
    ).toBeInTheDocument();
  });

  // Mode coverage (D-213): a timed quiz's gate leads with the time limit + a
  // per-attempt time fact (a plain quiz shows "Unlimited").
  it("a timed quiz gate surfaces the per-attempt time limit", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    renderRunner({ durationMinutes: 15 });
    expect(await screen.findByText("Time Limit: 15 minutes")).toBeInTheDocument();
    expect(screen.getByText("15 min / attempt")).toBeInTheDocument();
    expect(screen.queryByText("Option A")).toBeNull();
  });

  it("blocks submit and shows an error when a question is unanswered", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await screen.findByText("Option A");

    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Please answer all questions.")).toBeInTheDocument();
  });

  it("selects an option, submits, and shows the score + time taken sent", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 100, passed: true, passingScore: 70, results: [], durationSeconds: 4 },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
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
    // Time-taken is measured client-side and sent for legacy attempts (D-225).
    expect(typeof body.durationSeconds).toBe("number");
    expect(body.durationSeconds).toBeGreaterThanOrEqual(0);
  });

  // D-347/D5: Submit text-swapped to "Submitting…" with no spinner. Grading can
  // be slow (server-side marking of every question), so this is exactly where a
  // learner double-clicks. Verb kept, spinner beside it.
  it("spins beside the Submitting… label while grading", async () => {
    let release!: (v: unknown) => void;
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({ success: true, data: {} }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await screen.findByText("Option A");
    await user.click(screen.getByText("Option A"));

    // Hold the grading request open only from here on.
    const previous = global.fetch;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("/quiz/submit"))
        return new Promise((resolve) => {
          release = resolve;
        });
      return (previous as typeof fetch)(input, init);
    }) as unknown as typeof fetch;

    await user.click(screen.getByRole("button", { name: "Submit" }));

    const btn = await screen.findByRole("button", { name: /Submitting/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { score: 100, passed: true, results: [] } }),
      clone() {
        return this;
      },
    });
  });

  it("shows the sign-in notice and disables submit for anonymous learners", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    const user = userEvent.setup();
    renderRunner({ isAuthenticated: false });
    // Anonymous still sees the gate + a sign-in nudge; starting reveals the
    // questions but submit stays disabled.
    expect(
      await screen.findByText("Sign in to take the quiz and save your results."),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await screen.findByText("Option A");
    expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  });

  it("guest submits with the share token, reports the score, and shows no sign-in notice (D-233)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 80, passed: true, passingScore: 70, results: [] },
      }),
    });
    const onGuestScore = vi.fn();
    const user = userEvent.setup();
    renderRunner({ isAuthenticated: false, isGuest: true, shareToken: "tok", onGuestScore });

    // A guest is not shown the anonymous sign-in notice.
    expect(
      screen.queryByText("Sign in to take the quiz and save your results."),
    ).not.toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await screen.findByText("Option A");
    await user.click(screen.getByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("80%")).toBeInTheDocument();

    const submitUrl = vi
      .mocked(global.fetch)
      .mock.calls.map(([url]) => String(url))
      .find((u) => u.includes("/quiz/submit"));
    expect(submitUrl).toContain("share=tok");
    expect(onGuestScore).toHaveBeenCalledWith("lesson1", { score: 80, total: 100 });
  });

  it("khách gửi share token trên cả đường ĐỌC ĐỀ, không chỉ đường nộp bài", async () => {
    // Route GET đòi token cho khoá PRIVATE (D-398). Thiếu nó server trả 404 và
    // `if (!quiz)` dịch thành "chưa có câu hỏi" — đúng bug production 2026-08-20.
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    renderRunner({ isAuthenticated: false, isGuest: true, shareToken: "tok" });

    await screen.findByRole("button", { name: "Start Quiz" });

    const loadUrl = vi
      .mocked(global.fetch)
      .mock.calls.map(([url]) => String(url))
      .find((u) => /\/quiz(\?|$)/.test(u));
    expect(loadUrl).toContain("share=tok");
  });

  it("mô phỏng gửi cờ simulate trên đường ĐỌC ĐỀ (D-349)", async () => {
    // Server đọc `simulate` ở GET để TẮT `staffBypass`. Thiếu cờ, chủ khoá đang
    // mô phỏng nhận payload nhân sự — ORDERING hiện sẵn đúng thứ tự đáp án.
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    renderRunner({ preview: true, simulate: true });

    await screen.findByRole("button", { name: "Start Quiz" });

    const loadUrl = vi
      .mocked(global.fetch)
      .mock.calls.map(([url]) => String(url))
      .find((u) => /\/quiz(\?|$)/.test(u));
    expect(loadUrl).toContain("simulate=1");
  });

  it("retake resets the result and returns to the start gate", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => ({
        success: true,
        data: { score: 50, passed: false, passingScore: 70, results: [] },
      }),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await screen.findByText("Option A");
    await user.click(screen.getByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("50%")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retake" }));
    expect(screen.queryByText("50%")).toBeNull();
    // Retake returns to the start gate.
    expect(screen.getByRole("button", { name: "Start Quiz" })).toBeInTheDocument();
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

  // ── Completed-quiz review card (D-220) ──
  /** A quiz the learner has already completed, with a persisted last attempt. */
  function completedQuiz(overrides: Record<string, unknown> = {}) {
    return simpleQuiz({
      userProgress: { status: "COMPLETED", score: 100, completedAt: "2026-07-20T00:00:00Z" },
      attemptsCount: 3,
      bestScore: 100,
      lastAttempt: {
        id: "a1",
        score: 100,
        passed: true,
        createdAt: "2026-07-20T00:00:00Z",
        answers: { q1: ["o1"] },
        results: [
          {
            questionId: "q1",
            correct: true,
            earned: 1,
            points: 1,
            correctOptionIds: ["o1"],
            explanation: null,
          },
        ],
      },
      ...overrides,
    });
  }

  it("reopening a completed quiz shows the summary card with best score + attempts, questions hidden until review", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: completedQuiz() }),
    });
    const user = userEvent.setup();
    renderRunner({ nextHref: "/courses/x/learn?lesson=next" });

    // Summary card: title, score, best score, attempts.
    expect(await screen.findByText("You've completed this quiz!")).toBeInTheDocument();
    // "100%" appears twice — the big score and the "Best score" stat.
    expect(screen.getAllByText("100%").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Taken 3 times")).toBeInTheDocument();

    // Review is not yet revealed — no per-question Correct/Incorrect chip.
    expect(screen.queryByText("Correct")).toBeNull();

    // The learner opts into review → the per-question answer key appears.
    await user.click(screen.getByRole("button", { name: "Review your answers" }));
    expect(await screen.findByText("Correct")).toBeInTheDocument();
    // The toggle flips to "Hide answers".
    expect(screen.getByRole("button", { name: "Hide answers" })).toBeInTheDocument();
  });

  it("offers a next-lesson CTA on a passed, completed quiz", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: completedQuiz() }),
    });
    renderRunner({ nextHref: "/courses/x/learn?lesson=next" });
    const next = await screen.findByRole("link", { name: /Next lesson/ });
    expect(next).toHaveAttribute("href", "/courses/x/learn?lesson=next");
  });

  it("hides the review action when no prior answers were persisted", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: completedQuiz({ lastAttempt: null }),
      }),
    });
    renderRunner();
    // Summary still shows, but review can't be offered without stored answers.
    expect(await screen.findByText("You've completed this quiz!")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review your answers" })).toBeNull();
    expect(screen.getByRole("button", { name: "Retake" })).toBeInTheDocument();
  });

  // ── Answer-review gating (D-228) ──
  // After submitting, the per-question answer key stays hidden by default. Whether
  // the learner may open it depends on the outcome: a PASS (or an optional quiz)
  // unlocks review; a failed REQUIRED quiz hides it so retries stay fair.
  const gradedSubmit = (passed: boolean) => ({
    success: true,
    data: {
      score: passed ? 100 : 40,
      passed,
      passingScore: 70,
      results: [{ questionId: "q1", correct: passed, correctOptionIds: ["o1"], explanation: null }],
    },
  });

  it("keeps the answer review hidden after a fresh pass until the learner opts in (D-228)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => gradedSubmit(true),
    });
    const user = userEvent.setup();
    renderRunner();
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("100%")).toBeInTheDocument();
    // Hidden by default — no per-question chip until the learner asks (D-228).
    expect(screen.queryByText("Correct")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Review your answers" }));
    expect(await screen.findByText("Correct")).toBeInTheDocument();
  });

  it("hides the review action entirely when a REQUIRED quiz was failed (D-228)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => gradedSubmit(false),
    });
    const user = userEvent.setup();
    renderRunner(); // no `optional` → the quiz is required
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("40%")).toBeInTheDocument();
    // Failed a required quiz → no peek at the answer key, no chips at all.
    expect(screen.queryByRole("button", { name: "Review your answers" })).toBeNull();
    expect(screen.queryByText("Correct")).toBeNull();
    expect(screen.queryByText("Incorrect")).toBeNull();
    // Retake is still offered so the learner can try again.
    expect(screen.getByRole("button", { name: "Retake" })).toBeInTheDocument();
  });

  it("still offers review on a failed OPTIONAL quiz — it has no pass requirement (D-228)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      "POST /api/lessons/lesson1/quiz/submit": () => gradedSubmit(false),
    });
    const user = userEvent.setup();
    renderRunner({ optional: true });
    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    await user.click(await screen.findByText("Option A"));
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText("40%")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review your answers" }));
    expect(await screen.findByText("Incorrect")).toBeInTheDocument();
  });

  // The quiz start gate deliberately carries NO "pass to complete" hint — the
  // facts box (time / attempts / passing score) already says everything, so the
  // extra line was redundant and removed (D-228 follow-up).
  it("does not repeat a pass-to-complete hint in the start gate (D-228)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    renderRunner();
    await screen.findByText("Ready to start?");
    expect(screen.queryByText("Pass the quiz and you've completed this lesson.")).toBeNull();
  });

  it("no longer renders the lesson title inside the start-gate banner (D-244)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
    });
    renderRunner({ title: "Practice" });
    // The title moved back to the pinned lesson header (outside QuizRunner), like
    // every other type — the banner only carries the "ready" heading now (D-244).
    expect(await screen.findByText("Ready to start?")).toBeInTheDocument();
    expect(screen.queryByText("Practice")).not.toBeInTheDocument();
  });

  it("no longer renders the lesson title inside the completed-quiz banner (D-244)", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: completedQuiz() }),
    });
    renderRunner({ title: "Practice" });
    expect(await screen.findByText("You've completed this quiz!")).toBeInTheDocument();
    expect(screen.queryByText("Practice")).not.toBeInTheDocument();
  });

  // D-225: the completed card surfaces the time taken when the attempt tracked it.
  it("shows the time taken on a reopened completed quiz when it was tracked", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: completedQuiz({ lastDurationSeconds: 192 }),
      }),
    });
    renderRunner();
    expect(await screen.findByText("You've completed this quiz!")).toBeInTheDocument();
    expect(screen.getByText("Time taken")).toBeInTheDocument();
    expect(screen.getByText("3 min 12 sec")).toBeInTheDocument();
  });

  it("omits the time-taken row when the attempt has no tracked duration", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: completedQuiz() }),
    });
    renderRunner();
    expect(await screen.findByText("You've completed this quiz!")).toBeInTheDocument();
    expect(screen.queryByText("Time taken")).toBeNull();
  });
});

// ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────────
// Trần lượt làm (D-226) do SERVER áp, nhưng lượt mô phỏng không tạo attempt nên
// không có gì để server đếm. Ở chế độ mô phỏng, phiên ephemeral đếm thay — một
// bản dựng lại phía client: nó MINH HOẠ hạn chế, không kiểm chứng server.
describe("QuizRunner — trần lượt làm khi mô phỏng (D-349)", () => {
  function renderSimulating(
    quizOverrides: Record<string, unknown>,
    props: Partial<Parameters<typeof QuizRunner>[0]> = {},
  ) {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz(quizOverrides),
      }),
    });
    return renderWithProviders(
      <SimulationSessionProvider courseId="c1" mode="simulate">
        <QuizTimerProvider>
          <QuizRunner lessonId="lesson1" isAuthenticated preview simulate {...props} />
        </QuizTimerProvider>
      </SimulationSessionProvider>,
    );
  }

  it("đếm lượt vào phiên khi bắt đầu làm", async () => {
    const user = userEvent.setup();
    renderSimulating({ maxAttempts: 2 });

    await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
    expect(await screen.findByText("Option A")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("sim-progress:c1")!).quizAttemptsUsed).toEqual({
      lesson1: 1,
    });
  });

  it("hết lượt thì KHÔNG bắt đầu được nữa và nói rõ lý do", async () => {
    localStorage.setItem(
      "sim-progress:c1",
      JSON.stringify({ completedLessonIds: [], quizScores: {}, quizAttemptsUsed: { lesson1: 2 } }),
    );
    renderSimulating({ maxAttempts: 2 });

    expect(await screen.findByText(/Simulated attempts: 2\/2/i)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Start Quiz" })).toBeDisabled();
  });

  it("maxAttempts = null thì không bao giờ chặn", async () => {
    localStorage.setItem(
      "sim-progress:c1",
      JSON.stringify({ completedLessonIds: [], quizScores: {}, quizAttemptsUsed: { lesson1: 9 } }),
    );
    renderSimulating({ maxAttempts: null });

    expect(await screen.findByRole("button", { name: "Start Quiz" })).toBeEnabled();
  });

  it("XEM THỬ LỎNG không bị chặn (D-227 không hồi quy)", async () => {
    localStorage.setItem(
      "sim-progress:c1",
      JSON.stringify({ completedLessonIds: [], quizScores: {}, quizAttemptsUsed: { lesson1: 5 } }),
    );
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz({ maxAttempts: 2 }),
      }),
    });
    renderWithProviders(
      <SimulationSessionProvider courseId="c1" mode="simulate">
        <QuizTimerProvider>
          <QuizRunner lessonId="lesson1" isAuthenticated preview simulate={false} />
        </QuizTimerProvider>
      </SimulationSessionProvider>,
    );

    expect(await screen.findByRole("button", { name: "Start Quiz" })).toBeEnabled();
  });

  it("HỌC SINH thật đi theo con số của server, không theo phiên", async () => {
    localStorage.setItem(
      "sim-progress:c1",
      JSON.stringify({ completedLessonIds: [], quizScores: {}, quizAttemptsUsed: { lesson1: 99 } }),
    );
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz({ maxAttempts: 2, attemptsCount: 0 }),
      }),
    });
    renderWithProviders(
      <SimulationSessionProvider courseId="c1" mode={null}>
        <QuizTimerProvider>
          <QuizRunner lessonId="lesson1" isAuthenticated preview={false} />
        </QuizTimerProvider>
      </SimulationSessionProvider>,
    );

    expect(await screen.findByRole("button", { name: "Start Quiz" })).toBeEnabled();
  });

  it("renders 'Optional' / 'Không bắt buộc' pass score when optional is true", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz(),
      }),
    });
    renderRunner({ optional: true });

    expect(await screen.findByText("Optional")).toBeInTheDocument();
  });

  it("renders '{score}% or higher' pass score when optional is false", async () => {
    mockFetchSequence({
      "GET /api/lessons/lesson1/quiz": () => ({
        success: true,
        data: simpleQuiz(),
      }),
    });
    renderRunner({ optional: false });

    expect(await screen.findByText("70% or higher")).toBeInTheDocument();
  });

  describe("guest client enhancements (D-443 #12, #16, #17, #20, #21)", () => {
    it("khôi phục bài làm dở từ guest-quiz-draft cho khách (D-443 #16)", async () => {
      localStorage.setItem("guest-quiz-draft:default:lesson1", JSON.stringify({ q1: ["o1"] }));
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      });
      const user = userEvent.setup();
      renderRunner({ isAuthenticated: false, isGuest: true, shareToken: "tok" });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      // Option A should be selected from restored answers
      expect(screen.getByRole("radio", { name: /Option A/i })).toBeChecked();
    });

    it("(C2) có sẵn quiz_answers_L1 ⇒ học sinh B mở ⇒ không thấy đáp án đó và khoá cũ bị xoá; khách mở ⇒ không thấy đáp án đó", async () => {
      // 1. Khách mở khi có sẵn khoá cũ quiz_answers_lesson1 ⇒ KHÔNG thấy đáp án đó và KHÔNG xoá khoá cũ
      localStorage.setItem("quiz_answers_lesson1", JSON.stringify({ q1: ["o1"] }));
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      });
      const user = userEvent.setup();
      const viewGuest = renderRunner({
        durationMinutes: 10,
        isAuthenticated: false,
        isGuest: true,
        courseId: "course1",
        shareToken: "tok",
      });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      // Khách không thấy Option A của khoá cũ
      expect(screen.getByRole("radio", { name: /Option A/i })).not.toBeChecked();
      // Khách không xoá khoá cũ
      expect(localStorage.getItem("quiz_answers_lesson1")).toBeTruthy();
      viewGuest.unmount();

      // 2. Học sinh B (có userId) mở khi có sẵn khoá cũ quiz_answers_lesson1
      // ⇒ KHÔNG thấy đáp án đó và khoá cũ BỊ XOÁ
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      });
      const viewStudentB = renderRunner({
        durationMinutes: 10,
        isAuthenticated: true,
        userId: "user_B",
        courseId: "course1",
      });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      // Học sinh B không thấy Option A
      expect(screen.getByRole("radio", { name: /Option A/i })).not.toBeChecked();
      // Khoá cũ bị xoá, không chuyển sang user_B
      expect(localStorage.getItem("quiz_answers_lesson1")).toBeNull();
      expect(localStorage.getItem("quiz_answers_user_B_lesson1")).toBeNull();
      viewStudentB.unmount();

      // 3. Khách lưu nháp độc lập trên khoá mới
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      });
      const viewGuest2 = renderRunner({
        durationMinutes: 10,
        isAuthenticated: false,
        isGuest: true,
        courseId: "course1",
        shareToken: "tok",
      });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      await user.click(screen.getByText("Option B"));
      expect(localStorage.getItem("guest-quiz-draft:course1:lesson1")).toBeTruthy();
      viewGuest2.unmount();

      // Học sinh C mở không thấy nháp của khách
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      });
      const viewStudentC = renderRunner({
        durationMinutes: 10,
        isAuthenticated: true,
        userId: "user_C",
        courseId: "course1",
      });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      expect(screen.getByRole("radio", { name: /Option B/i })).not.toBeChecked();
      viewStudentC.unmount();

      // 4. Khi không có userId và không phải khách (giáo viên xem trước): không lưu/đọc nháp
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      });
      renderRunner({
        durationMinutes: 10,
        isAuthenticated: true,
        userId: null,
        preview: true,
        isGuest: false,
      });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      await user.click(screen.getByText("Option B"));
      expect(localStorage.getItem("quiz_answers_lesson1")).toBeNull();
    });

    it("khách lưu kết quả vào localStorage và có thể xem lại khi tải lại trang (D-443 #12)", async () => {
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
        "POST /api/lessons/lesson1/quiz/submit": () => ({
          success: true,
          data: {
            score: 100,
            passed: true,
            passingScore: 70,
            results: [{ questionId: "q1", correct: true, score: 100, correctOptionIds: ["o1"] }],
          },
        }),
      });
      const user = userEvent.setup();
      renderRunner({ isAuthenticated: false, isGuest: true, shareToken: "tok" });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      await user.click(screen.getByText("Option A"));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      expect(await screen.findByText("100%")).toBeInTheDocument();
      // Should be saved in guest-quiz-attempt
      const saved = JSON.parse(localStorage.getItem("guest-quiz-attempt:lesson1")!);
      expect(saved).toMatchObject({ score: 100, passed: true });

      // When reviewing, it hydrates from localStorage
      await user.click(screen.getByRole("button", { name: "Review your answers" }));
      expect(screen.getByText("Option A")).toBeInTheDocument();
    });

    it("khách học thử nộp quiz ⇒ không có khoá guest-quiz-attempt:*, có trial-quiz-attempt:* (D-444 R2-M1)", async () => {
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
        "POST /api/lessons/lesson1/quiz/submit": () => ({
          success: true,
          data: {
            score: 100,
            passed: true,
            passingScore: 70,
            results: [{ questionId: "q1", correct: true, score: 100, correctOptionIds: ["o1"] }],
          },
        }),
      });
      const user = userEvent.setup();
      renderRunner({ isAuthenticated: false, isGuest: true, shareToken: null });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      await user.click(screen.getByText("Option A"));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      expect(await screen.findByText("100%")).toBeInTheDocument();
      // Should NOT be saved in guest-quiz-attempt, must be in trial-quiz-attempt
      expect(localStorage.getItem("guest-quiz-attempt:lesson1")).toBeNull();
      const savedTrial = JSON.parse(localStorage.getItem("trial-quiz-attempt:lesson1")!);
      expect(savedTrial).toMatchObject({ score: 100, passed: true });
    });

    it("khách thi exam mode nhận guestTicket từ start và gửi lại khi submit (D-443 #20/#21)", async () => {
      const examQuiz = {
        ...simpleQuiz(),
        timeLimitSeconds: 600,
      };
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: examQuiz }),
        "POST /api/lessons/lesson1/quiz/start": () => ({
          success: true,
          data: {
            attemptId: "att-guest-1",
            timeLimitSeconds: 600,
            questions: examQuiz.questions,
            guestTicket: "valid-guest-ticket-signed",
          },
        }),
        "POST /api/lessons/lesson1/quiz/submit": () => ({
          success: true,
          data: { score: 100, passed: true, passingScore: 70, results: [] },
        }),
      });
      const user = userEvent.setup();
      renderRunner({ isAuthenticated: false, isGuest: true, shareToken: "tok" });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      await screen.findByText("Option A");
      await user.click(screen.getByText("Option A"));
      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() => {
        const submitCall = vi
          .mocked(global.fetch)
          .mock.calls.find(([u]) => String(u).includes("/quiz/submit"));
        expect(submitCall).toBeTruthy();
        const body = JSON.parse(submitCall![1]?.body as string);
        expect(body.guestTicket).toBe("valid-guest-ticket-signed");
      });
    });

    it("khách đếm lượt làm cục bộ trong SimulationSession (D-443 #17)", async () => {
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({
          success: true,
          data: { ...simpleQuiz(), maxAttempts: 2 },
        }),
      });
      localStorage.setItem(
        "guest-progress:c1",
        JSON.stringify({
          completedLessonIds: [],
          quizScores: {},
          quizAttemptsUsed: { lesson1: 2 },
        }),
      );
      renderWithProviders(
        <SimulationSessionProvider courseId="c1" mode="guest">
          <QuizTimerProvider>
            <QuizRunner
              lessonId="lesson1"
              isAuthenticated={false}
              isGuest
              shareToken="tok"
              preview={false}
            />
          </QuizTimerProvider>
        </SimulationSessionProvider>,
      );
      // Attempt cap reached (2/2) disables start button
      const startBtn = await screen.findByRole("button", { name: "Start Quiz" });
      expect(startBtn).toBeDisabled();
    });

    it("khách học thử ghi nháp vào trial-quiz-draft, khách share ghi guest-quiz-draft (D-444 R2-M2)", async () => {
      const user = userEvent.setup();
      // 1. Khách share
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      });
      const viewShare = renderRunner({
        durationMinutes: 10,
        isAuthenticated: false,
        isGuest: true,
        courseId: "course1",
        shareToken: "tok",
      });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      await user.click(screen.getByText("Option A"));
      expect(localStorage.getItem("guest-quiz-draft:course1:lesson1")).toBeTruthy();
      expect(localStorage.getItem("trial-quiz-draft:course1:lesson1")).toBeNull();
      viewShare.unmount();

      // 2. Khách học thử
      mockFetchSequence({
        "GET /api/lessons/lesson1/quiz": () => ({ success: true, data: simpleQuiz() }),
      });
      const viewTrial = renderRunner({
        durationMinutes: 10,
        isAuthenticated: false,
        isGuest: true,
        courseId: "course1",
        shareToken: null,
      });
      await user.click(await screen.findByRole("button", { name: "Start Quiz" }));
      await user.click(screen.getByText("Option B"));
      expect(localStorage.getItem("trial-quiz-draft:course1:lesson1")).toBeTruthy();
      viewTrial.unmount();
    });
  });
});
