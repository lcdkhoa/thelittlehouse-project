# FILL_BLANK dropdown + per-blank distractors — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `FILL_BLANK` blank that carries distractors renders as an inline dropdown ("Chọn đáp án") instead of a typed input, each blank owning its own option list, with teacher-selectable per-gap scoring — the APTIS reading/grammar gap-fill task.

**Architecture:** No new question type and no migration. `Question.data.blanks[i]` gains `distractors?: string[]` (wrong answers only) and the question gains `data.blankPartial?: boolean`. A new pure module `src/lib/fill-blank-question.ts` owns the three rules every layer needs (is this blank a dropdown, build+shuffle its option list, detect duplicate distractors) so the editor, the three serve paths and the renderer cannot disagree. Grading is unchanged for correctness — a picked distractor simply fails the existing text match.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, zod, Prisma 7 (untouched here).

**Spec:** `docs/superpowers/specs/2026-07-25-fill-blank-dropdown-design.md`

**Progress (branch `feat/fill-blank-dropdown`, inline execution):** Task 1 `d4664c8` · Task 2 `e9cf5fd` · Task 3 `9cd10d5` · Task 4 `38bd8c5` · Task 5 `cb38f76` · Task 6 `ec887b3` (+ `60ca370` bank-picker type) — **all code complete**, `lint` + `build` green after each. Tasks 7 (manual pass) and 8 (close-out) pending.

Two deliberate deviations from the steps below, both narrowing duplication rather than adding scope:

- Task 5 renders the dropdown through **one** shared `BlankSelect` component instead of repeating the `Select` block in `InlineBlank` and `FillBlankStack` — the D-187 "one renderer per type" rule applied to the new branch.
- Task 6 serializes through a new `serializeFillBlank(q)` helper (mirroring the existing `serializeMatching`) instead of spreading `blankPartial` inline at both call sites, so the top-level question and a GROUP child cannot drift.

**Known limitation, pre-existing and out of scope:** `BankManager`'s edit dialog only sends `data` for CHART questions, so blanks — and therefore distractors — are not editable directly in the question bank. Bank FILL_BLANK questions come from `.docx` import, and copy-on-use into a quiz preserves distractors (`addFromBank` → `mapWireQuestion`).

## Global Constraints

- **Testing is PAUSED by owner directive (2026-07-25, `CLAUDE.md`).** Do **not** write new tests and do **not** run `npm run test`, `npm run test:coverage` or `npx vitest` — not even the narrow suite for a file you touched. This overrides the TDD steps this plan format normally carries. The only gate is `npm run lint` + `npm run build`, both green.
- Never run `npm run format` (it reformats ~873 files, CRLF noise). Prettier only files you changed.
- Every user-facing string goes through i18n in **both** `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts`. Never hardcode copy in a component.
- Never hardcode colors/sizes — read `theme.palette.*` / `theme.typography.*`. No dark-mode selectors (light-only, D-157).
- All answer comparison goes through `answerMatches` (`src/lib/math-answer.ts`) — never hand-roll `trim().toLowerCase()`.
- One renderer per question type (D-183/D-187). All learner-side fill-blank rendering lands in `src/app/courses/components/FillBlankField.tsx`. Do **not** add a fill-blank branch to `GroupField.tsx` or anywhere else.
- Absent `distractors` ⇒ typed input exactly as today. Absent `blankPartial` ⇒ all-or-nothing exactly as today. No stored question may change behaviour or score.
- `distractors` holds **wrong answers only**; the correct answer (`accept[0]`) is merged in server-side. Never ask the teacher to type the correct answer into the option list.
- Author commits as `lcdkhoa <lcdkhoa@hotmail.com>`; **no** `Co-Authored-By:` trailer.
- Run `graphify update .` once at the end (after Task 7).

## File Structure

| File                                              | Responsibility                                                                                                                                                                                                        |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/fill-blank-question.ts` **(new)**        | Pure module: `FillBlank` type, `blankIsDropdown`, `assembleBlankOptions`, `serveBlankOptions`, `duplicateBlankOptions`. No `server-only`, no React, no Prisma — imported by both server routes and client components. |
| `src/lib/validation.ts`                           | zod: `distractors` on `blanksField`, `blankPartial` on the two `data` object schemas, duplicate-distractor refine on all three FILL_BLANK branches.                                                                   |
| `src/lib/quiz-grade-core.ts`                      | `gradeFillBlank` (partial vs all-or-nothing), beside `gradeMatchingPairs`.                                                                                                                                            |
| `src/lib/quiz-grade.ts`                           | Top-level FILL_BLANK branch routes through `gradeFillBlank`.                                                                                                                                                          |
| `src/lib/group-question.ts`                       | GROUP child: `LeafBlank.distractors` + `LeafData.blankPartial`, `stripLeaf` serves options, `gradeLeaf` routes through `gradeFillBlank`.                                                                              |
| `src/app/api/lessons/[id]/quiz/route.ts`          | Non-exam serve stripper: `blankOptions`, `mathBlanks` suppression.                                                                                                                                                    |
| `src/app/api/lessons/[id]/quiz/start/route.ts`    | Exam/preview serve stripper: same.                                                                                                                                                                                    |
| `src/app/courses/components/FillBlankField.tsx`   | The one renderer: `InlineBlank` third branch (`Select`), `FillBlankStack` same branch, `blankOptions` on `FillBlankProps`.                                                                                            |
| `src/app/courses/components/QuizQuestionItem.tsx` | `QuestionData.blankOptions` + `normalizeData` owner-preview fallback (D-213 dual-path).                                                                                                                               |
| `src/app/teach/components/QuizEditor.tsx`         | Authoring: `Blank.distractors`, `Question.blankPartial`, distractor chips + state chip + tooltip, partial switch, serialization.                                                                                      |
| `src/i18n/messages/{vi,en}.ts`                    | New copy, both locales.                                                                                                                                                                                               |
| `docs/changelogs.html`                            | Decision Log D-253.                                                                                                                                                                                                   |

---

### Task 1: The pure `fill-blank-question` module

**Files:**

- Create: `src/lib/fill-blank-question.ts`
- Read for reference: `src/lib/matching-question.ts` (the module this mirrors)

**Interfaces:**

- Consumes: `answerMatches` from `@/lib/math-answer`.
- Produces (every later task depends on these exact names):
  - `interface FillBlank { accept: string[]; distractors?: string[] }`
  - `blankIsDropdown(blank: FillBlank | undefined): boolean`
  - `assembleBlankOptions(blank: FillBlank, shuffleFn?: <T>(a: T[]) => T[]): string[] | null`
  - `serveBlankOptions(blanks: FillBlank[], shuffleFn?: <T>(a: T[]) => T[]): (string[] | null)[]`
  - `duplicateBlankOptions(blank: FillBlank): string[]`

- [ ] **Step 1: Create the module**

Create `src/lib/fill-blank-question.ts` with exactly this content:

```ts
/**
 * FILL_BLANK dropdown payload — the single source of truth for how a blank's
 * option list is built (D-253).
 *
 * A blank may declare `distractors`: WRONG answers offered alongside the correct
 * one, so the learner picks from a list instead of typing — the APTIS reading /
 * grammar gap-fill task. Each blank owns its own list.
 *
 * Because `blankMatches` compares by TEXT, distractors need no change at the
 * grading layer at all: picking one simply fails to match `accept` ⇒ wrong. The
 * same trade-off as MATCHING distractors (D-249), and the same obligation: every
 * option's text must differ from every accepted answer, or a distractor silently
 * becomes a second correct answer. `duplicateBlankOptions` serves validation for
 * exactly that.
 *
 * `distractors` holds only the wrong answers — `assembleBlankOptions` merges
 * `accept[0]` in and shuffles — so a teacher cannot forget to include the correct
 * answer in the list (mirrors `assembleRights` in matching-question.ts).
 *
 * Pure module by design: no "server-only", no React, no Prisma — shared by the
 * serve routes (server) and FillBlankField / QuizEditor (client).
 */

