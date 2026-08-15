# FILL_BLANK dropdown + per-blank distractors — design

**Date:** 2026-07-25
**Status:** approved design, not yet implemented
**Decision Log:** D-253 (to be appended at close-out)

## 1. Goal

Customers teaching **APTIS** need the reading/grammar gap-fill task: a short passage
where each gap is answered by **picking from a small list** ("Chọn đáp án") rather than
typing, and each gap carries its **own** option list — e.g. gap 1 offers
`slow / thin / loud / sweet`, gap 2 offers `making / makes / make / made`.

This is our existing `FILL_BLANK` question plus two things: a dropdown input and wrong
answers to choose among. It is **not** a new question type — exactly as D-249 upgraded
`MATCHING` with distractors + a dropdown style instead of adding an "APTIS Multiple
Matching" type.

Scope note: the reference screenshots also show a "double-click a word to look up its
meaning" tip. We have no dictionary feature (`grep` over `src/`: no `dblclick`/dictionary
code). That is a separate epic and is **out of scope** here.

## 2. Why FILL_BLANK already fits

The expensive layers need no change:

| Layer                       | Today                                                                                                                                                                                     | Change                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Learner answer wire         | `answers: Record<qid, string[]>` — one string per blank (`validation.ts:665`)                                                                                                             | none                                                                                                       |
| Answer comparison           | `blankMatches` / `fillBlankCorrect` compare **by text** through `answerMatches` (`quiz-grade-core.ts:22-29`)                                                                              | none for correctness. Picking a distractor simply fails to match `accept` ⇒ wrong. Same principle as D-249 |
| Answer reveal after grading | `FillBlankAnswerKey` driven by `correctBlanks` (D-216)                                                                                                                                    | none                                                                                                       |
| Renderer                    | `FillBlankPrompt` splits the prompt on `<n>` markers and drops the input **inline in the sentence** (`FillBlankField.tsx:145-177`); `InlineBlank` already branches text-input vs MathLive | add a third branch (`Select`)                                                                              |
| GROUP child                 | `GroupField` renders fill-blank through the **same** `FillBlankPrompt` (`GroupField.tsx:87-95`)                                                                                           | none — a multi-gap passage inside a GROUP gets the dropdown for free                                       |
| Backup / restore            | goes through the shared `questionDataSchema` (`validation.ts:502`)                                                                                                                        | none                                                                                                       |
| Gradebook / score pipeline  | `submit/route.ts:96-114` sums `grade.earned`; `QuizQuestionItem.tsx:382` prints it via `fmtPoints` — **fractional points already supported** (MATCHING partial credit)                    | none                                                                                                       |
| DB                          | `Question.data` is JSON                                                                                                                                                                   | **no migration**                                                                                           |

`blanksField` (`validation.ts:347`) is shared by the top-level question, GROUP children
and backup-restore, so one schema edit covers all three paths.

## 3. Payload

```ts
data.blanks[i] = {
  accept: string[]         // unchanged. accept[0] = primary answer, rest = accepted variants
  distractors?: string[]   // NEW — WRONG answers for THIS blank only
}
data.blankPartial?: boolean // NEW — per-gap credit (question-level, like matchPartial)
```

Decisions, and why:

- **Per-blank distractors** (not one shared pool per question). The task requires it: the
  screenshots show unrelated option lists per gap.
- **`distractors` holds only the wrong answers.** The server appends `accept[0]` and
  shuffles — mirroring `assembleRights`, which merges `pairs[].right + extraRights`
  (`matching-question.ts:81-95`). A teacher therefore **cannot** forget to put the correct
  answer in the list, and the field name matches the one CHART already uses
  (`validation.ts:300`) rather than inventing new vocabulary.
- **The remaining `accept` variants stay meaningful only for typed blanks.** In a dropdown
  blank they are inert (the learner can only submit a listed string) but still grade
  correctly, so no data migration or authoring cleanup is needed.
- **Absent `distractors` ⇒ typed input, byte-for-byte the old behaviour. Absent
  `blankPartial` ⇒ all-or-nothing, the old scoring.** Every stored question keeps its
  exact current behaviour and score.

## 4. Dropdown is inferred, never configured

There is **no** `blankStyle` enum (unlike MATCHING's `matchStyle`, which had to keep an
existing dot-to-dot renderer working). The rule is:

> a blank with ≥1 distractor renders as a dropdown; a blank with none renders as a typed
> input.

