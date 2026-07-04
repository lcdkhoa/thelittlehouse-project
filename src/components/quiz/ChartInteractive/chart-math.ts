/**
 * Pure value-manipulation helpers for the interactive chart widget (D-141).
 *
 * PIE and AREA keep a fixed total of 100 per column: moving a boundary (or
 * typing a value) only trades amount between two ADJACENT parts — predictable,
 * no global renormalisation surprises. BAR values are independent (0..max).
 */

/** Snap to the drag/input granularity, guarding float drift. */
export function snap(v: number, step: number): number {
  const s = step > 0 ? step : 1;
  return Math.round(Math.round(v / s) * s * 100) / 100;
}

/** Prefix sums: cum[i] = values[0..i] summed (boundary positions). */
export function prefixSums(values: number[]): number[] {
  const out: number[] = [];
  let acc = 0;
  for (const v of values) out.push((acc += v));
  return out;
}

/**
 * Move the boundary between part k and part k+1 to `newCum` (a cumulative
 * position in 0..total). Trades value between exactly those two parts, snapped
 * to `step` and clamped so neither goes below 0.
 */
export function tradeBoundary(
  values: number[],
  k: number,
  newCum: number,
  step: number,
  total = 100,
): number[] {
  if (k < 0 || k >= values.length - 1) return values;
  const cum = prefixSums(values);
  const lo = k > 0 ? cum[k - 1] : 0;
  const hi = cum[k + 1];
  const clamped = Math.min(hi, Math.max(lo, snap(Math.min(total, Math.max(0, newCum)), step)));
  const next = [...values];
  next[k] = Math.round((clamped - lo) * 100) / 100;
  next[k + 1] = Math.round((hi - clamped) * 100) / 100;
  return next;
}

/**
 * Set part i to `v` keeping the total fixed: the difference is traded with the
 * next part (previous part for the last index), clamped so the neighbour stays
 * ≥ 0. Used by the numeric % inputs on PIE/AREA.
 */
export function setValueTrade(values: number[], i: number, v: number, step: number): number[] {
  if (i < 0 || i >= values.length || values.length < 2) return values;
  const j = i === values.length - 1 ? i - 1 : i + 1;
  const pool = values[i] + values[j];
  const target = Math.min(pool, Math.max(0, snap(v, step)));
  const next = [...values];
  next[i] = target;
  next[j] = Math.round((pool - target) * 100) / 100;
  return next;
}

/** BAR: independent value, clamped to 0..max and snapped. */
export function clampBar(v: number, step: number, max: number): number {
  return Math.min(max, Math.max(0, snap(v, step)));
}
