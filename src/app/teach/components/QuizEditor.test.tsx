import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";

// `useRouter` comes from nextjs-toploader/app (not next/navigation).
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// Feature gates — mutable flags let a test toggle the locked branches.
const flags = vi.hoisted(() => ({ importDocx: true, randomPool: true, media: true, chart: true }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: (key: string) => ({
    allowed:
      key === "quiz_import_docx"
        ? flags.importDocx
        : key === "quiz_random_pool"
          ? flags.randomPool
          : key === "quiz_media"
            ? flags.media
            : key === "interactive_chart"
              ? flags.chart
              : true,
    requiredPlan: null,
  }),
}));

// jsdom lacks DOMMatrix; a transitive import can touch pdfjs-dist.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Stub heavy children — this batch restyles the shell chrome, not these panels.
vi.mock("./ChartQuestionFields", () => ({
  default: () => <div data-testid="chart-fields" />,
  chartDraftIssues: () => [],
  emptyChartData: () => ({}),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));
vi.mock("./BankPickerDialog", () => ({ default: () => null }));
vi.mock("@/components/Media/ImagePickerDialog", () => ({ default: () => null }));
vi.mock("@/components/quiz/MathInputDialog", () => ({ default: () => null }));
vi.mock("@/components/content/VideoEmbed", () => ({ default: () => null }));
vi.mock("@/components/BlockEditor/render/MathText", () => ({
  default: () => null,
  hasMath: () => false,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderQuiz(props: Partial<Parameters<typeof QuizEditor>[0]> = {}) {
  return renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" {...props} />), {
    locale: "en",
  });
}

beforeEach(() => {
  flags.importDocx = true;
  flags.randomPool = true;
  // The load effect fetches the quiz; return an empty quiz so it renders enabled.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("QuizEditor import toolbar (Batch B)", () => {
  it("renders Import-docx as a secondary ModernButton and From-bank as ghost", async () => {
    renderQuiz();
    // The help tooltip shares the "Import from .docx" aria-label; pick the real
    // ModernButton (the only one carrying data-variant).
    const importCandidates = await screen.findAllByRole("button", { name: /import from \.docx/i });
    const importBtn = importCandidates.find((b) => b.getAttribute("data-variant"));
    expect(importBtn).toHaveAttribute("data-variant", "secondary");
    const bankBtn = screen.getByRole("button", { name: /add from bank/i });
    expect(bankBtn).toHaveAttribute("data-variant", "ghost");
  });
});

describe("QuizEditor exam settings (Batch B)", () => {
  it("shows the pool-size field when quiz_random_pool is allowed", async () => {
    flags.randomPool = true;
    renderQuiz();
    await waitFor(() =>
      expect(
        screen.getByRole("spinbutton", { name: /questions drawn per attempt/i }),
      ).toBeInTheDocument(),
    );
  });

  it("shows a ghost locked CTA when quiz_random_pool is denied", async () => {
    flags.randomPool = false;
    renderQuiz();
    const locked = await screen.findByRole("button", { name: /upgrade to shuffle/i });
    expect(locked).toHaveAttribute("data-variant", "ghost");
  });
});

describe("QuizEditor question card (Batch C)", () => {
  it("renders Add-question as a ghost ModernButton", async () => {
    renderQuiz();
    const add = await screen.findByRole("button", { name: /add question/i });
    expect(add).toHaveAttribute("data-variant", "ghost");
  });

  it("opens the insert menu with a formula action from a question card", async () => {
    const user = userEvent.setup();
    renderQuiz();
    const insert = (await screen.findAllByRole("button", { name: /insert/i }))[0];
    await user.click(insert);
    expect(await screen.findByText(/formula/i)).toBeInTheDocument();
  });
});

describe("QuizEditor footer save-bar (Batch B)", () => {
  it("renders a disabled primary Save control when nothing changed", async () => {
    renderQuiz();
    const save = await screen.findByRole("button", { name: /save quiz/i });
    expect(save).toHaveAttribute("data-variant", "primary");
    expect(save).toBeDisabled();
  });
});

describe("QuizEditor fill-blank recompose (D-167)", () => {
  const fillBlankQuiz = {
    success: true,
    data: {
      passingScore: 70,
      required: true,
      questions: [
        {
          prompt: "The sky is <1>",
          type: "FILL_BLANK",
          points: 1,
          explanation: null,
          atSeconds: null,
          options: [],
          data: { blanks: [{ accept: ["blue", "azure"] }] },
        },
      ],
    },
  };

  it("surfaces the answer as a field and extra accepted answers as variant chips", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => fillBlankQuiz })),
    );
    renderQuiz();
    // Numbered card header
    expect(await screen.findByText("Blank 1")).toBeInTheDocument();
    // Primary accepted answer gets its own field (no hidden "|" convention)
    expect(screen.getByDisplayValue("blue")).toBeInTheDocument();
    // The second accepted answer becomes a deletable variant chip
    expect(screen.getByText("azure")).toBeInTheDocument();
    // Prompt has <1> and one blank → valid → success status chip
    expect(screen.getByText(/1 blank\(s\) match the prompt/i)).toBeInTheDocument();
  });

  it("adds a typed variant as a chip on Enter", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => fillBlankQuiz })),
    );
    renderQuiz();
    await screen.findByText("Blank 1");
    await user.type(screen.getByPlaceholderText(/variant/i), "cerulean{Enter}");
    expect(await screen.findByText("cerulean")).toBeInTheDocument();
  });
});

describe("QuizEditor matching recompose (D-167)", () => {
  const matchingQuiz = {
    success: true,
    data: {
      passingScore: 70,
      required: true,
      questions: [
        {
          prompt: "Match capitals",
          type: "MATCHING",
          points: 1,
          explanation: null,
          atSeconds: null,
          options: [],
          data: {
            pairs: [
              { left: "Hanoi", right: "Vietnam" },
              { left: "Tokyo", right: "Japan" },
            ],
            matchPartial: true,
          },
        },
      ],
    },
  };

  it("renders each pair as a numbered card with the partial-credit setting", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => matchingQuiz })),
    );
    renderQuiz();
    expect(await screen.findByText("Pair 1")).toBeInTheDocument();
    expect(screen.getByText("Pair 2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Hanoi")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Vietnam")).toBeInTheDocument();
    expect(screen.getByText(/score each correct pair/i)).toBeInTheDocument();
  });
});
