import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { FEATURES } from "@/configs/features";
import { formatDate } from "@/utils/format";
import BankManager from "./BankManager";

// Wave-2 agent b4 — pragmatic-100 pass for BankManager.tsx (branches 86/122).
// This file only ADDS coverage for branches BankManager.test.tsx +
// BankManager.branches.test.tsx leave uncovered: empty-state table cells,
// import/upgrade button click paths, dialog close handlers, option
// checkbox/delete handlers, explanation/points fields, tag delete, CHART
// author flow (incl. the locked-type and validation-failure branches), and
// the load/import/delete/save error fallbacks (`json.error ?? <fallback>`,
// `e instanceof Error ? ... : ...`).

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const flags = vi.hoisted(() => ({ importDocx: true, chart: true }));
const limitVal = vi.hoisted(() => ({ value: 100 }));
const openUpgradeSpy = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: openUpgradeSpy }),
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

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Controllable chart validation state, unlike the sibling test files'
// always-empty stub — needed to exercise the `isChart && issues.length > 0`
// save-blocking branch.
const chartState = vi.hoisted(() => ({ issues: [] as string[] }));
vi.mock("./ChartQuestionFields", () => ({
  default: () => <div data-testid="chart-fields" />,
  chartDraftIssues: () => chartState.issues,
  emptyChartData: () => ({}),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => ({ wired: true, raw: d }),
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
  chartState.issues = [];
  openUpgradeSpy.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("BankManager — table cell branches", () => {
  it("renders '—' for a non-choice type's answer + empty tags, and shows a '+N' overflow + formatted date for a tagged/updated row", async () => {
    const updatedAt = "2026-01-15T00:00:00.000Z";
    const rows = [
      {
        id: "r1",
        prompt: "Complete the sentence about photosynthesis",
        type: "FILL_BLANK",
        points: 1,
        explanation: null,
        tags: [],
        options: [],
      },
      {
        id: "r2",
        prompt: "Tagged row",
        type: "SINGLE_CHOICE",
        points: 2,
        explanation: null,
        tags: ["a", "b", "c", "d"],
        options: [{ text: "x", isCorrect: true }],
        updatedAt,
      },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { items: rows, total: 2 } }),
      })),
    );
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("Complete the sentence about photosynthesis");
    // FILL_BLANK row: no choice-type answer → "—" placeholder.
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    // 4 tags on r2 → first 3 chips + "+1" overflow caption.
    expect(await screen.findByText("+1")).toBeInTheDocument();
    // r2 has updatedAt → formatted date rendered (r1 has none → "—").
    expect(screen.getByText(formatDate(updatedAt, "en"))).toBeInTheDocument();
  });
});

describe("BankManager — import/upgrade button click paths", () => {
  it("clicks the hidden file input when docx import is entitled", async () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /^import$/i }));
    await user.click(await screen.findByRole("menuitem", { name: /import from word/i }));
    expect(clickSpy).toHaveBeenCalled();
    expect(openUpgradeSpy).not.toHaveBeenCalled();
  });

  it("opens the upgrade modal (does not click the file input) when docx import is locked", async () => {
    flags.importDocx = false;
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /^import$/i }));
    await user.click(await screen.findByRole("menuitem", { name: /import from word/i }));
    expect(openUpgradeSpy).toHaveBeenCalledWith(FEATURES.QUIZ_IMPORT_DOCX);
    expect(clickSpy).not.toHaveBeenCalled();
  });
});

describe("BankManager — dismiss/close handlers", () => {
  it("closes the top-level error alert via its close button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ success: false }) })),
    );
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("Something went wrong.");
    fireEvent.click(screen.getByRole("button", { name: "close" }));
    expect(screen.queryByText("Something went wrong.")).not.toBeInTheDocument();
  });

  it("closes the create/edit dialog via Cancel without saving", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.queryByText("Add question")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit)?.method === "POST")).toBe(false);
  });

  it("closes the delete-confirm dialog via Escape (dialog onClose) without deleting", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    fireEvent.click(screen.getByRole("button", { name: "delete" }));
    await screen.findByRole("button", { name: "Delete" });
    fireEvent.keyDown(screen.getByRole("button", { name: "Delete" }), {
      key: "Escape",
      code: "Escape",
    });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument(),
    );
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit)?.method === "DELETE")).toBe(
      false,
    );
  });

  it("closes the delete-confirm dialog via its own Cancel button without deleting", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: "delete" }));
    await screen.findByRole("button", { name: "Delete" });
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument(),
    );
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit)?.method === "DELETE")).toBe(
      false,
    );
  });

  it("clears the search field via the clear button", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const search = await screen.findByPlaceholderText(/search question text/i);
    fireEvent.change(search, { target: { value: "abc" } });
    const clearBtn = await screen.findByRole("button", { name: /clear search/i });
    fireEvent.click(clearBtn);
    expect(search).toHaveValue("");
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => !String(u).includes("q="))).toBe(true),
    );
  });
});

