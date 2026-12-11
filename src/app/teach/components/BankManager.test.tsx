import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BankManager from "./BankManager";

// useRouter — nextjs-toploader/app
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// Feature gates
const flags = vi.hoisted(() => ({ importDocx: true, chart: true }));
const limitVal = vi.hoisted(() => ({ value: 100 }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: (key: string) => ({
    allowed:
      key === "quiz_import_docx"
        ? flags.importDocx
        : key === "interactive_chart"
          ? flags.chart
          : true,
    requiredPlan: null,
  }),
  useLimit: () => limitVal.value,
}));

// Stub pdfjs-dist (DOMMatrix crash)
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Stub heavy child
vi.mock("./ChartQuestionFields", () => ({
  default: () => <div />,
  chartDraftIssues: () => [],
  emptyChartData: () => ({}),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

const sampleQuestion = {
  id: "q1",
  prompt: "What is 2+2?",
  type: "SINGLE_CHOICE",
  points: 1,
  explanation: null,
  tags: ["math"],
  options: [
    { text: "3", isCorrect: false },
    { text: "4", isCorrect: true },
  ],
};

beforeEach(() => {
  flags.importDocx = true;
  flags.chart = true;
  limitVal.value = 100;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [sampleQuestion], total: 1 },
      }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BankManager masthead (Batch B)", () => {
  it("renders New-question as a primary ModernButton", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const btn = await screen.findByRole("button", { name: /new question/i });
    expect(btn).toHaveAttribute("data-variant", "primary");
  });

  it("renders Import as a secondary ModernImportButton", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const btn = await screen.findByRole("button", { name: /^import$/i });
    expect(btn).toHaveAttribute("data-variant", "secondary");
  });

  it("shows usage chip with warning tone when at limit", async () => {
    limitVal.value = 1; // total=1, limit=1 → at limit
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const chip = await screen.findByText(/1\/1/);
    expect(chip.closest("[data-tone]")).toHaveAttribute("data-tone", "warning");
  });

  it("shows usage chip with neutral tone when below limit", async () => {
    limitVal.value = 100; // total=1, limit=100 → below
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const chip = await screen.findByText(/1\/100/);
    expect(chip.closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
  });
});

describe("BankManager card list (Batch B)", () => {
  it("renders a question card with prompt text", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    expect(await screen.findByText("What is 2+2?")).toBeInTheDocument();
  });

  it("renders tags as ModernChip", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const tagChip = await screen.findByText("math");
    expect(tagChip.closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
  });
});

describe("BankManager dialogs (Batch C)", () => {
  it("opens QuestionDialog and renders ModernButtons in footer", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const newBtn = await screen.findByRole("button", { name: /new question/i });
    await user.click(newBtn);

    const cancelBtn = await screen.findByRole("button", { name: /cancel/i });
    const saveBtn = await screen.findByRole("button", { name: /save/i });
    expect(cancelBtn).toHaveAttribute("data-variant", "ghost");
    expect(saveBtn).toHaveAttribute("data-variant", "primary");

    const addOptionBtn = screen.getByRole("button", { name: /add option/i });
    expect(addOptionBtn).toHaveAttribute("data-variant", "ghost");
  });

  it("opens the edit dialog pre-filled with the existing question", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const editBtn = screen.getByRole("button", { name: "edit" });
    await user.click(editBtn);

    expect(await screen.findByText("Edit question")).toBeInTheDocument();
    expect(screen.getByDisplayValue("What is 2+2?")).toBeInTheDocument();
  });

  it("shows a validation error when saving a choice question with fewer than 2 options", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const newBtn = await screen.findByRole("button", { name: /new question/i });
    await user.click(newBtn);
    const saveBtn = await screen.findByRole("button", { name: /^save$/i });
    await user.click(saveBtn);
    expect(await screen.findByText(/at least 2/i)).toBeInTheDocument();
  });

  it("saves a new question via POST /api/bank/questions", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const newBtn = await screen.findByRole("button", { name: /new question/i });
    await user.click(newBtn);

    const textFields = screen.getAllByRole("textbox");
    fireEvent.change(textFields[0], { target: { value: "New prompt" } });
    const options = screen.getAllByPlaceholderText("Option text");
    fireEvent.change(options[0], { target: { value: "Answer A" } });
    fireEvent.change(options[1], { target: { value: "Answer B" } });

    const saveBtn = screen.getByRole("button", { name: /^save$/i });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/bank/questions",
        expect.objectContaining({ method: "POST" }),
      );
    });
  }, 15000);

  it("deletes a question through the confirm dialog", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const deleteBtn = screen.getByRole("button", { name: "delete" });
    await user.click(deleteBtn);

    const confirmBtn = await screen.findByRole("button", { name: "Delete" });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/bank/questions/q1",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
  });

  // D-347/D5: both only greyed out. Each lives in its own dialog, so the shared
  // `busy` cannot spin two buttons at once here.
  it("spins the bank delete confirm while the DELETE is in flight", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: "delete" }));
    const confirm = await screen.findByRole("button", { name: "Delete" });

    let release!: () => void;
    vi.mocked(fetch).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
        }) as never,
    );
    await user.click(confirm);

    await waitFor(() => expect(confirm.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(
      screen.getByRole("button", { name: "Cancel" }).querySelector(".MuiCircularProgress-root"),
    ).toBeNull();
    release();
  });

  it("locks CHART type in the type picker when interactive_chart is not entitled", async () => {
    flags.chart = false;
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const newBtn = await screen.findByRole("button", { name: /new question/i });
    await user.click(newBtn);
    await screen.findByText("Add question");
    // Open the type select.
    const typeSelect = screen.getAllByRole("combobox")[0];
    await user.click(typeSelect);
    const chartOption = await screen.findByRole("option", { name: /chart/i });
    expect(chartOption.querySelector("svg")).toBeTruthy();
  });
});

