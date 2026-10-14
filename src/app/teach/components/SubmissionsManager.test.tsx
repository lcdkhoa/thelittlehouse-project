import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import SubmissionsManager from "./SubmissionsManager";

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

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("/submissions/")) {
        return { ok: true, json: async () => ({ success: true, data: detail }) };
      }
      return {
        ok: true,
        json: async () => ({ success: true, data: { submissions: [row] } }),
      };
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SubmissionsManager", () => {
  it("loads and renders the submissions table", async () => {
    renderManager();
    expect(await screen.findByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("Ungraded")).toBeInTheDocument();
  });

  it("shows the empty state when there are no submissions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { submissions: [] } }),
      })),
    );
    renderManager();
    expect(await screen.findByText("No students have submitted yet.")).toBeInTheDocument();
  });

  it("shows a generic error alert when the load fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ success: false, error: "" }) })),
    );
    renderManager();
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("opens the grading drawer on row click and saves a grade", async () => {
    const u = userEvent.setup();
    renderManager();
    await u.click(await screen.findByText("Jane Doe"));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("rendered content")).toBeInTheDocument();

    const gradeInput = within(dialog).getByDisplayValue("0");
    await u.clear(gradeInput);
    await u.type(gradeInput, "85");

    await u.click(within(dialog).getByRole("button", { name: "Save grade" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/submissions/s1",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/submissions/s1" && c[1]?.method === "PATCH",
    );
    const body = JSON.parse(call![1].body);
    expect(body).toEqual({ grade: 85, feedback: null, status: "GRADED" });
  });

  it("returns a submission for revision", async () => {
    const u = userEvent.setup();
    renderManager();
    await u.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Return for revision" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/submissions/s1",
        expect.objectContaining({ method: "PATCH" }),
      );
    });
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === "/api/submissions/s1" && c[1]?.method === "PATCH",
    );
    expect(call).toBeTruthy();
  });

  // D-347/D5: "Save grade" and "Return for revision" sit side by side in the
  // drawer footer and shared one flag, so the spinner had to be keyed by outcome.
  it("spins only the grading button that was clicked", async () => {
    const u = userEvent.setup();
    renderManager();
    await u.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");

    let release!: () => void;
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
        }),
    );
    const save = within(dialog).getByRole("button", { name: "Save grade" });
    const ret = within(dialog).getByRole("button", { name: "Return for revision" });
    await u.click(save);

    await waitFor(() => expect(save.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(ret.querySelector(".MuiCircularProgress-root")).toBeNull();
    expect(ret).toBeDisabled();
    release();
  });

  it("computes the effective grade as the sum of rubric criteria scores", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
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
    expect(within(dialog).getByDisplayValue("5")).toBeInTheDocument();
    expect(within(dialog).getByText(/Grade \(100 max\): 5/)).toBeInTheDocument();
  });
});

