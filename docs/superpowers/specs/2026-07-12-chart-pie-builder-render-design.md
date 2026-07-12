# CHART pie question — mockup-style "pie builder" render (D-141 refinement)

Date: 2026-07-12

Customer wants the **rendered** interactive-chart question (student view) to match a
specific pie-drawing mockup: a left column that picks the number of slices and, per
slice, a **slider** for the percentage + a **dropdown** to choose the label; a live
labelled **pie** on the right; a running total line; and a submit/check button. The
**authoring** side stays unchanged.

## What already exists (no change)

- Data model (`Question.data.chart`), zod validation, feature gate (`interactive_chart`,
  Ultra), and the **grading** function `gradeChart` (`src/lib/chart-question.ts`).
  For the both-tasks case grading iterates the **expected series** and matches the
  student's parts **by label** — it does **not** assume equal counts, so a
  student-chosen number of slices needs **no grading change**.
- Answer wire `answers[qid][i]` is already a variable-length array of encoded parts.
- `PieSvg` already draws each slice's label + `%` and renders proportionally to the
  actual value sum (so totals need not equal 100). `palette.seriesColor` gives the
  brand series colours.
- The existing `ChartInteractive` widget (drag handles + numeric inputs + chip tray)
  stays as the renderer for authoring, review of non-pie kinds, and any non-matching
  config.

## New behaviour (customer decisions)

1. **Student chooses the number of parts** (2 … max), max = `min(12, max(partCount,
   labelChips.length))`.
2. **No forced total of 100.** Sliders are **independent** (0…100, snapped to `step`);
   "how much you set is what counts". The pie renders by proportion of the actual sum.
   A total line is shown as a **hint only** (turns success-coloured at 100%,
   "Đã đủ 100%…"); it never blocks submission. This resolves the extra-slice edge case
   without touching grading: an extra slice just carries its own value, and any
   distractor-labelled slice matches no expected series and earns nothing.

## Scope

New render path applies **only** to `kind === "PIE" && tasks.values && tasks.labels`
(the mockup scenario). Everything else — authoring (`mode="author"`), BAR/AREA,
single-task PIE, the DB schema, migrations, the submit route, `gradeChart`, and
`chart-math.setValueTrade` — is untouched.

## Components / data flow

- **New client component** `src/components/quiz/ChartInteractive/PieBuilder.tsx`
  (answer + review). Props: `parts: ChartPartState[]`, `labelChips: string[]`,
  `step`, `minParts`, `maxParts`, `review`, `tolerance`, `expected`, `disabled`,
  `onChange(parts)`. It reuses `PieSvg` (display-only) + `palette.seriesColor` +
  `useBrand`. Left column = part-count `ModernTextField select` + per-part row
  (colour dot, "Phần {n}", MUI `Slider`, `%` readout, label `ModernTextField
  select`) + total hint. Right column = `PieSvg` (in review: expected overlay +
  per-part ✓/✗). Label uniqueness mirrors `ChartInteractive` (assigning a label
  clears it elsewhere). Count change preserves existing parts by index and appends
  new parts at an equal share.
- **`QuizRunner.tsx`** CHART branch: when the pie-builder condition holds, compute
  variable-count `parts` from the wire (`selected.map(parseChartAnswerPart)`, falling
  back to `initialChartParts(pub)` when untouched) and render `<PieBuilder … onChange=
  {(next) => setWhole(q, next.map(encodeChartAnswerPart))} />`; otherwise keep
  `<ChartInteractive>`. The "untouched chart still counts as an answer" path is
  unchanged (still serialises `initialChartParts`).
- **i18n:** new `quizChart.builder.*` keys (vi + en): part-count label + unit,
  "Phần {n}", label-select placeholder, total-hint / "đủ 100%" strings.

## Verification

`npm run lint` + `npm run build` green. Manual: a PIE + values&labels question renders
as the mockup (pick slices, sliders, label dropdowns, live labelled pie, total hint);
submit grades via the unchanged `gradeChart`; review shows ✓/✗ + the correct answer.
Authoring and other chart kinds visually unchanged.