describe("BankManager filters + pagination (extra)", () => {
  it("disables New question when at the bank size limit", async () => {
    limitVal.value = 1; // total=1 from sampleQuestion, limit=1 → at limit
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const newBtn = await screen.findByRole("button", { name: /new question/i });
    expect(newBtn).toBeDisabled();
  });

  it("opens the upgrade modal instead of the file picker when docx import is locked", async () => {
    flags.importDocx = false;
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const importBtn = await screen.findByRole("button", { name: /^import$/i });
    expect(importBtn).toBeInTheDocument();
    await user.click(importBtn);
    // Locked state still renders the menu option (with a lock icon) rather than a
    // disabled state — clicking triggers openUpgrade instead of the hidden
    // file input, which we don't assert further here (no spy wired for it).
    expect(await screen.findByRole("menuitem", { name: /import from word/i })).toBeInTheDocument();
  });

  it("shows an empty state when there are no bank questions", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [], total: 0 } }),
    }));
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    expect(await screen.findByText("Your bank has no questions yet.")).toBeInTheDocument();
  });

  it("shows a generic error alert when the load request fails", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
      ok: false,
      json: async () => ({ success: false, error: "boom" }),
    }));
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("re-fetches with a type filter param when ModernFilter Apply runs", async () => {
    const fm = fetch as unknown as ReturnType<typeof vi.fn>;
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /true\s*\/\s*false/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("type=TRUE_FALSE"))).toBe(true),
    );
  });

  // Nhóm "Thẻ" là tính năng chính của Task 17: options KHÔNG phải hằng số, chúng
  // đến từ `facets.tags` của API (tính trên toàn bộ bank của chủ sở hữu).
  it("chip thẻ dựng từ facets.tags của API và gửi tag lên API", async () => {
    const fm = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [sampleQuestion], total: 1, facets: { tags: ["aptis", "writing"] } },
      }),
    }));
    vi.stubGlobal("fetch", fm);
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /^writing$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("tag=writing"))).toBe(true),
    );
  });

  it("chọn nhiều thẻ gửi CSV — API khớp BẤT KỲ thẻ (hasSome)", async () => {
    const fm = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [sampleQuestion], total: 1, facets: { tags: ["aptis", "writing"] } },
      }),
    }));
    vi.stubGlobal("fetch", fm);
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /^aptis$/i }));
    await user.click(screen.getByRole("button", { name: /^writing$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(
        fm.mock.calls.some((c) => decodeURIComponent(String(c[0])).includes("tag=aptis,writing")),
      ).toBe(true),
    );
  });

  // Facet tính trên toàn bank chứ không theo filter — lọc theo một thẻ rồi mở lại
  // popup thì các thẻ khác phải còn nguyên, nếu không sẽ không bỏ chọn lại được.
  it("thẻ khác vẫn còn trong popup sau khi đã lọc theo một thẻ", async () => {
    const fm = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [sampleQuestion], total: 1, facets: { tags: ["aptis", "writing"] } },
      }),
    }));
    vi.stubGlobal("fetch", fm);
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /^writing$/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("tag=writing"))).toBe(true),
    );
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    expect(screen.getByRole("button", { name: /^aptis$/i })).toBeInTheDocument();
  });

  it("bank không có thẻ nào → nhóm Thẻ hiện 'không có lựa chọn', không vỡ", async () => {
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    expect(screen.getByText(/no matching option/i)).toBeInTheDocument();
  });

  it("resets to page 1 when filters are applied", async () => {
    const fm = vi.fn(async (input: string) => {
      if (String(input).includes("/api/bank/questions") && !String(input).includes("import")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              items: [sampleQuestion],
              total: 50,
              facets: { tags: ["aptis"] },
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fm);
    const { userEvent } = await import("../../../../test/render");
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(
      within(screen.getByRole("navigation")).getByRole("button", { name: "Go to page 2" }),
    );
    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("page=2"))).toBe(true),
    );
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /true\s*\/\s*false/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() => {
      const after = fm.mock.calls
        .map((c) => String(c[0]))
        .filter((u) => u.includes("type=TRUE_FALSE"));
      expect(after.length).toBeGreaterThan(0);
      expect(after.every((u) => u.includes("page=1"))).toBe(true);
    });
  });
});