import { answerMatches } from "@/lib/math-answer";

/** One blank's authoring payload as stored at `Question.data.blanks[i]`. */
export interface FillBlank {
  /** Accepted answers. `accept[0]` is the primary one shown in a dropdown. */
  accept: string[];
  /** Wrong answers offered alongside the correct one. Absent/empty ⇒ typed input. */
  distractors?: string[];
}

/** Trim + drop the empty rows a teacher left behind. */
function cleanDistractors(list: string[] | undefined): string[] {
  return (list ?? []).map((d) => d.trim()).filter((d) => d !== "");
}

/** Fisher–Yates (the default for `assembleBlankOptions`). */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Does this blank render as a dropdown? Dropdown-ness is INFERRED from the data —
 * there is deliberately no style enum, so one question can mix typed and picked
 * blanks. One predicate, so the editor chip, the serve strippers and the renderer
 * can never disagree about which blanks are dropdowns.
 */
export function blankIsDropdown(blank: FillBlank | undefined): boolean {
  return cleanDistractors(blank?.distractors).length > 0;
}

/**
 * The option list served to the learner: `accept[0]` + the distractors, shuffled.
 * Returns `null` for a blank with no distractor (⇒ typed input).
 *
 * The shuffle happens HERE, on the server: without it the correct answer would sit
 * at index 0 of the payload and the DOM, readable in DevTools. `shuffleFn` exists
 * only so tests can inject a deterministic order (same contract as
 * `assembleRights`).
 */
export function assembleBlankOptions(
  blank: FillBlank,
  shuffleFn: <T>(a: T[]) => T[] = shuffle,
): string[] | null {
  const distractors = cleanDistractors(blank.distractors);
  if (!distractors.length) return null;
  const primary = (blank.accept[0] ?? "").trim();
  return shuffleFn(primary ? [primary, ...distractors] : distractors);
}

/** `assembleBlankOptions` over a whole question, index-aligned with `blanks`. */
export function serveBlankOptions(
  blanks: FillBlank[],
  shuffleFn: <T>(a: T[]) => T[] = shuffle,
): (string[] | null)[] {
  return blanks.map((b) => assembleBlankOptions(b, shuffleFn));
}

/**
 * The distractor texts validation must reject: one matching an accepted answer (it
 * would become a second correct answer) or matching an earlier distractor.
 * Compared with `answerMatches` — the SAME matcher grading uses — so "flagged as a
 * duplicate" and "graded as correct" can never disagree.
 */
export function duplicateBlankOptions(blank: FillBlank): string[] {
  const distractors = cleanDistractors(blank.distractors);
  const accepted = blank.accept.map((a) => a.trim()).filter((a) => a !== "");
  const bad: string[] = [];
  distractors.forEach((d, i) => {
    const clashesAnswer = accepted.some((a) => answerMatches(a, d));
    const clashesEarlier = distractors.slice(0, i).some((e) => answerMatches(e, d));
    if ((clashesAnswer || clashesEarlier) && !bad.some((b) => answerMatches(b, d))) bad.push(d);
  });
  return bad;
}
```

- [ ] **Step 2: Lint the new file**

Run: `npm run lint`
Expected: no errors. (No test run — see Global Constraints.)

- [ ] **Step 3: Commit**

```bash
git add src/lib/fill-blank-question.ts
git commit -m "feat(quiz): fill-blank distractor payload module (D-253)"
```

---

### Task 2: Validation — `distractors` + `blankPartial` + duplicate refine

**Files:**

- Modify: `src/lib/validation.ts` (`blanksField` at :347, `leafChildSchema` data block ~:448-459 and its FILL_BLANK refine ~:463-475, `questionDataSchema` ~:502-512, `bankQuestionRefine` ~:718-735)

**Interfaces:**

- Consumes: `duplicateBlankOptions` from Task 1.
- Produces: a `data.blanks[i].distractors?: string[]` (max 12) and `data.blankPartial?: boolean` accepted on all three write paths (quiz save, GROUP child, bank/backup restore); a `custom` zod issue at path `["data","blanks",i,"distractors"]` when a distractor duplicates an answer.

- [ ] **Step 1: Extend `blanksField` and add the shared refine helper**

Replace the single line at `src/lib/validation.ts:347`:

```ts
const blanksField = z.array(z.object({ accept: z.array(z.string().trim().min(1)).min(1) }));
```

with:

```ts
// FILL_BLANK: `distractors` are WRONG answers offered beside the correct one, so
// the blank renders as a dropdown instead of a typed input (D-253). Per blank —
// each gap has its own list. Absent/empty ⇒ typed input, as before.
const blanksField = z.array(
  z.object({
    accept: z.array(z.string().trim().min(1)).min(1),
    distractors: z.array(z.string().trim().min(1)).max(12).optional(),
  }),
);
// Per-gap credit for FILL_BLANK (D-253). Absent ⇒ all-or-nothing, i.e. every
// stored question keeps the score it had.
const blankPartialField = z.boolean();
```

- [ ] **Step 2: Add the shared duplicate refine beside `refineExtraRights`**

Insert immediately **after** the `refineExtraRights` function (ends at `src/lib/validation.ts:388`):

```ts
/**
 * Rule shared by all three FILL_BLANK refine branches (question / GROUP child /
 * bank-restore): a distractor may not duplicate an accepted answer or another
 * distractor of the same blank — options are matched by TEXT, so a duplicate would
 * turn a distractor into a correct answer (D-253).
 */
