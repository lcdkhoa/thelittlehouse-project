"use client";

import { Box, Divider, IconButton, MenuItem, Stack, Typography } from "@mui/material";
import { useState } from "react";
import ChartInteractive from "@/components/quiz/ChartInteractive";
import ModernGroupCard from "@/components/ModernGroupCard";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { PlusIcon, TrashIcon } from "@/components/icons";
import { CHART_KINDS, type ChartData, type ChartKind } from "@/lib/chart-question";

type TFn = (key: string, params?: Record<string, string | number>) => string;

/** chart.xLabels' length, defaulting to 0. Shared by removeXLabel's own guard and
 *  the matching delete IconButton's `disabled` prop below — both are only ever
 *  reached from an already-rendered x-label ROW, which itself only renders when
 *  xLabels is non-empty, so xLabels is always defined by the time either reads it. */
function xLabelsLen(xLabels: string[] | undefined): number {
  /* v8 ignore next -- xLabels is always defined here (see comment above). */
  if (xLabels == null) return 0;
  return xLabels.length;
}

/** chart.xLabels, defaulting to []. Same invariant as xLabelsLen. */
function xLabelsOrEmpty(xLabels: string[] | undefined): string[] {
  /* v8 ignore next -- xLabels is always defined here (see xLabelsLen's comment). */
  if (xLabels == null) return [];
  return xLabels;
}

/** chart.distractors, defaulting to []. Only read from a distractor chip's own
 *  onDelete, which is only wired on an already-rendered chip — itself only
 *  rendered when chart.distractors is non-empty — so it's always defined here. */
function distractorsOrEmpty(distractors: string[] | undefined): string[] {
  /* v8 ignore next -- distractors is always defined here (see comment above). */
  if (distractors == null) return [];
  return distractors;
}

/** Fresh CHART draft: a 50/50 pie with both tasks on (the common geo case). */
export function emptyChartData(): ChartData {
  return {
    kind: "PIE",
    tasks: { values: true, labels: true },
    tolerance: 2,
    partialCredit: true,
    step: 1,
    series: [
      { label: "", values: [50] },
      { label: "", values: [50] },
    ],
    xLabels: ["1", "2"],
    axis: { max: 100, unit: "%" },
    distractors: [],
    initial: "equal",
  };
}

/** Coerce a stored data.chart payload into a complete editor draft. */
export function normalizeChartData(raw: unknown): ChartData {
  const d = (raw ?? {}) as Partial<ChartData>;
  const base = emptyChartData();
  const kind: ChartKind =
    d.kind && (CHART_KINDS as readonly string[]).includes(d.kind) ? d.kind : "PIE";
  const xLabels = d.xLabels?.length ? [...d.xLabels] : base.xLabels!;
  const nx = kind === "AREA" ? xLabels.length : 1;
  const series = (d.series?.length ? d.series : base.series).map((s) => ({
    label: s.label ?? "",
    values: Array.from({ length: nx }, (_, j) => s.values?.[j] ?? 0),
  }));
  return {
    kind,
    title: typeof d.title === "string" ? d.title : "",
    tasks: { values: d.tasks?.values ?? true, labels: d.tasks?.labels ?? true },
    tolerance: d.tolerance ?? 2,
    partialCredit: d.partialCredit ?? true,
    step: d.step ?? 1,
    series,
    xLabels,
    axis: { max: d.axis?.max ?? 100, unit: d.axis?.unit ?? "%" },
    distractors: d.distractors ? [...d.distractors] : [],
    initial: d.initial ?? "equal",
  };
}

