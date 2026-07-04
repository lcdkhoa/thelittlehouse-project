/** Shared prop shapes for the chart SVG renderers (PIE / BAR / AREA). */

/** One part as rendered: current label + values + its fixed series color. */
export interface SvgPart {
  label: string | null;
  values: number[];
  color: string;
  /** Review verdict for the part (colors the part's outline ✓/✗). */
  state?: "correct" | "wrong" | null;
}

/** Common props every chart SVG accepts. */
export interface ChartSvgCommon {
  parts: SvgPart[];
  /** True when the student/teacher may drag values. */
  editable: boolean;
  step: number;
  /** Emit the full per-part value matrix after a drag/keyboard change. */
  onMatrix?: (values: number[][]) => void;
  /** Expected values (teacher order) for the review overlay; null = none. */
  expected?: { values: number[] }[] | null;
  /** Click/tap on a part (used to place the selected label chip). */
  onPartClick?: (i: number) => void;
  /** True while a label chip is selected/dragged → highlight drop targets. */
  dropActive?: boolean;
  /** Theme-resolved colors (widget passes them so SVGs stay presentational). */
  paper: string;
  textColor: string;
  textMuted: string;
  contrastText: (bg: string) => string;
}