describe("SubmissionsManager — more branches", () => {
  const gradedRow = {
    id: "s2",
    status: "GRADED" as const,
    grade: 85,
    submittedAt: "2026-02-02T09:00:00.000Z",
    user: { id: "u2", name: "Max Score", email: "max@example.com", image: "https://cdn/x.png" },
  };

  it("renders a graded row with its score and a GRADED status chip", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { submissions: [gradedRow] } }),
      })),
    );
    renderManager();
    expect(await screen.findByText("Max Score")).toBeInTheDocument();
    expect(screen.getByText("85/100")).toBeInTheDocument();
    expect(screen.getByText("Graded").closest("[data-tone]")).toHaveAttribute(
      "data-tone",
      "success",
    );
  });

  it("shows the no-text placeholder and lists attachments (with and without a download URL)", async () => {
    const detailWithFiles = {
      ...detail,
      content: null, // isEmptyDoc(null) → true → no-text placeholder, renderDoc not called
      attachments: [
        { key: "k1", name: "essay.pdf", size: 10, mime: "application/pdf", url: "https://r2/dl" },
        { key: "k2", name: "pending.doc", size: 20, mime: "application/msword", url: null },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/submissions/")) {
          return { ok: true, json: async () => ({ success: true, data: detailWithFiles }) };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    renderManager();
    fireEvent.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText("rendered content")).not.toBeInTheDocument();
    expect(within(dialog).getByText("essay.pdf")).toBeInTheDocument();
    expect(within(dialog).getByText("pending.doc")).toBeInTheDocument();
  });

  it("surfaces an error when opening a submission detail fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/submissions/")) {
          return { ok: false, json: async () => ({ success: false, error: "boom" }) };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    renderManager();
    fireEvent.click(await screen.findByText("Jane Doe"));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("surfaces the server error when saving a grade fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, opts?: { method?: string }) => {
        if (String(url).includes("/submissions/") && opts?.method === "PATCH") {
          return { ok: false, json: async () => ({ success: false, error: "grade rejected" }) };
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
    expect(await screen.findByText("grade rejected")).toBeInTheDocument();
  });

  it("T-23: the grading drawer shows the picked option, the 'other' answer and the reason", async () => {
    const questions = [
      {
        id: "q1",
        prompt: "Hà nên chọn cách nào?",
        inputKind: "CHOICE" as const,
        maxPoints: 100,
        sample: "Cách 2",
        choice: {
          multiple: false,
          options: [
            { id: "o1", text: "Cách 1" },
            { id: "o2", text: "Cách 2" },
          ],
          allowOther: true,
          explainLabel: "Vì sao?",
        },
      },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/submissions/")) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                ...detail,
                content: {
                  answers: {
                    q1: { selected: ["o2"], other: "Hỏi bác sĩ", text: "Tăng dần an toàn" },
                    gone: { selected: ["x"], text: "Câu đã xoá" },
                  },
                },
              },
            }),
          };
        }
        return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
      }),
    );
    const u = userEvent.setup();
    renderManager({ questions });
    await u.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByText("Cách 2").length).toBeGreaterThan(0);
    expect(within(dialog).getByText(/Hỏi bác sĩ/)).toBeInTheDocument();
    expect(within(dialog).getByText("Tăng dần an toàn")).toBeInTheDocument();
    // The orphan answer (its question was deleted) is still on screen.
    expect(within(dialog).getByText("Câu đã xoá")).toBeInTheDocument();
  });
});

/**
 * Đ-7 — 4 `FieldLabel` trong file này. Hai trong đó là nhãn ĐỘNG dựng từ dữ liệu
 * (số thứ tự câu hỏi / tên tiêu chí), nên chúng chuyển nguyên xi sang prop
 * `label` và mỗi ô nhận `id` có chỉ số. `FieldLabel` cho danh sách tệp KHÔNG
 * phải nhãn trường — nó gắn cho một danh sách chỉ-đọc, nên thành Typography
 * chứ không bọc ModernField (một group không có control là sai).
 */
describe("SubmissionsManager — tên khả truy cập của các ô (Đ-7)", () => {
  it("ô điểm tổng có nhãn (không rubric, không câu hỏi)", async () => {
    const u = userEvent.setup();
    renderManager();
    await u.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Grade (100 max)")).toBeInstanceOf(HTMLInputElement);
  });

  it("ô nhận xét có tên khả truy cập, không chỉ có placeholder", async () => {
    const u = userEvent.setup();
    renderManager();
    await u.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Feedback")).toBeInstanceOf(HTMLTextAreaElement);
  });

  it("mỗi ô điểm tiêu chí rubric có nhãn RIÊNG kèm tên tiêu chí", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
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
    expect(within(dialog).getByLabelText(/Clarity/)).toBeInstanceOf(HTMLInputElement);
  });

  it("nhãn danh sách tệp KHÔNG dựng ra một group rỗng", async () => {
    const u = userEvent.setup();
    renderManager();
    await u.click(await screen.findByText("Jane Doe"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("group", { name: /attachment/i })).not.toBeInTheDocument();
  });
});
