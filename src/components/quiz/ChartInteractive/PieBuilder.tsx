"use client";

import { CancelCircleIcon, CheckCircleIcon } from "@/components/icons";
import { Box, MenuItem, Slider, Stack, Typography } from "@mui/material";
import { useCallback } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useBrand } from "@/brands/BrandContext";
import { radius } from "@/styles/brand.config";
import { snap } from "./chart-math";
import { seriesColor } from "./palette";
import PieSvg from "./PieSvg";
import type { SvgPart } from "./types";
import type { ChartPartState } from "./index";

const norm = (s: string) => s.trim().toLowerCase();

/** `label` is already used (case/whitespace-insensitively) by a different slice. */
function usedByAnother(label: string | null, other: ChartPartState): boolean {
  return label != null && other.label != null && norm(other.label) === norm(label);
}

/**
 * The next label for slice `pi` when slice `i` is assigned `label`: itself gets
 * `label` directly; any other slice loses its label if it collides. In
 * practice the dropdown always disables an option already used elsewhere
 * (`usedElsewhere` below), so `setLabel` is never actually called with a
 * colliding label through the rendered UI — the clear-on-collision branch only
 * defends against externally-supplied duplicate state.
 */
function nextLabelFor(
  pi: number,
  i: number,
  label: string | null,
  p: ChartPartState,
): string | null {
  if (pi === i) return label;
  /* v8 ignore next -- see above: unreachable through the rendered dropdown. */
  if (usedByAnother(label, p)) return null;
  return p.label;
}

/**
 * MUI's `Slider` onChange delivers `number[]` only in range mode (an array
 * `value` prop); every `<Slider>` in this file is single-value (`value={number}`),
 * so MUI never actually calls back with an array here.
 */
function sliderRawValue(v: number | number[]): number {
  /* v8 ignore next -- see above: this Slider is never range-mode. */
  return Array.isArray(v) ? v[0] : v;
}

/** Perceived luminance → readable text color on a series fill (mirrors index.tsx). */
function contrastText(bg: string, darkInk: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(bg.trim());
  /* v8 ignore next -- bg is always a series color from `seriesColor` (a fixed table
     of valid 6-digit hex from the brand ramp), never arbitrary/user input; the
     regex-miss guard only protects against a malformed brand-ramp value. */
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? darkInk : "#FFFFFF";
}

export interface PieBuilderProps {
  /** Current parts (variable length; controlled). */
  parts: ChartPartState[];
  /** Optional caption rendered under the pie. */
  title?: string;
  /** Available label options (correct + distractors), shuffled by the server. */
  labelChips: string[];
  step: number;
  minParts: number;
  maxParts: number;
  /** Post-submit graded view. */
  review: boolean;
  /** Value-cell tolerance for the review ✓/✗ marks. */
  tolerance: number;
  /** Answer key (review only): expected series in teacher order. */
  expected?: { label: string; values: number[] }[] | null;
  disabled?: boolean;
  onChange: (parts: ChartPartState[]) => void;
}

/**
 * Pie "builder" answer/review view for a PIE chart question with BOTH the values
 * and labels tasks on (D-141, customer mockup). The student picks how many slices
 * to divide the circle into, sets each slice's percentage with an independent
 * slider (NO forced total of 100 — "how much you set is what counts"), and picks a
 * label per slice from a dropdown. A live labelled pie renders on the right.
 *
 * Grading is untouched (`gradeChart`, matched by label); this is a render/interaction
 * layout only. Authoring and other chart kinds keep the `ChartInteractive` widget.
 */