describe("BankManager — question dialog field handlers", () => {
  it("updates the points field and clamps below-1 input to 1", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await userEvent.setup().click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    const points = screen.getByRole("spinbutton");
    fireEvent.change(points, { target: { value: "-3" } });
    expect(points).toHaveValue(1);
  });

  it("updates the explanation field on a non-choice question", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    fireEvent.click(document.body.querySelector('li[data-value="CHART"]') as HTMLElement);
    const textboxes = screen.getAllByRole("textbox");
    // Non-choice: [prompt, explanation, tag input].
    const explanation = textboxes[1];
    fireEvent.change(explanation, { target: { value: "because reasons" } });
    expect(explanation).toHaveValue("because reasons");
  });

  it("removes an answer option via its row delete button", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    await user.click(screen.getByRole("button", { name: /add option/i }));
    expect(screen.getAllByPlaceholderText("Option text")).toHaveLength(3);
    const lastOption = screen.getAllByPlaceholderText("Option text")[2];
    const row = lastOption.closest(".MuiStack-root") as HTMLElement;
    fireEvent.click(within(row).getByRole("button"));
    expect(screen.getAllByPlaceholderText("Option text")).toHaveLength(2);
  });

  it("toggles an option's isCorrect checkbox — unchecking the only correct one blocks save", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    const [opt0, opt1] = screen.getAllByPlaceholderText("Option text");
    fireEvent.change(opt0, { target: { value: "A" } });
    fireEvent.change(opt1, { target: { value: "B" } });
    const row0 = opt0.closest(".MuiStack-root") as HTMLElement;
    const checkbox0 = within(row0).getByRole("checkbox");
    expect(checkbox0).toBeChecked();
    fireEvent.click(checkbox0, { pointerEventsCheck: 0 });
    expect(checkbox0).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(await screen.findByText("Pick at least one correct answer.")).toBeInTheDocument();
  });

  it("removes a tag via its chip delete icon", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    const tagField = screen.getByPlaceholderText(/tag/i);
    fireEvent.change(tagField, { target: { value: "algebra" } });
    fireEvent.keyDown(tagField, { key: "Enter" });
    const chipText = await screen.findByText("algebra");
    const chipRoot = chipText.closest(".MuiChip-root") as HTMLElement;
    const deleteIcon = chipRoot.querySelector('[data-testid="CancelIcon"]') as HTMLElement;
    fireEvent.click(deleteIcon);
    expect(screen.queryByText("algebra")).not.toBeInTheDocument();
  });

  it("pressing Enter with an empty tag field adds nothing", async () => {
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    const dialog = (await screen.findByText("Add question")).closest(
      ".MuiDialog-paper",
    ) as HTMLElement;
    const tagField = within(dialog).getByPlaceholderText(/tag/i);
    fireEvent.keyDown(tagField, { key: "Enter" });
    // No tag chip was created inside the dialog (the tags Stack stays empty).
    expect(dialog.querySelectorAll(".MuiChip-root")).toHaveLength(0);
    expect(tagField).toHaveValue("");
  });

  it("saves a non-choice question (skips the choice-option validation)", async () => {
    const fillBlank = {
      ...sampleQuestion,
      id: "q-fb",
      type: "FILL_BLANK",
      options: [],
      data: { blanks: [{ accept: ["4"] }] },
    };
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH")
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [fillBlank], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: "edit" }));
    await screen.findByText("Edit question");
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "2 + 2 = <1>" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit)?.method === "PATCH")).toBe(
        true,
      ),
    );
    const patchCall = fetchMock.mock.calls.find((c) => (c[1] as RequestInit)?.method === "PATCH")!;
    const body = JSON.parse((patchCall[1] as RequestInit).body as string);
    expect(body.options).toBeUndefined();
  });
});

describe("BankManager — CHART authoring branches", () => {
  it("locks CHART selection (opens upgrade, type stays unchanged) when not entitled", async () => {
    flags.chart = false;
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await userEvent.setup().click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    const chartOpt = document.body.querySelector('li[data-value="CHART"]') as HTMLElement;
    fireEvent.click(chartOpt);
    expect(openUpgradeSpy).toHaveBeenCalledWith(FEATURES.INTERACTIVE_CHART);
    // Still choice-typed (default SINGLE_CHOICE) — options editor still shown.
    expect(screen.getAllByPlaceholderText("Option text").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("chart-fields")).not.toBeInTheDocument();
  });

  it("switches to CHART (widens dialog, renders chart fields) when entitled, and saves successfully", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST")
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    fireEvent.click(document.body.querySelector('li[data-value="CHART"]') as HTMLElement);
    expect(openUpgradeSpy).not.toHaveBeenCalled();
    expect(await screen.findByTestId("chart-fields")).toBeInTheDocument();
    expect(document.querySelector(".MuiDialog-paperWidthMd")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit)?.method === "POST")).toBe(true),
    );
    const postCall = fetchMock.mock.calls.find((c) => (c[1] as RequestInit)?.method === "POST")!;
    const body = JSON.parse((postCall[1] as RequestInit).body as string);
    expect(body.options).toEqual([]);
    expect(body.data.chart.wired).toBe(true);
  });

  it("blocks save with the chart-fix message when the chart draft has outstanding issues", async () => {
    chartState.issues = ["missing labels"];
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    fireEvent.click(document.body.querySelector('li[data-value="CHART"]') as HTMLElement);
    await screen.findByTestId("chart-fields");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(
      await screen.findByText(
        "Complete the chart question before saving (labels / 100% total / tasks)",
      ),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit)?.method === "POST")).toBe(false);
  });
});

