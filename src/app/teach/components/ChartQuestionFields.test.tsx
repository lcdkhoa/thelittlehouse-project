import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import ChartQuestionFields, { emptyChartData } from "./ChartQuestionFields";

// The live drag-to-edit preview isn't under test here — stub it.
vi.mock("@/components/quiz/ChartInteractive", () => ({
  default: () => <div data-testid="chart-interactive" />,
}));

// Pass-through translator so we can assert on the i18n keys (labels are
// uppercased via CSS, so the DOM text is the raw t() output).
const t = (k: string) => k;

describe("ChartQuestionFields groups (D-167 Batch 3)", () => {
  it("renders each config section as its own labelled group card", () => {
    renderWithProviders(
      <ChartQuestionFields chart={emptyChartData()} onChange={() => {}} t={t} />,
      {
        locale: "en",
      },
    );
    expect(screen.getByText("teach.quiz.chart.groupAxis")).toBeInTheDocument();
    expect(screen.getByText("teach.quiz.chart.seriesLabel")).toBeInTheDocument();
    expect(screen.getByText("teach.quiz.chart.distractorsLabel")).toBeInTheDocument();
    expect(screen.getByText("teach.quiz.chart.groupGrading")).toBeInTheDocument();
  });
});
