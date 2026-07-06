import type { BrandRamps } from "@/brands/types";

/**
 * Fixed categorical series order for CHART questions (D-141), drawn from the
 * ACTIVE brand's ramps (never hardcoded hex outside the token system — D-154:
 * callers pass `useBrand().ramps`, so charts re-theme per brand). Success/error
 * ramps are deliberately excluded — they are reserved for the ✓/✗ review state.
 *
 * Validated with the dataviz palette validator (on the default brand):
 * adjacent-pair CVD separation PASSES in both modes (worst ΔE ≈ 30) and
 * dark-surface contrast passes; the chroma floor / light-surface contrast
 * warnings are an accepted consequence of the intentionally muted brand ramps —
 * the widget always provides the required relief (every part is direct-labeled
 * with its name + value, and segments are separated by a 2px surface gap).
 *
 * Assign colors by series index in this fixed order; never cycle beyond the
 * list (the zod schema caps a chart at 12 series ≤ list length).
 */
function light(r: BrandRamps): readonly string[] {
  return [
    r.primary[500],
    r.premium[500],
    r.info[400],
    r.accent[400],
    r.primary[300],
    r.premium[300],
    r.info[200],
    r.accent[200],
    r.primary[700],
    r.info[700],
    r.premium[700],
    r.accent[700],
  ];
}

function dark(r: BrandRamps): readonly string[] {
  return [
    r.primary[400],
    r.premium[400],
    r.info[300],
    r.accent[300],
    r.primary[200],
    r.premium[200],
    r.info[100],
    r.accent[100],
    r.primary[300],
    r.info[400],
    r.premium[300],
    r.accent[400],
  ];
}

export function seriesColor(ramps: BrandRamps, index: number, mode: "light" | "dark"): string {
  const list = mode === "dark" ? dark(ramps) : light(ramps);
  return list[index % list.length];
}
