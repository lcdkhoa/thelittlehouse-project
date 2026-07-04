import { tokens } from "@/styles/color";

/**
 * Fixed categorical series order for CHART questions (D-141), drawn from the
 * Nhà Nhỏ ramps (never hardcoded hex outside the token system). Success/error
 * ramps are deliberately excluded — they are reserved for the ✓/✗ review state.
 *
 * Validated with the dataviz palette validator: adjacent-pair CVD separation
 * PASSES in both modes (worst ΔE ≈ 30) and dark-surface contrast passes; the
 * chroma floor / light-surface contrast warnings are an accepted consequence of
 * the intentionally muted brand ramps — the widget always provides the required
 * relief (every part is direct-labeled with its name + value, and segments are
 * separated by a 2px surface gap).
 *
 * Assign colors by series index in this fixed order; never cycle beyond the
 * list (the zod schema caps a chart at 12 series ≤ list length).
 */
const LIGHT: readonly string[] = [
  tokens.primary[500],
  tokens.premium[500],
  tokens.info[400],
  tokens.accent[400],
  tokens.primary[300],
  tokens.premium[300],
  tokens.info[200],
  tokens.accent[200],
  tokens.primary[700],
  tokens.info[700],
  tokens.premium[700],
  tokens.accent[700],
];

const DARK: readonly string[] = [
  tokens.primary[400],
  tokens.premium[400],
  tokens.info[300],
  tokens.accent[300],
  tokens.primary[200],
  tokens.premium[200],
  tokens.info[100],
  tokens.accent[100],
  tokens.primary[300],
  tokens.info[400],
  tokens.premium[300],
  tokens.accent[400],
];

export function seriesColor(index: number, mode: "light" | "dark"): string {
  const list = mode === "dark" ? DARK : LIGHT;
  return list[index % list.length];
}