function refineBlankDistractors(
  data: { blanks?: { accept: string[]; distractors?: string[] }[] } | undefined,
  ctx: z.RefinementCtx,
) {
  (data?.blanks ?? []).forEach((blank, i) => {
    const dupes = duplicateBlankOptions(blank);
    if (dupes.length)
      ctx.addIssue({
        code: "custom",
        message: `duplicate answer text (trùng đáp án): ${dupes.join(", ")}`,
        path: ["data", "blanks", i, "distractors"],
      });
  });
}
```

Add the import at the top of the file, beside the other `@/lib/*` imports:

```ts
import { duplicateBlankOptions } from "@/lib/fill-blank-question";
```

- [ ] **Step 3: Accept `blankPartial` in both `data` schemas**

In `leafChildSchema`'s `data` object (`src/lib/validation.ts` ~:449), add the line directly under `blanks: blanksField.optional(),`:

```ts
        blankPartial: blankPartialField.optional(),
```

Do the same in `questionDataSchema` (~:504), directly under its own `blanks: blanksField.optional(),`.

- [ ] **Step 4: Call the refine from all three FILL_BLANK branches**

In `leafChildSchema`'s `superRefine`, the FILL_BLANK branch currently reads:

```ts
    if (child.type === "FILL_BLANK") {
      if (!child.data?.blanks || child.data.blanks.length < 1)
        ctx.addIssue({
          code: "custom",
          message: "at least 1 blank required",
          path: ["data", "blanks"],
        });
      else if (!fillBlankMarkersOk(child.prompt, child.data.blanks.length))
        ctx.addIssue({
          code: "custom",
          message: "prompt must contain markers <1>..<n> matching the blanks, each once",
          path: ["prompt"],
        });
    } else if (child.type === "MATCHING") {
```

Add the call as the branch's last statement (after the `else if`, still inside the `if` block):

```ts
      refineBlankDistractors(child.data, ctx);
    } else if (child.type === "MATCHING") {
```

In `questionSchema`'s `superRefine` FILL_BLANK branch (`~:533-552`), add the same call as the last statement of that branch, after the `else { … }` block that checks the markers.

In `bankQuestionRefine` (`~:729-735`), the FILL_BLANK branch reads:

```ts
  if (q.type === "FILL_BLANK") {
    if (!data?.blanks || data.blanks.length < 1)
      ctx.addIssue({
        code: "custom",
        message: "at least 1 blank required",
        path: ["data", "blanks"],
      });
  } else if (q.type === "MATCHING") {
```

Add the call, and widen the local `data` cast so `blanks` carries the fields the refine reads — change the cast's `blanks?: unknown[];` line to `blanks?: { accept: string[]; distractors?: string[] }[];`, then:

```ts
    refineBlankDistractors(data, ctx);
  } else if (q.type === "MATCHING") {
```

- [ ] **Step 5: Verify types and lint**

Run: `npm run lint && npm run build`
Expected: both green. If `build` complains about a stale route type, delete `.next` and rebuild (see `CLAUDE.md`).

- [ ] **Step 6: Commit**

```bash
git add src/lib/validation.ts
git commit -m "feat(quiz): validate fill-blank distractors + blankPartial (D-253)"
```

---

### Task 3: Grading — teacher-selectable per-gap credit

**Files:**

- Modify: `src/lib/quiz-grade-core.ts` (add after `fillBlankCorrect`, :27-29)
- Modify: `src/lib/quiz-grade.ts` (the `data` cast :75-82 and the FILL_BLANK branch :87-98)
- Modify: `src/lib/group-question.ts` (`LeafBlank`/`LeafData` :56-79, `gradeLeaf` FILL_BLANK :227-237)

**Interfaces:**

- Consumes: `blankMatches`, `fillBlankCorrect` (already in `quiz-grade-core.ts`).
- Produces: `gradeFillBlank(blanks: GradableBlank[], given: string[], blankPartial: boolean | undefined, points: number): FillBlankGrade` where `FillBlankGrade = { correct: boolean; earned: number; correctCount: number }`.

- [ ] **Step 1: Add `gradeFillBlank` to the shared core**

In `src/lib/quiz-grade-core.ts`, insert directly after `fillBlankCorrect` (line 29):

```ts
export interface FillBlankGrade {
  correct: boolean;
  earned: number;
  correctCount: number;
}

/**
 * Grade a FILL_BLANK answer. The teacher picks per-gap credit (`blankPartial`) or
 * all-or-nothing; absent ⇒ all-or-nothing, so a stored question keeps its score
 * (D-253).
 *
 * `correct` stays true only when EVERY blank matches, even with partial credit on —
 * the same contract `gradeMatchingPairs` has, and what required in-video
 * checkpoints gate on (`quiz/check` blocks playback on `correct`, not `earned`).
 */
export function gradeFillBlank(
  blanks: GradableBlank[],
  given: string[],
  blankPartial: boolean | undefined,
  points: number,
): FillBlankGrade {
  const correctCount = blanks.filter((b, i) => blankMatches(b, given[i] ?? "")).length;
  const correct = fillBlankCorrect(blanks, given);
  const earned = blankPartial
    ? blanks.length
      ? (points * correctCount) / blanks.length
      : 0
    : correct
      ? points
      : 0;
  return { correct, earned, correctCount };
}
```

- [ ] **Step 2: Route the top-level branch through it**

In `src/lib/quiz-grade.ts`, change the import on line 4 to:

```ts
import { gradeFillBlank, gradeMatchingPairs } from "@/lib/quiz-grade-core";
```

In the `data` cast (`:75-82`), add under `blanks?: { accept: string[] }[];`:

```ts
    blankPartial?: boolean;
```

Then replace the FILL_BLANK branch body (`:87-98`) with:

```ts
if (q.type === "FILL_BLANK") {
  const blanks = data.blanks ?? [];
  const { correct, earned } = gradeFillBlank(blanks, given, data.blankPartial, q.points);
  return {
    questionId: q.id,
    correct,
    earned,
    points: q.points,
    correctOptionIds: [],
    correctBlanks: blanks.map((b) => b.accept),
    explanation: q.explanation,
  };
}
```

Also update the comment directly above it (`:84-86`) — the line "All-or-nothing for the question's points." is now conditional:

```ts
// Fill-in-the-blank: every blank must match one of its accepted answers
// (plain text: case-insensitive + trimmed; math: LaTeX-normalized, D-183).
// All-or-nothing unless the teacher turned on per-gap credit (D-253).
```

- [ ] **Step 3: Same for a GROUP child**

In `src/lib/group-question.ts`:

Change the `fillBlankCorrect` import to `gradeFillBlank` (keep `assembleRights`/`gradeMatchingPairs` imports as they are). If `fillBlankCorrect` has no other use in the file after Step 4 below, drop it from the import list — lint will flag it otherwise.

Extend `LeafBlank` (:56-58):

```ts
export interface LeafBlank {
  accept: string[];
  /** Wrong answers offered beside the correct one ⇒ dropdown blank (D-253). */
  distractors?: string[];
}
```

Add to `LeafData` (:71-79), under `blanks?: LeafBlank[];`:

```ts
  /** Per-gap credit for a FILL_BLANK child. Absent ⇒ all-or-nothing (D-253). */
  blankPartial?: boolean;
