# Playful-Editorial — Quiz Builder recompose (Teacher Studio, surface 2)

**Date:** 2026-07-08
**Epic:** "Playful Editorial" UI rebuild (D-162)
**Decision Log:** D-164
**Branch:** `feat/playful-editorial-teacher-2`
**Predecessor surface:** course authoring (D-163, shipped + merged to master)

## 1. Context

The Playful-Editorial teacher-studio rollout applies the epic's component language, per-surface, to
`/teach`. Surface 1 — **course authoring** (D-163: dashboard + `CourseEditor` shell + module tree +
`LessonEditor` shell) — shipped and merged to master. The owner chose the **quiz builder** as surface 2:
it is the most-used authoring tool, it is the largest single file in the studio (`QuizEditor.tsx`, 2014
lines), and it opens **inside** the just-restyled `LessonEditor`, so leaving it un-restyled would read as a
visual seam.

The owner locked two decisions (mirroring D-163):

- **Scope = core now, full later.** Restyle the quiz-builder **shell + question-card chrome**; the deep
  per-type field editors (`FillBlankFields`, `MatchingFields`, `ChartQuestionFields`, `MathPreview` +
  `InsertMenu`) get only a coexistence icon/button sweep (in-place, layout preserved) so the file ends
  **MUI-icon-free** like `LessonEditor` did. A **full-scope** pass that recomposes those deep editors'
  layouts editorially is deferred to a later rollout (tracked as a TODO).
- **Degree = recompose shell + in-place deep** (the D-163 pattern): re-lay-out the exam-settings card, the
  question-card chrome, and the footer save-bar into the Playful-Editorial voice, while data, behaviour,
  routes, RBAC, gating, autosave, docx-import, and i18n are preserved unchanged.

## 2. Surfaces in scope

Everything lives in `src/app/teach/components/QuizEditor.tsx` plus the shared quiz primitive:

| Surface                        | Location                                                                                                                              | Role                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Shared question-type primitive | `src/components/quiz/questionTypeMeta.tsx` (`QUESTION_TYPE_META` + `QuestionTypeIcon`)                                                | Per-type palette + icon tile — used by the quiz cards **and** the lesson-stats breakdown      |
| Import + exam-settings shell   | `QuizEditor` container top (`QuizEditor.tsx:1654`–1848): master switch, import toolbar, exam-settings `Paper`, required/passing-score | Quiz-level chrome                                                                             |
| Question card chrome           | `QuestionEditorItem`/`QuestionCard` (`:297`–711), `InsertMenu` (`:164`), `MediaThumb` (`:228`)                                        | Per-question frame: type-icon header, prompt, type-selector, insert menu, media thumb, delete |
| Footer save-bar + dialogs      | `QuizEditor.tsx:1850`–2009: add-question, save-bar, import-confirm / math / image / video dialogs                                     | Save chrome + modals                                                                          |
| Deep interior (sweep only)     | `FillBlankFields` (`:730`), `MatchingFields` (`:806`), `ChartQuestionFields.tsx` (separate file, 509 lines)                           | Per-type editors — **layout untouched**, only stray MUI icon/button swapped                   |

**Explicitly preserved unchanged:** all quiz save/validation/autosave logic (`save`, `isDirty`,
`fillBlankValid`, `chartDraftIssues`, Ctrl+S), docx import + `BankPickerDialog` wiring, `quiz_import_docx` /
`quiz_random_pool` / `quiz_media` / `interactive_chart` feature gates, `MathInputDialog` / `MathPreview`
KaTeX rendering, `ImagePickerDialog` / `VideoEmbed` reuse, all `teach.quiz.*` i18n keys, the option-card
treatment `SINGLE`/`MULTIPLE`/`TRUE_FALSE` already shipped in Foundation C Batch 2, and the exam-settings
feature-gating structure.

## 3. Design principles (inherited — do not re-derive)

1. **Palette unchanged** — Nhà Nhỏ (pine action / linen ground / son celebration / straw premium / leaf
   success / lake info / crimson error). Pull from `theme.palette.*` + brand tokens; never hardcode hex.
2. **Tokens** — radii from `src/styles/brand.config.ts` (`radius.xs 8 / sm 12 / md 18 / lg 24 / xl 34 /
pill`); display face for headings & numeric values, body face for text, \*\*eyebrow = body face uppercase
   - letter-spacing\*\* (mono retired from the eyebrow role; mono stays only for genuine URLs/IDs).