describe("BankManager import + editing (extra)", () => {
  it("imports a docx file and reloads", async () => {
    const fm = vi.fn(async (input: string) => {
      if (String(input).includes("import-docx")) {
        return { ok: true, json: async () => ({ success: true, data: { count: 3 } }) };
      }
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fm);
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "questions.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() =>
      expect(fm.mock.calls.some((c) => String(c[0]).includes("import-docx"))).toBe(true),
    );
  });

  it("surfaces an import error", async () => {
    const fm = vi.fn(async (input: string) => {
      if (String(input).includes("import-docx")) {
        return { ok: false, json: async () => ({ success: false, error: "bad file" }) };
      }
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fm);
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "q.docx", { type: "application/msword" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText("bad file")).toBeInTheDocument();
  });

  it("PATCHes an edited question on save", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: "edit" }));
    await screen.findByText("Edit question");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/bank/questions/q1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });

  it("adds and removes an answer option in the editor", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    expect(screen.getAllByPlaceholderText("Option text")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /add option/i }));
    expect(screen.getAllByPlaceholderText("Option text")).toHaveLength(3);
  });

  it("adds a tag via the Enter key", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    const tagField = screen.getByPlaceholderText(/tag/i);
    fireEvent.change(tagField, { target: { value: "algebra" } });
    fireEvent.keyDown(tagField, { key: "Enter" });
    expect(await screen.findByText("algebra")).toBeInTheDocument();
  });

  it("shows the complex-type note when editing an imported non-choice, non-chart type", async () => {
    const fillBlank = {
      ...sampleQuestion,
      id: "q-fb",
      type: "FILL_BLANK",
      options: [],
      data: { blanks: [{ accept: ["4"] }] },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { items: [fillBlank], total: 1 } }),
      })),
    );
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: "edit" }));
    await screen.findByText("Edit question");
    // choice option editor is gone; the info note is shown instead
    expect(screen.queryAllByPlaceholderText("Option text")).toHaveLength(0);
    expect(
      screen.getByText(/The answer for this question type can't be edited here/i),
    ).toBeInTheDocument();
  });
});

/**
 * Đ-7 — 5 `FieldLabel` + 7 ô trong file này. Ô loại câu hỏi là một `select`, và
 * `select` KHÔNG nối được bằng `<label htmlFor>` (MUI dựng combobox là một div)
 * ⇒ ModernTextField nối nó bằng `slotProps.select.labelId`. Nhóm đáp án là hàng
 * lặp, nên mỗi hàng có tên riêng kèm chỉ số — kể cả ô tích "đáp án đúng", vốn
 * là một `Checkbox` bọc trong `FormControlLabel label=""`, tức VÔ DANH.
 */
describe("BankManager — tên khả truy cập của các ô (Đ-7)", () => {
  const openDrawer = async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    return user;
  };

  it("hộp tìm kiếm ngân hàng có tên khả truy cập", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await waitFor(() =>
      expect(screen.getByLabelText("Search question text…")).toBeInstanceOf(HTMLInputElement),
    );
  });

  it("đề bài, điểm và giải thích tìm được bằng nhãn", async () => {
    await openDrawer();
    expect(screen.getByLabelText(/Question text/)).toBeInstanceOf(HTMLTextAreaElement);
    expect(screen.getByLabelText("Points")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText(/Explanation/)).toBeInTheDocument();
  });

  it("select loại câu hỏi có tên — nó là div role=combobox, không nối được bằng htmlFor", async () => {
    await openDrawer();
    expect(screen.getByRole("combobox", { name: "Type" })).toBeInTheDocument();
  });

  it("mỗi hàng đáp án có tên riêng theo chỉ số, cả ô chữ và ô tích đúng/sai", async () => {
    await openDrawer();
    expect(screen.getByLabelText("Option 1")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("Option 2")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("Option 1 is correct")).toBeInstanceOf(HTMLInputElement);
  });

  it("nhóm đáp án là một group có tên", async () => {
    await openDrawer();
    expect(screen.getByRole("group", { name: "Options" })).toBeInTheDocument();
  });

  it("ô nhập từ khoá có tên, tái dùng tiêu đề section chứ không thêm khoá i18n mới", async () => {
    await openDrawer();
    expect(screen.getByLabelText("Tags")).toBeInstanceOf(HTMLInputElement);
  });

  it("going to page 2 shows the second page of items", async () => {
    const q2 = { ...sampleQuestion, id: "q-2", prompt: "Question on page 2" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const isPage2 = String(url).includes("page=2");
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { items: isPage2 ? [q2] : [sampleQuestion], total: 30 },
          }),
        };
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");

    const pagination = screen.getByRole("navigation");
    await user.click(within(pagination).getByRole("button", { name: "Go to page 2" }));

    expect(await screen.findByText("Question on page 2")).toBeInTheDocument();
  });

  it("renders ModernAppPage list shell with level-1 heading and no eyebrow", async () => {
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toHaveAttribute("data-app-page", "list");
    expect(screen.getByRole("heading", { level: 1, name: "Question bank" })).toBeInTheDocument();
    expect(screen.getAllByText("Question bank")).toHaveLength(1);
  });
});