```

Replace the `gradeLeaf` FILL_BLANK branch (:227-237) with:

```ts
if (child.type === "FILL_BLANK") {
  const blanks = d.blanks ?? [];
  // Same grader as a top-level FILL_BLANK (shared, math-aware — D-186/187/253).
  const { correct, earned } = gradeFillBlank(blanks, given, d.blankPartial, child.points);
  return {
    ...base,
    correct,
    earned,
    correctBlanks: blanks.map((b) => b.accept),
  };
}
```

- [ ] **Step 4: Verify types and lint**

Run: `npm run lint && npm run build`
Expected: both green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/quiz-grade-core.ts src/lib/quiz-grade.ts src/lib/group-question.ts
git commit -m "feat(quiz): teacher-selectable per-gap credit for fill-blank (D-253)"
```

---

### Task 4: Serve the option list (all three paths)

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/route.ts` (stripper :208-219)
- Modify: `src/app/api/lessons/[id]/quiz/start/route.ts` (stripper :171-185)
- Modify: `src/lib/group-question.ts` (`PublicLeafPayload` ~:118-127, `stripLeaf` FILL_BLANK :144-150)

**Interfaces:**

- Consumes: `serveBlankOptions`, `blankIsDropdown` (Task 1).
- Produces: every fill-blank serve payload now carries `blankOptions: (string[] | null)[]` index-aligned with the blanks (`null` = typed blank), and `mathBlanks[i] === false` whenever blank `i` is a dropdown.

**Why all three:** a student in an exam (`start`), a student outside an exam (`quiz` GET) and a GROUP child (`stripLeaf`) are three different code paths to the same question. D-213 exists because one of them was left behind.

- [ ] **Step 1: The non-exam stripper**

In `src/app/api/lessons/[id]/quiz/route.ts`, add the import beside the other `@/lib/*` imports:

```ts
import { blankIsDropdown, serveBlankOptions } from "@/lib/fill-blank-question";
```

In the `d` cast (`:199-207`), change the `blanks` line to:

```ts
          blanks?: { accept: string[]; distractors?: string[] }[];
          blankPartial?: boolean;
```

Replace the FILL_BLANK branch (`:208-219`) with:

```ts
if (q.type === "FILL_BLANK") {
  const blanks = d.blanks ?? [];
  return {
    ...base,
    data: {
      blankCount: blanks.length,
      // Which blanks expect a formula → the learner gets a math input
      // there (D-183). Reveals the answer's *shape*, never its content.
      // A dropdown blank needs no keyboard at all, so dropdown wins (D-253).
      mathBlanks: blanks.map((b) => !blankIsDropdown(b) && b.accept.some(containsMath)),
      // The option list per blank, shuffled server-side so the correct
      // answer is not identifiable by position (D-253). null = typed blank.
      blankOptions: serveBlankOptions(blanks),
    },
  };
}
```

- [ ] **Step 2: The exam / preview stripper**

In `src/app/api/lessons/[id]/quiz/start/route.ts`, add the same import, then replace the FILL_BLANK branch (`:171-185`) with:

```ts
if (q.type === "FILL_BLANK") {
  const d = (q.data ?? {}) as { blanks?: { accept: string[]; distractors?: string[] }[] };
  const blanks = d.blanks ?? [];
  return {
    ...base,
    options: [],
    // Mirror the non-exam GET stripper: a blank whose answer key carries
    // math must be flagged so the learner gets a math input, not a plain
    // text field (D-183/186) — unless it is a dropdown blank, which needs
    // no keyboard (D-253). Reveals the answer's *shape*, never content.
    data: {
      blankCount: blanks.length,
      mathBlanks: blanks.map((b) => !blankIsDropdown(b) && b.accept.some(containsMath)),
      blankOptions: serveBlankOptions(blanks),
    },
  };
}
```

- [ ] **Step 3: The GROUP child stripper**

In `src/lib/group-question.ts`, add `blankOptions` to `PublicLeafPayload`, under the existing `mathBlanks?: boolean[];`:

```ts
  /** Per blank: its dropdown options, already shuffled server-side. `null` = the
   *  learner types this blank (D-253). */
  blankOptions?: (string[] | null)[];
```

Replace the `stripLeaf` FILL_BLANK branch (:144-150) with:

```ts
if (child.type === "FILL_BLANK") {
  const blanks = d.blanks ?? [];
  return {
    blankCount: blanks.length,
    // A dropdown blank needs no math keyboard, so dropdown wins (D-253).
    mathBlanks: blanks.map((b) => !blankIsDropdown(b) && b.accept.some(containsMath)),
    blankOptions: serveBlankOptions(blanks),
  };
}
```

Add to the module's imports:

```ts
import { blankIsDropdown, serveBlankOptions } from "@/lib/fill-blank-question";
```

- [ ] **Step 4: Verify types and lint**

Run: `npm run lint && npm run build`
Expected: both green.

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/lessons/[id]/quiz/route.ts" "src/app/api/lessons/[id]/quiz/start/route.ts" src/lib/group-question.ts
git commit -m "feat(quiz): serve shuffled fill-blank options on all three paths (D-253)"
```

---

### Task 5: Render the inline dropdown

**Files:**

- Modify: `src/app/courses/components/FillBlankField.tsx` (`FillBlankProps` :50-60, `InlineBlank` :65-139, `FillBlankPrompt` :145-177, `FillBlankStack` :215-266)
- Modify: `src/app/courses/components/QuizQuestionItem.tsx` (`QuestionData` :69-89, `normalizeData` :152-179, `fillBlankProps` ~:355)
- Modify: `src/i18n/messages/vi.ts` + `src/i18n/messages/en.ts` (`courses.quiz` group — beside `fillPlaceholder`, vi :1117 / en :1127)

**Interfaces:**

- Consumes: `blankOptions` from the serve payloads (Task 4); `blankIsDropdown`/`assembleBlankOptions` (Task 1) for the owner-preview fallback.
- Produces: `FillBlankProps` gains `blankOptions?: (string[] | null)[]`; `normalizeData` returns a `blankOptions` field alongside `blankCount`/`mathBlanks`.

- [ ] **Step 1: Add the i18n key in both locales**

In `src/i18n/messages/vi.ts`, inside the `courses.quiz` group next to `fillPlaceholder` (:1117):

```ts
      blankSelect: "Chọn đáp án",
```

In `src/i18n/messages/en.ts`, next to its `fillPlaceholder` (:1127):

```ts
      blankSelect: "Select an answer",
```

- [ ] **Step 2: Extend `FillBlankProps`**

In `src/app/courses/components/FillBlankField.tsx`, add to the `FillBlankProps` interface (after `mathBlanks`):

```ts
  /**
   * Per blank: the options to pick from, already shuffled server-side. `null` /
   * absent ⇒ the learner types this blank (D-253). Index-aligned with `values`.
   */
  blankOptions?: (string[] | null)[];
```

- [ ] **Step 3: Add the dropdown branch to `InlineBlank`**

Extend the imports at the top of the file:

```ts
import { Box, MenuItem, Select, Stack, Typography } from "@mui/material";
```

