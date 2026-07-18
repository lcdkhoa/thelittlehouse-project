import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { useTranslation } from "@/contexts/LocaleContext";
import ChartQuestionFields, {
  chartDraftIssues,
  emptyChartData,
  normalizeChartData,
  toWireChart,
} from "./ChartQuestionFields";
import type { ChartData } from "@/lib/chart-question";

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

describe("chart data helpers", () => {
  it("emptyChartData returns a fresh 50/50 pie draft with unlabeled series", () => {
    const d = emptyChartData();
    expect(d.kind).toBe("PIE");
    expect(d.series).toHaveLength(2);
    expect(d.series.every((s) => s.values.reduce((a, b) => a + b, 0) === 50)).toBe(true);
    // A brand-new draft has empty labels — that's the one issue a teacher
    // must still fill in, not a bug in the draft itself.
    expect(chartDraftIssues(d)).toEqual(["labelRequired"]);
  });

  it("normalizeChartData coerces a partial/unknown payload", () => {
    const d = normalizeChartData({ kind: "BOGUS", series: [{ label: "X" }] });
    expect(d.kind).toBe("PIE");
    expect(d.series[0].label).toBe("X");
  });

  it("normalizeChartData preserves AREA xLabels-based value width", () => {
    const d = normalizeChartData({
      kind: "AREA",
      xLabels: ["a", "b", "c"],
      series: [{ label: "S1", values: [10, 20, 30] }],
    });
    expect(d.series[0].values).toHaveLength(3);
  });

  it("toWireChart trims labels and drops xLabels/axis for non-relevant kinds", () => {
    const d = emptyChartData();
    d.series[0].label = "  Hi  ";
    const wire = toWireChart(d);
    expect(wire.series[0].label).toBe("Hi");
    expect(wire.xLabels).toBeUndefined();
    expect(wire.axis).toBeUndefined();
  });

  it("toWireChart keeps axis for BAR and xLabels for AREA", () => {
    const bar = normalizeChartData({ kind: "BAR", series: [{ label: "A", values: [50] }] });
    expect(toWireChart(bar).axis).toEqual({ max: 100, unit: "%" });

    const area = normalizeChartData({
      kind: "AREA",
      xLabels: ["1", "2"],
      series: [
        { label: "A", values: [10, 20] },
        { label: "B", values: [90, 80] },
      ],
    });
    expect(toWireChart(area).xLabels).toEqual(["1", "2"]);
  });

  it("chartDraftIssues flags missing labels and a bad column sum", () => {
    const d = emptyChartData();
    d.series[0].label = "";
    d.series[1].values = [60];
    const issues = chartDraftIssues(d);
    expect(issues).toContain("labelRequired");
    expect(issues).toContain("sumInvalid");
  });

  it("chartDraftIssues flags duplicate labels including distractors", () => {
    const d = emptyChartData();
    d.series[0].label = "A";
    d.series[1].label = "A";
    d.series[1].values = [50];
    expect(chartDraftIssues(d)).toContain("labelsDuplicate");
  });

  it("chartDraftIssues flags AREA needing 2+ named x-axis points", () => {
    const d = normalizeChartData({
      kind: "AREA",
      xLabels: [""],
      series: [
        { label: "A", values: [50] },
        { label: "B", values: [50] },
      ],
    });
    expect(chartDraftIssues(d)).toContain("xLabelRequired");
  });
});

/** Wrapper that resolves real i18n text via the app's LocaleProvider. */
function Wrapper({ chart, onChange }: { chart: ChartData; onChange: (c: ChartData) => void }) {
  const { t: realT } = useTranslation();
  return <ChartQuestionFields chart={chart} onChange={onChange} t={realT} />;
}

