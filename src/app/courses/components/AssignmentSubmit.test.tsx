import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../test/render";
import AssignmentSubmit from "./AssignmentSubmit";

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

describe("AssignmentSubmit", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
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

  it("shows a sign-in prompt for guests", () => {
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
    expect(await screen.findByText("Your work")).toBeInTheDocument();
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
          data: { role: "student", assignment: ASSIGNMENT, submission: null },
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
    await screen.findByText("Your work");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-1/submissions",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(await screen.findByText("Submitted")).toBeInTheDocument();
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
    expect(await screen.findByText("Graded")).toBeInTheDocument();
    expect(screen.getByText("90/100 points")).toBeInTheDocument();
    expect(screen.getByText("Great work!")).toBeInTheDocument();
    // Graded submissions can't be edited/resubmitted.
    expect(screen.queryByText("Edit & resubmit")).not.toBeInTheDocument();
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
    expect(await screen.findByText("Your work")).toBeInTheDocument();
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
    expect(screen.queryByText("Your work")).not.toBeInTheDocument();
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
    await screen.findByText("Your work");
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
          data: { role: "student", assignment: ASSIGNMENT, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: false, error: "Server exploded" }, false));
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Your work");
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Server exploded")).toBeInTheDocument();
  });
});