Give `InlineBlank` an `options` prop (`options: string[] | null`) alongside `math`, and insert the dropdown branch **before** the existing `math ? … : …` expression, so it wins over a math input:

```tsx
      {options ? (
        <Select
          size="small"
          displayEmpty
          disabled={disabled}
          // A value the teacher has since removed would make MUI warn about an
          // out-of-range Select value — fall back to "unanswered" (same guard as
          // MatchingField's dropdown style).
          value={options.includes(value) ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          inputProps={{ "aria-label": t("courses.quiz.blankLabel", { number: n }) }}
          renderValue={(v) =>
            v ? (
              <MathText text={v as string} />
            ) : (
              <Box component="span" sx={{ color: "text.secondary" }}>
                {t("courses.quiz.blankSelect")}
              </Box>
            )
          }
          sx={{
            mx: 0.25,
            minWidth: 132,
            font: "inherit",
            fontWeight: 400,
            bgcolor: "background.paper",
            "& .MuiSelect-select": { py: 0.25, pl: 1 },
            "& .MuiOutlinedInput-notchedOutline": {
              borderColor:
                state === "correct" ? "success.main" : state === "wrong" ? "error.main" : "divider",
            },
            ...(state
              ? {
                  "& .MuiSelect-select": {
                    py: 0.25,
                    pl: 1,
                    color: state === "correct" ? "success.main" : "error.main",
                    fontWeight: 600,
                  },
                }
              : {}),
          }}
        >
          {options.map((opt, oi) => (
            <MenuItem key={oi} value={opt}>
              <MathText text={opt} />
            </MenuItem>
          ))}
        </Select>
      ) : math ? (
```

Keep the `(n)` marker span above it untouched — the numbered marker stays for both styles.

The wrappers that render `FillBlankPrompt` are `Typography component="div"` with `lineHeight: 2` (`QuizQuestionItem.tsx:386-393`, `GroupField.tsx:113-121`), so a `Select` nests validly and the line height already has room. Do not change those wrappers.

- [ ] **Step 4: Pass the options through both layouts**

In `FillBlankPrompt`, destructure `blankOptions` and pass it down:

```tsx
            math={!!mathBlanks?.[bi]}
            options={blankOptions?.[bi] ?? null}
```

In `FillBlankStack`, destructure `blankOptions` too and give the stacked layout the same three-way branch — dropdown first, then math, then `ModernTextField`. Reuse `InlineBlank`'s markup by rendering the same `Select` block with `minWidth: 180` and the row's `label` as the aria-label:

```tsx
            {blankOptions?.[bi] ? (
              <Select
                size="small"
                displayEmpty
                disabled={disabled}
                value={blankOptions[bi]!.includes(value) ? value : ""}
                onChange={(e) => onSet(bi, e.target.value)}
                inputProps={{ "aria-label": label }}
                renderValue={(v) =>
                  v ? (
                    <MathText text={v as string} />
                  ) : (
                    <Box component="span" sx={{ color: "text.secondary" }}>
                      {t("courses.quiz.blankSelect")}
                    </Box>
                  )
                }
                sx={{ minWidth: 180 }}
              >
                {blankOptions[bi]!.map((opt, oi) => (
                  <MenuItem key={oi} value={opt}>
                    <MathText text={opt} />
                  </MenuItem>
                ))}
              </Select>
            ) : mathBlanks?.[bi] ? (
```

- [ ] **Step 5: Wire the player, including the owner-preview path**

In `src/app/courses/components/QuizQuestionItem.tsx`, add to `QuestionData` (after `mathBlanks`):

```ts
  /** Per blank: shuffled dropdown options; `null` = typed blank (D-253). */
  blankOptions?: (string[] | null)[];
```

and extend the `blanks` field on the same interface (:77) so the owner-preview shape carries distractors:

```ts
  blanks?: { accept: string[]; distractors?: string[] }[];
```

In `normalizeData`, after the `mathBlanks` line, add:

```ts
// Learner shape carries the list; owner preview receives the raw authoring
// `blanks` and must derive it here — otherwise a teacher previewing their own
// question sees typed inputs where a student sees dropdowns (the two-code-paths
// trap of D-213). A dropdown blank needs no math keyboard, so dropdown wins.
const blankOptions = data?.blankOptions ?? data?.blanks?.map((b) => assembleBlankOptions(b)) ?? [];
```

Change the `mathBlanks` line directly above it to suppress math on preview dropdowns too:

```ts
const mathBlanks =
  data?.mathBlanks ??
  data?.blanks?.map((b) => !blankIsDropdown(b) && b.accept.some(containsMath)) ??
  [];
```

Add `blankOptions` to the returned object (`:178`), add the import:

```ts
import { assembleBlankOptions, blankIsDropdown } from "@/lib/fill-blank-question";
```

and add it to the destructuring at `:350` plus the `fillBlankProps` object at `:355`:

```ts
  const fillBlankProps = {
    values: …,
    mathBlanks,
    blankOptions,
```

`GroupField.tsx` needs one line: add `blankOptions: child.payload.blankOptions,` to its `fillBlankProps` object (`:88-95`). Do **not** add any rendering logic there.

- [ ] **Step 6: Verify types and lint**

Run: `npm run lint && npm run build`
Expected: both green.

- [ ] **Step 7: Commit**

```bash
git add src/app/courses/components/FillBlankField.tsx src/app/courses/components/QuizQuestionItem.tsx src/app/courses/components/GroupField.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(quiz): inline dropdown for fill-blank blanks with distractors (D-253)"
```

---

### Task 6: Authoring — distractor chips, state chip, partial switch

**Files:**

- Modify: `src/app/teach/components/QuizEditor.tsx` (`Blank` type :89, `Question` :164, `baseQuestionFields` :223, wire→draft :318, `serializeBlanks` :435-444, `serializeChild` :381, `BlankCard` :1321-1476, `FillBlankFields` :1238-1314, save-validation ~:3102-3123, `.docx` import mapping ~:2935, top-level serialize :3236)
- Modify: `src/i18n/messages/vi.ts` + `src/i18n/messages/en.ts` (`teach.quiz` group — vi ~:2066-2100, en ~:2079-2112)

**Interfaces:**

- Consumes: `blankIsDropdown`, `duplicateBlankOptions` (Task 1).
- Produces: the editor draft type `Blank = { accept: string; distractors: string[] }` and `Question.blankPartial: boolean`; `serializeBlanks` emits `distractors` only when non-empty, and the question's `data` carries `blankPartial` only when `true`.

- [ ] **Step 1: Add the i18n keys in both locales**

In `src/i18n/messages/vi.ts`, inside `teach.quiz`, after `blankMathHint` (:2077-2078):

