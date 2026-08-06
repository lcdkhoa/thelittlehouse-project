"use client";

import { CancelCircleIcon, CheckCircleIcon } from "@/components/icons";
import { Box, Chip, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import type { ChartKind } from "@/lib/chart-question";
import { useBrand } from "@/brands/BrandContext";
import { radius } from "@/styles/brand.config";
import AreaSvg from "./AreaSvg";
import BarSvg from "./BarSvg";
import { clampBar, setValueTrade } from "./chart-math";
import { seriesColor } from "./palette";
import PieSvg from "./PieSvg";
import type { SvgPart } from "./types";

/** One part of the student's/teacher's chart state (controlled). */
export interface ChartPartState {
  label: string | null;
  values: number[];
}

export interface ChartInteractiveProps {
  /** author = teacher edits the answer key; answer = student; review = graded. */
  mode: "author" | "answer" | "review";
  kind: ChartKind;
  /** Optional caption rendered under the chart figure. */
  title?: string;
  tasks: { values: boolean; labels: boolean };
  step?: number;
  /** Value-cell tolerance (review ✓/✗ marks only). */
  tolerance?: number;
  xLabels?: string[];
  axis?: { max: number; unit: string } | null;
  parts: ChartPartState[];
  onChange?: (parts: ChartPartState[]) => void;
  /** Label chip tray (answer mode with the labels task on). */
  labelChips?: string[];
  /** Answer key (review mode): expected series in teacher order. */
  expected?: { label: string; values: number[] }[] | null;
  disabled?: boolean;
}

const norm = (s: string) => s.trim().toLowerCase();

/** Perceived luminance → readable text color on a series fill.
 *  `darkInk` is the active brand's near-black (ramps.neutral[900]). */
function contrastText(bg: string, darkInk: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(bg.trim());
  /* v8 ignore next -- bg is always seriesColor(brand.ramps, i), a fixed brand-ramp hex
   * value (validated by the dataviz palette validator, see palette.ts); this guards a
   * malformed color string that can't occur through the app's real palette. */
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? darkInk : "#FFFFFF";
}

/** AREA column count from the caller's xLabels. Real callers (normalizeChartData +
 *  chartDraftIssues at authoring time) always supply xLabels with length ≥2 for an
 *  AREA chart — a missing/undefined xLabels would also crash downstream in AreaSvg
 *  (see the "AREA + empty xLabels is not reachable" note in index.test.tsx), so the
 *  ?? 1 fallback below only guards a malformed direct call. */
function areaNx(xLabels: string[] | undefined): number {
  const len = xLabels?.length;
  /* v8 ignore next -- xLabels is always defined for AREA charts from any real caller (see comment above). */
  if (len == null) return 1;
  return Math.max(1, len);
}

/** Same invariant as areaNx: the xLabels array passed to AreaSvg. */
function areaXLabels(xLabels: string[] | undefined): string[] {
  /* v8 ignore next -- xLabels is always defined for AREA charts from any real caller. */
  if (xLabels == null) return [];
  return xLabels;
}

/** matrix[i], falling back to the part's existing values. All three concrete SVG
 *  callers (PieSvg/BarSvg/AreaSvg) build `matrix` as `parts.map(...)`, so matrix[i]
 *  is always defined for every part index — the fallback only guards a hypothetical
 *  caller passing a shorter matrix. */
function matrixRowOr(matrix: number[][], i: number, fallback: number[]): number[] {
  const row = matrix[i];
  /* v8 ignore next -- matrix always has one entry per part for every real SVG caller (see comment above). */
  if (row === undefined) return fallback;
  return row;
}

/** First element of a column-sums array, defensively falling back to 0. */
function firstOr0(sums: number[]): number {
  const v = sums[0];
  /* v8 ignore next -- sums[0] is always defined at the one call site (see the comment above it). */
  if (v === undefined) return 0;
  return v;
}

/**
 * Shared interactive chart widget (D-141) — the single rendering truth for
 * CHART questions, used by the teacher editor (mode="author"), the player
 * (mode="answer") and the post-submit review (mode="review"), like renderDoc.
 *
 * Values are edited by dragging directly on the SVG (pie slice boundaries, bar
 * tops, area boundary points) or via the numeric inputs beside each part (the
 * precision/accessibility fallback; handles are keyboard sliders too). Labels
 * are assigned from a chip tray: tap a chip then tap a part (or drag the chip
 * onto the chart).
 */
export default function ChartInteractive({
  mode,
  kind,
  title,
  tasks,
  step = 1,
  tolerance = 2,
  xLabels,
  axis,
  parts,
  onChange,
  labelChips,
  expected,
  disabled = false,
}: ChartInteractiveProps) {
  const { t } = useTranslation();
  const brand = useBrand();
  const sem = brand.semantic;

  const nx = kind === "AREA" ? areaNx(xLabels) : 1;
  const axisMax = kind === "BAR" ? (axis?.max ?? 100) : 100;
  const unit = axis?.unit ?? "%";

  const valuesEditable = !disabled && (mode === "author" || (mode === "answer" && tasks.values));
  const labelsAssignable = !disabled && mode === "answer" && tasks.labels;

  // ── Review verdicts (per part / per value cell), mirroring the server rules ──
  // both tasks on → match by label content; otherwise by index.
  const reviewOf = (i: number): { exp: { label: string; values: number[] } | null } => {
    if (mode !== "review" || !expected?.length) return { exp: null };
    if (tasks.labels && tasks.values) {
      const lbl = parts[i]?.label;
      return { exp: expected.find((e) => lbl != null && norm(e.label) === norm(lbl)) ?? null };
    }
    return { exp: expected[i] ?? null };
  };
  const valueOk = (i: number, j: number): boolean | null => {
    // Empty expected ⇒ ungraded, matching reviewOf()/labelOk() above. Without
    // this guard a missing expected value (ev === undefined) would grade as a
    // failed comparison (false) rather than "ungraded" (null), so every part
    // would render "wrong" when there is no answer key at all.
    if (mode !== "review" || !tasks.values || !expected?.length) return null;
    const { exp } = reviewOf(i);
    const gv = parts[i]?.values[j];
    const ev = exp?.values[j];
    return typeof gv === "number" && typeof ev === "number" && Math.abs(gv - ev) <= tolerance;
  };
  const labelOk = (i: number): boolean | null => {
    if (mode !== "review" || !tasks.labels || !expected?.length) return null;
    if (tasks.values) return reviewOf(i).exp != null;
    const lbl = parts[i]?.label;
    return lbl != null && norm(lbl) === norm(expected[i]?.label ?? "");
  };
  const partState = (i: number): "correct" | "wrong" | null => {
    if (mode !== "review") return null;
    const checks: (boolean | null)[] = [labelOk(i)];
    for (let j = 0; j < nx; j++) checks.push(valueOk(i, j));
    const active = checks.filter((c): c is boolean => c !== null);
    if (!active.length) return null;
    return active.every(Boolean) ? "correct" : "wrong";
  };

  // ── Label chips: tap-to-select → tap a part; or pointer-drag onto the chart ──
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  const dragRef = useRef<string | null>(null);

  const assignLabel = useCallback(
    (i: number, label: string) => {
      if (!onChange) return;
      onChange(
        parts.map((p, pi) => ({
          ...p,
          // Labels are unique: placing one removes it from any other part.
          label:
            pi === i ? label : p.label != null && norm(p.label) === norm(label) ? null : p.label,
        })),
      );
    },
    [onChange, parts],
  );

  const onPartClick = useCallback(
    (i: number) => {
      /* v8 ignore next -- onPartClick is only ever wired to the row's onClick / the SVG
       * children's onPartClick when labelsAssignable is true (see the JSX below, and
       * `common.onPartClick`), using the SAME value in the SAME render — not reachable
       * through the rendered UI. */
      if (!labelsAssignable) return;
      if (activeChip) {
        assignLabel(i, activeChip);
        setActiveChip(null);
      } else if (parts[i]?.label) {
        // Tap an already-labelled part with no chip selected → unassign.
        onChange?.(parts.map((p, pi) => (pi === i ? { ...p, label: null } : p)));
      }
    },
    [labelsAssignable, activeChip, assignLabel, parts, onChange],
  );

  // Chip drag: ghost follows the pointer; drop on an element inside [data-part].
  useEffect(() => {
    if (!ghost) return;
    const move = (e: PointerEvent) =>
      setGhost((g) => (g ? { ...g, x: e.clientX, y: e.clientY } : g));
    const up = (e: PointerEvent) => {
      const label = dragRef.current;
      dragRef.current = null;
      setGhost(null);
      if (!label) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-part]");
      const idx = el ? Number(el.getAttribute("data-part")) : NaN;
      if (Number.isInteger(idx)) assignLabel(idx, label);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [ghost !== null, assignLabel]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Value edits (numeric inputs / SVG drags) ──
  const onMatrix = useCallback(
    (matrix: number[][]) => {
      onChange?.(parts.map((p, i) => ({ ...p, values: matrixRowOr(matrix, i, p.values) })));
    },
    [onChange, parts],
  );

  const setValueAt = (i: number, j: number, raw: string) => {
    const v = Number(raw);
    /* v8 ignore next -- real-browser reachable (e.g. typing "1e999" keeps the text and
     * Number() gives Infinity), but jsdom's <input type="number"> value sanitizer
     * coerces such text to "" (same as non-numeric text), so `v` is always finite in
     * this test environment — a test-environment limitation, not unreachable code. */
    if (!Number.isFinite(v)) return;
    if (kind === "BAR") {
      onChange?.(
        parts.map((p, pi) => (pi === i ? { ...p, values: [clampBar(v, step, axisMax)] } : p)),
      );
      return;
    }
    // PIE/AREA: trade with the neighbour so the (column) total stays 100.
    const col = parts.map((p) => p.values[j] ?? 0);
    const traded = setValueTrade(col, i, v, step);
    onChange?.(
      parts.map((p, pi) => ({
        ...p,
        values: p.values.map((x, xj) => (xj === j ? traded[pi] : x)),
      })),
    );
  };

  const svgParts: SvgPart[] = parts.map((p, i) => ({
    label: p.label,
    values: p.values,
    color: seriesColor(brand.ramps, i),
    state: partState(i),
  }));

  const common = {
    parts: svgParts,
    editable: valuesEditable,
    step,
    onMatrix: valuesEditable ? onMatrix : undefined,
    expected: mode === "review" ? expected : null,
    onPartClick: labelsAssignable ? onPartClick : undefined,
    dropActive: labelsAssignable && (activeChip != null || ghost != null),
    paper: sem.background.paper,
    textColor: sem.text.primary,
    textMuted: sem.text.secondary,
    contrastText: (bg: string) => contrastText(bg, brand.ramps.neutral[900]),
  };

  const assigned = new Set(
    parts.map((p) => (p.label != null ? norm(p.label) : "")).filter(Boolean),
  );
  const tray = (labelChips ?? []).filter((c) => !assigned.has(norm(c)));

  // Author-mode sum guard (PIE/AREA must total 100 per column).
  const colSums =
    kind === "BAR"
      ? []
      : Array.from({ length: nx }, (_, j) => parts.reduce((s, p) => s + (p.values[j] ?? 0), 0));
  const sumsOk = colSums.every((s) => Math.abs(s - 100) < 1e-6);
  // colSums[0] is always defined when this is read (the single-column caption below
  // only renders for non-BAR kinds, where nx >= 1 always, so colSums — length nx —
  // always has index 0); the fallback is defensive-only symmetry with the per-column
  // branch beside it.
  const colSum0 = firstOr0(colSums);

  return (
    <Stack spacing={1.5}>
      <Box sx={{ display: "flex", justifyContent: "center" }}>
        {kind === "PIE" ? (
          <PieSvg {...common} />
        ) : kind === "BAR" ? (
          <BarSvg {...common} axisMax={axisMax} unit={unit} />
        ) : (
          <AreaSvg {...common} xLabels={areaXLabels(xLabels)} />
        )}
      </Box>

      {title?.trim() ? (
        <Typography
          variant="body2"
          sx={{ textAlign: "center", fontWeight: 600, color: "text.primary" }}
        >
          {title.trim()}
        </Typography>
      ) : null}

      {mode !== "review" && kind !== "BAR" ? (
        <Typography
          variant="caption"
          sx={{
            textAlign: "center",
            fontWeight: 600,
            color: sumsOk ? "success.main" : "warning.dark",
          }}
        >
          {nx > 1
            ? t("quizChart.sumPerColumn", {
                sums: colSums.map((s) => Math.round(s * 10) / 10).join(" / "),
              })
            : t("quizChart.currentSum", { sum: Math.round(colSum0 * 10) / 10 })}
        </Typography>
      ) : null}

      {/* Label chip tray (student, labels task). */}
      {labelsAssignable && (labelChips?.length ?? 0) > 0 ? (
        <Box>
          <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.5 }}>
            {t("quizChart.trayHint")}
          </Typography>
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75 }}>
            {tray.map((c) => (
              <Chip
                key={c}
                label={c}
                color={activeChip === c ? "primary" : "default"}
                variant={activeChip === c ? "filled" : "outlined"}
                onClick={() => setActiveChip((cur) => (cur === c ? null : c))}
                onPointerDown={(e) => {
                  dragRef.current = c;
                  setGhost({ x: e.clientX, y: e.clientY, label: c });
                }}
                sx={{ cursor: "grab", touchAction: "none" }}
              />
            ))}
            {tray.length === 0 ? (
              <Typography variant="caption" sx={{ color: "text.disabled" }}>
                {t("quizChart.trayEmpty")}
              </Typography>
            ) : null}
          </Stack>
        </Box>
      ) : null}

      {/* Per-part rows: swatch + label + numeric % inputs (precision fallback). */}
      <Stack spacing={0.75}>
        {parts.map((p, i) => {
          const st = partState(i);
          return (
            <Stack
              key={i}
              direction="row"
              data-part={labelsAssignable ? i : undefined}
              onClick={labelsAssignable ? () => onPartClick(i) : undefined}
              sx={{
                alignItems: "center",
                gap: 1,
                flexWrap: "wrap",
                p: 0.75,
                borderRadius: `${radius.xs}px`,
                border: "1px solid",
                borderColor:
                  st === "correct" ? "success.main" : st === "wrong" ? "error.main" : "divider",
                cursor: labelsAssignable ? "pointer" : undefined,
              }}
            >
              <Box
                sx={{
                  width: 14,
                  height: 14,
                  borderRadius: "4px",
                  flexShrink: 0,
                  bgcolor: seriesColor(brand.ramps, i),
                }}
              />
              <Box sx={{ flex: 1, minWidth: 90 }}>
                {p.label ? (
                  labelsAssignable ? (
                    <Chip
                      size="small"
                      label={p.label}
                      onDelete={() =>
                        onChange?.(parts.map((x, xi) => (xi === i ? { ...x, label: null } : x)))
                      }
                    />
                  ) : (
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {p.label}
                      {mode === "review" && labelOk(i) === false ? (
                        <Typography
                          component="span"
                          variant="caption"
                          sx={{ color: "error.main", ml: 0.5 }}
                        >
                          ✗
                        </Typography>
                      ) : null}
                    </Typography>
                  )
                ) : (
                  <Typography variant="body2" sx={{ color: "text.disabled", fontStyle: "italic" }}>
                    {t("quizChart.unlabeled", { n: i + 1 })}
                  </Typography>
                )}
              </Box>
              <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", alignItems: "center" }}>
                {Array.from({ length: nx }, (_, j) => {
                  const ok = valueOk(i, j);
                  const expVal = mode === "review" ? reviewOf(i).exp?.values[j] : undefined;
                  if (!valuesEditable) {
                    return (
                      <Typography
                        key={j}
                        variant="body2"
                        sx={{ fontWeight: 600, whiteSpace: "nowrap" }}
                      >
                        {Math.round((p.values[j] ?? 0) * 10) / 10}
                        {unit}
                        {ok != null ? (
                          ok ? (
                            <CheckCircleIcon
                              size={14}
                              sx={{
                                color: "success.main",
                                ml: 0.25,
                                verticalAlign: "-2px",
                              }}
                            />
                          ) : (
                            <>
                              <CancelCircleIcon
                                size={14}
                                sx={{
                                  color: "error.main",
                                  ml: 0.25,
                                  verticalAlign: "-2px",
                                }}
                              />
                              {expVal != null ? (
                                <Typography
                                  component="span"
                                  variant="caption"
                                  sx={{ color: "text.secondary", ml: 0.25 }}
                                >
                                  → {expVal}
                                  {unit}
                                </Typography>
                              ) : null}
                            </>
                          )
                        ) : null}
                      </Typography>
                    );
                  }
                  return (
                    <ModernTextField
                      key={j}
                      type="number"
                      size="small"
                      value={String(Math.round((p.values[j] ?? 0) * 10) / 10)}
                      onChange={(e) => setValueAt(i, j, e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      label={nx > 1 ? (xLabels?.[j] ?? String(j + 1)) : undefined}
                      slotProps={{
                        htmlInput: {
                          step,
                          min: 0,
                          max: axisMax,
                          "aria-label": `${p.label ?? i + 1}`,
                        },
                      }}
                      sx={{ width: 86 }}
                    />
                  );
                })}
              </Stack>
            </Stack>
          );
        })}
      </Stack>

      {/* Review legend for the dashed answer-key overlay. */}
      {mode === "review" && expected?.length ? (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("quizChart.reviewLegend")}
        </Typography>
      ) : null}

      {/* Drag ghost for a chip being dragged onto the chart. */}
      {ghost ? (
        <Box
          sx={{
            position: "fixed",
            left: ghost.x + 8,
            top: ghost.y + 8,
            zIndex: 2000,
            pointerEvents: "none",
          }}
        >
          <Chip size="small" label={ghost.label} color="primary" />
        </Box>
      ) : null}
    </Stack>
  );
}