export default function PieBuilder({
  parts,
  title,
  labelChips,
  step,
  minParts,
  maxParts,
  review,
  tolerance,
  expected,
  disabled = false,
  onChange,
}: PieBuilderProps) {
  const { t } = useTranslation();
  const brand = useBrand();
  const sem = brand.semantic;
  const interactive = !review && !disabled;

  const value = (p: ChartPartState) => p.values[0] ?? 0;

  // ── Count change: preserve existing parts by index, append new at equal share ──
  const setCount = useCallback(
    (n: number) => {
      const share = Math.round((100 / n) * 10) / 10;
      const next: ChartPartState[] = Array.from({ length: n }, (_, i) =>
        i < parts.length ? parts[i] : { label: null, values: [share] },
      );
      onChange(next);
    },
    [parts, onChange],
  );

  const setValue = useCallback(
    (i: number, raw: number) => {
      const v = snap(Math.min(100, Math.max(0, raw)), step);
      onChange(parts.map((p, pi) => (pi === i ? { ...p, values: [v] } : p)));
    },
    [parts, onChange, step],
  );

  // Labels are unique: choosing a label clears it from any other slice.
  const setLabel = useCallback(
    (i: number, label: string | null) => {
      onChange(parts.map((p, pi) => ({ ...p, label: nextLabelFor(pi, i, label, p) })));
    },
    [parts, onChange],
  );

  // ── Review verdicts (both tasks on → match by label content) ──
  const expOf = (i: number) => {
    if (!review || !expected?.length) return null;
    const lbl = parts[i]?.label;
    return expected.find((e) => lbl != null && norm(e.label) === norm(lbl)) ?? null;
  };
  const valueOk = (i: number) => {
    const exp = expOf(i);
    const ev = exp?.values[0];
    return typeof ev === "number" && Math.abs(value(parts[i]) - ev) <= tolerance;
  };
  const labelOk = (i: number) => expOf(i) != null;
  const partState = (i: number): "correct" | "wrong" | null =>
    review ? (labelOk(i) && valueOk(i) ? "correct" : "wrong") : null;

  const svgParts: SvgPart[] = parts.map((p, i) => ({
    label: p.label,
    values: [value(p)],
    color: seriesColor(brand.ramps, i),
    state: partState(i),
  }));

  const sum = Math.round(parts.reduce((s, p) => s + value(p), 0) * 10) / 10;
  const complete = Math.abs(sum - 100) < 0.05;

  // A label option is disabled if another slice already uses it.
  const usedElsewhere = (label: string, i: number) =>
    parts.some((p, pi) => pi !== i && p.label != null && norm(p.label) === norm(label));

  return (
    <Stack
      direction={{ xs: "column", md: "row" }}
      spacing={{ xs: 2.5, md: 4 }}
      sx={{ alignItems: { xs: "stretch", md: "flex-start" } }}
    >
      {/* ── Left column: controls ── */}
      <Stack spacing={1.5} sx={{ flex: 1, minWidth: 0 }}>
        {interactive ? (
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t("quizChart.builder.partCount")}
            </Typography>
            <ModernTextField
              select
              size="small"
              // Nhãn nhìn thấy là Typography ngay bên cạnh, không nối được vào
              // combobox ⇒ tái dùng đúng chuỗi đó làm nhãn ẩn.
              aria-label={t("quizChart.builder.partCount")}
              value={String(parts.length)}
              onChange={(e) => setCount(Number(e.target.value))}
              sx={{ width: 130 }}
            >
              {Array.from({ length: maxParts - minParts + 1 }, (_, k) => minParts + k).map((n) => (
                <MenuItem key={n} value={String(n)}>
                  {t("quizChart.builder.partCountOption", { n })}
                </MenuItem>
              ))}
            </ModernTextField>
          </Stack>
        ) : null}

        {parts.map((p, i) => {
          const st = partState(i);
          const exp = expOf(i);
          const color = seriesColor(brand.ramps, i);
          return (
            <Box
              key={i}
              sx={{
                p: 1.25,
                borderRadius: `${radius.sm}px`,
                border: "1px solid",
                borderColor:
                  st === "correct" ? "success.main" : st === "wrong" ? "error.main" : "divider",
                bgcolor: "background.paper",
              }}
            >
              <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
                <Box
                  sx={{ width: 12, height: 12, borderRadius: "50%", flexShrink: 0, bgcolor: color }}
                />
                <Typography variant="body2" sx={{ fontWeight: 700, flex: 1 }}>
                  {t("quizChart.builder.partLabel", { n: i + 1 })}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 700, color: "primary.main", minWidth: 46, textAlign: "right" }}
                >
                  {value(p)}%
                </Typography>
                {st != null ? (
                  st === "correct" ? (
                    <CheckCircleIcon
                      size={18}
                      data-testid="check-circle-icon"
                      sx={{ color: "success.main" }}
                    />
                  ) : (
                    <CancelCircleIcon
                      size={18}
                      data-testid="cancel-circle-icon"
                      sx={{ color: "error.main" }}
                    />
                  )
                ) : null}
              </Stack>

              <Slider
                value={value(p)}
                min={0}
                max={100}
                step={step}
                disabled={!interactive}
                onChange={(_, v) => setValue(i, sliderRawValue(v))}
                aria-label={p.label ?? t("quizChart.builder.partLabel", { n: i + 1 })}
                sx={{ mx: 0.5, width: "calc(100% - 8px)", color }}
              />

              <ModernTextField
                select
                size="small"
                fullWidth
                // KHÔNG tái dùng `partLabel` ở đây: slider cùng hàng đã mang tên
                // đó, hai control cùng một tên là nhập nhằng cho screen reader.
                aria-label={t("quizChart.builder.partNamePick", { n: i + 1 })}
                value={p.label ?? ""}
                disabled={!interactive}
                onChange={(e) => setLabel(i, e.target.value === "" ? null : e.target.value)}
                sx={{ mt: 0.5 }}
              >
                <MenuItem value="">
                  <em>{t("quizChart.builder.chooseLabel")}</em>
                </MenuItem>
                {labelChips.map((c) => (
                  <MenuItem key={c} value={c} disabled={usedElsewhere(c, i)}>
                    {c}
                  </MenuItem>
                ))}
              </ModernTextField>

              {review && st === "wrong" && exp ? (
                <Typography
                  variant="caption"
                  sx={{ color: "text.secondary", display: "block", mt: 0.5 }}
                >
                  {t("quizChart.builder.correctIs", {
                    label: exp.label,
                    value: exp.values[0] ?? 0,
                  })}
                </Typography>
              ) : null}
            </Box>
          );
        })}

        {!review ? (
          <Typography
            variant="body2"
            sx={{ fontWeight: 700, color: complete ? "success.main" : "warning.dark" }}
          >
            {complete
              ? t("quizChart.builder.sumComplete")
              : t("quizChart.builder.sumCurrent", { sum })}
          </Typography>
        ) : null}
      </Stack>

      {/* ── Right column: live pie ── */}
      <Box
        sx={{
          flexShrink: 0,
          alignSelf: { xs: "center", md: "flex-start" },
          width: 300,
          maxWidth: "100%",
        }}
      >
        <PieSvg
          parts={svgParts}
          editable={false}
          step={step}
          expected={review ? (expected ?? null) : null}
          paper={sem.background.paper}
          textColor={sem.text.primary}
          textMuted={sem.text.secondary}
          contrastText={(bg) => contrastText(bg, brand.ramps.neutral[900])}
        />
        {title?.trim() ? (
          <Typography
            variant="body2"
            sx={{
              fontWeight: 600,
              color: "text.primary",
              display: "block",
              mt: 0.75,
              textAlign: "center",
            }}
          >
            {title.trim()}
          </Typography>
        ) : null}
        {review && expected?.length ? (
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", display: "block", mt: 0.5, textAlign: "center" }}
          >
            {t("quizChart.reviewLegend")}
          </Typography>
        ) : null}
      </Box>
    </Stack>
  );
}