```ts
      blankDistractorsLabel: "Đáp án nhiễu (biến ô trống thành danh sách chọn)",
      blankDistractorsHint:
        "Để trống → học sinh tự gõ đáp án. Thêm từ 1 đáp án nhiễu → chỗ trống này thành ô chọn (dropdown), học sinh chọn thay vì gõ. Mỗi chỗ trống có danh sách riêng. Đáp án đúng tự động có trong danh sách, không cần nhập lại; thứ tự được xáo trộn khi làm bài.",
      blankDistractorPlaceholder: "Đáp án nhiễu…",
      addBlankDistractor: "Thêm đáp án nhiễu",
      blankModeTyped: "Học sinh tự gõ",
      blankModeDropdown: "Học sinh chọn từ danh sách ({count} lựa chọn)",
      blankPartial: "Tính điểm cho từng chỗ trống đúng",
      blankPartialHint:
        "Bật: Mỗi chỗ trống đúng được điểm lẻ của chỗ đó. Tắt: Phải đúng tất cả chỗ trống mới có điểm.",
      blankDistractorDuplicate:
        "Đáp án nhiễu không được trùng nội dung với đáp án đúng, biến thể, hoặc với nhau.",
```

In `src/i18n/messages/en.ts`, after its `blankMathHint` (:2090-2091):

```ts
      blankDistractorsLabel: "Distractors (turns this blank into a dropdown)",
      blankDistractorsHint:
        "Leave empty and the learner types the answer. Add one or more distractors and this blank becomes a dropdown the learner picks from. Each blank has its own list. The correct answer is added automatically — don't retype it — and the order is shuffled for learners.",
      blankDistractorPlaceholder: "Distractor…",
      addBlankDistractor: "Add distractor",
      blankModeTyped: "Learner types the answer",
      blankModeDropdown: "Learner picks from a list ({count} options)",
      blankPartial: "Score each correct blank",
      blankPartialHint:
        "On: each correct blank earns partial credit. Off: all blanks must be correct to earn the question's points.",
      blankDistractorDuplicate:
        "A distractor must differ from the correct answer, its variants, and the other distractors.",
```

- [ ] **Step 2: Extend the draft types**

`src/app/teach/components/QuizEditor.tsx:89` becomes:

```ts
type Blank = { accept: string; distractors: string[] };
```

Add to the `Question` interface, under `blanks: Blank[];` (:164):

```ts
// Per-gap credit for FILL_BLANK (D-253). Default off, so a stored question keeps
// the score it had and there is no old-vs-new split in the editor.
blankPartial: boolean;
```

`baseQuestionFields` (:223) becomes:

```ts
  blanks: [{ accept: "", distractors: [] }] as Blank[],
```

and add beside `matchPartial: true,` (:228):

```ts
  blankPartial: false,
```

- [ ] **Step 3: Map wire → draft**

At `:318`, the load mapping currently reads:

```ts
    blanks: q.data?.blanks?.length
      ? q.data.blanks.map((b) => ({ accept: b.accept.join("|") }))
      : base.blanks,
```

Change it to carry the distractors and add `blankPartial` beside `matchPartial: q.data?.matchPartial ?? true,` (:330):

```ts
    blanks: q.data?.blanks?.length
      ? q.data.blanks.map((b) => ({
          accept: b.accept.join("|"),
          distractors: b.distractors ?? [],
        }))
      : base.blanks,
```

```ts
    blankPartial: q.data?.blankPartial ?? false,
```

Extend the `data` type of that loader (`:280-291`) so both fields type-check:

```ts
    blanks?: { accept: string[]; distractors?: string[] }[];
```

```ts
    blankPartial?: boolean;
```

The `.docx`/JSON import mapping at `~:2935` builds a draft the same way; change it to:

```ts
            blanks: q.data?.blanks?.length
              ? q.data.blanks.map((b) => ({ accept: b.accept.join("|"), distractors: [] }))
              : [{ accept: "", distractors: [] }],
```

and add `blankPartial: false,` beside its `matchPartial: true,`. Extend the comment already there: the importers carry no distractors either (`.docx`/JSON have no syntax for them — spec §8.6).

- [ ] **Step 4: Serialize**

Replace `serializeBlanks` (:435-444) with:

```ts
function serializeBlanks(blanks: Blank[]) {
  return blanks
    .map((b) => {
      const distractors = b.distractors.map((d) => d.trim()).filter(Boolean);
      return {
        accept: b.accept
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean),
        // Omitted entirely when empty, so a typed blank stores exactly what it
        // stored before this feature existed (D-253).
        ...(distractors.length ? { distractors } : {}),
      };
    })
    .filter((b) => b.accept.length > 0);
}
```

Both call sites pass the whole `data` object. At `:381` (GROUP child) change:

```ts
        ? { blanks: serializeBlanks(c.blanks) }
```

to:

```ts
        ? { blanks: serializeBlanks(c.blanks), ...(c.blankPartial ? { blankPartial: true } : {}) }
```

and make the identical change at the top-level serializer (`:3236`), using `q` instead of `c`. Emitting the flag only when `true` keeps untouched questions byte-identical.

- [ ] **Step 5: The distractor editor + state chip on `BlankCard`**

`BlankCard` gains two props — `distractors: string[]` and `onDistractorsChange: (next: string[]) => void` — and local state `const [newDistractor, setNewDistractor] = useState("")`.

In the card header (`:1367-1377`), between the `blankLabel` Typography and the delete `IconButton`, add the always-visible state chip. The teacher must see the consequence of the inference without hovering anything:

```tsx
<ModernChip
  size="small"
  tone={distractors.length ? "info" : "neutral"}
  label={
    distractors.length
      ? t("teach.quiz.blankModeDropdown", { count: distractors.length + 1 })
      : t("teach.quiz.blankModeTyped")
  }
/>
```

(`count` is `distractors.length + 1` because the correct answer joins the list server-side. `"info"` and `"neutral"` are both valid `ChipTone` values — `src/components/ModernChip/index.tsx:8-16`.)

After the existing variants `<Box>` (ends `:1473`), add the distractor block — same chip-list shape as the variants block above it, and the tooltip beside the label:

```tsx
<Box>
  <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 0.5 }}>
    <Typography variant="caption" sx={{ color: "text.secondary" }}>
      {t("teach.quiz.blankDistractorsLabel")}
    </Typography>
    <ModernHelpTooltip
      title={t("teach.quiz.blankDistractorsHint")}
      variant="info"
      bare
      ariaLabel={t("teach.quiz.blankDistractorsLabel")}
    />
  </Stack>
  <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, alignItems: "center" }}>
    {distractors.map((d, di) => (
      <ModernChip
        key={di}
        size="small"
        label={hasMath(d) ? <MathText text={d} /> : d}
        onDelete={() => onDistractorsChange(distractors.filter((_, j) => j !== di))}
      />
    ))}
    <ModernTextField
      inputRef={distractorRef}
      size="small"
      value={newDistractor}
      onChange={(e) => setNewDistractor(e.target.value)}
      placeholder={t("teach.quiz.blankDistractorPlaceholder")}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addDistractor();
        }
      }}
      sx={{ width: 200 }}
      slotProps={{
        input: {
          endAdornment: (
            <FormulaAdornment
              t={t}
              onFormula={() =>
                onOpenMathEditor(newDistractor, setNewDistractor, distractorRef.current)
              }
            />
          ),
        },
      }}
    />
    <ModernButton
      buttonVariant="ghost"
      size="small"
      startIcon={<PlusIcon size={16} />}
      onClick={addDistractor}
    >
      {t("teach.quiz.addBlankDistractor")}
    </ModernButton>
  </Stack>
  {distractorError ? (
    <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: "error.main" }}>
      {distractorError}
    </Typography>
  ) : null}
</Box>
```

