import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../test/render";
import AssignmentSubmit from "./AssignmentSubmit";

const snackbar = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  show: vi.fn(),
}));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

function jsonResponse(body: unknown, ok = true) {
  return { ok, json: () => Promise.resolve(body) } as Response;
}

const ASSIGNMENT = {
  maxPoints: 100,
  dueAt: null,
  allowLate: true,
  submissionTypes: ["TEXT", "FILE"] as ("TEXT" | "FILE")[],
  maxFileSizeMB: 10,
  maxFiles: 3,
  rubric: null,
};

/**
 * Same assignment with one SHORT writing question. Used wherever a test needs
 * to actually PUT SOMETHING IN before submitting: since D-323 an empty
 * submission is refused client-side (tier 1) instead of being posted for the
 * server to 400, so "click Submit on a blank form" no longer reaches the API.
 * A SHORT question renders a plain text box, unlike the Tiptap editor.
 */
const ASSIGNMENT_WITH_QUESTION = {
  ...ASSIGNMENT,
  questions: [{ id: "q1", prompt: "Explain your reasoning", inputKind: "SHORT", maxPoints: 10 }],
};

/** One CHOICE question (D-420), as the student-side GET returns it (no answer key). */
const ASSIGNMENT_WITH_CHOICE = {
  ...ASSIGNMENT,
  submissionTypes: ["TEXT"] as ("TEXT" | "FILE")[],
  questions: [
    {
      id: "q1",
      prompt: "Hà nên chọn cách nào?",
      inputKind: "CHOICE",
      maxPoints: 100,
      choice: {
        multiple: false,
        options: [
          { id: "o1", text: "Cách 1" },
          { id: "o2", text: "Cách 2" },
        ],
        allowOther: false,
        explainLabel: "Vì sao?",
      },
    },
  ],
};

