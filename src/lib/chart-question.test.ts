import { describe, expect, it } from "vitest";
import {
  ChartData,
  encodeChartAnswerPart,
  gradeChart,
  parseChartAnswerPart,
  stripChart,
} from "./chart-question";

function pieChart(over: Partial<ChartData> = {}): ChartData {
  return {
    kind: "PIE",
    tasks: { values: true, labels: true },
    tolerance: 2,
    partialCredit: true,
    step: 1,
    series: [
      { label: "A", values: [30] },
      { label: "B", values: [70] },
    ],
    ...over,
  };
}

describe("stripChart", () => {
  it("removes the answer key and exposes structure only", () => {
    const pub = stripChart(pieChart({ distractors: ["C"] }));
    expect(pub.partCount).toBe(2);
    expect(pub.kind).toBe("PIE");
    // labels task ON → a shuffled chip tray of correct + distractor labels
    expect(pub.labelChips?.sort()).toEqual(["A", "B", "C"]);
    expect(pub).not.toHaveProperty("series");
  });

  it("exposes fixed labels when the labels task is off", () => {
    const pub = stripChart(pieChart({ tasks: { values: true, labels: false } }));
    expect(pub.fixedLabels).toEqual(["A", "B"]);
    expect(pub.labelChips).toBeUndefined();
  });

  it("exposes fixed values when the values task is off", () => {
    const pub = stripChart(pieChart({ tasks: { values: false, labels: true } }));
    expect(pub.fixedValues).toEqual([[30], [70]]);
  });

  it("defaults step to 1 when the chart doesn't carry one", () => {
    const pub = stripChart(pieChart({ step: undefined as unknown as number }));
    expect(pub.step).toBe(1);
  });

  it("omits title when blank/whitespace-only, and includes it trimmed when present", () => {
    expect(stripChart(pieChart({ title: "   " })).title).toBeUndefined();
    expect(stripChart(pieChart()).title).toBeUndefined();
    const pub = stripChart(pieChart({ title: "  Revenue by region  " }));
    expect(pub.title).toBe("Revenue by region");
  });

  it("passes through xLabels and axis when the chart carries them", () => {
    const pub = stripChart(
      pieChart({ xLabels: ["2020", "2021"], axis: { max: 200, unit: "kg" } }),
    );
    expect(pub.xLabels).toEqual(["2020", "2021"]);
    expect(pub.axis).toEqual({ max: 200, unit: "kg" });
  });

  it("omits xLabels/axis when the chart doesn't carry them", () => {
    const pub = stripChart(pieChart());
    expect(pub.xLabels).toBeUndefined();
    expect(pub.axis).toBeUndefined();
  });
});

describe("encode / parseChartAnswerPart", () => {
  it("round-trips a part", () => {
    const wire = encodeChartAnswerPart({ label: "A", values: [30] });
    expect(parseChartAnswerPart(wire)).toEqual({ label: "A", values: [30] });
  });

  it("defaults missing fields", () => {
    expect(parseChartAnswerPart(encodeChartAnswerPart({}))).toEqual({ label: null, values: [] });
  });

  it("returns null for malformed JSON or non-objects", () => {
    expect(parseChartAnswerPart("not json")).toBeNull();
    expect(parseChartAnswerPart("[1,2]")).toBeNull();
    expect(parseChartAnswerPart("42")).toBeNull();
  });

  it("filters non-finite values out", () => {
    expect(parseChartAnswerPart('{"label":"A","values":[1,"x",null]}')).toEqual({
      label: "A",
      values: [1],
    });
  });

  it("defaults values to [] when the field is missing or not an array", () => {
    expect(parseChartAnswerPart('{"label":"A"}')).toEqual({ label: "A", values: [] });
    expect(parseChartAnswerPart('{"label":"A","values":"nope"}')).toEqual({
      label: "A",
      values: [],
    });
  });
});

