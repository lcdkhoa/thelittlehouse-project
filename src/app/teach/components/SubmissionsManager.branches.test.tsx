import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import SubmissionsManager from "./SubmissionsManager";

// Extra branch coverage for SubmissionsManager: nullish fallbacks (submissions,
// rubricScores, per-criterion scores), rubric save path (grade_ with a rubric
// config), non-Error catch paths, and the rubric-criterion / feedback onChange
// handlers.

vi.mock("@/components/BlockEditor/render/renderDoc", () => ({
  isEmptyDoc: (doc: unknown) => !doc,
  renderDoc: () => <div>rendered content</div>,
}));

const row = {
  id: "s1",
  status: "SUBMITTED" as const,
  grade: null,
  submittedAt: "2026-01-01T10:00:00.000Z",
  user: { id: "u1", name: "Jane Doe", email: "jane@example.com", image: null },
};

const detail = {
  ...row,
  feedback: null,
  rubricScores: null,
  content: { type: "doc", content: [] },
  attachments: [],
};

function renderManager(props: Partial<Parameters<typeof SubmissionsManager>[0]> = {}) {
  return renderWithProviders(
    <SnackbarProvider>
      <SubmissionsManager
        lessonId="l1"
        lessonTitle="Lesson 1"
        maxPoints={100}
        rubric={null}
        {...props}
      />
    </SnackbarProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SubmissionsManager — nullish fallbacks", () => {
  it("falls back to an empty row list when the load response omits submissions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: {} }) })),
    );
    renderManager();
    expect(await screen.findByText("No students have submitted yet.")).toBeInTheDocument();
  });

  it("still surfaces the generic error when the load-failure response carries a real error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ success: false, error: "quota exceeded" }),
      })),
    );
    renderManager();
    // The thrown error's message is discarded by the catch block — only the
    // generic i18n message is ever shown, regardless of what the server sent.
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("surfaces the generic error when a submission-detail fetch fails without an error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/submissions/")) {
          return { ok: false, json: async () => ({ success: false }) };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    renderManager();
    fireEvent.click(await screen.findByText("Jane Doe"));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("defaults every criterion score to 0 when opening a submission with no prior rubric scores", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/submissions/")) {
          // rubricScores is null: a first-time grade with a rubric config.
          return { ok: true, json: async () => ({ success: true, data: detail }) };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    renderManager({
      rubric: {
        criteria: [
          { title: "Clarity", maxPoints: 10 },
          { title: "Depth", maxPoints: 5 },
        ],
      },
    });
    fireEvent.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Grade \(100 max\): 0/)).toBeInTheDocument();
  });
});

describe("SubmissionsManager — rubric save path", () => {
  it("saves a rubric-scored grade, submitting rubricScores in the PATCH body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        if (String(url).includes("/submissions/") && opts?.method === "PATCH") {
          return { ok: true, json: async () => ({ success: true }) };
        }
        if (String(url).includes("/submissions/")) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: { ...detail, rubricScores: [{ title: "Clarity", score: 5 }] },
            }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    const u = userEvent.setup();
    renderManager({ rubric: { criteria: [{ title: "Clarity", maxPoints: 10 }] } });
    await u.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");

    await u.click(within(dialog).getByRole("button", { name: "Save grade" }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/submissions/s1" && c[1]?.method === "PATCH",
      );
      expect(call).toBeTruthy();
      const body = JSON.parse(call![1].body);
      expect(body).toEqual({
        grade: 5,
        feedback: null,
        status: "GRADED",
        rubricScores: [{ title: "Clarity", score: 5 }],
      });
    });
  });

  it("updates a rubric criterion's score and recomputes the effective grade on input", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/submissions/")) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: { ...detail, rubricScores: [{ title: "Clarity", score: 2 }] },
            }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    renderManager({ rubric: { criteria: [{ title: "Clarity", maxPoints: 10 }] } });
    fireEvent.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");

    const scoreInput = within(dialog).getByDisplayValue("2");
    fireEvent.change(scoreInput, { target: { value: "8" } });

    expect(within(dialog).getByText(/Grade \(100 max\): 8/)).toBeInTheDocument();
  });

  it("falls back to the generic i18n message when the save-grade PATCH fails without a server error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        if (String(url).includes("/submissions/") && opts?.method === "PATCH") {
          return { ok: false, json: async () => ({ success: false }) };
        }
        if (String(url).includes("/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: detail }) };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    renderManager();
    fireEvent.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save grade" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("shows the generic error when saving a grade throws a non-Error value", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        if (String(url).includes("/submissions/") && opts?.method === "PATCH") {
          // Intentionally throw a NON-Error to exercise the `instanceof Error`
          // false branch (generic "Something went wrong." fallback).
          throw "network down";
        }
        if (String(url).includes("/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: detail }) };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    renderManager();
    fireEvent.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save grade" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("includes typed feedback text in the PATCH body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        if (String(url).includes("/submissions/") && opts?.method === "PATCH") {
          return { ok: true, json: async () => ({ success: true }) };
        }
        if (String(url).includes("/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: detail }) };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    renderManager();
    fireEvent.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");

    const feedbackInput = within(dialog).getByPlaceholderText("Write feedback for the student…");
    fireEvent.change(feedbackInput, { target: { value: "Great work!" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save grade" }));

    await waitFor(() => {
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
        (c) => c[0] === "/api/submissions/s1" && c[1]?.method === "PATCH",
      );
      expect(call).toBeTruthy();
      const body = JSON.parse(call![1].body);
      expect(body.feedback).toBe("Great work!");
    });
  });
});
