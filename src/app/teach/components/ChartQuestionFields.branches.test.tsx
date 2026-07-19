import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import ChartQuestionFields, { emptyChartData } from "./ChartQuestionFields";
import type { ChartData } from "@/lib/chart-question";

// Unlike ChartQuestionFields.test.tsx (which stubs the preview to an inert
// div), this file drives the preview's onChange prop directly so we can
// exercise ChartQuestionFields' own `parts[i]?.values ?? s.values` fallback
// (both the found-part and the missing-part/fallback arms) — something the
// inert stub can never reach.
vi.mock("@/components/quiz/ChartInteractive", () => ({
  default: ({
    onChange,
  }: {
    onChange: (parts: { values: number[] }[]) => void;
  }) => (
    <div data-testid="chart-interactive">
      <button onClick={() => onChange([{ values: [11] }, { values: [22] }])}>
        emit-full
      </button>
      {/* A shorter matrix than chart.series.length exercises the `?? s.values` fallback. */}
      <button onClick={() => onChange([{ values: [33] }])}>emit-short</button>
    </div>
  ),
}));

const t = (k: string) => k;

describe("ChartQuestionFields preview onChange (D-141 answer-key drag-through)", () => {
  it("applies a value update for every part the preview reports", () => {
    const onChange = vi.fn();
    const { getByText } = renderWithProviders(
      <ChartQuestionFields chart={emptyChartData()} onChange={onChange} t={t} />,
    );
    fireEvent.click(getByText("emit-full"));
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series[0].values).toEqual([11]);
    expect(next.series[1].values).toEqual([22]);
  });

  it("keeps a part's existing values when the preview's matrix omits it", () => {
    const onChange = vi.fn();
    const { getByText } = renderWithProviders(
      <ChartQuestionFields chart={emptyChartData()} onChange={onChange} t={t} />,
    );
    fireEvent.click(getByText("emit-short"));
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series[0].values).toEqual([33]);
    expect(next.series[1].values).toEqual([50]); // untouched — no parts[1] in the emitted matrix
  });
});