3. **Primitives over bespoke** — reuse the shipped `ModernButton`, `ModernChip`, `ModernDialog`,
   `ModernAlert`, `ModernTextField`, `ModernHelpTooltip`, the `LessonTypeIcon`/`QuestionTypeIcon` pattern,
   and the custom `@/components/icons` set. Extend a primitive (add a prop) rather than fork; **ask the
   owner before extending.**
4. **Coexistence rule (icon/button debt)** — every MUI icon in an in-scope file → custom
   `@/components/icons`; MUI `Button` → `ModernButton`; MUI `Chip` → `ModernChip`. No enforced lint; debt
   burned per-surface. Target: `QuizEditor.tsx` ends **MUI-icon-free** (like `LessonEditor`).
5. **Destructive convention** — delete/destructive controls keep MUI `color="error"` (shipped precedent
   from `CourseEditor`/`LessonEditor`); only the **icon** inside them swaps to `TrashIcon`.
6. **Restrained delight, reduced-motion-gated** — hover lift (1px), arrow-slide on primary actions,
   `QuestionTypeIcon` hover tilt (parallel to `LessonTypeIcon`). All motion respects
   `prefers-reduced-motion` via the existing `useReducedMotion` hook / CSS media query.
7. **Momentum deferred** — no streak/XP/badge shells here (owner: built at the student-experience rollout).

## 4. Surface-by-surface design

### 4.0 New icons required (prerequisite — Batch A)

The custom set (`@/components/icons`, 41 icons) already covers `Add`→`PlusIcon`, `Close`→`XIcon`,
`DeleteOutlined`→`TrashIcon`, `ImageOutlined`→`ImageIcon`, `LockOutlined`→`LockIcon`,
`UploadFileOutlined`→`UploadIcon`. Missing targets — the six **question-type glyphs** (today MUI icons
inside `questionTypeMeta.tsx`) and two field-insert glyphs — must be drawn first (24×24, stroke 2, round
caps, `currentColor`, on `IconBase`, per Foundation B conventions; each with a test in `icons.test.tsx` —
these form **BATCH_F**):

| New icon          | Replaces (MUI)          | Question type / use                                 |
| ----------------- | ----------------------- | --------------------------------------------------- |
| `RadioDotIcon`    | `RadioButtonChecked`    | `SINGLE_CHOICE`                                     |
| `CheckSquareIcon` | `CheckBoxOutlined`      | `MULTIPLE_CHOICE`                                   |
| `TrueFalseIcon`   | `RuleOutlined`          | `TRUE_FALSE` (toggle/rule glyph)                    |
| `BlankIcon`       | `ShortTextOutlined`     | `FILL_BLANK` (underscored blank line)               |
| `MatchIcon`       | `CompareArrowsOutlined` | `MATCHING` (two-column link)                        |
| `PieIcon`         | `PieChartOutlined`      | `CHART` (distinct from existing `ChartBarIcon`)     |
| `CalculatorIcon`  | `CalculateOutlined`     | InsertMenu "insert formula"                         |
| `VideoIcon`       | `VideocamOutlined`      | InsertMenu video, `MediaThumb`, video-attach dialog |

(If a drawn `BlankIcon` reads poorly at 20px, the plan may fall back to reusing `TextIcon` for
`FILL_BLANK` — decided during Batch A, owner eyeball.) `AddCircleOutlined` (the InsertMenu "Chèn" trigger)
reuses `PlusIcon`.

### 4.1 Shared primitive — `questionTypeMeta.tsx` (Batch A)

Restyle in place, keeping the public API (`QUESTION_TYPE_META` map, `QuestionTypeIcon({ type, size })`):

- Swap the six MUI icon render-fns for the new custom icons above. **Keep the palette map**
  (`SINGLE_CHOICE`=primary/pine, `MULTIPLE_CHOICE`=info/lake, `TRUE_FALSE`=secondary/son,
  `FILL_BLANK`=success/leaf, `MATCHING`=error/crimson, `CHART`=warning/straw) — colour identity is already
  established across the app.
- Keep the soft-tinted square tile (`radius.sm`, `mainChannel / 0.12` bg). Add an optional **hover-tilt**
  delight matching `LessonTypeIcon` (reduced-motion-gated) — but only where the tile is interactive; the
  lesson-stats breakdown consumer is static, so guard the tilt behind a prop or a `:hover` that no-ops when
  not hovered. This restyle also cleans the lesson-stats breakdown for free (shared consumer).

### 4.2 Import + exam-settings shell (Batch B)