/** Editor draft → the wire payload saved into Question.data.chart. */
export function toWireChart(c: ChartData): ChartData {
  const nx = c.kind === "AREA" ? (c.xLabels?.length ?? 0) : 1;
  const out: ChartData = {
    kind: c.kind,
    tasks: { ...c.tasks },
    tolerance: c.tolerance,
    partialCredit: c.partialCredit,
    step: c.step,
    series: c.series.map((s) => ({
      label: s.label.trim(),
      values: s.values.slice(0, nx),
    })),
    distractors: (c.distractors ?? []).map((d) => d.trim()).filter(Boolean),
    initial: c.initial ?? "equal",
  };
  if (c.kind === "AREA") out.xLabels = (c.xLabels ?? []).map((x) => x.trim());
  if (c.kind === "BAR") out.axis = { max: c.axis?.max ?? 100, unit: c.axis?.unit ?? "%" };
  const title = c.title?.trim();
  if (title) out.title = title;
  return out;
}

/** Validation issues (i18n keys under teach.quiz.chart.*) blocking a save. */
export function chartDraftIssues(c: ChartData): string[] {
  const issues: string[] = [];
  const nx = c.kind === "AREA" ? (c.xLabels?.length ?? 0) : 1;
  if (!c.tasks.values && !c.tasks.labels) issues.push("tasksAtLeastOne");
  if (c.kind !== "BAR" && c.series.length < 2) issues.push("seriesMin");
  if (c.series.some((s) => !s.label.trim())) issues.push("labelRequired");
  if (c.kind === "AREA" && ((c.xLabels?.length ?? 0) < 2 || c.xLabels!.some((x) => !x.trim())))
    issues.push("xLabelRequired");
  if (c.kind !== "BAR") {
    for (let j = 0; j < nx; j++) {
      const sum = c.series.reduce((t, s) => t + (s.values[j] ?? 0), 0);
      if (Math.abs(sum - 100) > 1e-6) {
        issues.push("sumInvalid");
        break;
      }
    }
  }
  const labels = [...c.series.map((s) => s.label), ...(c.distractors ?? [])]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (new Set(labels).size !== labels.length) issues.push("labelsDuplicate");
  return issues;
}

/**
 * Authoring form for an interactive CHART question (D-141): kind selector →
 * part rows (label + correct values via the live widget) → distractors →
 * grading/tasks toggles. The `ChartInteractive mode="author"` preview below IS
 * the answer key — dragging it edits the correct values directly.
 */
