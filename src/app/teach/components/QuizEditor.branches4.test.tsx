import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";

/**
 * Branch coverage for QuizEditor's always-visible per-quiz controls: explanation
 * field, passing score, exam shuffle switches, and marking a choice correct.
 */

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));
// The media/chart/classification/group/random-pool gates resolve on the
// course OWNER's tier via useOwnerFeature (D-203/BUG#5) — keep them unlocked
// here too, matching this file's blanket-allowed useFeature stub.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => true,
}));
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));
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
  return renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" {...props} />), { locale: "en" });
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("QuizEditor — explanation field", () => {
  it("edits the question explanation", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const explanation = screen.getByLabelText(/explanation/i);
    fireEvent.change(explanation, { target: { value: "Because 2+2=4" } });
    expect(explanation).toHaveValue("Because 2+2=4");
  });
});

describe("QuizEditor — passing score", () => {
  it("edits the passing score", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const score = screen.getByRole("spinbutton", { name: /passing score/i });
    fireEvent.change(score, { target: { value: "60" } });
    expect(score).toHaveValue(60);
  });
});

describe("QuizEditor — exam shuffle switches", () => {
  it("toggles shuffle-question and shuffle-option order", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const shuffleQ = screen.getByRole("switch", { name: /shuffle question order/i });
    const shuffleO = screen.getByRole("switch", { name: /shuffle option order/i });
    fireEvent.click(shuffleQ);
    fireEvent.click(shuffleO);
    expect(shuffleQ).toBeChecked();
    expect(shuffleO).toBeChecked();
    fireEvent.click(shuffleQ);
    expect(shuffleQ).not.toBeChecked();
  });
});

describe("QuizEditor — mark a choice correct", () => {
  it("selects the correct option via its radio", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const radios = screen.getAllByRole("radio");
    // The first question's options each expose a "correct" radio; pick the second.
    fireEvent.click(radios[1]);
    expect(radios[1]).toBeChecked();
  });
});
