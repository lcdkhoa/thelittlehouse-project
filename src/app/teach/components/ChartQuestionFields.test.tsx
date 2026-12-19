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

  it("normalizeChartData falls back to {} for nullish raw payloads", () => {
    expect(normalizeChartData(null).kind).toBe("PIE");
    expect(normalizeChartData(undefined).series).toHaveLength(2);
  });

  it("normalizeChartData defaults a series item's missing label and falls back to base.series", () => {
    const withMissingLabel = normalizeChartData({ series: [{ values: [50] }, { values: [50] }] });
    expect(withMissingLabel.series[0].label).toBe("");
    // No `series` key at all → base.series (the default 50/50 pair) is used.
    const noSeriesKey = normalizeChartData({ kind: "PIE" });
    expect(noSeriesKey.series).toHaveLength(2);
  });

  it("normalizeChartData preserves a string title and an explicit distractors list", () => {
    const d = normalizeChartData({
      title: "Land use",
      distractors: ["Tourism"],
      series: [{ label: "A" }, { label: "B" }],
    });
    expect(d.title).toBe("Land use");
    expect(d.distractors).toEqual(["Tourism"]);
  });

  it("toWireChart drops AREA xLabels/BAR axis fallbacks and includes a trimmed title", () => {
    const area = {
      kind: "AREA",
      tasks: { values: true, labels: true },
      tolerance: 2,
      partialCredit: true,
      step: 1,
      series: [
        { label: "A", values: [50] },
        { label: "B", values: [50] },
      ],
      title: "  Hi  ",
      distractors: undefined,
      initial: undefined,
      xLabels: undefined,
    } as unknown as ChartData;
    const wire = toWireChart(area);
    expect(wire.xLabels).toEqual([]);
    expect(wire.distractors).toEqual([]);
    expect(wire.initial).toBe("equal");
    expect(wire.title).toBe("Hi");

    const bar = {
      kind: "BAR",
      tasks: { values: true, labels: true },
      tolerance: 2,
      partialCredit: true,
      step: 1,
      series: [{ label: "A", values: [50] }],
      axis: undefined,
    } as unknown as ChartData;
    expect(toWireChart(bar).axis).toEqual({ max: 100, unit: "%" });
  });

  it("chartDraftIssues: tasksAtLeastOne, seriesMin, AREA-without-xLabels nx and a short values array", () => {
    const bothTasksOff = {
      kind: "AREA",
      tasks: { values: false, labels: false },
      tolerance: 2,
      partialCredit: true,
      step: 1,
      series: [{ label: "A", values: [] }],
      xLabels: undefined,
    } as unknown as ChartData;
    const issues = chartDraftIssues(bothTasksOff);
    expect(issues).toContain("tasksAtLeastOne");
    expect(issues).toContain("seriesMin");

    // A short values array (missing index 0) falls back to 0 in the sum check.
    const shortValues = {
      kind: "PIE",
      tasks: { values: true, labels: true },
      tolerance: 2,
      partialCredit: true,
      step: 1,
      series: [
        { label: "A", values: [] },
        { label: "B", values: [90] },
      ],
      distractors: undefined,
    } as unknown as ChartData;
    expect(chartDraftIssues(shortValues)).toContain("sumInvalid");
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

  it("removes a series part while kind is BAR, skipping the 100-total fold (each part's value stays independent)", () => {
    const onChange = vi.fn();
    const chart = normalizeChartData({
      kind: "BAR",
      series: [
        { label: "A", values: [30] },
        { label: "B", values: [40] },
        { label: "C", values: [50] },
      ],
    });
    const { getByDisplayValue } = renderWithProviders(
      <Wrapper chart={chart} onChange={onChange} />,
    );
    const rowC = getByDisplayValue("C").closest(".MuiStack-root") as HTMLElement;
    fireEvent.click(rowC.querySelector("button") as HTMLElement);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series).toHaveLength(2);
    // BAR skips the "fold the removed value into series[0]" step entirely.
    expect(next.series[0].values).toEqual([30]);
    expect(next.series[1].values).toEqual([40]);
  });

  it("removes an AREA series part whose RAW (non-normalized) values array is genuinely shorter than the column count, defaulting the missing cell to 0", () => {
    // Unlike the normalizeChartData-backed removal test above (which pads every
    // series to full width, so the removed part's cell is never actually
    // undefined), this constructs the chart object directly — mirroring the
    // "switching kind to AREA re-seeds x-labels... with none" test's pattern of
    // hand-rolling a malformed draft to exercise the component's OWN `?? 0`
    // fallback for a column the removed part never had.
    const onChange = vi.fn();
    const chart = {
      kind: "AREA",
      tasks: { values: true, labels: true },
      tolerance: 2,
      partialCredit: true,
      step: 1,
      series: [
        { label: "A", values: [30, 30] },
        { label: "B", values: [30, 30] },
        { label: "C", values: [40] }, // genuinely short — column 1 is undefined
      ],
      xLabels: ["1", "2"],
      axis: { max: 100, unit: "%" },
      distractors: [],
      initial: "equal",
    } as unknown as ChartData;
    const { getByDisplayValue } = renderWithProviders(
      <Wrapper chart={chart} onChange={onChange} />,
    );
    const rowC = getByDisplayValue("C").closest(".MuiStack-root") as HTMLElement;
    fireEvent.click(rowC.querySelector("button") as HTMLElement);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series).toHaveLength(2);
    // Column 0: 30 + 40 = 70. Column 1: 30 + (C's missing cell → 0) = 30.
    expect(next.series[0].values).toEqual([70, 30]);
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
    const { getByDisplayValue } = renderWithProviders(
      <Wrapper chart={chart} onChange={onChange} />,
    );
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
    const { getByDisplayValue } = renderWithProviders(
      <Wrapper chart={chart} onChange={onChange} />,
    );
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

  it("switching kind to AREA re-seeds x-labels even when the current draft has none", () => {
    // A malformed/raw draft (xLabels omitted entirely) — the component's own
    // `?? []` / `?? 2` fallbacks inside setKind must cover for it.
    const onChange = vi.fn();
    const chart = { ...emptyChartData(), kind: "PIE", xLabels: undefined } as unknown as ChartData;
    const { getByLabelText } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    fireEvent.mouseDown(getByLabelText("Chart type"));
    const opt = document.body.querySelector('li[data-value="AREA"]') as HTMLElement;
    fireEvent.click(opt);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.xLabels).toEqual(["1", "2"]);
  });

  it("switching kind to BAR re-seeds a part whose values array is empty", () => {
    const onChange = vi.fn();
    const chart = {
      ...emptyChartData(),
      series: [
        { label: "A", values: [] },
        { label: "B", values: [50] },
      ],
    } as unknown as ChartData;
    const { getByLabelText } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    fireEvent.mouseDown(getByLabelText("Chart type"));
    const opt = document.body.querySelector('li[data-value="BAR"]') as HTMLElement;
    fireEvent.click(opt);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series[0].values).toEqual([50]); // fell back to 50, not undefined
  });

  it("adds a series part while kind is BAR (independent single value per part)", () => {
    const onChange = vi.fn();
    const chart = normalizeChartData({
      kind: "BAR",
      series: [
        { label: "A", values: [30] },
        { label: "B", values: [40] },
      ],
    });
    const { getByText } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    fireEvent.click(getByText("Add part"));
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series).toHaveLength(3);
    expect(next.series[2].values).toEqual([50]); // new BAR part seeded independently
    expect(next.series[0].values).toEqual([30]); // untouched
  });

  it("removes an AREA series part, folding a shorter removed values array (missing cell defaults to 0)", () => {
    const onChange = vi.fn();
    const chart = normalizeChartData({
      kind: "AREA",
      xLabels: ["1", "2"],
      series: [
        { label: "A", values: [30, 30] },
        { label: "B", values: [30, 30] },
        { label: "C", values: [40] }, // missing column 1 → folds as 0
      ],
    });
    const { getByDisplayValue } = renderWithProviders(
      <Wrapper chart={chart} onChange={onChange} />,
    );
    const rowC = getByDisplayValue("C").closest(".MuiStack-root") as HTMLElement;
    fireEvent.click(rowC.querySelector("button") as HTMLElement);
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.series).toHaveLength(2);
    // Column 0: 30 + 40 = 70; column 1: 30 + 0 (missing) = 30.
    expect(next.series[0].values).toEqual([70, 30]);
  });

  it("does not fire onClick when removing the last allowed series/x-label (UI disables the button)", () => {
    // Floor-state guard: the remove IconButton carries a native `disabled`
    // attribute at the minimum, which blocks click dispatch at the DOM level
    // (not just a CSS pointer-events trick) — confirms removeSeries'/removeXLabel's
    // internal floor checks are unreachable through the rendered UI.
    const onChange = vi.fn();
    const chart = normalizeChartData({
      kind: "AREA",
      xLabels: ["1", "2"],
      series: [
        { label: "A", values: [50, 50] },
        { label: "B", values: [50, 50] },
      ],
    });
    const { getByDisplayValue } = renderWithProviders(
      <Wrapper chart={chart} onChange={onChange} />,
    );
    const seriesRow = getByDisplayValue("A").closest(".MuiStack-root") as HTMLElement;
    const seriesDeleteBtn = seriesRow.querySelector("button") as HTMLButtonElement;
    expect(seriesDeleteBtn.disabled).toBe(true);
    fireEvent.click(seriesDeleteBtn);
    const xRow = getByDisplayValue("1").closest(".MuiStack-root") as HTMLElement;
    const xDeleteBtn = xRow.querySelector("button") as HTMLButtonElement;
    expect(xDeleteBtn.disabled).toBe(true);
    fireEvent.click(xDeleteBtn);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds an x-label point and a series value when both are currently undefined/empty", () => {
    const onChange = vi.fn();
    const chart = {
      kind: "AREA",
      tasks: { values: true, labels: true },
      tolerance: 2,
      partialCredit: true,
      step: 1,
      series: [
        { label: "A", values: [] },
        { label: "B", values: [] },
      ],
      xLabels: undefined,
      axis: { max: 100, unit: "%" },
      distractors: [],
      initial: "equal",
    } as unknown as ChartData;
    const { getByText } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    fireEvent.click(getByText("Add point"));
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.xLabels).toEqual(["1"]);
    expect(next.series[0].values).toEqual([0]); // no previous value to copy → fell back to 0
  });

  it("adds a distractor when chart.distractors is undefined (not just empty)", () => {
    const onChange = vi.fn();
    const chart = { ...emptyChartData(), distractors: undefined } as unknown as ChartData;
    const { getByPlaceholderText, getByText, queryAllByText } = renderWithProviders(
      <Wrapper chart={chart} onChange={onChange} />,
    );
    expect(queryAllByText("Tourism")).toHaveLength(0);
    fireEvent.change(getByPlaceholderText("e.g. Tourism"), { target: { value: "Tourism" } });
    fireEvent.click(getByText("Add distractor"));
    expect((onChange.mock.calls[0][0] as ChartData).distractors).toEqual(["Tourism"]);
  });

  it("ignores a non-Enter key in the distractor input", () => {
    const onChange = vi.fn();
    const { getByPlaceholderText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    const input = getByPlaceholderText("e.g. Tourism");
    fireEvent.change(input, { target: { value: "Wrong" } });
    fireEvent.keyDown(input, { key: "a" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows BAR axis defaults when chart.axis is undefined, and each field's onChange fills the other's fallback", () => {
    const onChange = vi.fn();
    const chart = {
      ...normalizeChartData({ kind: "BAR" }),
      axis: undefined,
    } as unknown as ChartData;
    const { getByLabelText } = renderWithProviders(<Wrapper chart={chart} onChange={onChange} />);
    expect((getByLabelText("Y-axis maximum") as HTMLInputElement).value).toBe("100");
    expect((getByLabelText("Unit") as HTMLInputElement).value).toBe("%");

    fireEvent.change(getByLabelText("Y-axis maximum"), { target: { value: "" } });
    const afterMax = onChange.mock.calls[0][0] as ChartData;
    // Number("") is 0 (falsy) → the `|| 100` fallback fires → Math.max(1, 100).
    expect(afterMax.axis).toEqual({ max: 100, unit: "%" });

    onChange.mockClear();
    fireEvent.change(getByLabelText("Unit"), { target: { value: "kg" } });
    const afterUnit = onChange.mock.calls[0][0] as ChartData;
    expect(afterUnit.axis).toEqual({ max: 100, unit: "kg" });
  });

  it("shows the equal/zero initial-state default when chart.initial is undefined", () => {
    const chart = { ...emptyChartData(), initial: undefined } as unknown as ChartData;
    const { getByLabelText } = renderWithProviders(<Wrapper chart={chart} onChange={vi.fn()} />);
    expect(getByLabelText("Starting state")).toHaveTextContent("Equal split");
  });

  it("clears the tolerance field to 0 via the numeric fallback", () => {
    const onChange = vi.fn();
    const { getAllByLabelText } = renderWithProviders(
      <Wrapper chart={emptyChartData()} onChange={onChange} />,
    );
    const tol = getAllByLabelText("Tolerance (± % points)").find(
      (el) => el.tagName === "INPUT",
    ) as HTMLElement;
    fireEvent.change(tol, { target: { value: "" } });
    const next = onChange.mock.calls[0][0] as ChartData;
    expect(next.tolerance).toBe(0);
  });
});

/**
 * Đ-7 — 3 ô trong file này chỉ có `placeholder`, tức KHÔNG có tên khả truy cập
 * (placeholder biến mất khi gõ). Hai trong đó là hàng LẶP nên tên phải mang chỉ
 * số. `ModernGroupCard` chỉ vẽ nhãn, nó KHÔNG dựng `role="group"` nên không cấp ngữ
 * cảnh nhóm — vì vậy chỉ số phải nằm trong chính tên của ô.
 *
 * Dùng `Wrapper` (i18n THẬT). Các describe khác trong file này truyền
 * `t = (k) => k`, và với translator đó thì tham số `{n}` bị bỏ qua hoàn toàn —
 * assert ở đó sẽ là xanh rỗng.
 */
describe("ChartQuestionFields — tên khả truy cập của các ô (Đ-7)", () => {
  it("mỗi ô tên thành phần có tên riêng theo chỉ số", () => {
    renderWithProviders(<Wrapper chart={emptyChartData()} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Part 1 name")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("Part 2 name")).toBeInstanceOf(HTMLInputElement);
  });

  it("ô thêm nhãn gây nhiễu có tên, không chỉ có placeholder", () => {
    renderWithProviders(<Wrapper chart={emptyChartData()} onChange={vi.fn()} />);
    expect(screen.getByLabelText("New distractor label")).toBeInstanceOf(HTMLInputElement);
  });

  it("với biểu đồ AREA, mỗi cột mốc trục X có tên riêng theo chỉ số", () => {
    const area = { ...emptyChartData(), kind: "AREA" as const, xLabels: ["1990", "2000"] };
    renderWithProviders(<Wrapper chart={area} onChange={vi.fn()} />);
    expect(screen.getByLabelText("X-axis point 1")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("X-axis point 2")).toBeInstanceOf(HTMLInputElement);
  });
});