with, beside the existing `variantRef`:

```tsx
const distractorRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
const addDistractor = () => {
  const d = newDistractor.trim();
  if (!d) return;
  onDistractorsChange([...distractors, d]);
  setNewDistractor("");
};
// Live feedback for the rule validation enforces server-side: an option matched
// by TEXT that equals the answer would silently become a second correct answer.
const distractorError = duplicateBlankOptions({
  accept: accept
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean),
  distractors,
}).length
  ? t("teach.quiz.blankDistractorDuplicate")
  : "";
```

Import `duplicateBlankOptions` from `@/lib/fill-blank-question` at the top of `QuizEditor.tsx`.

- [ ] **Step 6: Wire `FillBlankFields`**

In `FillBlankFields`, the `setAccept` helper currently drops sibling fields — it must preserve them:

```ts
const setAccept = (bi: number, accept: string) =>
  updateQuestion(qi, {
    blanks: q.blanks.map((x, j) => (j === bi ? { ...x, accept } : x)),
  });
const setDistractors = (bi: number, distractors: string[]) =>
  updateQuestion(qi, {
    blanks: q.blanks.map((x, j) => (j === bi ? { ...x, distractors } : x)),
  });
```

Pass them to each `BlankCard`:

```tsx
            distractors={b.distractors}
            onDistractorsChange={(next) => setDistractors(bi, next)}
```

The "add blank" button (`:1306`) becomes:

```tsx
            onClick={() => updateQuestion(qi, { blanks: [...q.blanks, { accept: "", distractors: [] }] })}
```

Add the partial-credit switch as the last child of `FillBlankFields`' outer `<Box>`, after the blanks `<Stack>` — the same shape the `matchPartial` switch uses (`QuizEditor.tsx:1762-1794`):

```tsx
<Box
  sx={{
    display: "flex",
    alignItems: "center",
    gap: 0.5,
    px: 1.5,
    py: 0.5,
    mt: 1.5,
    borderRadius: `${tokens.radius.sm}px`,
    bgcolor: "primary.50",
    width: "fit-content",
  }}
>
  <FormControlLabel
    sx={{ mr: 0.5 }}
    control={
      <Switch
        size="small"
        checked={q.blankPartial}
        onChange={(e) => updateQuestion(qi, { blankPartial: e.target.checked })}
      />
    }
    label={
      <Typography variant="body2" sx={{ fontWeight: 600, color: "primary.dark" }}>
        {t("teach.quiz.blankPartial")}
      </Typography>
    }
  />
  <ModernHelpTooltip
    title={t("teach.quiz.blankPartialHint")}
    variant="info"
    bare
    ariaLabel={t("teach.quiz.blankPartial")}
  />
</Box>
```

`FormControlLabel`, `Switch`, `tokens` and `ModernHelpTooltip` are already imported in this file (the MATCHING editor uses all four).

- [ ] **Step 7: Save-time validation**

In the FILL_BLANK save-validation block (`~:3119-3123`), the existing loop flags an empty answer per blank. Add the duplicate check right after it, inside the same `forEach`:

```ts
if (
  duplicateBlankOptions({
    accept: b.accept
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean),
    distractors: b.distractors,
  }).length
) {
  valErrors[`q_${qi}_blank_${bi}`] = t("teach.quiz.blankDistractorDuplicate");
}
```

- [ ] **Step 8: Verify types and lint**

Run: `npm run lint && npm run build`
Expected: both green.

- [ ] **Step 9: Commit**

```bash
git add src/app/teach/components/QuizEditor.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(quiz): author per-blank distractors + per-gap credit (D-253)"
```

---

### Task 7: Manual verification pass

**Files:** none modified (a bug found here is fixed in the task that owns the file).

**Interfaces:** none.

No automated tests run (Global Constraints). This task is the substitute: exercise every role and mode by hand, because the role/mode branches are exactly where quiz bugs have hidden before (D-213).

- [ ] **Step 1: Start the dev server**

Run: `npm run dev`

- [ ] **Step 2: Author a mixed question**

As a teacher, create a `FILL_BLANK` question whose prompt is
`Mom bought strawberries today. They taste really <1>. We <2> a cake using them. After that, I <3> the dishes.`
Blank 1: answer `sweet`, distractors `slow`, `thin`, `loud`. Blank 2: answer `made`, distractors `making`, `makes`, `make`. Blank 3: answer `washed`, **no** distractors.

Confirm: blanks 1-2 show the "picks from a list (4 options)" chip, blank 3 shows "types the answer"; the tooltip on the distractor label reads as written; adding `sweet` as a distractor of blank 1 shows the duplicate error and Save is blocked.

- [ ] **Step 3: Learner view (non-exam path)**

Enrol as a student and open the lesson. Confirm: blanks 1-2 are inline dropdowns reading "Chọn đáp án" **inside** the sentence, blank 3 is an underline text input; each dropdown lists only its own 4 options; the option order differs between two reloads.

- [ ] **Step 4: Grading, both modes**

Submit with blank 1 right, blank 2 wrong, blank 3 right. With `blankPartial` **off** (default): the question earns 0 and shows the answer key for the wrong blank. Turn `blankPartial` **on**, retake: the question earns ⅔ of its points, and the eyebrow shows the fractional score.

- [ ] **Step 5: Teacher preview and exam path**

Preview the same quiz as the teacher (full-simulation preview) — the dropdowns must appear exactly as the student sees them, **not** typed inputs (this is the D-213 trap; if they differ, `normalizeData` in Task 5 Step 5 is wrong). Then open it as an exam-mode quiz (a lesson with a time limit / question pool) and confirm the same.

- [ ] **Step 6: GROUP child and video checkpoint**

Put a fill-blank child with distractors inside a `GROUP` question — the dropdown must render there with no `GroupField` change. Then timestamp a required fill-blank checkpoint on a VIDEO lesson: a partially-correct answer must still **block** playback (`correct` is all-or-nothing even with partial credit on).

- [ ] **Step 7: Backward compatibility**

Open a fill-blank question authored **before** this change: it must render as typed inputs and score exactly as before. Round-trip a course backup containing both kinds and confirm restore keeps the distractors.

- [ ] **Step 8: Refresh the graph and final gate**

```bash
npx graphify update .
npm run lint && npm run build
```

Expected: both green.

- [ ] **Step 9: Commit anything the pass fixed**