- **Import toolbar** (`:1678`–1714) — `Import docx` MUI `Button variant="outlined"` → `ModernButton`
  `buttonVariant="outline"` with `UploadIcon` (or `LockIcon` when `!canImportDocx`), preserving the
  `openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)` branch. `From bank` MUI `Button variant="text"` → `ModernButton`
  ghost + `PlusIcon`. `ModernHelpTooltip`s unchanged. The hidden file input + `BankPickerDialog` wiring is
  untouched.
- **Exam-settings card** (`:1735`–1818) — recompose the `Paper variant="outlined" borderRadius:3` into an
  editorial settings card: token `radius.md`, an **eyebrow** title ("Cài đặt bài kiểm tra" — existing
  `teach.quiz.exam.title` copy, restyled to eyebrow) instead of the plain `subtitle2`, keep the
  time-limit / pool-size `ModernTextField`s and the shuffle `Switch`es. The locked-CTA (`canRandomPool`
  false → `Button variant="text"` + `LockOutlined`) → `ModernButton` ghost + `LockIcon`, preserving
  `openUpgrade(FEATURES.QUIZ_RANDOM_POOL)`.
- **Master / required switches + passing score** (`:1660`–1848) — light touch: keep the `Switch` +
  `ModernHelpTooltip` structure; align spacing to the recomposed card rhythm. No behaviour change.

### 4.3 Question-card chrome (Batch C)

The `QuestionEditorItem`/`QuestionCard` (`:340`–711) is already fairly polished (a `Paper` with a coloured
`::before` accent stripe in `meta.palette.main` and a hardcoded `borderRadius:"14px"`). Recompose the
chrome, not the per-type body:

- **Card frame** — move the hardcoded `14px` to token `radius.md`; keep the accent stripe (drive its colour
  from `meta.palette.main`, already token-derived).
- **Header row** (`:361`–383) — `QuestionTypeIcon` (now custom, from Batch A); the question-number caption
  → editorial **eyebrow** (`teach.quiz.questionNumber`); type label keeps `meta.palette.main`; the delete
  `IconButton color="error"` keeps MUI error colour, icon `DeleteOutlined` → `TrashIcon` (destructive
  convention).
- **`InsertMenu`** (`:164`–227) — the `AddCircleOutlined` trigger → `PlusIcon`; menu items:
  `CalculateOutlined` → `CalculatorIcon`, `ImageOutlined` → `ImageIcon`, `VideocamOutlined` → `VideoIcon`,
  `LockOutlined` (locked media) → `LockIcon`. Menu behaviour + `canMedia`/`onLockedMedia` gating unchanged.
- **`MediaThumb`** (`:228`–296) — the `VideocamOutlined` type glyph → `VideoIcon`; the remove `Close` →
  `XIcon` (keep the existing small `IconButton`).
- **Type-selector** (`:446`–457) — the CHART-locked `MenuItem` `LockOutlined` → `LockIcon`.
- **Add-question** (`:1871`) — MUI `Button startIcon={<Add />}` → `ModernButton` ghost + `PlusIcon`.

### 4.4 Footer save-bar + dialogs, and deep-interior sweep (Batch D)

- **Footer save-bar** (`:1881`–1913) — the `Button variant="contained"` Save → `ModernButton` primary,
  keeping the `Tooltip` + disabled logic and the `SaveStatus` / `fixBlanks` / `fixChart` caption states.
- **Dialogs** — import-confirm (`:1916`), video-attach (`:1962`), and the `MathInputDialog` chrome: footer
  `Button`s → `ModernButton` (confirm/primary keeps its colour per precedent — the import-confirm
  `color="warning"` stays as a `ModernButton` warning; cancel → ghost). The video dialog `icon={<VideocamOutlined />}`
  → `VideoIcon`.
- **Deep-interior coexistence sweep (in-place, layout preserved)** — swap any stray MUI icon/button in
  `FillBlankFields`, `MatchingFields`, and `ChartQuestionFields.tsx` (`Add` → `PlusIcon`,
  `DeleteOutlined` → `TrashIcon`, its `Button`s → `ModernButton`, its `Chip` → `ModernChip`). **Do not**
  recompose their layouts — that is the deferred full-scope pass. Goal: `QuizEditor.tsx` (and the swept
  helpers) end **MUI-icon-free**.

## 5. i18n

