import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BankManager from "./BankManager";

// useRouter — nextjs-toploader/app
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// Feature gates
const flags = vi.hoisted(() => ({ importDocx: true }));
const limitVal = vi.hoisted(() => ({ value: 100 }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: (key: string) => ({
    allowed: key === "quiz_import_docx" ? flags.importDocx : true,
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

  it("renders Import-docx as a secondary ModernButton", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const btn = await screen.findByRole("button", { name: /import from word/i });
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
});