describe("ChartQuestionFields interactions (real i18n)", () => {
  it("renders series label inputs for the default PIE draft", () => {
    const { getAllByPlaceholderText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={vi.fn()} />,
    );
    expect(getAllByPlaceholderText("Part name (e.g. Agriculture)").length).toBe(2);
  });

  it("switches kind to BAR and re-seeds a single value per part", () => {
    const onChange = vi.fn();
    const { getByLabelText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    fireEvent.mouseDown(getByLabelText("Chart type"));
    const opt = document.body.querySelector('li[data-value="BAR"]') as HTMLElement;
    fireEvent.click(opt);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.kind).toBe("BAR");
    expect(next.series[0].values).toEqual([50]);
  });

  it("switches kind to AREA and re-seeds x-labels/values", () => {
    const onChange = vi.fn();
    const { getByLabelText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    fireEvent.mouseDown(getByLabelText("Chart type"));
    const opt = document.body.querySelector('li[data-value="AREA"]') as HTMLElement;
    fireEvent.click(opt);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.kind).toBe("AREA");
    expect(next.xLabels?.length).toBeGreaterThanOrEqual(2);
  });

  it("edits a series label", () => {
    const onChange = vi.fn();
    const { getAllByPlaceholderText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    const inputs = getAllByPlaceholderText("Part name (e.g. Agriculture)");
    fireEvent.change(inputs[0], { target: { value: "Cats" } });
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series[0].label).toBe("Cats");
  });

  it("adds a series part", () => {
    const onChange = vi.fn();
    const { getByText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    fireEvent.click(getByText("Add part"));
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series).toHaveLength(3);
  });

  it("removes a series part, folding its value into the first", () => {
    const onChange = vi.fn();
    const chart = emptyChartData();
    chart.series = [
      { label: "A", values: [30] },
      { label: "B", values: [30] },
      { label: "C", values: [40] },
    ];
    const { getByDisplayValue } = renderWithProviders(
      <Wrapper chart={chart} onChange={onChange} />,
    );
    // Each series row is its own label input + delete IconButton with no
    // distinguishing accessible name — several OTHER icon buttons exist on
    // the page too (help tooltips, "Add part"), so filtering all page
    // buttons by "has an svg and isn't disabled" is ambiguous. Scope to the
    // third series row specifically via its label input's parent Stack.
    const rowC = getByDisplayValue("C").closest(".MuiStack-root") as HTMLElement;
    const deleteBtn = rowC.querySelector("button") as HTMLElement;
    fireEvent.click(deleteBtn);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series).toHaveLength(2);
  });

  it("adds and matches a distractor label", () => {
    const onChange = vi.fn();
    const { getByPlaceholderText, getByText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    const input = getByPlaceholderText("e.g. Tourism");
    fireEvent.change(input, { target: { value: "Wrong" } });
    fireEvent.click(getByText("Add distractor"));
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.distractors).toContain("Wrong");
  });

  it("adds a distractor on Enter key", () => {
    const onChange = vi.fn();
    const { getByPlaceholderText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    const input = getByPlaceholderText("e.g. Tourism");
    fireEvent.change(input, { target: { value: "Wrong2" } });
    fireEvent.keyDown(input, { key: "Enter" });
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.distractors).toContain("Wrong2");
  });

  it("adds an AREA x-label point, extending every series' values", () => {
    const onChange = vi.fn();
    const chart = normalizeChartData({
      kind: "AREA",
      xLabels: ["1", "2"],
      series: [
        { label: "A", values: [50, 50] },
        { label: "B", values: [50, 50] },
      ],
    });
    const { getByText } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    fireEvent.click(getByText("Add point"));
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.xLabels).toHaveLength(3);
    expect(next.series[0].values).toHaveLength(3);
  });

  it("toggles the values task switch off", () => {
    const onChange = vi.fn();
    const { getAllByRole } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    // MUI's Switch sets role="switch" on its input, not "checkbox".
    const switches = getAllByRole("switch");
    fireEvent.click(switches[0]);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.tasks.values).toBe(false);
  });

  it("changes tolerance via the numeric field", () => {
    const onChange = vi.fn();
    const { getAllByLabelText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    // The adjacent help-tooltip icon button shares the same accessible name
    // ("Tolerance (± % points)") — the actual field is the <input>.
    const tol = getAllByLabelText("Tolerance (± % points)").find(
      (el) => el.tagName === "INPUT",
    ) as HTMLElement;
    fireEvent.change(tol, { target: { value: "5" } });
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.tolerance).toBe(5);
  });

  it("toggles partial credit off", () => {
    const onChange = vi.fn();
    const { getAllByRole } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    const switches = getAllByRole("switch");
    fireEvent.click(switches[switches.length - 1]);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.partialCredit).toBe(false);
  });

  it("shows validation issues when the draft is invalid", () => {
    const chart = emptyChartData();
    chart.series[0].label = "";
    const { getByText } = renderWithProviders(<Wrapper chart={chart} onChange={vi.fn()} />);
    expect(getByText("Every part needs a label")).toBeTruthy();
  });

  it("shows BAR-specific axis max/unit fields when kind is BAR", () => {
    const chart = normalizeChartData({ kind: "BAR", series: [{ label: "A", values: [50] }] });
    const { getByLabelText } = renderWithProviders(<Wrapper chart={chart} onChange={vi.fn()} />);
    expect(getByLabelText("Y-axis maximum")).toBeTruthy();
    expect(getByLabelText("Unit")).toBeTruthy();
  });

  it("changes the axis max for BAR", () => {
    const onChange = vi.fn();
    const chart = normalizeChartData({ kind: "BAR", series: [{ label: "A", values: [50] }] });
    const { getByLabelText } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    fireEvent.change(getByLabelText("Y-axis maximum"), { target: { value: "200" } });
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.axis?.max).toBe(200);
  });

  it("shows the AREA x-label fields when kind is AREA", () => {
    const chart = normalizeChartData({
      kind: "AREA",
      xLabels: ["1", "2"],
      series: [
        { label: "A", values: [50, 50] },
        { label: "B", values: [50, 50] },
      ],
    });
    const { getByText } = renderWithProviders(<Wrapper chart={chart} onChange={vi.fn()} />);
    expect(getByText("X-axis points (area chart)")).toBeTruthy();
  });

  it("edits the chart title", () => {
    const onChange = vi.fn();
    const { getByLabelText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    fireEvent.change(getByLabelText("Chart name (optional)"), { target: { value: "Land use" } });
    expect((onChange.mock.calls[0][0] as ChartData).title).toBe("Land use");
  });

  it("changes the initial-state selector to zero", () => {
    const onChange = vi.fn();
    const { getByLabelText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    fireEvent.mouseDown(getByLabelText("Starting state"));
    const opt = document.body.querySelector('li[data-value="zero"]') as HTMLElement;
    fireEvent.click(opt);
    expect((onChange.mock.calls[0][0] as ChartData).initial).toBe("zero");
  });

  it("changes the axis unit for BAR", () => {
    const onChange = vi.fn();
    const chart = normalizeChartData({ kind: "BAR", series: [{ label: "A", values: [50] }] });
    const { getByLabelText } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    fireEvent.change(getByLabelText("Unit"), { target: { value: "kg" } });
    expect((onChange.mock.calls[0][0] as ChartData).axis?.unit).toBe("kg");
  });

  it("edits an AREA x-label", () => {
    const onChange = vi.fn();
    const chart = normalizeChartData({
      kind: "AREA",
      xLabels: ["1", "2"],
      series: [
        { label: "A", values: [50, 50] },
        { label: "B", values: [50, 50] },
      ],
    });
    const { getByDisplayValue } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    fireEvent.change(getByDisplayValue("1"), { target: { value: "Year 1" } });
    expect((onChange.mock.calls[0][0] as ChartData).xLabels?.[0]).toBe("Year 1");
  });

  it("removes an AREA x-label point when there are more than two", () => {
    const onChange = vi.fn();
    const chart = normalizeChartData({
      kind: "AREA",
      xLabels: ["1", "2", "3"],
      series: [
        { label: "A", values: [30, 30, 40] },
        { label: "B", values: [70, 70, 60] },
      ],
    });
    const { getByDisplayValue } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    const row = getByDisplayValue("3").closest(".MuiStack-root") as HTMLElement;
    fireEvent.click(row.querySelector("button") as HTMLElement);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.xLabels).toHaveLength(2);
    expect(next.series[0].values).toHaveLength(2);
  });

  it("deletes a distractor chip", () => {
    const onChange = vi.fn();
    const chart = emptyChartData();
    chart.distractors = ["Tourism"];
    const { container } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    const deleteIcon = container.querySelector(".MuiChip-deleteIcon") as HTMLElement;
    fireEvent.click(deleteIcon);
    expect((onChange.mock.calls[0][0] as ChartData).distractors).toEqual([]);
  });

  it("ignores an empty distractor submission", () => {
    const onChange = vi.fn();
    const { getByText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    fireEvent.click(getByText("Add distractor")); // input is blank → no-op
    expect(onChange).not.toHaveBeenCalled();
  });
});