describe("AssignmentSubmit", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    // A hoisted vi.fn() survives restoreAllMocks — clear it or an earlier
    // test's toast satisfies a later "was it reported?" assertion.
    snackbar.error.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // D-276 reversed the old "preview skips the fetch and renders a one-line stub"
  // behaviour: a preview now loads the real surface read-only. What `preview`
  // still guarantees is that the surface is inert even when the server answers
  // with role=student — a preview must never be able to post a real submission.
  it("renders the real surface read-only in preview mode, with no way to submit", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "student", assignment: ASSIGNMENT, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview />);
    expect(
      await screen.findByText(
        "Preview — this is exactly what students see. The fields are locked; you can't submit from here.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
  });

  // ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────
  describe("simulate", () => {
    function armStudentSurface() {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "teacher", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
        }),
      );
    }

    it("mở form cho giáo viên đang mô phỏng và 'nộp thử' KHÔNG gọi mạng lần nào", async () => {
      armStudentSurface();
      renderWithProviders(
        <AssignmentSubmit lessonId="lesson-1" isAuthenticated preview simulate />,
      );

      const box = await screen.findByRole("textbox");
      await userEvent.type(box, "bài làm thử");

      const callsBefore = (fetch as ReturnType<typeof vi.fn>).mock.calls.length;
      await userEvent.click(screen.getByRole("button", { name: "Submit" }));

      // Bất biến cứng: không một request nào rời khỏi trình duyệt.
      expect((fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBefore);
      expect((await screen.findAllByText(/Submitted/i)).length).toBeGreaterThan(0);
    });

    it("D-427/M1: owner mô phỏng = học sinh lớp có người chấm — nộp thử ⇒ dòng 'chờ chấm', không đáp án, không gọi /hints", async () => {
      // The teacher branch of GET /submissions returns the FULL row (sample in it)
      // and no `selfCheckOnly`, so a simulated submission behaves like a MANAGED
      // learner's: the answer key stays hidden until grading (owner chose this).
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "teacher",
            assignment: {
              ...ASSIGNMENT,
              submissionTypes: ["TEXT"],
              questions: [
                {
                  id: "q1",
                  prompt: "Explain your reasoning",
                  inputKind: "SHORT",
                  maxPoints: 10,
                  sample: "Model answer.",
                },
              ],
            },
            submission: null,
          },
        }),
      );
      renderWithProviders(
        <AssignmentSubmit lessonId="lesson-1" isAuthenticated preview simulate />,
        { locale: "en" },
      );
      await userEvent.type(await screen.findByRole("textbox"), "bài làm thử");
      await userEvent.click(screen.getByRole("button", { name: "Submit" }));

      expect(
        await screen.findByText(
          "The reference answers appear under each question once your teacher grades this work.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText("Model answer.")).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(1); // the initial GET only
    });

    it("vẫn chặn nộp rỗng như học sinh (validate tầng 1 không bị bỏ qua)", async () => {
      armStudentSurface();
      renderWithProviders(
        <AssignmentSubmit lessonId="lesson-1" isAuthenticated preview simulate />,
      );

      await screen.findByRole("textbox");
      const callsBefore = (fetch as ReturnType<typeof vi.fn>).mock.calls.length;
      await userEvent.click(screen.getByRole("button", { name: "Submit" }));

      expect((fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBefore);
      expect(screen.queryByRole("heading", { name: "Submitted" })).toBeNull();
    });

    it("XEM THỬ LỎNG vẫn chỉ đọc, không có nút nộp (D-276 không hồi quy)", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT, submission: null },
        }),
      );
      renderWithProviders(
        <AssignmentSubmit lessonId="lesson-1" isAuthenticated preview simulate={false} />,
      );
      await screen.findByText(
        "Preview — this is exactly what students see. The fields are locked; you can't submit from here.",
      );
      expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    });

    it("giáo viên xem khoá bình thường (không xem thử) vẫn chỉ đọc", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "teacher", assignment: ASSIGNMENT, submission: null },
        }),
      );
      renderWithProviders(
        <AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} simulate={false} />,
      );
      await screen.findByText(
        "Preview — this is exactly what students see. The fields are locked; you can't submit from here.",
      );
      expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    });
  });

  it("shows a sign-in prompt when not authenticated", () => {
    renderWithProviders(
      <AssignmentSubmit lessonId="lesson-1" isAuthenticated={false} preview={false} />,
    );
    expect(screen.getByText("Sign in to submit the assignment.")).toBeInTheDocument();
  });

  it("shows a spinner while loading, then the submission form for a first-time student", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "student", assignment: ASSIGNMENT, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByText("Total points")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
  });

  it("shows a teacher preview note instead of the form when role=teacher", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "teacher", assignment: ASSIGNMENT, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(
      await screen.findByText(
        "Preview — this is exactly what students see. The fields are locked; you can't submit from here.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
  });

  it("submits text content and reloads the submission state", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: true, data: {} })) // POST submit
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: ASSIGNMENT,
            submission: {
              status: "SUBMITTED",
              grade: null,
              feedback: null,
              rubricScores: null,
              content: null,
              attachments: [],
              submittedAt: "2026-07-15T00:00:00.000Z",
            },
          },
        }),
      );

    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    await user.type(screen.getByRole("textbox"), "Because of the chain rule");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-1/submissions",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(await screen.findByRole("heading", { name: "Submitted" })).toBeInTheDocument();
  });

  // D-347/D5: submitting an assignment uploads files and is genuinely slow. The
  // button swapped to "Submitting…" with no spinner. Owner's call: keep the verb,
  // put the spinner beside it.
  it("spins beside the Submitting… label while the POST is in flight", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
        }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(jsonResponse({ success: true, data: {} }));
          }),
      );

    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    await user.type(screen.getByRole("textbox"), "Because of the chain rule");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    const btn = await screen.findByRole("button", { name: /Submitting/ });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
  });

  it("shows the graded status card with grade and feedback, and hides the form when not editable", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          role: "student",
          assignment: ASSIGNMENT,
          submission: {
            status: "GRADED",
            grade: 90,
            feedback: "Great work!",
            rubricScores: [{ title: "Clarity", score: 9 }],
            content: null,
            attachments: [],
            submittedAt: "2026-07-15T00:00:00.000Z",
          },
        },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByRole("heading", { name: "Graded" })).toBeInTheDocument();
    expect(screen.getByText("90/100 points")).toBeInTheDocument();
    expect(screen.getByText("Great work!")).toBeInTheDocument();
    // Graded submissions can't be edited/resubmitted.
    expect(screen.queryByText("Edit & resubmit")).not.toBeInTheDocument();
  });

  it("D-433: render điểm và lời phê bằng chữ tay (data-hand)", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          role: "student",
          assignment: ASSIGNMENT,
          submission: {
            status: "GRADED",
            grade: 95,
            feedback: "Cô khen con làm bài rất tốt!",
            rubricScores: null,
            content: null,
            attachments: [],
            submittedAt: "2026-11-03T10:00:00.000Z",
          },
        },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    const gradeChip = (await screen.findByText("95/100 points")).closest("[data-hand='grade']");
    expect(gradeChip).not.toBeNull();
    const feedbackText = (await screen.findByText("Cô khen con làm bài rất tốt!")).closest(
      "[data-hand='feedback']",
    );
    expect(feedbackText).not.toBeNull();
  });

  it("shows returned status with an edit & resubmit action", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          role: "student",
          assignment: ASSIGNMENT,
          submission: {
            status: "RETURNED",
            grade: null,
            feedback: null,
            rubricScores: null,
            content: null,
            attachments: [],
            submittedAt: "2026-07-15T00:00:00.000Z",
          },
        },
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByText("Needs revision")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit & resubmit" }));
    expect(await screen.findByText("Total points")).toBeInTheDocument();
  });

  it("shows the late-closed alert when overdue and late submissions aren't allowed", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          role: "student",
          assignment: { ...ASSIGNMENT, dueAt: "2020-01-01T00:00:00.000Z", allowLate: false },
          submission: null,
        },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(
      await screen.findByText("Submissions are closed (past due, late submissions not allowed)."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
  });

  it("uploads a file via the dropzone and shows it in the file list", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT, submission: null },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { key: "k1", name: "notes.pdf", size: 100, mime: "application/pdf", url: null },
        }),
      );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    const file = new File(["hello"], "notes.pdf", { type: "application/pdf" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, file);

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-1/submissions/upload",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(await screen.findByText("notes.pdf")).toBeInTheDocument();
  });

  it("shows an error alert when the submit fetch fails", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: false, error: "Server exploded" }, false));
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    await user.type(screen.getByRole("textbox"), "An answer");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Server exploded")).toBeInTheDocument();
  });

  /**
   * D-323 — an empty submission used to be posted for the server to refuse with
   * "Provide written text or at least one file", a sentence that arrived as a
   * page-level alert pointing at nothing. It is now caught before the request
   * and attached to the work area.
   */
  it("refuses an empty submission at the field, without calling the API", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText(/attach at least one file before submitting/i)).toBeVisible();
    // Only the initial GET — nothing was posted.
    expect(fetch).toHaveBeenCalledTimes(1);
    // Tier 1 means no toast (§2).
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("clears the empty-submission error as soon as the learner types", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText(/attach at least one file before submitting/i);

    await user.type(screen.getByRole("textbox"), "N");
    await waitFor(() =>
      expect(
        screen.queryByText(/attach at least one file before submitting/i),
      ).not.toBeInTheDocument(),
    );
  });

  /**
   * The submit button stays enabled by design (§7.1): disabling it would hide
   * WHICH part of the form is unfinished.
   */
  it("keeps the submit button enabled on an empty form", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
  });

  it("routes a 500 to the system toast, not the form banner", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ success: false, error: "errors.generic" }, { status: 500 }),
      );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    await user.type(screen.getByRole("textbox"), "An answer");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => expect(snackbar.error).toHaveBeenCalled());
  });

  describe("CHOICE questions (D-420)", () => {
    it("T-20: a student picks, explains, submits — and the status card shows the option text", async () => {
      const user = userEvent.setup();
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(
          jsonResponse({
            success: true,
            data: { role: "student", assignment: ASSIGNMENT_WITH_CHOICE, submission: null },
          }),
        )
        .mockResolvedValueOnce(jsonResponse({ success: true, data: {} }))
        .mockResolvedValueOnce(
          jsonResponse({
            success: true,
            data: {
              role: "student",
              assignment: ASSIGNMENT_WITH_CHOICE,
              submission: {
                status: "SUBMITTED",
                grade: null,
                feedback: null,
                rubricScores: null,
                content: null,
                answers: { q1: { selected: ["o2"], text: "Vì an toàn" } },
                attachments: [],
                submittedAt: "2026-10-13T00:00:00.000Z",
              },
            },
          }),
        );

      renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
      await screen.findByText("Total points");
      await user.click(screen.getByRole("radio", { name: /Cách 2/ }));
      await user.type(screen.getByLabelText("Vì sao?"), "Vì an toàn");
      await user.click(screen.getByRole("button", { name: "Submit" }));

      await waitFor(() =>
        expect(fetch).toHaveBeenCalledWith(
          "/api/lessons/lesson-1/submissions",
          expect.objectContaining({ method: "POST" }),
        ),
      );
      const post = (fetch as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => (c[1] as RequestInit | undefined)?.method === "POST",
      )!;
      expect(JSON.parse(String((post[1] as RequestInit).body)).answers).toEqual({
        q1: { selected: ["o2"], text: "Vì an toàn" },
      });
      expect(await screen.findByRole("heading", { name: "Submitted" })).toBeInTheDocument();
      expect(screen.getByText("Cách 2")).toBeInTheDocument();
      expect(screen.getByText("Vì an toàn")).toBeInTheDocument();
    });

    it("T-21: a teacher opening their own course sees the options locked and no Submit", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "teacher", assignment: ASSIGNMENT_WITH_CHOICE, submission: null },
        }),
      );
      renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
      await screen.findByText("Total points");
      for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
      expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
    });

    it("T-21: strict simulation submits a pick without any network write", async () => {
      const user = userEvent.setup();
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "teacher", assignment: ASSIGNMENT_WITH_CHOICE, submission: null },
        }),
      );
      renderWithProviders(
        <AssignmentSubmit lessonId="lesson-1" isAuthenticated preview simulate />,
      );
      await screen.findByText("Total points");
      await user.click(screen.getByRole("radio", { name: /Cách 1/ }));
      await user.click(screen.getByRole("button", { name: "Submit" }));
      expect(await screen.findByRole("heading", { name: "Submitted" })).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(1); // the initial GET only
    });

    // Review #1 of D-420: the teacher changed a question's kind after the student
    // submitted. The stale answer is invisible in the new field, so it must not be
    // re-posted (CHOICE would refuse it with 400) nor count as work.
    const submitted = (answers: Record<string, unknown>) => ({
      status: "SUBMITTED",
      grade: null,
      feedback: null,
      rubricScores: null,
      content: null,
      answers,
      attachments: [],
      submittedAt: "2026-10-13T00:00:00.000Z",
    });

    it("a free learner (selfCheckOnly) is told nobody grades it — not 'awaiting grading'", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: ASSIGNMENT_WITH_CHOICE,
            submission: submitted({ q1: { selected: ["o1"] } }),
            selfCheckOnly: true,
          },
        }),
      );
      renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
      expect(
        await screen.findByText("Submitted. You have finished your assignment"),
      ).toBeInTheDocument();
      expect(screen.queryByText("Submitted — awaiting grading.")).not.toBeInTheDocument();
    });

    it("a class member (selfCheckOnly false) still reads 'awaiting grading'", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: ASSIGNMENT_WITH_CHOICE,
            submission: submitted({ q1: { selected: ["o1"] } }),
            selfCheckOnly: false,
          },
        }),
      );
      renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
      expect(await screen.findByText("Submitted — awaiting grading.")).toBeInTheDocument();
    });

    it("review #5: a refused answer shows its message under THAT question, not a banner", async () => {
      const user = userEvent.setup();
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(
          jsonResponse({
            success: true,
            data: { role: "student", assignment: ASSIGNMENT_WITH_CHOICE, submission: null },
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse(
            { success: false, error: "ASSIGNMENT_ANSWER_INVALID", field: "answers.q1" },
            false,
          ),
        );
      renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
      await screen.findByText("Total points");
      await user.click(screen.getByRole("radio", { name: /Cách 1/ }));
      await user.click(screen.getByRole("button", { name: "Submit" }));
      const msg = await screen.findByText(
        "This answer no longer fits the question — your teacher may have just changed it. Answer it again, then resubmit.",
      );
      // The question's group is the one marked invalid and described by the message.
      const group = document.getElementById("assignment-answers-q1")!;
      expect(group).toHaveAttribute("aria-invalid", "true");
      expect(group.getAttribute("aria-describedby")).toBe(msg.id);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("an old written answer under a question now CHOICE is not re-posted", async () => {
      const user = userEvent.setup();
      const assignment = {
        ...ASSIGNMENT_WITH_CHOICE,
        questions: [
          ...ASSIGNMENT_WITH_CHOICE.questions,
          { id: "q2", prompt: "Câu viết", inputKind: "SHORT", maxPoints: 0 },
        ],
      };
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(
          jsonResponse({
            success: true,
            data: {
              role: "student",
              assignment,
              submission: submitted({ q1: "câu trả lời cũ", q2: "đáp án 2" }),
            },
          }),
        )
        .mockResolvedValue(jsonResponse({ success: true, data: {} }));

      renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
      await user.click(await screen.findByRole("button", { name: "Edit & resubmit" }));
      await user.click(await screen.findByRole("button", { name: "Resubmit" }));

      await waitFor(() =>
        expect(fetch).toHaveBeenCalledWith(
          "/api/lessons/lesson-1/submissions",
          expect.objectContaining({ method: "POST" }),
        ),
      );
      const post = (fetch as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => (c[1] as RequestInit | undefined)?.method === "POST",
      )!;
      expect(JSON.parse(String((post[1] as RequestInit).body)).answers).toEqual({ q2: "đáp án 2" });
    });

    it("an old pick under a question now SHORT is neither re-posted nor counted as work", async () => {
      const user = userEvent.setup();
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: { ...ASSIGNMENT_WITH_QUESTION, submissionTypes: ["TEXT"] },
            submission: submitted({ q1: { selected: ["o1"] } }),
          },
        }),
      );

      renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
      await user.click(await screen.findByRole("button", { name: "Edit & resubmit" }));
      await user.click(await screen.findByRole("button", { name: "Resubmit" }));

      expect(
        await screen.findByText("Write an answer or attach at least one file before submitting."),
      ).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(1); // the initial GET only
    });

    const KEYED_Q = {
      id: "q1",
      prompt: "Explain your reasoning",
      inputKind: "SHORT",
      maxPoints: 10,
      hasAnswerKey: true,
    };
    function keyedLoad(
      over: {
        status?: "SUBMITTED" | "GRADED" | "RETURNED";
        selfCheckOnly?: boolean;
        assignment?: Record<string, unknown>;
      } = {},
    ) {
      const status = over.status ?? "SUBMITTED";
      return jsonResponse({
        success: true,
        data: {
          role: "student",
          selfCheckOnly: over.selfCheckOnly ?? false,
          assignment: { ...ASSIGNMENT, questions: [KEYED_Q], ...over.assignment },
          submission: {
            status,
            grade: status === "GRADED" ? 8 : null,
            feedback: null,
            rubricScores: null,
            content: null,
            answers: { q1: "Because." },
            attachments: null,
            submittedAt: "2026-10-14T10:00:00.000Z",
          },
        },
      });
    }
    const hintsOk = () =>
      jsonResponse({
        success: true,
        data: {
          available: true,
          locked: false,
          hints: [{ questionId: "q1", prompt: "x", sample: "Model answer.", explanation: null }],
        },
      });
    const PENDING =
      "The reference answers appear under each question once your teacher grades this work.";

    it("D-427: đã nộp, lớp có người chấm, còn sửa được ⇒ ẩn đáp án, có dòng báo, KHÔNG gọi /hints", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(keyedLoad());
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText(PENDING)).toBeInTheDocument();
      expect(screen.queryByText("Teacher's reference answer")).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("D-427: bài bị trả lại (RETURNED, sửa được) ⇒ ẩn đáp án", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(keyedLoad({ status: "RETURNED" }));
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText(PENDING)).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("D-427: đã chấm ⇒ hiện đáp án dưới câu, không còn dòng báo", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(keyedLoad({ status: "GRADED" }))
        .mockResolvedValueOnce(hintsOk());
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText("Model answer.")).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledWith("/api/lessons/l1/assignment/hints");
      expect(screen.queryByText(PENDING)).toBeNull();
    });

    it("D-427: hết hạn và không nhận trễ (đã đóng) ⇒ hiện đáp án", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(
          keyedLoad({ assignment: { dueAt: "2020-01-01T00:00:00.000Z", allowLate: false } }),
        )
        .mockResolvedValueOnce(hintsOk());
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText("Model answer.")).toBeInTheDocument();
    });

    it("D-427/R1: học viên tự do thấy đáp án ngay; bấm Chỉnh sửa ⇒ khung đáp án biến mất", async () => {
      (fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(keyedLoad({ selfCheckOnly: true }))
        .mockResolvedValueOnce(hintsOk());
      const user = userEvent.setup();
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText("Model answer.")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Edit & resubmit" }));
      expect(screen.queryByText("Model answer.")).toBeNull();
      expect(screen.queryByText("Teacher's reference answer")).toBeNull();
    });

    it("đã nộp nhưng KHÔNG câu nào có đáp án ⇒ không gọi route hints", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: ASSIGNMENT_WITH_QUESTION,
            submission: {
              status: "SUBMITTED",
              grade: null,
              feedback: null,
              rubricScores: null,
              content: null,
              answers: { q1: "Because." },
              attachments: null,
              submittedAt: "2026-10-14T10:00:00.000Z",
            },
          },
        }),
      );
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      await screen.findByText("Total points");
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("thanh nộp đếm câu đã trả lời; không còn nhãn 'Your work'", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
        }),
      );
      const u = userEvent.setup();
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      expect(await screen.findByText("0/1 questions answered")).toBeInTheDocument();
      expect(screen.queryByText("Your work")).toBeNull();
      await u.type(screen.getByRole("textbox"), "Hi");
      expect(screen.getByText("1/1 questions answered")).toBeInTheDocument();
    });

    it("giáo viên xem trước (read-only) ⇒ không có thanh nộp", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "teacher", assignment: ASSIGNMENT_WITH_QUESTION, submission: null },
        }),
      );
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview />, {
        locale: "en",
      });
      await screen.findByText("Total points");
      expect(screen.queryByText(/questions answered/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
    });
  });

  describe("Revision reason on resubmit (spec §6.3 / Task 6b)", () => {
    it("lần nộp đầu dù cờ bật ⇒ không hiện ô lý do sửa", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: { ...ASSIGNMENT_WITH_QUESTION, askRevisionReason: true },
            submission: null,
            versionCount: 0,
          },
        }),
      );
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      await screen.findByText("Total points");
      expect(document.getElementById("assignment-revision-reason")).toBeNull();
    });

    it("cờ tắt dù đã có bản nộp (versionCount 1) ⇒ không hiện ô lý do sửa", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: { ...ASSIGNMENT_WITH_QUESTION, askRevisionReason: false },
            submission: {
              status: "RETURNED",
              grade: 5,
              feedback: "needs work",
              rubricScores: null,
              content: null,
              answers: { q1: "old answer" },
              attachments: [],
              submittedAt: "2026-11-20T10:00:00Z",
            },
            versionCount: 1,
          },
        }),
      );
      const u = userEvent.setup();
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      await screen.findByText("Total points");
      const editBtn = screen.getByRole("button", { name: /edit & resubmit|edit/i });
      await u.click(editBtn);

      expect(document.getElementById("assignment-revision-reason")).toBeNull();
    });

    it("cờ bật và versionCount >= 1 ⇒ hiện ô, bỏ trống vẫn nộp được", async () => {
      let postBody: Record<string, unknown> | null = null;
      (fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url, init) => {
        if (init?.method === "POST") {
          postBody = JSON.parse(String(init.body));
          return jsonResponse({ success: true, data: { id: "sub1" } });
        }
        return jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: { ...ASSIGNMENT_WITH_QUESTION, askRevisionReason: true },
            submission: {
              status: "RETURNED",
              grade: 5,
              feedback: "needs work",
              rubricScores: null,
              content: null,
              answers: { q1: "old answer" },
              attachments: [],
              submittedAt: "2026-11-20T10:00:00Z",
            },
            versionCount: 1,
          },
        });
      });
      const u = userEvent.setup();
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      await screen.findByText("Total points");
      const editBtn = screen.getByRole("button", { name: /edit & resubmit|edit/i });
      await u.click(editBtn);

      const reasonInput = screen.getByLabelText(/revision reason/i);
      expect(reasonInput).toBeInTheDocument();
      expect(reasonInput).toHaveAttribute("id", "assignment-revision-reason");
      expect(reasonInput).toHaveAttribute("maxlength", "2000");
      expect(screen.getByText("0/2000")).toBeInTheDocument();

      // Bỏ trống nộp
      const submitBtn = screen.getByRole("button", { name: /resubmit/i });
      await u.click(submitBtn);

      await waitFor(() => expect(postBody).not.toBeNull());
      expect(postBody!.revisionReason).toBeUndefined();
    });

    it("cờ bật và đã có bản nộp dù versionCount 0 ⇒ hiện ô lý do sửa", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: { ...ASSIGNMENT_WITH_QUESTION, askRevisionReason: true },
            submission: {
              status: "RETURNED",
              grade: 5,
              feedback: "needs work",
              rubricScores: null,
              content: null,
              answers: { q1: "old answer" },
              attachments: [],
              submittedAt: "2026-11-20T10:00:00Z",
            },
            versionCount: 0,
          },
        }),
      );
      const u = userEvent.setup();
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      await screen.findByText("Total points");
      const editBtn = screen.getByRole("button", { name: /edit & resubmit|edit/i });
      await u.click(editBtn);

      expect(document.getElementById("assignment-revision-reason")).toBeInTheDocument();
    });

    it("có chữ ⇒ POST body chứa revisionReason", async () => {
      let postBody: Record<string, unknown> | null = null;
      (fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url, init) => {
        if (init?.method === "POST") {
          postBody = JSON.parse(String(init.body));
          return jsonResponse({ success: true, data: { id: "sub1" } });
        }
        return jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: { ...ASSIGNMENT_WITH_QUESTION, askRevisionReason: true },
            submission: {
              status: "RETURNED",
              grade: 5,
              feedback: "needs work",
              rubricScores: null,
              content: null,
              answers: { q1: "old answer" },
              attachments: [],
              submittedAt: "2026-11-20T10:00:00Z",
            },
            versionCount: 1,
          },
        });
      });
      const u = userEvent.setup();
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      await screen.findByText("Total points");
      const editBtn = screen.getByRole("button", { name: /edit & resubmit|edit/i });
      await u.click(editBtn);

      const reasonInput = screen.getByLabelText(/revision reason/i);
      const text = "Sửa lại bài theo góp ý";
      await u.type(reasonInput, text);
      expect(screen.getByText(`${text.length}/2000`)).toBeInTheDocument();

      const submitBtn = screen.getByRole("button", { name: /resubmit/i });
      await u.click(submitBtn);

      await waitFor(() => expect(postBody).not.toBeNull());
      expect(postBody!.revisionReason).toBe(text);
    });

    it("lỗi 400 field revisionReason ⇒ hiển thị lỗi tầng 1 dưới ô", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url, init) => {
        if (init?.method === "POST") {
          return jsonResponse(
            { success: false, error: "errors.reflection.tooLong", field: "revisionReason" },
            false,
          );
        }
        return jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: { ...ASSIGNMENT_WITH_QUESTION, askRevisionReason: true },
            submission: {
              status: "RETURNED",
              grade: 5,
              feedback: "needs work",
              rubricScores: null,
              content: null,
              answers: { q1: "old answer" },
              attachments: [],
              submittedAt: "2026-11-20T10:00:00Z",
            },
            versionCount: 1,
          },
        });
      });
      const u = userEvent.setup();
      renderWithProviders(<AssignmentSubmit lessonId="l1" isAuthenticated preview={false} />, {
        locale: "en",
      });
      await screen.findByText("Total points");
      const editBtn = screen.getByRole("button", { name: /edit & resubmit|edit/i });
      await u.click(editBtn);

      const reasonInput = screen.getByLabelText(/revision reason/i);
      await u.type(reasonInput, "abc");

      const submitBtn = screen.getByRole("button", { name: /resubmit/i });
      await u.click(submitBtn);

      expect(await screen.findByText("Too long (max 2000 characters).")).toBeInTheDocument();
      expect(reasonInput).toHaveAttribute("aria-invalid", "true");
    });
  });
});