Nearly all copy already has `teach.quiz.*` keys. New keys only if genuinely new text appears (e.g. an
eyebrow label that reuses no existing string). Any new string lands in **both** `src/i18n/messages/vi.ts`
(canonical) and `en.ts` (mirrored) — no hardcoded literals (project rule). Data values (prompts, option
text) are never translated.

## 6. Motion & accessibility

- New motion (hover lift, arrow-slide, `QuestionTypeIcon` tilt) is gated by `prefers-reduced-motion`
  (reuse `useReducedMotion` / CSS media query).
- Icon-only controls keep their `aria-label` / `Tooltip` (delete, media remove, insert menu).
- Colour is never the sole signal: locked features keep their text + lock icon; question-type identity
  pairs colour with the type label + icon.
- Contrast: all foreground/background pairs use the AA-checked semantic values from the brand config.

## 7. Testing

TDD + batch discipline (Vitest + RTL, mocked where needed), reusing the epic's established gotchas:

- `QuizEditor` pulls `pdfjs-dist` (docx import) + `EntitlementContext` + `useRouter` from
  `nextjs-toploader/app` + `useSnackbar` → mock all four and wrap in `SnackbarProvider` (same pattern as the
  `LessonEditor.test.tsx` / `CourseEditor.test.tsx` files).
- Assert **behaviour + `data-variant`** for real red→green on `ModernButton` swaps (e.g. import/save/add
  buttons expose `data-variant`), the publish/gate/disabled states, and the feature-lock branches
  (`canImportDocx`/`canRandomPool` false → upgrade path). Prefer accessible roles/labels over styling.
- `icons.test.tsx` gains a BATCH_F block asserting the 8 new icons render an `<svg>` on `IconBase`.
- `questionTypeMeta` gets a small test: `QuestionTypeIcon` renders the right custom icon per type + keeps
  the palette tint.
- Keep the full suite green (currently **1159 tests**) and `npx tsc --noEmit` + `npm run lint` green at
  every commit. **Do not run `npm run build`** while the owner's dev server is running (clobbers `.next`);
  typecheck with `npx tsc --noEmit` instead.

## 8. Rollout — batches & checkpoints

Same batch+checkpoint cadence as D-163. Each batch: TDD, commit per task, lint/typecheck/test green, owner
live eyeball before the next.

- **Batch A — Icons + `QuestionTypeIcon` primitive**: draw the 8 new icons (§4.0) + tests, restyle
  `questionTypeMeta.tsx` (§4.1). Lowest risk; unblocks the header. Owner checkpoint.
- **Batch B — Shell recompose** (§4.2): import toolbar + exam-settings card + master/required area.
  Owner checkpoint.
- **Batch C — Question-card chrome** (§4.3): card frame, header, `InsertMenu`, `MediaThumb`, type-selector
  lock, add-question. The biggest chrome diff. Owner checkpoint.
- **Batch D — Footer + dialogs + deep sweep** (§4.4): save-bar, dialogs, and the in-place MUI-icon-free
  sweep of the deep editors. Owner checkpoint.

## 9. Risks & mitigations

- **`QuizEditor.tsx` is 2014 lines, logic-dense.** Recomposing in place risks large diffs. Mitigation:
  restyle helper components in place without extracting to new files unless one clearly wants isolation
  (raise with owner); keep edits surgical per batch; never touch save/validation/autosave logic.
- **Shared `questionTypeMeta` reuse.** It feeds the lesson-stats breakdown too. Keep the public API and the
  palette map stable; only icons + an opt-in tilt change. Verify the lesson-stats consumer still renders.
- **Option cards already partly done (Foundation C Batch 2).** `SINGLE`/`MULTIPLE`/`TRUE_FALSE` option
  cards were already restyled — **do not redo**; only align, don't fork.
- **Deep editors are out of core scope.** The sweep touches only icons/buttons in `FillBlank`/`Matching`/
  `Chart` — no layout changes. A full recompose of those is an explicit deferred TODO.
- **Test file is heavy/slow** (pdfjs + entitlement imports, ~150s transform, per the epic's prior notes).
  Stub heavy children where a test targets chrome, mirroring `LessonEditor.test.tsx`.

## 10. Decision Log

Logged as **D-164** in `docs/learning-platform-redesign.md`. This spec is authoritative for the
quiz-builder recompose; the implementation plan
(`docs/superpowers/plans/2026-07-08-playful-editorial-quiz-builder.md`) sequences it into batches. The
**full-scope deep-editor recompose** (FillBlank/Matching/Chart layouts) is a deferred follow-up, tracked
in the Decision Log and the epic memory.