describe("gradeChart", () => {
  it("awards full credit for an exact answer (both tasks, content-matched)", () => {
    const given = [
      encodeChartAnswerPart({ label: "B", values: [70] }),
      encodeChartAnswerPart({ label: "A", values: [30] }),
    ];
    const r = gradeChart(pieChart(), given);
    expect(r.correct).toBe(true);
    expect(r.correctCells).toBe(r.totalCells);
    expect(r.fraction).toBe(1);
  });

  it("gives partial credit when partialCredit is on", () => {
    const given = [
      encodeChartAnswerPart({ label: "A", values: [30] }), // fully correct
      encodeChartAnswerPart({ label: "B", values: [10] }), // value wrong
    ];
    const r = gradeChart(pieChart(), given);
    // 4 cells (2 labels + 2 values); 3 correct
    expect(r.totalCells).toBe(4);
    expect(r.correctCells).toBe(3);
    expect(r.fraction).toBeCloseTo(0.75);
    expect(r.correct).toBe(false);
  });

  it("all-or-nothing when partialCredit is off", () => {
    const given = [
      encodeChartAnswerPart({ label: "A", values: [30] }),
      encodeChartAnswerPart({ label: "B", values: [10] }),
    ];
    const r = gradeChart(pieChart({ partialCredit: false }), given);
    expect(r.fraction).toBe(0);
  });

  it("honours the value tolerance", () => {
    const chart = pieChart({ tolerance: 5 });
    const given = [
      encodeChartAnswerPart({ label: "A", values: [33] }), // within ±5
      encodeChartAnswerPart({ label: "B", values: [70] }),
    ];
    expect(gradeChart(chart, given).correct).toBe(true);
  });

  it("grades a values-only chart by index", () => {
    const chart = pieChart({ tasks: { values: true, labels: false } });
    const given = [
      encodeChartAnswerPart({ values: [30] }),
      encodeChartAnswerPart({ values: [70] }),
    ];
    const r = gradeChart(chart, given);
    expect(r.totalCells).toBe(2);
    expect(r.correct).toBe(true);
  });

  it("grades a labels-only chart by index, not by content", () => {
    const chart = pieChart({ tasks: { values: false, labels: true } });
    // Content-correct label ("A") placed in the wrong slot (index 1, where
    // series[1]="B" belongs) must be graded wrong — labels-only is positional.
    const given = [encodeChartAnswerPart({ label: "B" }), encodeChartAnswerPart({ label: "A" })];
    const r = gradeChart(chart, given);
    expect(r.totalCells).toBe(2);
    expect(r.correct).toBe(false);
    expect(r.correctCells).toBe(0);
  });

  it("matches labels case-insensitively and ignoring surrounding whitespace", () => {
    const given = [
      encodeChartAnswerPart({ label: "  a  ", values: [30] }),
      encodeChartAnswerPart({ label: "B", values: [70] }),
    ];
    expect(gradeChart(pieChart(), given).correct).toBe(true);
  });

  it("grades a content-matched part whose label doesn't match any expected series as fully wrong for that series", () => {
    const given = [
      encodeChartAnswerPart({ label: "Nonexistent", values: [30] }),
      encodeChartAnswerPart({ label: "B", values: [70] }),
    ];
    const r = gradeChart(pieChart(), given);
    // Series "A" finds no matching given part (given=null): label + value both wrong.
    expect(r.correctCells).toBe(2); // only B's label + value
    expect(r.correct).toBe(false);
  });

  it("does not throw when fewer answer parts are given than series (missing index)", () => {
    const chart = pieChart({ tasks: { values: true, labels: false } });
    const r = gradeChart(chart, [encodeChartAnswerPart({ values: [30] })]); // series[1] missing
    expect(r.totalCells).toBe(2);
    expect(r.correctCells).toBe(1);
    expect(r.correct).toBe(false);
  });

  it("does not throw and grades nothing correct when a raw entry is malformed JSON", () => {
    const r = gradeChart(pieChart(), ["not json", "also not json"]);
    expect(r.correct).toBe(false);
    expect(r.correctCells).toBe(0);
    expect(r.totalCells).toBe(4);
  });

  it("scores an empty series list as 0 fraction and not correct (no division-by-zero throw)", () => {
    const empty = pieChart({ series: [] });
    const r = gradeChart(empty, []);
    expect(r.totalCells).toBe(0);
    expect(r.correct).toBe(false);
    expect(r.fraction).toBe(0);
  });

  it("grades an AREA chart with one value per x-point", () => {
    const area: ChartData = {
      kind: "AREA",
      tasks: { values: true, labels: false },
      tolerance: 0,
      partialCredit: true,
      step: 1,
      xLabels: ["2020", "2021"],
      series: [{ label: "S", values: [10, 20] }],
    };
    const r = gradeChart(area, [encodeChartAnswerPart({ values: [10, 20] })]);
    expect(r.totalCells).toBe(2);
    expect(r.correct).toBe(true);
  });

  it("defaults an AREA chart with no xLabels to a single grading point", () => {
    const area: ChartData = {
      kind: "AREA",
      tasks: { values: true, labels: false },
      tolerance: 0,
      partialCredit: true,
      step: 1,
      series: [{ label: "S", values: [10] }],
    };
    const r = gradeChart(area, [encodeChartAnswerPart({ values: [10] })]);
    expect(r.totalCells).toBe(1);
    expect(r.correct).toBe(true);
  });

  it("defaults tolerance to 2 when the chart doesn't carry one", () => {
    const chart = pieChart({ tolerance: undefined as unknown as number });
    const given = [
      encodeChartAnswerPart({ label: "A", values: [32] }), // within default ±2
      encodeChartAnswerPart({ label: "B", values: [70] }),
    ];
    expect(gradeChart(chart, given).correct).toBe(true);
    const givenOut = [
      encodeChartAnswerPart({ label: "A", values: [33] }), // outside default ±2
      encodeChartAnswerPart({ label: "B", values: [70] }),
    ];
    expect(gradeChart(chart, givenOut).correct).toBe(false);
  });

  it("awards fraction 1 for a fully-correct answer when partialCredit is off", () => {
    const given = [
      encodeChartAnswerPart({ label: "A", values: [30] }),
      encodeChartAnswerPart({ label: "B", values: [70] }),
    ];
    const r = gradeChart(pieChart({ partialCredit: false }), given);
    expect(r.correct).toBe(true);
    expect(r.fraction).toBe(1);
  });
});