```bash
git add -A
git commit -m "fix(quiz): issues found in the fill-blank dropdown verification pass (D-253)"
```

(Skip if the pass found nothing.)

---

### Task 8: Close-out — Decision Log + memory

**Files:**

- Modify: `docs/changelogs.html` (append to the `DECISIONS[]` array)
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\MEMORY.md` + a new memory file

**Interfaces:** none.

- [ ] **Step 1: Append D-253 to the Decision Log**

Do **not** read the whole file (~100k tokens — `grep` for `"D-252"` to see the neighbouring entry if needed). `Edit` the `];` tail of the `DECISIONS[]` array and append **one line**, one object, in the file's existing Vietnamese style — `decision`/`notes` take inline Markdown:

```js
  ,{ "id":"D-253", "date":"2026-07-25", "decision":"**Dạng điền khuyết chọn-trong-danh-sách (APTIS gap fill): nâng cấp `FILL_BLANK`, không thêm question type.** Mỗi blank thêm `distractors` — **chỉ chứa đáp án SAI**; `accept[0]` được server ghép vào và **trộn** trong `assembleBlankOptions` (module thuần mới `src/lib/fill-blank-question.ts`, gương của `matching-question.ts`), nên giáo viên không thể quên bỏ đáp án đúng vào danh sách và thứ tự không bao giờ tiết lộ đáp án. **Không có enum `blankStyle`**: dropdown được **suy ra** từ dữ liệu (`blankIsDropdown`) nên một câu trộn được ô gõ tay và ô chọn — khác D-249, vốn phải giữ `matchStyle` vì MATCHING đã có renderer nối-cột cũ. Lớp chấm **không đổi** cho tính đúng/sai: options so theo TEXT qua `answerMatches`, chọn nhiễu ⇒ không khớp `accept` ⇒ sai. Thêm `data.blankPartial` (mặc định **tắt**, kể cả câu mới) cho giáo viên chọn chấm từng chỗ trống — `gradeFillBlank` trong `quiz-grade-core.ts`. **Miễn phí, không key `FEATURE_REGISTRY` mới, không migration** (`Question.data` là JSON).", "notes":"`correct` **vẫn chỉ true khi đúng hết** dù bật partial — đúng hợp đồng của `gradeMatchingPairs`, nhờ đó **checkpoint bắt buộc trong video vẫn chặn đúng** (`quiz/check` gate theo `correct`, không theo `earned`). Đường điểm đã chịu được số thập phân sẵn (partial của MATCHING) nên **sổ điểm không phải sửa**. Ba nơi serve phải sửa cùng lúc — `quiz/route.ts`, `quiz/start/route.ts`, `stripLeaf` — **cộng `normalizeData` trong `QuizQuestionItem`**: preview của giáo viên nhận `blanks` thô nên phải tự dựng options ở client, nếu bỏ sót thì giáo viên thấy ô gõ tay còn học sinh thấy dropdown (đúng bẫy hai-đường-code của D-213). Blank có dropdown thì **tắt `mathBlanks`** (không cần bàn phím MathLive khi chỉ chọn; công thức trong option vẫn render qua `MathText`). Validation chặn nhiễu trùng đáp án/biến thể/nhiễu khác bằng `duplicateBlankOptions` — dùng **cùng matcher** lớp chấm dùng, nên 'báo trùng' và 'chấm đúng' không lệch nhau; refine gọi ở **cả 3** nhánh (question / GROUP child / bank-restore). Vắng `distractors` ⇒ ô gõ tay y như cũ, vắng `blankPartial` ⇒ all-or-nothing y như cũ, nên **không câu nào đã lưu đổi hành vi hay điểm**. **Nợ:** cú pháp import nhiễu cho `.docx`/JSON (`docx-quiz-parser` có FILL_BLANK nhưng không có nhiễu; JSON chỉ có choice) và **toàn bộ test** (owner PAUSE test 2026-07-25 — cổng chỉ `build` + `lint`), liệt kê ở cuối plan. Tra nghĩa bằng double-click trong ảnh mẫu APTIS **không thuộc phạm vi** (repo không có tính năng đó). Spec `docs/superpowers/specs/2026-07-25-fill-blank-dropdown-design.md`, plan `docs/superpowers/plans/2026-07-25-fill-blank-dropdown.md`.", "tags":["Quiz","Authoring"] }
```

Fill in the real verification status before committing: whether the Task 7 manual pass was done and what it showed. Do not claim a live test that did not happen.

- [ ] **Step 2: Write the memory file + index line**

Create a memory file for the epic (status, what shipped, the gotchas worth keeping: server-side shuffle is mandatory or option order leaks the answer; `normalizeData` is the owner-preview path that must derive options or teacher and student diverge; dropdown suppresses `mathBlanks`). Add one `- [Title](file.md) — hook` line to `MEMORY.md`.

- [ ] **Step 3: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: record D-253 fill-blank dropdown + distractors"
```

---

## Defects found in the Task 7 pass (fixed in `9f633cf`)

Both were client-side, both introduced by this plan's Task 6, and both are worth remembering
because they recur with **any** new authored field:

1. **`isDirty` compares fields by hand** (`QuizEditor.tsx` ~L2889). `distractors` and
   `blankPartial` were not compared, so adding a distractor left the Save button disabled and the
   status read "already in sync" — the change was literally unsaveable. GROUP children were safe
   because they are compared with `JSON.stringify(q1.group)`.
2. **A chip-list input only commits on Enter or its "add" button.** `save()` never reads the box,
   so text typed and left there was discarded without warning. Fixed by committing on blur, with
   the pending value mirrored in a ref so the blur→click sequence of the add button cannot commit
   twice. The pre-existing "accepted variants" field had the same defect and got the same fix.

Deliberately **not** done: splitting a distractor on commas. `splitOutsideMath` exists, but
Vietnamese uses a comma as the decimal separator, so "1,5" must stay one answer. Typing "a,b,c"
therefore yields one chip, by design.

## Debt this feature owes when testing resumes

Testing is paused, so this is recorded rather than done (see the spec §10 and `CLAUDE.md`):

- `fill-blank-question.test.ts` — `assembleBlankOptions` with an injected shuffle, `null` for a no-distractor blank, `duplicateBlankOptions` including a math-bearing distractor (`$\dfrac12$` vs `$\frac12$`), `blankIsDropdown` on whitespace-only distractors.
- `gradeFillBlank` — partial vs all-or-nothing, and `correct === false` while `earned > 0`.
- Both serve paths compared against each other (student exam vs teacher preview) proving `blankOptions` is served and `mathBlanks` suppressed identically — the D-213 standard.
- A GROUP-child fill-blank dropdown, and the editor's inferred state chip flipping with the distractor list.
- **The two Task 7 defects above** — a red test each, per the normal bug-fix rule (`CLAUDE.md`): one asserting the Save button enables after adding a distractor / toggling `blankPartial`, one asserting text left in the distractor box survives a save. Neither could be written while testing is paused.
