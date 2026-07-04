# Interactive chart question (CHART) — design spec

Status: **implemented 2026-07-05 (D-142; spec approved 2026-07-04, D-141).**
Owner decisions locked via Q&A: chart kinds **PIE + BAR + AREA** in v1; interaction =
**direct drag on the chart** with **numeric % inputs as the precision/accessibility fallback**;
label assignment = **drag label chips onto chart segments** (tap-to-place on mobile);
grading default = **partial credit + tolerance ±2%** (teacher-configurable);
plan gate = **Ultra** (new boolean feature).

## Problem

A client (geography teacher) wants exercises like: "Given this data table, complete the pie
chart of economic sectors (Nông nghiệp 20% / Công nghiệp 40% / Dịch vụ 40%)". The student
must (a) set each part's percentage and (b) attach the right label to each part, directly on
a rendered chart. The mock the client sent uses sliders + dropdowns; the owner chose to go
further: students manipulate the chart itself. The design must generalise to the chart types
used in Vietnamese school geography/economics: **tròn (pie), cột (bar), miền (stacked area)**.

## Core generalisation

One new `QuestionType` value — `CHART` — parameterised along three independent axes stored in
`Question.data` (same pattern as FILL_BLANK/MATCHING; no new tables):

1. **`kind`** — `PIE | BAR | AREA`. New kinds later (LINE, horizontal bar) are additive.
2. **`tasks`** — which student actions are required, independently toggleable:
   - `values`: set the numeric value of each part (drag on chart; typed % input beside each part).
   - `labels`: assign a label to each part (drag chips, incl. distractor labels).
3. **Grading config** — `tolerance` (± percentage points, default 2), `partialCredit`
   (default true; false = all-or-nothing), graded server-side like every other type.

## Data model

No new Prisma models. Changes:

- `QuestionType` enum: add `CHART` (additive migration — `prisma migrate dev` works, nothing
  is dropped). `BankQuestion` shares the enum + `data` shape, so the question bank supports
  CHART automatically (copy-on-use snapshot unchanged).
- `Question.data` for CHART (zod-validated in `src/lib/validation.ts` `questionDataSchema`,
  discriminated alongside `blanks`/`pairs`):

```jsonc
{
  "chart": {
    "kind": "PIE" | "BAR" | "AREA",
    "tasks": { "values": true, "labels": true },      // at least one true
    "tolerance": 2,                                    // ± percentage points, 0–20
    "partialCredit": true,
    "step": 1,                                         // drag/input granularity
    // Unified series model for all kinds. PIE/BAR: values.length === 1 per series.
    // AREA: values[j] = the series' % at xLabels[j]; per column the series sum to 100.
    "series": [{ "label": "Nông nghiệp", "values": [20] }],
    "xLabels": ["1990", "2000", "2010"],               // AREA only (≥2); omit for PIE/BAR
    "axis": { "max": 100, "unit": "%" },               // BAR only; default 100/%
    "distractors": ["Du lịch", "Xây dựng"],            // wrong labels mixed into the chip tray
    "initial": "equal"                                  // starting state: "equal" | "zero"
  }
}
```

Validation rules: PIE — series ≥ 2, correct values sum to 100. AREA — series ≥ 2,
`xLabels` ≥ 2, every column sums to 100. BAR — series ≥ 1, values within `axis.max`.
Labels unique across `series[].label ∪ distractors`.

## Answer wire format & grading (`quiz/submit`)

`quizSubmitSchema` stays `answers: Record<questionId, string[]>` — **contract untouched**.
For CHART, `answers[qid][i]` is a JSON-encoded string for part _i_ (in served order):
`{"label":"Nông nghiệp","values":[20]}`. The submit route `JSON.parse`s + zod-parses each
entry (malformed ⇒ that part is wrong, never a 500).

Grading (new branch in `src/app/api/lessons/[id]/quiz/submit/route.ts`, mirroring MATCHING):

- The gradable unit is a **cell** = (series _i_, x-point _j_) for values, plus (series _i_)
  for the label. PIE/BAR have one x-point.
- Value cell correct ⇔ `|given − expected| ≤ tolerance`. Label cell correct ⇔ exact match
  after `norm()` (trim/lowercase), same as MATCHING.