This allows **mixing within one question** (gap 1 typed, gap 2 dropdown), which a style
enum would forbid.

Because inference is invisible, the editor makes the consequence explicit in **two**
layers (a tooltip alone is not enough — new teachers do not hover):

1. **An always-visible state chip on each blank card**, driven by the data:
   `Học sinh tự gõ` ↔ `Học sinh chọn từ danh sách (N lựa chọn)`.
2. **A `ModernHelpTooltip`** beside the distractor label (the existing component, cf.
   `QuizEditor.tsx:1788`): _"Để trống → học sinh tự gõ đáp án. Thêm từ 1 đáp án nhiễu →
   chỗ trống này thành ô chọn (dropdown), học sinh chọn thay vì gõ. Mỗi chỗ trống có danh
   sách riêng."_

## 5. Grading (teacher-selectable)

A question-level switch `blankPartial`, modelled on `matchPartial`
(`QuizEditor.tsx:1776-1793`), with a help tooltip.

- **off (default, including for new questions):** unchanged — `fillBlankCorrect`,
  all-or-nothing.
- **on:** `earned = points * correctBlanks / totalBlanks`.

Two consequences, matching how MATCHING already behaves so no new special case enters the
codebase:

- `correct` stays `true` **only when every blank is right**, even with partial on. So
  `earned > 0 && correct === false` is normal (already true for MATCHING).
- Therefore **required in-video checkpoints keep gating correctly**: `quiz/check` blocks
  playback on `correct`, not on `earned` (`quiz-grade.ts` is shared by both paths).

Default off everywhere means a stored question can never change score, and the editor has
no old-vs-new behaviour split.

## 6. Entitlements

**Free. No new `FEATURE_REGISTRY` key, no padlock** — consistent with D-249 (MATCHING
distractors) and D-248 (JSON import reused `quiz_import_docx`).

## 7. Modules

### New: `src/lib/fill-blank-question.ts`

Pure module (no `server-only`, no React, no Prisma), mirroring `matching-question.ts`.
It exists because three serve paths plus the editor need the same two rules:

- `assembleBlankOptions(blank, shuffleFn?)` → the option list served to the learner:
  `[accept[0], ...distractors]`, **shuffled server-side**. `shuffleFn` injectable for tests
  (same shape as `assembleRights`).
- `duplicateBlankOptions(blank)` → the texts validation must reject: a distractor matching
  the correct answer (it would silently become a second correct answer) or matching an
  earlier distractor. Compared with `answerMatches` — the **same** matcher grading uses, so
  "flagged as duplicate" and "graded as correct" can never disagree.
- `blankIsDropdown(blank)` → `(blank.distractors ?? []).some(non-empty)`. One predicate, so
  the editor chip, the serve strippers and the renderer cannot disagree about which blanks
  are dropdowns.

### Changed