export default function ChartQuestionFields({
  chart,
  onChange,
  t,
}: {
  chart: ChartData;
  onChange: (next: ChartData) => void;
  t: TFn;
}) {
  const [newDistractor, setNewDistractor] = useState("");
  const nx = chart.kind === "AREA" ? (chart.xLabels?.length ?? 0) : 1;
  const issues = chartDraftIssues(chart);
  const patch = (p: Partial<ChartData>) => onChange({ ...chart, ...p });

  const setKind = (kind: ChartKind) => {
    const nxNew = kind === "AREA" ? Math.max(2, chart.xLabels?.length ?? 2) : 1;
    const xLabels =
      kind === "AREA"
        ? Array.from({ length: nxNew }, (_, j) => chart.xLabels?.[j] ?? String(j + 1))
        : chart.xLabels;
    const n = chart.series.length;
    // Re-seed values on kind change so the invariants hold (100-total for
    // pie/area; independent 0..max for bar).
    const series = chart.series.map((s, i) => ({
      label: s.label,
      values:
        kind === "BAR"
          ? [s.values[0] ?? 50]
          : Array.from({ length: nxNew }, () => equalShare(n, i)),
    }));
    patch({ kind, xLabels, series });
  };

  const setSeriesLabel = (i: number, label: string) =>
    patch({ series: chart.series.map((s, si) => (si === i ? { ...s, label } : s)) });

  const addSeries = () => {
    const series = [...chart.series, { label: "", values: Array.from({ length: nx }, () => 0) }];
    patch({
      series:
        chart.kind === "BAR"
          ? series.map((s, i) => (i === series.length - 1 ? { ...s, values: [50] } : s))
          : series,
    });
  };

  const removeSeries = (i: number) => {
    /* v8 ignore next -- mirrors the delete IconButton's own `disabled={...}` check
     * (same expression) below, so this guard is never reached with a true outcome
     * through the rendered UI — the button is disabled at the DOM level first. */
    if (chart.series.length <= (chart.kind === "BAR" ? 1 : 2)) return;
    const removed = chart.series[i];
    const series = chart.series.filter((_, si) => si !== i);
    if (chart.kind !== "BAR") {
      // Keep each column's 100 total: fold the removed part into the first one.
      for (let j = 0; j < nx; j++)
        series[0] = {
          ...series[0],
          values: series[0].values.map((v, vj) =>
            vj === j ? Math.round((v + (removed.values[j] ?? 0)) * 100) / 100 : v,
          ),
        };
    }
    patch({ series });
  };

  const setXLabel = (j: number, v: string) =>
    patch({ xLabels: xLabelsOrEmpty(chart.xLabels).map((x, xj) => (xj === j ? v : x)) });

  const addXLabel = () => {
    const xLabels = [...(chart.xLabels ?? []), String((chart.xLabels?.length ?? 0) + 1)];
    // New column copies the previous one (keeps the 100 total).
    const series = chart.series.map((s) => ({
      ...s,
      values: [...s.values, s.values[s.values.length - 1] ?? 0],
    }));
    patch({ xLabels, series });
  };

  const removeXLabel = (j: number) => {
    /* v8 ignore next -- mirrors the delete IconButton's own `disabled={...}` check
     * (same expression) below, so this guard is never reached with a true outcome
     * through the rendered UI — the button is disabled at the DOM level first. */
    if (xLabelsLen(chart.xLabels) <= 2) return;
    patch({
      xLabels: xLabelsOrEmpty(chart.xLabels).filter((_, xj) => xj !== j),
      series: chart.series.map((s) => ({ ...s, values: s.values.filter((_, vj) => vj !== j) })),
    });
  };

  const addDistractor = () => {
    const v = newDistractor.trim();
    if (!v) return;
    patch({ distractors: [...(chart.distractors ?? []), v] });
    setNewDistractor("");
  };

  return (
    <Stack spacing={1.5}>
      <ModernGroupCard label={t("teach.quiz.chart.groupAxis")}>
        <ModernTextField
          size="small"
          fullWidth
          label={t("teach.quiz.chart.titleLabel")}
          value={chart.title ?? ""}
          onChange={(e) => patch({ title: e.target.value })}
          placeholder={t("teach.quiz.chart.titlePlaceholder")}
          sx={{ mb: 1.5 }}
        />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
          <ModernTextField
            select
            label={t("teach.quiz.chart.kind")}
            value={chart.kind}
            onChange={(e) => setKind(e.target.value as ChartKind)}
            sx={{ minWidth: 140 }}
            size="small"
          >
            {CHART_KINDS.map((k) => (
              <MenuItem key={k} value={k}>
                {t(`teach.quiz.chart.kinds.${k}`)}
              </MenuItem>
            ))}
          </ModernTextField>
          {chart.kind === "BAR" ? (
            <>
              <ModernTextField
                type="number"
                size="small"
                label={t("teach.quiz.chart.axisMax")}
                value={chart.axis?.max ?? 100}
                onChange={(e) =>
                  patch({
                    axis: {
                      max: Math.max(1, Number(e.target.value) || 100),
                      unit: chart.axis?.unit ?? "%",
                    },
                  })
                }
                sx={{ width: 140 }}
              />
              <ModernTextField
                size="small"
                label={t("teach.quiz.chart.axisUnit")}
                value={chart.axis?.unit ?? "%"}
                onChange={(e) =>
                  patch({
                    axis: { max: chart.axis?.max ?? 100, unit: e.target.value.slice(0, 10) },
                  })
                }
                sx={{ width: 100 }}
              />
            </>
          ) : null}
          <ModernTextField
            select
            size="small"
            label={t("teach.quiz.chart.initial")}
            value={chart.initial ?? "equal"}
            onChange={(e) => patch({ initial: e.target.value as "equal" | "zero" })}
            sx={{ minWidth: 140 }}
          >
            <MenuItem value="equal">{t("teach.quiz.chart.initialEqual")}</MenuItem>
            <MenuItem value="zero">{t("teach.quiz.chart.initialZero")}</MenuItem>
          </ModernTextField>
        </Stack>
      </ModernGroupCard>

      {/* AREA x-axis points. */}
      {chart.kind === "AREA" ? (
        <ModernGroupCard label={t("teach.quiz.chart.xLabelsLabel")}>
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}>
            {(chart.xLabels ?? []).map((x, j) => (
              <Stack key={j} direction="row" sx={{ alignItems: "center", gap: 0.25 }}>
                <ModernTextField
                  size="small"
                  // Hàng LẶP ⇒ tên mang chỉ số. ModernGroupCard chỉ vẽ nhãn, KHÔNG
                  // dựng role="group", nên chỉ số phải nằm trong tên của ô.
                  aria-label={t("teach.quiz.chart.xLabelItem", { n: j + 1 })}
                  value={x}
                  onChange={(e) => setXLabel(j, e.target.value)}
                  placeholder={t("teach.quiz.chart.xLabelPlaceholder")}
                  sx={{ width: 110 }}
                />
                <IconButton
                  size="small"
                  color="error"
                  disabled={xLabelsLen(chart.xLabels) <= 2}
                  onClick={() => removeXLabel(j)}
                >
                  <TrashIcon size={16} />
                </IconButton>
              </Stack>
            ))}
            <ModernButton
              buttonVariant="ghost"
              size="small"
              startIcon={<PlusIcon size={16} />}
              onClick={addXLabel}
            >
              {t("teach.quiz.chart.addXLabel")}
            </ModernButton>
          </Stack>
        </ModernGroupCard>
      ) : null}

      {/* Part rows: label text; correct values are edited on the preview below. */}
      <ModernGroupCard
        label={t("teach.quiz.chart.seriesLabel")}
        hint={
          <ModernHelpTooltip
            title={t("teach.quiz.chart.seriesHint")}
            variant="info"
            bare
            ariaLabel={t("teach.quiz.chart.seriesLabel")}
          />
        }
      >
        <Stack spacing={1}>
          {chart.series.map((s, i) => (
            <Stack key={i} direction="row" sx={{ alignItems: "center", gap: 1 }}>
              <ModernTextField
                size="small"
                aria-label={t("teach.quiz.chart.partItem", { n: i + 1 })}
                value={s.label}
                onChange={(e) => setSeriesLabel(i, e.target.value)}
                placeholder={t("teach.quiz.chart.partLabelPlaceholder")}
                required
                fullWidth
              />
              <IconButton
                size="small"
                color="error"
                disabled={chart.series.length <= (chart.kind === "BAR" ? 1 : 2)}
                onClick={() => removeSeries(i)}
              >
                <TrashIcon size={18} />
              </IconButton>
            </Stack>
          ))}
          <Box>
            <ModernButton
              buttonVariant="ghost"
              size="small"
              startIcon={<PlusIcon size={16} />}
              onClick={addSeries}
              disabled={chart.series.length >= 12}
            >
              {t("teach.quiz.chart.addSeries")}
            </ModernButton>
          </Box>
        </Stack>
      </ModernGroupCard>

      {/* Distractor labels (chip list). */}
      <ModernGroupCard
        label={t("teach.quiz.chart.distractorsLabel")}
        hint={
          <ModernHelpTooltip
            title={t("teach.quiz.chart.distractorsHint")}
            variant="info"
            bare
            ariaLabel={t("teach.quiz.chart.distractorsLabel")}
          />
        }
      >
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, alignItems: "center" }}>
          {(chart.distractors ?? []).map((d, di) => (
            <ModernChip
              key={di}
              label={d}
              onDelete={() =>
                patch({
                  distractors: distractorsOrEmpty(chart.distractors).filter((_, j) => j !== di),
                })
              }
            />
          ))}
          <ModernTextField
            size="small"
            aria-label={t("teach.quiz.chart.newDistractor")}
            value={newDistractor}
            onChange={(e) => setNewDistractor(e.target.value)}
            placeholder={t("teach.quiz.chart.distractorPlaceholder")}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDistractor();
              }
            }}
            sx={{ width: 160 }}
          />
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<PlusIcon size={16} />}
            onClick={addDistractor}
            disabled={(chart.distractors?.length ?? 0) >= 12}
          >
            {t("teach.quiz.chart.addDistractor")}
          </ModernButton>
        </Stack>
      </ModernGroupCard>

      {/* Student tasks + grading config. */}
      <ModernGroupCard label={t("teach.quiz.chart.groupGrading")}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          sx={{ alignItems: { sm: "center" }, flexWrap: "wrap" }}
        >
          <Typography variant="caption">{t("teach.quiz.chart.tasksLabel")}</Typography>
          <ModernToggle
            size="small"
            checked={chart.tasks.values}
            onChange={(e) => patch({ tasks: { ...chart.tasks, values: e.target.checked } })}
            label={t("teach.quiz.chart.taskValues")}
          />
          <ModernToggle
            size="small"
            checked={chart.tasks.labels}
            onChange={(e) => patch({ tasks: { ...chart.tasks, labels: e.target.checked } })}
            label={t("teach.quiz.chart.taskLabels")}
          />
        </Stack>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          sx={{ alignItems: { sm: "center" }, flexWrap: "wrap" }}
        >
          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
            <ModernTextField
              type="number"
              size="small"
              label={t("teach.quiz.chart.tolerance")}
              value={chart.tolerance}
              onChange={(e) =>
                patch({ tolerance: Math.min(20, Math.max(0, Number(e.target.value) || 0)) })
              }
              sx={{ width: 170 }}
            />
            <ModernHelpTooltip
              title={t("teach.quiz.chart.toleranceHint")}
              variant="info"
              bare
              ariaLabel={t("teach.quiz.chart.tolerance")}
            />
          </Stack>
          <ModernToggle
            size="small"
            checked={chart.partialCredit}
            onChange={(e) => patch({ partialCredit: e.target.checked })}
            label={
              <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                {t("teach.quiz.chart.partialCredit")}
                <ModernHelpTooltip
                  title={t("teach.quiz.chart.partialCreditHint")}
                  variant="info"
                  bare
                  ariaLabel={t("teach.quiz.chart.partialCredit")}
                />
              </Stack>
            }
          />
        </Stack>
      </ModernGroupCard>

      {issues.length > 0 ? (
        <ModernAlert severity="warning">
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {[...new Set(issues)].map((k) => (
              <li key={k}>
                <Typography variant="body2">{t(`teach.quiz.chart.${k}`)}</Typography>
              </li>
            ))}
          </Box>
        </ModernAlert>
      ) : null}

      {/* Live WYSIWYG preview — dragging here edits the answer key directly. */}
      <Divider textAlign="left">
        <Typography variant="caption">{t("teach.quiz.chart.preview")}</Typography>
      </Divider>
      <ChartInteractive
        mode="author"
        kind={chart.kind}
        title={chart.title}
        tasks={chart.tasks}
        step={chart.step}
        xLabels={chart.kind === "AREA" ? chart.xLabels : undefined}
        axis={chart.kind === "BAR" ? chart.axis : undefined}
        parts={chart.series.map((s, i) => ({
          label: s.label.trim() || t("quizChart.unlabeled", { n: i + 1 }),
          values: s.values,
        }))}
        onChange={(parts) =>
          patch({
            series: chart.series.map((s, i) => ({ ...s, values: parts[i]?.values ?? s.values })),
          })
        }
      />
    </Stack>
  );
}

/** Equal share for part i of n summing to exactly 100 (last part absorbs drift). */
function equalShare(n: number, i: number): number {
  const base = Math.floor(10000 / n) / 100;
  return i === n - 1 ? Math.round((100 - base * (n - 1)) * 100) / 100 : base;
}