describe("BankManager editor partial PATCH + authorable types (#42)", () => {
  it("(a) create dialog type picker excludes FILL_BLANK and MATCHING, includes SINGLE_CHOICE and CHART", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");

    await user.click(screen.getByRole("combobox", { name: "Type" }));
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByRole("option", { name: "Single choice" })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: /Interactive chart/i })).toBeInTheDocument();
    expect(within(listbox).queryByRole("option", { name: "Fill in the blank" })).toBeNull();
    expect(within(listbox).queryByRole("option", { name: "Matching" })).toBeNull();
  });

  it("(b) list type filter still offers Fill in the blank and Matching", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));

    expect(await screen.findByText("Fill in the blank")).toBeInTheDocument();
    expect(screen.getByText("Matching")).toBeInTheDocument();
  });

  it("(c) edit imported MATCHING row: type disabled, helper text shown, PATCH omits type/options/data", async () => {
    const matchingQuestion = {
      id: "q-match",
      prompt: "Match capitals",
      type: "MATCHING",
      points: 2,
      explanation: "Keep me",
      tags: ["geo"],
      options: [],
      data: {
        pairs: [
          { left: "VN", right: "Hanoi" },
          { left: "JP", right: "Tokyo" },
        ],
      },
    };
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [matchingQuestion], total: 1 },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("Match capitals");
    await user.click(screen.getByRole("button", { name: "edit" }));
    await screen.findByText("Edit question");

    const typeCombo = screen.getByRole("combobox", { name: "Type" });
    expect(typeCombo).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByText(
        "The answer for this question type can't be edited here — author it in the quiz editor or import from Word. You can still edit the prompt, points, explanation and tags.",
      ),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Question text/), {
      target: { value: "Match world capitals" },
    });
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        (c) => c[0] === "/api/bank/questions/q-match" && (c[1] as RequestInit)?.method === "PATCH",
      );
      expect(patchCall).toBeDefined();
      const sent = JSON.parse((patchCall![1] as RequestInit).body as string);
      expect(sent.prompt).toBe("Match world capitals");
      expect("type" in sent).toBe(false);
      expect("options" in sent).toBe(false);
      expect("data" in sent).toBe(false);
    });
  }, 15000);

  it("(d) edit a choice row and clear explanation sends explanation: null", async () => {
    const withExplanation = { ...sampleQuestion, explanation: "Old note" };
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [withExplanation], total: 1 },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: "edit" }));
    await screen.findByText("Edit question");

    fireEvent.change(screen.getByLabelText(/Explanation/), { target: { value: "   " } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        (c) => c[0] === "/api/bank/questions/q1" && (c[1] as RequestInit)?.method === "PATCH",
      );
      expect(patchCall).toBeDefined();
      const sent = JSON.parse((patchCall![1] as RequestInit).body as string);
      expect(sent.explanation).toBeNull();
    });
  }, 15000);

  it("(e) create with empty explanation omits explanation key from POST body", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [sampleQuestion], total: 1 },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");

    fireEvent.change(screen.getByLabelText(/Question text/), { target: { value: "New Q" } });
    const opts = screen.getAllByPlaceholderText("Option text");
    fireEvent.change(opts[0], { target: { value: "A" } });
    fireEvent.change(opts[1], { target: { value: "B" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        (c) => c[0] === "/api/bank/questions" && (c[1] as RequestInit)?.method === "POST",
      );
      expect(postCall).toBeDefined();
      const sent = JSON.parse((postCall![1] as RequestInit).body as string);
      expect("explanation" in sent).toBe(false);
    });
  }, 15000);
});