| File                                            | Change                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/validation.ts`                         | `blanksField` gains `distractors: z.array(z.string().trim().min(1)).max(12).optional()`; `questionDataSchema` + `leafChildSchema` gain `blankPartial`. A refine rejects duplicates via `duplicateBlankOptions` for all three FILL_BLANK branches (question / GROUP child / restore), the same way `refineExtraRights` is shared today (`validation.ts:377-388`) |
| `src/lib/quiz-grade-core.ts`                    | add `gradeFillBlank(blanks, given, blankPartial, points)` returning `{ correct, earned, correctCount }`, shaped like `gradeMatchingPairs`. `fillBlankCorrect` stays as its all-or-nothing core; `blankMatches` stays the client colouring path (`blankState`, `FillBlankField.tsx:39-47`)                                                                       |
| `src/lib/quiz-grade.ts`                         | FILL_BLANK branch (`:87-98`) routes through `gradeFillBlank`                                                                                                                                                                                                                                                                                                    |
| `src/lib/group-question.ts`                     | `stripLeaf` FILL_BLANK (`:144-150`) serves `blankOptions`; `gradeLeaf` FILL_BLANK (`:227-237`) routes through `gradeFillBlank`                                                                                                                                                                                                                                  |
| `src/app/api/lessons/[id]/quiz/route.ts`        | stripper (`:208-219`) serves `blankOptions`                                                                                                                                                                                                                                                                                                                     |
| `src/app/api/lessons/[id]/quiz/start/route.ts`  | exam/preview stripper (`:171-185`) serves `blankOptions`                                                                                                                                                                                                                                                                                                        |
| `src/app/courses/components/FillBlankField.tsx` | `InlineBlank` third branch → `Select`; `FillBlankStack` gets the same branch; `FillBlankProps` gains `blankOptions?: string[][]`                                                                                                                                                                                                                                |
| `src/app/teach/components/QuizEditor.tsx`       | `Blank` draft type gains `distractors: string[]`; `Question` gains `blankPartial: boolean` (default `false`); `serializeBlanks` (`:435-444`) emits `distractors` **only when non-empty** (as `serializeMatching` does for `extraRights`); `BlankCard` gains the distractor chip input + state chip + tooltip; `FillBlankFields` gains the partial switch        |
| `src/i18n/messages/{vi,en}.ts`                  | new keys, both locales (project rule)                                                                                                                                                                                                                                                                                                                           |

### Serve payload

Each serve path already returns `{ blankCount, mathBlanks }`. It gains:

```ts
data: {
  blankCount: number,
  mathBlanks: boolean[],      // FALSE for a dropdown blank — see §8.3
  blankOptions: (string[] | null)[]   // null = typed blank
}
```

`blankOptions` is index-aligned with blanks, so the renderer needs no lookup and a
`null`/absent entry degrades to the current typed input.

## 8. Risks and how the design handles them

1. **Leaking the answer through option order.** Without a server-side shuffle the correct
   answer sits at index 0 in the network payload and the DOM. Shuffling happens in
   `assembleBlankOptions` on the server; the client never receives an ordering hint. This
   is the precedent `assembleRights` set.
   Consequence: option order changes between reloads (MATCHING already accepts this).
   Harmless, because grading is by text, not index.
2. **A distractor equal to the correct answer** would become a second correct answer.
   Blocked by `duplicateBlankOptions` in validation, using the grading matcher.
3. **Math vs dropdown collide.** A blank whose answer contains LaTeX currently flips the
   learner to a MathLive keyboard (`mathBlanks`, D-183/186). A dropdown blank needs no
   keyboard, so the strippers must serve `mathBlanks[i] = false` when
   `blankIsDropdown(blank)` — dropdown wins. LaTeX inside an option still renders: wrap
   each `MenuItem` in `MathText`, exactly as `MatchingField.tsx:373-377` does.
4. **A stale selection.** If a teacher edits the distractors after a learner loaded the
   quiz, the stored value may not be in the list. Follow `MatchingField.tsx:360`: fall back
   to `""` (unanswered) so MUI does not warn about an out-of-range `Select` value.
5. **Never fork the renderer.** D-183/D-187 exist because a second question renderer and a
   private GROUP copy silently dropped features. All of the above lands in
   `FillBlankField.tsx` only; `GroupField` keeps delegating to it.
6. **Bulk import is debt, not a blocker.** `docx-quiz-parser.ts:418-425` parses FILL_BLANK
   but has no syntax for distractors, and `json-quiz-import.ts:34` only handles choice
   types. Teachers author these by hand for now; an import syntax is a separate change.

## 9. i18n keys (vi + en)

- `teach.quiz.blankDistractorsLabel`, `teach.quiz.blankDistractorsHint` (the §4 tooltip),
  `teach.quiz.blankDistractorPlaceholder`, `teach.quiz.addBlankDistractor`
- `teach.quiz.blankModeTyped`, `teach.quiz.blankModeDropdown` (the state chip, takes a
  `count`)
- `teach.quiz.blankPartial`, `teach.quiz.blankPartialHint`
- `courses.quiz.blankSelect` — the learner-facing "Chọn đáp án" placeholder (named after the
  existing `courses.quiz.matchSelect`, which plays the same role for MATCHING)

## 10. Testing

All testing is **paused** by owner directive (2026-07-25, see `CLAUDE.md`): no new tests
are written and no suite is run. The gate is `npm run build` + `npm run lint`, both green.

Debt this feature owes when testing resumes, per the role-behaviour standard (D-213):
`fill-blank-question.ts` unit tests (shuffle injected, duplicate detection incl. a
math-bearing distractor); `gradeFillBlank` partial vs all-or-nothing; **both** serve paths
(student exam vs teacher preview) proving `blankOptions` is served and `mathBlanks` is
suppressed identically; a GROUP-child fill-blank dropdown; and the editor's inferred state
chip.

## 11. Out of scope

- Double-click dictionary lookup (§1).
- `.docx` / JSON import syntax for distractors (§8.6).
- Per-blank partial weighting (`blankPartial` splits points evenly).
- Any change to MATCHING, CLASSIFICATION or CHART.
