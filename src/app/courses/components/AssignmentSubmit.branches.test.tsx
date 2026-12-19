import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../test/render";
import AssignmentSubmit from "./AssignmentSubmit";

/**
 * Branch-coverage top-up for AssignmentSubmit.tsx. AssignmentSubmit.test.tsx
 * covers the happy paths (first submit, graded, returned, late-closed, upload,
 * submit error); this file targets the remaining reachable branches: load
 * failures (both operands of the `!res.ok || !json.success` check + both sides
 * of the `??` fallback), a missing assignment payload, submissions with
 * omitted attachments, empty/over-limit file selection, upload failures (both
 * message-present and message-absent, plus a non-Error rejection), TEXT-only /
 * FILE-only submission types, the due-date chip's overdue-but-not-closed and
 * not-yet-due tones, the read-only status card's content/attachment rendering,
 * the error-alert dismiss action, and removing an uploaded file.
 */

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

/** One SHORT question — the only way to put text in without driving Tiptap. */
const SHORT_QUESTION = {
  id: "q1",
  prompt: "Explain",
  inputKind: "SHORT" as const,
  maxPoints: 10,
};

describe("AssignmentSubmit — branch coverage", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    // A hoisted vi.fn() outlives restoreAllMocks — clear it explicitly.
    snackbar.error.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // ── load() failure paths ────────────────────────────────────────────────

  it("shows a load error when the initial fetch resolves not-ok with a message", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false, error: "boom" }, false),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByText("Could not submit.")).toBeInTheDocument();
  });

  it("shows a load error when the initial fetch succeeds but success:false with no message", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: false }, true),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByText("Could not submit.")).toBeInTheDocument();
  });

  it("shows a load error when the initial fetch rejects outright", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("network down"));
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByText("Could not submit.")).toBeInTheDocument();
  });

  it("shows a not-configured alert when the assignment payload is missing (D-255)", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({ success: true, data: { role: "student", submission: null } }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(
      await screen.findByText(
        "Your teacher hasn't set this assignment up yet, so you can't submit.",
      ),
    ).toBeInTheDocument();
  });

  it("falls back to an empty file list when a loaded submission omits attachments", async () => {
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
            submittedAt: "2026-07-15T00:00:00.000Z",
          },
        },
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await user.click(await screen.findByRole("button", { name: "Edit & resubmit" }));
    await screen.findByText("Total points");
    // No leftover attachment chip and the dropzone starts empty.
    expect(screen.getByRole("button", { name: /add files/i })).toBeInTheDocument();
  });

  // ── handleFiles() branches ──────────────────────────────────────────────

  it("does nothing when the file input change carries no files", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "student", assignment: ASSIGNMENT, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    // Only the initial load call happened — no upload was attempted.
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  });

  it("stops uploading once maxFiles is reached, dropping the extra picks", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT, submission: null }, // maxFiles: 3
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { key: "k1", name: "a.pdf", size: 10, mime: "application/pdf", url: null },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { key: "k2", name: "b.pdf", size: 10, mime: "application/pdf", url: null },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { key: "k3", name: "c.pdf", size: 10, mime: "application/pdf", url: null },
        }),
      );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    const files = ["a.pdf", "b.pdf", "c.pdf", "d.pdf"].map(
      (name) => new File(["x"], name, { type: "application/pdf" }),
    );
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, files);

    await waitFor(() => expect(screen.getByText("c.pdf")).toBeInTheDocument());
    expect(screen.queryByText("d.pdf")).not.toBeInTheDocument();
    // load (1) + 3 accepted uploads = 4 calls; the 4th file never hit the network.
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("shows the upload error message when the server rejects with a message", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: false, error: "Too large" }, false));
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "big.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Too large")).toBeInTheDocument();
  });

  it("shows the generic upload error when the server rejects without a message", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: false }, true));
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "big.pdf", { type: "application/pdf" }));
    // D-323: a body carrying no `error` at all is not a business answer we can
    // show — classifyApiError calls it tier 3, so it goes to the system toast
    // rather than the form banner. (A message-carrying rejection, tested above,
    // still lands in the banner.)
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("Could not upload the file."));
  });

  it("sends a non-Error upload rejection to the system toast", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT, submission: null },
        }),
      )
      .mockRejectedValueOnce("offline");
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Total points");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "big.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("Could not upload the file."));
  });

  it("removes an uploaded file from the list", async () => {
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
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["hello"], "notes.pdf", { type: "application/pdf" }));
    await screen.findByText("notes.pdf");
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("notes.pdf")).not.toBeInTheDocument();
  });

  // ── submit() branches ───────────────────────────────────────────────────

  /**
   * D-323 changed the entry condition: an assignment with nothing filled in is
   * refused client-side, so this branch is now reached with ONE file attached
   * (which is what a real FILE-only submission looks like anyway). What it
   * still proves is the same thing: `allowsText === false` ⇒ `content` is
   * omitted from the payload entirely.
   */
  it("submits FILE-only assignments without a text editor and with attachments only", async () => {
    const fileOnly = { ...ASSIGNMENT, submissionTypes: ["FILE"] as const };
    const attachment = {
      key: "k1",
      name: "notes.pdf",
      size: 10,
      mime: "application/pdf",
      url: null,
    };
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: fileOnly, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: true, data: attachment })) // upload
      .mockResolvedValueOnce(jsonResponse({ success: true, data: {} }))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: fileOnly,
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
    expect(document.querySelector(".ProseMirror")).not.toBeInTheDocument();

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "notes.pdf", { type: "application/pdf" }));
    await screen.findByText("notes.pdf");

    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenNthCalledWith(
        3,
        "/api/lessons/lesson-1/submissions",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ content: undefined, attachments: [attachment] }),
        }),
      ),
    );
    expect(await screen.findByRole("heading", { name: "Submitted" })).toBeInTheDocument();
  });

  /**
   * D-323: reaching this branch needs actual text now. Driving the Tiptap
   * editor from jsdom is unreliable, so the content arrives the way a real
   * resubmission gets it — from a RETURNED submission the learner reopens.
   */
  it("submits TEXT-only assignments without a dropzone and with content only", async () => {
    const textOnly = { ...ASSIGNMENT, submissionTypes: ["TEXT"] as const };
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "My essay" }] }],
    };
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: textOnly,
            submission: {
              status: "RETURNED",
              grade: null,
              feedback: null,
              rubricScores: null,
              content: doc,
              attachments: [],
              submittedAt: "2026-07-15T00:00:00.000Z",
            },
          },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: true, data: {} }))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: textOnly,
            submission: {
              status: "SUBMITTED",
              grade: null,
              feedback: null,
              rubricScores: null,
              content: doc,
              attachments: [],
              submittedAt: "2026-07-15T00:00:00.000Z",
            },
          },
        }),
      );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await userEvent.click(await screen.findByRole("button", { name: /edit & resubmit/i }));
    await screen.findByText("Total points");
    expect(document.querySelector('input[type="file"]')).not.toBeInTheDocument();
    expect(document.querySelector(".ProseMirror")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /resubmit|^submit$/i }));
    await waitFor(() =>
      expect(fetch).toHaveBeenNthCalledWith(2, expect.anything(), expect.anything()),
    );
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[1];
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body as string);
    // allowsText: content is included (not dropped as `undefined`); allowsFile
    // false → attachments always [].
    expect(body).toHaveProperty("content");
    expect(body.attachments).toEqual([]);
  });

  /** Fill the one SHORT question so the client-side empty check lets us through. */
  async function answerAndSubmit() {
    await screen.findByText("Total points");
    await userEvent.type(screen.getByRole("textbox"), "An answer");
    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
  }

  const WITH_QUESTION = { ...ASSIGNMENT, questions: [SHORT_QUESTION] };

  it("sends a bodyless submit rejection to the system toast", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: WITH_QUESTION, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: false }, true));
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await answerAndSubmit();
    // No `error` in the body ⇒ tier 3 ⇒ toast (see the upload twin above).
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("Could not submit."));
  });

  it("sends a non-Error submit rejection to the system toast", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: WITH_QUESTION, submission: null },
        }),
      )
      .mockRejectedValueOnce("offline");
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await answerAndSubmit();
    // A thrown request is a diagnosis, not a business answer: submit() reports
    // `errors.network` on purpose, and that wins over the caller's fallback.
    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Network error. Please try again."),
    );
  });

  it("dismisses the error banner", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: WITH_QUESTION, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: false, error: "Server exploded" }, false));
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await answerAndSubmit();
    const alertText = await screen.findByText("Server exploded");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(alertText).not.toBeInTheDocument());
  });

  // ── due-date chip tone / closed gating ──────────────────────────────────

  it("stays open (not closed) when overdue but late submissions are allowed", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          role: "student",
          assignment: { ...ASSIGNMENT, dueAt: "2020-01-01T00:00:00.000Z", allowLate: true },
          submission: null,
        },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByText("Total points")).toBeInTheDocument();
    expect(screen.queryByText(/submissions are closed/i)).not.toBeInTheDocument();
    expect(screen.getByText("Due")).toBeInTheDocument();
  });

  it("shows a neutral due-date chip when the deadline hasn't passed", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          role: "student",
          assignment: { ...ASSIGNMENT, dueAt: "2099-01-01T00:00:00.000Z", allowLate: true },
          submission: null,
        },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByText("Total points")).toBeInTheDocument();
    expect(screen.getByText("Due")).toBeInTheDocument();
  });

  // ── StatusCard read-only content/attachments ────────────────────────────

  it("renders submitted work content and a downloadable attachment on the status card", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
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
            content: {
              type: "doc",
              content: [{ type: "paragraph", content: [{ type: "text", text: "My essay body" }] }],
            },
            attachments: [
              {
                key: "k1",
                name: "essay.pdf",
                size: 500,
                mime: "application/pdf",
                url: "https://cdn.example.com/essay.pdf",
              },
            ],
            submittedAt: "2026-07-15T00:00:00.000Z",
          },
        },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    expect(await screen.findByText("My essay body")).toBeInTheDocument();
    expect(screen.getByText("Attachments")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "essay.pdf" });
    expect(link).toHaveAttribute("href", "https://cdn.example.com/essay.pdf");
    expect(screen.getByRole("link", { name: "Download" })).toBeInTheDocument();
    // Read-only card never passes onRemove — no remove action for these files.
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });
});
