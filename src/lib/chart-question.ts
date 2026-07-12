/**
 * CHART interactive question (D-141) — shared pure helpers.
 *
 * A CHART question stores its whole configuration (chart kind, required student
 * tasks, grading config, and the answer key = the correct series) in
 * `Question.data.chart` (same pattern as FILL_BLANK/MATCHING; no new tables).
 * This module owns:
 *   - the `ChartData` payload types (authoring shape, zod-validated in
 *     `src/lib/validation.ts`),
 *   - `stripChart` → the public shape served to learners (answer key removed),
 *   - the answer wire format (`answers[qid][i]` = JSON-encoded part) + parser,
 *   - `gradeChart` → the pure server-side grading function (unit-testable).
 *
 * Pure module by design: no "server-only", no Prisma — importable from routes,
 * client components (types), and test scripts alike.
 */

export const CHART_KINDS = ["PIE", "BAR", "AREA"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

export interface ChartSeries {
  label: string;
  /** PIE/BAR: exactly one value. AREA: one value per xLabels entry. */
  values: number[];
}

/** Full authoring payload stored at `Question.data.chart` (includes answer key). */
export interface ChartData {
  kind: ChartKind;
  /** Optional caption shown under the chart (teacher-authored; empty ⇒ omitted). */
  title?: string;
  /** Which student actions are graded; at least one is true. */
  tasks: { values: boolean; labels: boolean };
  /** Value-cell tolerance in ± percentage points. */
  tolerance: number;
  /** true = per-cell partial credit; false = all-or-nothing. */
  partialCredit: boolean;
  /** Drag/input granularity. */
  step: number;
  series: ChartSeries[];
  /** AREA only — x-axis point labels (values[j] belongs to xLabels[j]). */
  xLabels?: string[];
  /** BAR only — axis bound + unit; defaults to 100 / "%". */
  axis?: { max: number; unit: string };
  /** Wrong labels mixed into the chip tray (labels task only). */
  distractors?: string[];
  /** Starting state when the values task is on. */
  initial?: "equal" | "zero";
}

/**
 * Answer-key-stripped shape served to learners (both the plain quiz GET and the
 * exam `start` snapshot). The structure (part count, chip tray, fixed skeleton)
 * is public; the correct values/label assignment never leave the server.
 */
export interface PublicChartData {
  kind: ChartKind;
  /** Optional caption shown under the chart (public — not part of the answer key). */
  title?: string;
  tasks: { values: boolean; labels: boolean };
  step: number;
  xLabels?: string[];
  axis?: { max: number; unit: string };
  initial: "equal" | "zero";
  /** Number of parts (series) the student must build. */
  partCount: number;
  /** labels task ON → shuffled tray of correct + distractor label chips. */
  labelChips?: string[];
  /** labels task OFF → the fixed labelled skeleton, in teacher order. */
  fixedLabels?: string[];
  /** values task OFF → the fixed per-part values (displayed, not graded). */
  fixedValues?: number[][];
}

/** Fisher–Yates shuffle. */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Strip the answer key from a CHART payload for serving to learners. */
export function stripChart(chart: ChartData): PublicChartData {
  const pub: PublicChartData = {
    kind: chart.kind,
    tasks: chart.tasks,
    step: chart.step ?? 1,
    initial: chart.initial ?? "equal",
    partCount: chart.series.length,
  };
  if (chart.title?.trim()) pub.title = chart.title.trim();
  if (chart.xLabels?.length) pub.xLabels = chart.xLabels;
  if (chart.axis) pub.axis = chart.axis;
  if (chart.tasks.labels) {
    pub.labelChips = shuffle([...chart.series.map((s) => s.label), ...(chart.distractors ?? [])]);
  } else {
    pub.fixedLabels = chart.series.map((s) => s.label);
  }
  if (!chart.tasks.values) {
    pub.fixedValues = chart.series.map((s) => s.values);
  }
  return pub;
}

// ─── Answer wire format ────────────────────────────────────────────────────────
// `quizSubmitSchema` stays `answers: Record<questionId, string[]>` — for CHART,
// answers[qid][i] is a JSON-encoded part: {"label":"Nông nghiệp","values":[20]}.

export interface ChartAnswerPart {
  label?: string | null;
  values?: number[];
}

/** Encode one part for the wire (used by the player). */
export function encodeChartAnswerPart(part: ChartAnswerPart): string {
  return JSON.stringify({ label: part.label ?? null, values: part.values ?? [] });
}

/** Parse one wire entry defensively — malformed ⇒ null (that part grades wrong). */
export function parseChartAnswerPart(raw: string): ChartAnswerPart | null {
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const o = v as Record<string, unknown>;
    const label = typeof o.label === "string" ? o.label : null;
    const values = Array.isArray(o.values)
      ? o.values.filter((n): n is number => typeof n === "number" && Number.isFinite(n))
      : [];
    return { label, values };
  } catch {
    return null;
  }
}

// ─── Grading ──────────────────────────────────────────────────────────────────

export interface ChartGradeResult {
  correctCells: number;
  totalCells: number;
  /** Every cell correct. */
  correct: boolean;
  /** Fraction of points earned (respects partialCredit). */
  fraction: number;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Grade a CHART answer. The gradable unit is a cell = (series i, x-point j) for
 * the values task, plus (series i) for the labels task; only cells of enabled
 * tasks count.
 *
 * Part↔series matching:
 *  - both tasks ON → by label CONTENT: each expected series is matched to the
 *    given part carrying its label (order-independent), then its values checked.
 *  - labels OFF (values only) → by INDEX against the fixed labelled skeleton.
 *  - values OFF (labels only) → by INDEX: the skeleton's positions are fixed, so
 *    the label placed on part i must be series i's label (content matching would
 *    award credit for placing a label anywhere).
 */
export function gradeChart(chart: ChartData, givenRaw: string[]): ChartGradeResult {
  const parts = givenRaw.map(parseChartAnswerPart);
  const nPoints = chart.kind === "AREA" ? (chart.xLabels?.length ?? 1) : 1;
  const tol = chart.tolerance ?? 2;
  const { values: valuesOn, labels: labelsOn } = chart.tasks;
  const byContent = valuesOn && labelsOn;

  let total = 0;
  let correctCells = 0;
  chart.series.forEach((expected, i) => {
    const given = byContent
      ? (parts.find((p) => p?.label != null && norm(p.label) === norm(expected.label)) ?? null)
      : (parts[i] ?? null);

    if (labelsOn) {
      total += 1;
      const labelOk = byContent
        ? given != null
        : given?.label != null && norm(given.label) === norm(expected.label);
      if (labelOk) correctCells += 1;
    }
    if (valuesOn) {
      for (let j = 0; j < nPoints; j++) {
        total += 1;
        const gv = given?.values?.[j];
        const ev = expected.values[j];
        if (typeof gv === "number" && typeof ev === "number" && Math.abs(gv - ev) <= tol) {
          correctCells += 1;
        }
      }
    }
  });

  const correct = total > 0 && correctCells === total;
  const fraction = total === 0 ? 0 : chart.partialCredit ? correctCells / total : correct ? 1 : 0;
  return { correctCells, totalCells: total, correct, fraction };
}