- Only cells for enabled tasks count. `partialCredit: true` ⇒ `earned = points × correctCells / totalCells`;
  false ⇒ all cells or nothing. Feedback returns the expected `series` (label + values) so the
  player can overlay correct vs given, plus `explanation` as usual.

Label matching is by **content, not position**: if the student assigns labels, grading first
matches each given part to the expected series by label, then checks its values (so a student
who builds the same chart with parts in a different order is not penalised). If the labels
task is off, parts are compared by index against a fixed, teacher-defined labelled skeleton.

## Plan gate

New boolean feature `interactive_chart` in `FEATURE_REGISTRY` (`src/configs/features.ts`),
category **Authoring**, fail-closed default `false`; enabled for **ultra only** (seed +
`scripts/check-feature-sync.ts` keeps registry↔seed green). Enforced with `requireFeature`
at authoring time — quiz PUT (`/api/lessons/[id]/quiz`) and bank-question create/update —
whenever the payload contains a CHART question (editing/removing existing ones is never
blocked, consistent with `module_access_lock` clearing semantics). Players render CHART for
all learners regardless of tier. Editor shows the shared `ModernPremiumFeature` lock on the
CHART type card for non-ultra teachers. i18n: `features.names.interactive_chart` (vi+en).

## UI

### Shared interactive widget — `src/components/quiz/ChartInteractive/`

One component family used by BOTH the teacher editor (authoring the answer key = WYSIWYG
preview) and the player (student answering) via a `mode: "author" | "answer" | "review"`
prop — single source of rendering truth, like `renderDoc`.

- **Hand-rolled SVG** (no chart library): pie/bar/stacked-area geometry is simple, and drag
  handles + touch need full control. Colors/typography from theme tokens only
  (`tokens` / `theme.palette` — Nhà Nhỏ design system), light+dark via `theme.applyStyles`.
- **Drag semantics:** PIE — drag the divider between adjacent slices (rotates the boundary);
  BAR — drag a bar's top edge; AREA — drag the boundary point between two regions at each
  x-column. All snapped to `step`. Pie/area redistribute so the total stays 100 (moving a
  boundary trades value between the two adjacent parts only — predictable, no global
  renormalisation surprises).
- **Precision fallback:** each part row shows a compact numeric `%` input (and the live
  value renders on the chart). Keyboard: handles are focusable, arrow keys ± `step` —
  covers accessibility and the fat-finger mobile case.
- **Labels:** a chip tray (correct + distractors, shuffled) under the chart; drag a chip
  onto a slice/bar/region, or tap chip → tap target on touch. Assigned chips show on the
  chart; drag off / tap again to unassign.
- **Review mode:** after submit, overlays the expected chart (outline) on the student's and
  marks each part ✓/✗ per the feedback payload.

### Teacher editor (`src/app/teach/components/QuizEditor.tsx`)

New type card (entry in `src/components/quiz/questionTypeMeta.tsx`, e.g. `PieChartOutlined`,
`warning` palette — extend `QPalette`). Authoring form: kind selector → series rows
(label + correct value(s), AREA gets an x-labels row editor) → distractor chips →
tolerance / partial-credit / tasks toggles → live `ChartInteractive mode="author"` preview
that IS the answer key. Client-side sum=100 guard mirroring the mock's "Tổng hiện tại" hint.

### Player (`src/app/courses/components/QuizRunner.tsx`)

New branch rendering `ChartInteractive mode="answer"`; serialises state to the JSON-string
answer format on change. Works inside exams (shuffle/pool/timer) with zero changes —
served-question snapshot logic is type-agnostic.

## Out of scope (v1)

- DOCX import of CHART questions (`docx-quiz-parser.ts`) — text can't express charts.
- LINE charts, absolute-value (non-%) datasets beyond BAR's `axis.max`, multi-dataset
  grouped bars, freehand drawing.
- AI generation of chart questions (Phase 14 can target this schema later).

## Suggested build order

1. Schema/enum migration + zod (`questionDataSchema` chart branch) + feature registry/seed + i18n keys.
2. Server grading branch in `quiz/submit` (+ unit-testable pure helper) + authoring gate.
3. `ChartInteractive` widget: PIE first (author/answer/review), then BAR, then AREA.
4. QuizEditor authoring card + type meta + premium lock.
5. QuizRunner integration + review overlay.
6. Question-bank editor parity; lint/build green; verify end-to-end with the client's pie example.