describe("BankManager — load/import/delete/save error fallbacks", () => {
  it("shows the generic load error even when the API omits an error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) })),
    );
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("shows the fallback import-error message when the API omits an error", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("import-docx"))
        return { ok: true, json: async () => ({ success: false }) };
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "q.docx", { type: "application/msword" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText("Could not import the file")).toBeInTheDocument();
  });

  it("falls back to the import-error message when the thrown value is not an Error", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("import-docx")) throw "network drop";
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "q.docx", { type: "application/msword" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText("Could not import the file")).toBeInTheDocument();
  });

  it("shows the generic delete error even when the API omits an error message", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") return { ok: true, json: async () => ({ success: false }) };
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: "delete" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("shows the save-error message when the API rejects the write", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return { ok: false, json: async () => ({ success: false }) };
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    const [opt0, opt1] = screen.getAllByPlaceholderText("Option text");
    fireEvent.change(opt0, { target: { value: "A" } });
    fireEvent.change(opt1, { target: { value: "B" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(await screen.findByText("Could not save the question")).toBeInTheDocument();
  });

  it("falls back to the save-error message when the thrown value is not an Error", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") throw "boom";
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    const [opt0, opt1] = screen.getAllByPlaceholderText("Option text");
    fireEvent.change(opt0, { target: { value: "A" } });
    fireEvent.change(opt1, { target: { value: "B" } });
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    expect(await screen.findByText("Could not save the question")).toBeInTheDocument();
  });
});

describe("BankManager — remaining edit-dialog init branches", () => {
  it("does nothing when the file input change event carries no file", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    // No import-docx call was made (early-return on a null file).
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("import-docx"))).toBe(false);
  });

  it("guards the file-input reset against an unmount that races the import request", async () => {
    let resolveImport: ((v: unknown) => void) | undefined;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("import-docx")) {
        return new Promise((resolve) => {
          resolveImport = resolve;
        });
      }
      return {
        ok: true,
        json: async () => ({ success: true, data: { items: [sampleQuestion], total: 1 } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container, unmount } = renderWithProviders(withSnackbar(<BankManager />), {
      locale: "en",
    });
    await screen.findByText("What is 2+2?");
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "bank.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(resolveImport).toBeDefined());
    // Unmount while the import request is still in flight: React nulls the
    // input ref on unmount, so the `finally` block's reset must guard it.
    unmount();
    await act(async () => {
      resolveImport!({ ok: true, json: async () => ({ success: true, data: { count: 1 } }) });
      await Promise.resolve();
    });
  });

  it("defaults to two blank options when editing a bank question stored with an empty options array", async () => {
    const noOptionsQuestion = {
      id: "q2",
      prompt: "Chart question",
      type: "CHART",
      points: 1,
      explanation: null,
      tags: [],
      options: [],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { items: [noOptionsQuestion], total: 1 } }),
      })),
    );
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("Chart question");
    await user.click(screen.getByRole("button", { name: "edit" }));
    await screen.findByText("Edit question");
    // Switch to a choice type to reveal the options editor and confirm the
    // fallback default (2 blank options) was seeded, not an empty array.
    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    fireEvent.click(document.body.querySelector('li[data-value="SINGLE_CHOICE"]') as HTMLElement);
    expect(screen.getAllByPlaceholderText("Option text")).toHaveLength(2);
  });

  it("normalizes stored chart data when editing an existing CHART bank question", async () => {
    const chartQuestion = {
      id: "q3",
      prompt: "Distribution chart",
      type: "CHART",
      points: 1,
      explanation: null,
      tags: [],
      options: [],
      data: { chart: { kind: "pie", stored: true } },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { items: [chartQuestion], total: 1 } }),
      })),
    );
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("Distribution chart");
    await user.click(screen.getByRole("button", { name: "edit" }));
    await screen.findByText("Edit question");
    // isChart is already true on open (type stored as CHART) → chart fields
    // render immediately, seeded from the stored `data.chart` via
    // normalizeChartData (not the emptyChartData() fallback).
    expect(await screen.findByTestId("chart-fields")).toBeInTheDocument();
  });
});
