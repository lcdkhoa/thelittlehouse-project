# ORDERING Question Type Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an `ORDERING` question type where the learner drags shuffled sentences into numbered slots to rebuild a paragraph in the correct order (APTIS reading task).

**Architecture:** The payload lives in `Question.data.ordering` as `{ items: string[]; partialCredit: boolean }` where the array order **is** the answer key — no new tables. The wire answer copies `MATCHING`: `answers[qid][i]` is the _text_ the learner placed in slot `i`, graded by `answerMatches` at that index. Grading by text (not by id) is deliberate — ids come from a monotonic counter and would leak the authored order. The learner UI copies `ClassificationField`'s drag + tap interaction but adds the one-item-per-slot constraint it lacks.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7 / PostgreSQL (Supabase, `littlehouse` schema), zod validation.

**Design doc:** `docs/superpowers/specs/2026-07-25-ordering-question-design.md` — read §2.1, §3.1 and §3.2 before starting. They explain three non-obvious decisions you will otherwise "simplify" into bugs.

## Global Constraints

- **Testing is PAUSED** by owner directive (CLAUDE.md, 2026-07-25). Do **not** write new
  test files and do **not** run `npm run test`, `npm run test:coverage`, or `npx vitest` —
  not even a narrow suite for a file you just edited. This plan therefore has no
  red-green-refactor cycle. The quality gate for **every** task is `npm run lint` **and**
  `npm run build`, both green. Test debt is recorded in the design doc §10.
- `npm run typecheck` (`tsc --noEmit`) is **unreliable** in this repo: a stale
  `.next/dev/types` makes it skip semantic checks repo-wide (D-200). Trust
  `npm run build` only.
- **Never run `npm run format`** — it reformats the whole repo (~873 files, CRLF noise).
  Prettier only the files you changed, or let lint guide you.
- **i18n is a hard rule:** every user-facing string goes in **both** `src/i18n/messages/vi.ts`
  and `src/i18n/messages/en.ts`. Never hardcode a string in a component.
- **Never hardcode colors/sizes.** Pull from `theme.palette.*` / `theme.typography.*` /
  `src/styles/brand.config` (`radius`, `motion`). There is no dark mode — do not add
  `theme.applyStyles("dark", …)` or `[data-color-scheme]` selectors (D-157).
- **All answer comparison** — server grading _and_ client correct/wrong colouring — must
  go through `answerMatches` (`src/lib/math-answer.ts`) or a `quiz-grade-core.ts` helper
  that wraps it. A hand-rolled `trim().toLowerCase()` is the bug D-186 fixed.
- **Every learner-facing text render** goes through `MathText`
  (`src/components/BlockEditor/render/MathText.tsx`). A raw `{text}` is the bug D-186 fixed.
- **One renderer per question type.** Extend the dispatch in
  `src/app/courses/components/QuizQuestionItem.tsx`; never add a parallel renderer, and
  never give a GROUP child a private copy of a field component (D-183, D-187).
- **Reuse shared components.** Before creating anything under `src/components/`, search for
  an existing one. If one is almost right, ask the user before extending it.
- **Git:** author every commit as `lcdkhoa <lcdkhoa@hotmail.com>` and add **no**
  `Co-Authored-By` trailer. Work on branch `feat/ordering-question` (already created; the
  design doc is committed there).
- **Entitlement:** reuse `FEATURES.INTERACTIVE_CLASSIFICATION` (premium+). Do **not** add a
  new feature key — a new key without a production `PlanFeature` row would lock out paying
  Premium teachers. Server gates resolve on the **course owner's** tier
  (`requireFeatureForTier`), client gates on `useOwnerFeature` (D-203/D-219).
- After finishing all tasks, run `graphify update .` to refresh the knowledge graph.

---

## File Structure

**Created**

| File                                                                    | Responsibility                                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `prisma/migrations/20260725000000_ordering_question_type/migration.sql` | Add `ORDERING` to the `QuestionType` enum                                                                                |
| `src/lib/ordering-question.ts`                                          | Payload types, `stripOrdering`, `splitOrderingLines`, `duplicateItemTexts`. Pure — no `server-only`, no Prisma, no React |
| `src/app/courses/components/OrderingField.tsx`                          | The entire learner interaction (slots + tray, drag + tap, review reveal)                                                 |

**Modified**

| File                                                 | Change                                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                               | `enum QuestionType` gains `ORDERING`                                               |
| `src/lib/quiz-grade-core.ts`                         | `gradeOrdering` next to `gradeMatchingPairs`                                       |
| `src/lib/validation.ts`                              | `QUESTION_TYPES`, `orderingDataSchema`, payload wiring, `questionsUseOrdering`     |
| `src/lib/quiz-grade.ts`                              | Dispatch `ORDERING`, return `correctOrdering`                                      |
| `src/lib/group-question.ts`                          | Allow ORDERING as a GROUP child (types, `stripLeaf`, `gradeLeaf`)                  |
| `src/app/api/lessons/[id]/quiz/route.ts`             | Strip the key on serve; gate on save                                               |
| `src/app/api/lessons/[id]/quiz/start/route.ts`       | Strip the key on the exam serve path                                               |
| `src/app/courses/components/QuizQuestionItem.tsx`    | `QResult.correctOrdering`, `unansweredKey` ×2, render dispatch                     |
| `src/app/courses/components/GroupField.tsx`          | Render an ORDERING child                                                           |
| `src/app/courses/components/VideoLessonPlayer.tsx`   | `RICH_TYPES`                                                                       |
| `src/app/teach/components/QuizEditor.tsx`            | Draft field, load/save mapping, type picker + padlock, `OrderingFields`, `isDirty` |
| `src/app/teach/components/BankManager.tsx`           | Exclude ORDERING from the bank                                                     |
| `src/components/quiz/questionTypeMeta.tsx`           | Palette + icon                                                                     |
| `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` | All new copy + reword one feature name                                             |
| `src/app/help/content/quiz.mdx`                      | Document the type                                                                  |
| `docs/changelogs.html`                               | Decision Log entry D-254                                                           |

---

## Task 1: Database enum

**Files:**

- Modify: `prisma/schema.prisma:339-354`
- Create: `prisma/migrations/20260725000000_ordering_question_type/migration.sql`

**Interfaces:**

- Consumes: nothing.
- Produces: the Prisma enum value `ORDERING` on `QuestionType`, usable as
  `q.type === "ORDERING"` with full type-checking everywhere.

- [ ] **Step 1: Add the enum value**

In `prisma/schema.prisma`, inside `enum QuestionType`, add `ORDERING` after `CLASSIFICATION`
and before `GROUP`, with a comment matching the style of its neighbours:

```prisma
  // Drag-and-drop classification: student drags cards into category bins. Whole
  // config (categories + cards + answer key) lives in Question.data.classification.
  CLASSIFICATION
  // Drag-and-drop ordering (D-254): student drags shuffled sentences into numbered
  // slots to rebuild a paragraph. Whole config lives in Question.data.ordering, where
  // the array order IS the answer key.
  ORDERING
  // Composite question: one shared stimulus + several heterogeneous sub-exercises.
  // The children (each a leaf question of another type) live in Question.data.group.
  GROUP
```

- [ ] **Step 2: Hand-author the migration**

`prisma migrate dev` is interactive and refuses to run in this environment, so write the
SQL yourself. Create `prisma/migrations/20260725000000_ordering_question_type/migration.sql`:

```sql
-- Ordering (drag sentences into the correct sequence) question type (D-254).
-- Additive QuestionType enum value; the whole payload lives in Question.data.ordering
-- — no new tables or columns.
ALTER TYPE "littlehouse"."QuestionType" ADD VALUE IF NOT EXISTS 'ORDERING';
```

- [ ] **Step 3: Regenerate the Prisma client**

Run: `npm run db:generate`
Expected: `✔ Generated Prisma Client`. Without this the new enum value is not in the
client's TypeScript types and every later task fails to build.

- [ ] **Step 4: Verify the gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes. (Nothing consumes `ORDERING` yet, so this only proves the
schema and generated client are valid.)

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260725000000_ordering_question_type/migration.sql
git commit -m "feat(quiz): add ORDERING to the QuestionType enum (D-254)"
```

> **Note for the person applying this to a real database:** the migration is additive and
> non-destructive. Apply it with `npm run db:migrate:deploy`, **not** `npm run db:migrate`.
> Deployment ordering matters: apply the migration **before** the code that writes
> `ORDERING` rows goes live, or a save 500s on an unknown enum value.

---

## Task 2: Pure lib + grading core

**Files:**

- Create: `src/lib/ordering-question.ts`
- Modify: `src/lib/quiz-grade-core.ts` (append after `gradeMatchingPairs`, which ends at `:106`)

**Interfaces:**

- Consumes: `answerMatches(accept: string, given: string): boolean` from `@/lib/math-answer`.
  It already returns `false` for an empty `given` (`math-answer.ts:67`), so an empty slot
  never matches and needs no special case.
- Produces:
  - `interface OrderingData { items: string[]; partialCredit: boolean }`
  - `interface PublicOrderingData { items: string[]; partialCredit: boolean }`
  - `stripOrdering(o: OrderingData): PublicOrderingData`
  - `splitOrderingLines(raw: string): string[]`
  - `duplicateItemTexts(items: string[]): string[]`
  - `interface OrderingGrade { correct: boolean; earned: number; correctCount: number }`
  - `gradeOrdering(items: string[], given: string[], partialCredit: boolean | undefined, points: number): OrderingGrade`

- [ ] **Step 1: Create the pure lib**

Create `src/lib/ordering-question.ts`:

```ts
/**
 * ORDERING question (D-254) — shared pure helpers.
 *
 * An ORDERING question gives the learner a set of sentences, shuffled, and a column of
 * numbered slots; they drag each sentence into its correct position. The whole
 * configuration lives in `Question.data.ordering` (same pattern as
 * FILL_BLANK/MATCHING/CLASSIFICATION; no new tables), and the **array order IS the
 * answer key** — `items[0]` belongs in slot 1.
 *
 * The wire format copies MATCHING, not CLASSIFICATION: `answers[qid][i]` is the *text*
 * the learner placed in slot `i`, and grading compares by text at that index. Grading by
 * item **id** was rejected because `cid()` in QuizEditor is a monotonic counter
 * (QuizEditor.tsx:200-201), so ids come out in authored order and shipping them would
 * hand the learner the answer key.
 *
 * Because grading is by text, two items may never carry the same text —
 * `duplicateItemTexts` is what validation uses to enforce that.
 *
 * Pure module by design: no "server-only", no Prisma, no React — importable from routes,
 * client components and scripts alike.
 */

import { answerMatches } from "@/lib/math-answer";

/** Full authoring payload stored at `Question.data.ordering` (items in CORRECT order). */
export interface OrderingData {
  /** The sentences, in the correct order. The array order is the answer key. */
  items: string[];
  /** true = per-slot partial credit; false = all-or-nothing. */
  partialCredit: boolean;
}

/**
 * Answer-key-stripped shape served to learners: the same texts, shuffled.
 *
 * The field name deliberately matches `OrderingData.items` so one renderer handles both
 * the learner payload and the owner-preview payload (which arrives unstripped — the quiz
 * GET route returns early for an owner at route.ts:132). `OrderingField` therefore
 * shuffles again on mount; see the design doc §3.2.
 */
export interface PublicOrderingData {
  items: string[];
  partialCredit: boolean;
}

/** Fisher–Yates shuffle. */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Strip the answer key from an ORDERING payload for serving to learners.
 *
 * For this type "stripping" IS shuffling: the order is the entire answer key, so serving
 * the authored order would leak it in DevTools regardless of what the UI draws.
 */
export function stripOrdering(o: OrderingData): PublicOrderingData {
  return { items: shuffle(o.items), partialCredit: o.partialCredit };
}

/**
 * Split the authoring textarea into items: ONE PER LINE, trimmed, blank lines dropped.
 *
 * Newline (not comma) is the separator on purpose. The CLASSIFICATION editor splits on
 * `,` and `;` via `splitOutsideMath`, which tears a sentence containing a comma into two
 * cards — the exact defect this type exists to avoid.
 */
export function splitOrderingLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/**
 * Items whose text collides with an earlier item under `answerMatches` — the same matcher
 * the grader uses, so "flagged as duplicate" and "graded as correct" can never disagree.
 *
 * Strict from day one, unlike `duplicateRightTexts` (matching-question.ts:104-108), which
 * spares pre-existing duplicates so teachers can still edit old MATCHING questions.
 * ORDERING is brand new: there is no legacy data to protect.
 */
export function duplicateItemTexts(items: string[]): string[] {
  const bad: string[] = [];
  items.forEach((item, i) => {
    const clashesEarlier = items.slice(0, i).some((e) => answerMatches(e, item));
    if (clashesEarlier && !bad.some((b) => answerMatches(b, item))) bad.push(item);
  });
  return bad;
}
```

- [ ] **Step 2: Add `gradeOrdering` to the grading core**

Append to `src/lib/quiz-grade-core.ts` (after `gradeMatchingPairs`, which ends at line 106).
It goes in this module — not in `ordering-question.ts` — because CLAUDE.md requires every
answer comparison to route through here.

```ts
export interface OrderingGrade {
  correct: boolean;
  earned: number;
  correctCount: number;
}

/**
 * Grade an ORDERING answer (D-254). The gradable unit is a SLOT: slot `i` is correct iff
 * the text the learner placed there matches `items[i]`.
 *
 * Position is ABSOLUTE, and that is deliberately harsh: a learner whose relative order is
 * perfect but shifted down one slot scores 0, not n-1. Every other `partialCredit` in this
 * codebase awards credit per gradable unit placed correctly (per blank, per pair, per
 * card), and giving the same checkbox a second, cleverer meaning would be a trap for
 * teachers who cannot see which rule applies. See the design doc §3.1 — if you are here to
 * "fix" this, read that section first.
 *
 * `correct` stays true only when EVERY slot matches, even with partial credit on — the
 * contract `gradeFillBlank`/`gradeMatchingPairs` share, and what required in-video
 * checkpoints gate on (`quiz/check` blocks playback on `correct`, not `earned`).
 */
export function gradeOrdering(
  items: string[],
  given: string[],
  partialCredit: boolean | undefined,
  points: number,
): OrderingGrade {
  // `answerMatches` already rejects an empty `given` (math-answer.ts:67), so an unfilled
  // slot counts as wrong without a special case here.
  const correctCount = items.filter((text, i) => answerMatches(text, given[i] ?? "")).length;
  const correct = items.length > 0 && correctCount === items.length;
  const earned = partialCredit
    ? items.length
      ? (points * correctCount) / items.length
      : 0
    : correct
      ? points
      : 0;
  return { correct, earned, correctCount };
}
```

- [ ] **Step 3: Verify the gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes.

- [ ] **Step 4: Commit**

```bash
git add src/lib/ordering-question.ts src/lib/quiz-grade-core.ts
git commit -m "feat(quiz): pure ORDERING payload helpers + slot grading (D-254)"
```

---

## Task 3: Validation

**Files:**

- Modify: `src/lib/validation.ts` — `:130` (`QUESTION_TYPES`), `:426`-area (new schema),
  `:492` and `:549` (payload fields), `:519` (GROUP child), `:605` (top level), `:785`
  (bank question), `:674`-area (new gate helper)

**Interfaces:**

- Consumes: `OrderingData`, `duplicateItemTexts` from Task 2.
- Produces:
  - `"ORDERING"` present in `QUESTION_TYPES`
  - `orderingDataSchema` (not exported; used inside this module)
  - `questionsUseOrdering(questions: { type?: string; data?: { group?: { children?: { type?: string }[] } } }[]): boolean`

- [ ] **Step 1: Register the type**

In `QUESTION_TYPES` (`validation.ts:130-138`) add `"ORDERING"` after `"CLASSIFICATION"`:

```ts
  "CLASSIFICATION",
  "ORDERING",
  "GROUP",
```

- [ ] **Step 2: Add the payload schema**

Insert after `classificationDataSchema` (which ends at `validation.ts:460`) and before the
`fillBlankMarkersOk` helper:

```ts
// ── ORDERING (drag sentences into the correct sequence, D-254) ──
// Whole config lives in data.ordering: the sentences IN CORRECT ORDER + the partial-credit
// flag. See src/lib/ordering-question.ts. Grading compares by TEXT at the slot index, so
// two items may never share a text — hence the duplicate check below, which is strict
// (unlike MATCHING's, which spares legacy rows: this type has none).
const orderingDataSchema = z
  .object({
    items: z.array(z.string().trim().min(1)).min(2).max(20),
    partialCredit: z.boolean().default(true),
  })
  .superRefine((o, ctx) => {
    const dupes = duplicateItemTexts(o.items);
    if (dupes.length)
      ctx.addIssue({
        code: "custom",
        message: `duplicate item text: ${dupes.join(", ")}`,
        path: ["items"],
      });
  });
```

Add the import at the top of the file, next to the other quiz-lib imports:

```ts
import { duplicateItemTexts } from "@/lib/ordering-question";
```

- [ ] **Step 3: Attach the payload to both data schemas**

`validation.ts:492` is the GROUP-child data schema and `:549` the top-level question data
schema. Both already carry `classification: classificationDataSchema.optional(),` — add
this line directly beneath it in **both** places:

```ts
        ordering: orderingDataSchema.optional(),
```

(the indentation differs between the two sites — match each surrounding block).

- [ ] **Step 4: Require the payload for the three question paths**

Three `superRefine` blocks already reject a CLASSIFICATION question with no payload. Add a
sibling branch to each. GROUP child, after the block at `:519-525`:

```ts
    } else if (child.type === "ORDERING") {
      if (!child.data?.ordering)
        ctx.addIssue({
          code: "custom",
          message: "ordering config required",
          path: ["data", "ordering"],
        });
```

Top-level question, after the block at `:605-611`:

```ts
    } else if (q.type === "ORDERING") {
      if (!q.data?.ordering)
        ctx.addIssue({
          code: "custom",
          message: "ordering config required",
          path: ["data", "ordering"],
        });
```

Bank question, after the block at `:785-791`:

```ts
  } else if (q.type === "ORDERING") {
    if (!data?.ordering)
      ctx.addIssue({
        code: "custom",
        message: "ordering config required",
        path: ["data", "ordering"],
      });
```

At `:762` there is a local structural type listing `classification?: unknown;` — add
`ordering?: unknown;` beside it so the bank branch type-checks.

- [ ] **Step 5: Add the entitlement detector**

Insert directly after `questionsUseClassification` (which ends at `validation.ts:685`):

```ts
// True when any question is a drag-and-drop ORDERING (top-level or inside a GROUP child)
// — used to gate saving behind interactive_classification, the SAME key CLASSIFICATION
// uses (D-254). Deliberately not a new feature key: a new key with no PlanFeature row on
// production resolves to its registry default (false) and would lock out paying Premium
// teachers.
export function questionsUseOrdering(
  questions: { type?: string; data?: { group?: { children?: { type?: string }[] } } }[],
): boolean {
  return questions.some(
    (q) =>
      q.type === "ORDERING" ||
      (q.type === "GROUP" && (q.data?.group?.children ?? []).some((c) => c.type === "ORDERING")),
  );
}
```

Copy the parameter type from `questionsUseClassification` at `:674-677` if it differs from
the sketch above — match the existing signature exactly rather than inventing one.

- [ ] **Step 6: Verify the gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes.

- [ ] **Step 7: Commit**

```bash
git add src/lib/validation.ts
git commit -m "feat(quiz): validate the ORDERING payload on every write path (D-254)"
```

---

## Task 4: Server grading + serve stripping + save gate

**Files:**

- Modify: `src/lib/quiz-grade.ts` (`:75-83` data type, new branch after `:157`)
- Modify: `src/app/api/lessons/[id]/quiz/route.ts` (`:200-208` data type, new strip branch
  after `:235`, gate after `:301`, imports at `:13`/`:28`)
- Modify: `src/app/api/lessons/[id]/quiz/start/route.ts` (new strip branch after `:222`,
  import at `:11`)

**Interfaces:**

- Consumes: `gradeOrdering` (Task 2), `stripOrdering` / `OrderingData` (Task 2),
  `questionsUseOrdering` (Task 3).
- Produces: `QuestionGrade.correctOrdering?: string[]` — the texts in correct order,
  present only on a graded result. Task 7 renders it.

- [ ] **Step 1: Grade the type**

In `src/lib/quiz-grade.ts`, add to the inline `data` cast at `:75-83`:

```ts
    ordering?: OrderingData;
```

Add to the imports at the top:

```ts
import { type OrderingData } from "@/lib/ordering-question";
import { gradeOrdering } from "@/lib/quiz-grade-core";
```

(`quiz-grade-core` is already imported — add `gradeOrdering` to the existing import list
rather than writing a second import statement.)

Add `correctOrdering?: string[];` to the `QuestionGrade` interface in this file, beside
`correctClassification`.

Then insert a new branch after the CLASSIFICATION branch (which ends at `:157`) and before
the GROUP branch:

```ts
// Ordering (D-254): answers[qid][i] is the TEXT the learner placed in slot i.
// Slot-based grading by absolute position; partial credit per teacher config.
if (q.type === "ORDERING" && data.ordering) {
  const items = data.ordering.items;
  const { correct, earned } = gradeOrdering(items, given, data.ordering.partialCredit, q.points);
  return {
    questionId: q.id,
    correct,
    earned,
    points: q.points,
    correctOptionIds: [],
    // Answer key for the review reveal: the texts in correct order (D-216).
    correctOrdering: items,
    explanation: q.explanation,
  };
}
```

- [ ] **Step 2: Strip the key on the normal serve path**

In `src/app/api/lessons/[id]/quiz/route.ts`, add to the `d` cast at `:200-208`:

```ts
          ordering?: OrderingData;
```

Extend the import at `:13`:

```ts
import { stripOrdering, type OrderingData } from "@/lib/ordering-question";
```

Add a strip branch after the CLASSIFICATION branch (which ends at `:235`):

```ts
if (q.type === "ORDERING") {
  // Stripping IS shuffling here: the authored order is the whole answer key, so
  // serving it would leak the answer in DevTools no matter what the UI draws.
  return {
    ...base,
    data: d.ordering ? { ordering: stripOrdering(d.ordering) } : null,
  };
}
```

- [ ] **Step 3: Gate the save on the owner's tier**

In the same file, after the CLASSIFICATION gate at `:300-301`, add:

```ts
// Drag-and-drop ORDERING reuses the classification key on purpose (D-254) — no new
// feature key, so no production reseed. Owner tier, never the actor's (D-203).
if (questionsUseOrdering(data.questions))
  await requireFeatureForTier(ctx.ownerTier, FEATURES.INTERACTIVE_CLASSIFICATION);
```

Add `questionsUseOrdering` to the existing `@/lib/validation` import list around `:28`.

- [ ] **Step 4: Strip the key on the exam serve path**

`src/app/api/lessons/[id]/quiz/start/route.ts` is the **second** serve path and is easy to
forget — missing it leaks the answer key for every pooled/timed exam. After the
CLASSIFICATION branch (which ends at `:222`) add:

```ts
if (q.type === "ORDERING") {
  const d = (q.data ?? {}) as { ordering?: OrderingData };
  return {
    ...base,
    data: d.ordering ? { ordering: stripOrdering(d.ordering) } : null,
  };
}
```

Match the surrounding code's exact shape for `base` and the return — read `:210-225`
first; the CLASSIFICATION branch there is the template. Extend the import at `:11` the same
way as Step 2.

- [ ] **Step 5: Verify the gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes.

- [ ] **Step 6: Commit**

```bash
git add src/lib/quiz-grade.ts "src/app/api/lessons/[id]/quiz/route.ts" "src/app/api/lessons/[id]/quiz/start/route.ts"
git commit -m "feat(quiz): grade, serve and gate ORDERING questions (D-254)"
```

---

## Task 5: GROUP child support

**Files:**

- Modify: `src/lib/group-question.ts` — `:36-42` (`GROUP_CHILD_TYPES`), `:75-85` (`LeafData`),
  `:118-134` (`PublicLeafPayload`), `:150-175` (`stripLeaf`), `:227-272` (`gradeLeaf`),
  and the `LeafResult` interface

**Interfaces:**

- Consumes: `OrderingData`, `PublicOrderingData`, `stripOrdering` (Task 2), `gradeOrdering`
  (Task 2).
- Produces: `"ORDERING"` in `GROUP_CHILD_TYPES` (so `GroupChildType` widens),
  `LeafData.ordering`, `PublicLeafPayload.ordering`, and
  `LeafResult.correctOrdering?: string[] | null`.

- [ ] **Step 1: Allow the child type**

In `GROUP_CHILD_TYPES` (`:36-42`) add `"ORDERING"` after `"CLASSIFICATION"`. This one edit
also makes the type appear in the editor's child picker (`QuizEditor.tsx:2471` maps over
this constant) and in the zod child enum (`validation.ts:476`).

- [ ] **Step 2: Extend the payload types**

In `LeafData` (`:75-85`) add beside `classification`:

```ts
  ordering?: OrderingData;
```

In `PublicLeafPayload` (`:118-134`) add beside `classification`:

```ts
  ordering?: PublicOrderingData;
```

Extend the existing `@/lib/ordering-question` import (add one if this file has none yet):

```ts
import { stripOrdering, type OrderingData, type PublicOrderingData } from "@/lib/ordering-question";
```

- [ ] **Step 3: Strip the child's key**

In `stripLeaf`, after the CLASSIFICATION branch at `:173-175`:

```ts
if (child.type === "ORDERING") {
  return d.ordering ? { ordering: stripOrdering(d.ordering) } : {};
}
```

- [ ] **Step 4: Grade the child**

Add `correctOrdering?: string[] | null;` to the `LeafResult` interface in this file (beside
`correctClassification`). Then in `gradeLeaf`, after the CLASSIFICATION branch at `:260-272`:

```ts
if (child.type === "ORDERING") {
  const o = d.ordering;
  if (!o) return { ...base, correct: false, earned: 0, correctOrdering: null };
  const { correct, earned } = gradeOrdering(o.items, given, o.partialCredit, child.points);
  return { ...base, correct, earned, correctOrdering: o.items };
}
```

Add `gradeOrdering` to this file's existing `@/lib/quiz-grade-core` import list.

- [ ] **Step 5: Verify the gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes. Expect **new type errors** in `QuizEditor.tsx` and
`GroupField.tsx` if their switches are exhaustive over `GroupChildType` — that is the
compiler doing its job and Tasks 7 and 9 fix it. If the build fails only in those two
files, note it and continue; do **not** paper over it with a cast.

- [ ] **Step 6: Commit**

```bash
git add src/lib/group-question.ts
git commit -m "feat(quiz): allow ORDERING as a GROUP child (D-254)"
```

---

## Task 6: Copy (i18n) + visual identity

Do this **before** the components, so they have real keys to call and you never hardcode a
string "temporarily".

**Files:**

- Modify: `src/i18n/messages/vi.ts` — learner keys after `:1126`, type label in the block at
  `:2133-2141`, a new `ordering` block after the `classification` block, feature name at `:2464`
- Modify: `src/i18n/messages/en.ts` — the same four places (learner keys after `:1135`,
  feature name at `:2471`)
- Modify: `src/components/quiz/questionTypeMeta.tsx:26-38`

**Interfaces:**

- Consumes: nothing.
- Produces: these keys, used verbatim by Tasks 7–9:
  `courses.quiz.orderingTapHint`, `courses.quiz.orderingTrayLabel`,
  `courses.quiz.orderingTrayEmpty`, `courses.quiz.orderingSlotEmpty`,
  `courses.quiz.orderingSlotEmptyTap`, `teach.quiz.types.ORDERING`,
  `teach.quiz.ordering.{itemsLabel,hint,itemsPlaceholder,itemCount,partialCredit,partialCreditHint,minItemsError,duplicateError}`.

- [ ] **Step 1: Learner-facing copy**

In `src/i18n/messages/vi.ts`, after `classifyBasketScore` (`:1126`):

```ts
      orderingTapHint: "Chạm một câu, rồi chạm vào ô muốn đặt — hoặc kéo và thả.",
      orderingTrayLabel: "Các câu chưa xếp",
      orderingTrayEmpty: "Đã xếp hết các câu",
      orderingSlotEmpty: "Kéo câu vào đây",
      orderingSlotEmptyTap: "Chạm để đặt vào đây",
```

In `src/i18n/messages/en.ts`, after `classifyBasketScore` (`:1135`):

```ts
      orderingTapHint: "Tap a sentence, then tap the slot to place it — or drag and drop.",
      orderingTrayLabel: "Unplaced sentences",
      orderingTrayEmpty: "All sentences placed",
      orderingSlotEmpty: "Drag a sentence here",
      orderingSlotEmptyTap: "Tap to place here",
```

- [ ] **Step 2: Type label**

In the `teach.quiz.types` block (`vi.ts:2133-2141`) add after `CLASSIFICATION`:

```ts
        ORDERING: "Sắp xếp thứ tự kéo-thả",
```

and in the matching `en.ts` block:

```ts
        ORDERING: "Drag-and-drop ordering",
```

- [ ] **Step 3: Authoring copy**

In `vi.ts`, add a new block immediately after the `classification` block (which starts at
`:2143`):

```ts
      ordering: {
        itemsLabel: "Các câu theo thứ tự ĐÚNG",
        hint: "Nhập mỗi câu một dòng, theo thứ tự đúng. Học sinh sẽ thấy các câu bị trộn và kéo vào đúng vị trí. Dấu phẩy trong câu không làm tách câu.",
        itemsPlaceholder: "Mỗi câu một dòng…",
        itemCount: "{count} câu",
        partialCredit: "Tính điểm lẻ cho mỗi vị trí đúng",
        partialCreditHint:
          "Bật: mỗi ô đặt đúng được một phần điểm. Tắt: phải đúng toàn bộ mới có điểm. Lưu ý điểm được tính theo vị trí tuyệt đối — xếp đúng thứ tự nhưng lệch cả khối xuống một ô sẽ không được điểm nào.",
        minItemsError: "Cần ít nhất 2 câu.",
        duplicateError:
          "Có câu bị trùng nội dung: {items}. Mỗi câu phải khác nhau, vì bài được chấm theo nội dung câu.",
      },
```

In `en.ts`, the same block in the same position:

```ts
      ordering: {
        itemsLabel: "Sentences in the CORRECT order",
        hint: "One sentence per line, in the correct order. Learners see them shuffled and drag each into place. A comma inside a sentence no longer splits it.",
        itemsPlaceholder: "One sentence per line…",
        itemCount: "{count} sentences",
        partialCredit: "Award credit for each correct position",
        partialCreditHint:
          "On: each correctly filled slot earns part of the points. Off: all-or-nothing. Note credit is per absolute position — a correct relative order shifted down by one slot earns nothing.",
        minItemsError: "At least 2 sentences are required.",
        duplicateError:
          "These sentences are duplicated: {items}. Each must be unique, because answers are graded by their text.",
      },
```

- [ ] **Step 4: Reword the shared feature name**

The `interactive_classification` entitlement now unlocks two question types, so its
user-facing name must say so. This is i18n only — the DB `Feature.name` column is unused by
the UI, so **no** database change.

`vi.ts:2464`:

```ts
      interactive_classification: "Câu hỏi kéo-thả (phân loại & sắp xếp thứ tự)",
```

`en.ts:2471`:

```ts
      interactive_classification: "Drag-and-drop questions (classification & ordering)",
```

- [ ] **Step 5: Palette + icon**

In `src/components/quiz/questionTypeMeta.tsx`, add `NumberedListIcon` to the import from
`@/components/icons` (it is exported at `src/components/icons/index.ts:78`) and add to
`QUESTION_TYPE_META` after `CLASSIFICATION`:

```ts
  ORDERING: { palette: "secondary", Icon: NumberedListIcon },
```

`secondary` is chosen deliberately: all six palette values are already taken and
duplication is precedented (`TRUE_FALSE` and `CLASSIFICATION` are both `secondary`), so
sharing a colour family with the other drag-and-drop type is the useful choice. The value
is read by the lesson-stats bar (`LessonEditor.tsx:1669,1681`).

- [ ] **Step 6: Verify the gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes.

- [ ] **Step 7: Commit**

```bash
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts src/components/quiz/questionTypeMeta.tsx
git commit -m "feat(quiz): copy + visual identity for ORDERING questions (D-254)"
```

---

## Task 7: `OrderingField` — the learner component

**Files:**

- Create: `src/app/courses/components/OrderingField.tsx`

**Interfaces:**

- Consumes: `answerMatches` (`@/lib/math-answer`), `MathText`, `NumberBadge`
  (`@/components/NumberBadge`, props `{ n, size?, sx? }`), `GripIcon` / `CheckCircleIcon` /
  `XIcon` (`@/components/icons`), `motion` + `radius` (`@/styles/brand.config`), and the
  i18n keys from Task 6.
- Produces: the default export `OrderingField`, with props
  `{ items: string[]; value: string[]; disabled?: boolean; onChange: (values: string[]) => void; correctOrdering?: string[] | null; t: Tr }`.
  Tasks 8 uses this exact prop list.

**Why the model is safe:** validation guarantees every item text is unique (Task 3), so the
component can identify a sentence _by its text_ — `slots.indexOf(text)` is unambiguous. That
is what lets the whole thing be stateless apart from the mount shuffle and the tap selection.

- [ ] **Step 1: Write the component**

Create `src/app/courses/components/OrderingField.tsx`:

```tsx
"use client";

import { Box, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useMemo, useState, type DragEvent } from "react";
import MathText from "@/components/BlockEditor/render/MathText";
import NumberBadge from "@/components/NumberBadge";
import { CheckCircleIcon, GripIcon, XIcon } from "@/components/icons";
import { answerMatches } from "@/lib/math-answer";
import { motion, radius } from "@/styles/brand.config";

/**
 * ORDERING question UI (D-254): a column of numbered slots + a tray of shuffled
 * sentences. The learner drags a sentence into a slot — or taps the sentence then taps the
 * slot (touch friendly, and the primary interaction for long wrapped text). A slot holds
 * exactly ONE sentence; dropping onto an occupied slot swaps the two. Dropping back on the
 * tray un-places a sentence, so nothing is ever stuck.
 *
 * Answer model: `value[i]` is the TEXT sitting in slot `i` ("" = empty). Identifying a
 * sentence by its text is safe because validation forbids two items sharing one
 * (`duplicateItemTexts`).
 *
 * The tray is shuffled once on mount even though the server already shuffled: the
 * owner-preview path serves the RAW payload (quiz route.ts:132 returns early for an
 * owner), so without this a teacher would preview the answer already in order while a
 * student sees it scrambled — the two-code-paths trap of D-213.
 */

type Tr = (key: string, values?: Record<string, string | number>) => string;

/** Fisher–Yates; local because this is display-only shuffling. */
function shuffleArr<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function OrderingField({
  items,
  value,
  disabled = false,
  onChange,
  correctOrdering,
  t,
}: {
  /** The sentences as served (already shuffled server-side); shuffled again on mount. */
  items: string[];
  /** Wire answer: value[i] = the text placed in slot i ("" = empty slot). */
  value: string[];
  disabled?: boolean;
  onChange: (values: string[]) => void;
  /** Review: the texts in correct order. null/undefined = not graded yet. */
  correctOrdering?: string[] | null;
  t: Tr;
}) {
  const theme = useTheme();
  /* v8 ignore next -- cssVariables theme (D-157) always resolves theme.vars. */
  const themeVars = theme.vars || theme;
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [selected, setSelected] = useState<string | null>(null);
  const [overZone, setOverZone] = useState<string | null>(null);

  // Display order for the tray, fixed for the lifetime of the question.
  const [trayOrder] = useState(() => shuffleArr(items));

  const graded = !!correctOrdering;
  const interactive = !disabled && !graded;
  const n = items.length;

  // Slot i → the text placed there ("" = empty). Always exactly `n` entries.
  const slots = useMemo(() => Array.from({ length: n }, (_, i) => value[i] ?? ""), [value, n]);
  const trayItems = useMemo(
    () => trayOrder.filter((text) => !slots.includes(text)),
    [trayOrder, slots],
  );

  /** Move `text` into `slotIndex`, or back to the tray when `slotIndex` is null. */
  const place = (text: string, slotIndex: number | null) => {
    if (disabled || graded) return;
    const next = [...slots];
    const from = next.indexOf(text);
    if (slotIndex == null) {
      if (from >= 0) next[from] = "";
    } else {
      const displaced = next[slotIndex];
      next[slotIndex] = text;
      // Came from another slot ⇒ swap. Came from the tray ⇒ the displaced sentence simply
      // returns to the tray (it is no longer in `slots`, so `trayItems` picks it up).
      if (from >= 0) next[from] = displaced;
    }
    onChange(next);
  };

  const onItemClick = (text: string) => {
    if (!interactive) return;
    setSelected((cur) => (cur === text ? null : text));
  };
  const onZoneClick = (slotIndex: number | null) => {
    if (!interactive || !selected) return;
    place(selected, slotIndex);
    setSelected(null);
  };
  const onDrop = (slotIndex: number | null) => (e: DragEvent) => {
    e.preventDefault();
    setOverZone(null);
    const text = e.dataTransfer.getData("text/plain");
    if (text) {
      place(text, slotIndex);
      setSelected(null);
    }
  };
  const allowDrop = (zone: string) => (e: DragEvent) => {
    if (!interactive) return;
    e.preventDefault();
    setOverZone(zone);
  };

  /** Graded state of slot i — undefined while unanswered or before grading. */
  const slotState = (i: number): "correct" | "wrong" | undefined => {
    if (!graded || slots[i] === "") return undefined;
    // Same matcher the server grades with, so colouring can never disagree (D-186).
    return answerMatches(correctOrdering![i] ?? "", slots[i]) ? "correct" : "wrong";
  };

  // Review reveal (D-216): the sentence that belongs in every slot the learner did not get
  // right — including a slot left empty. Mirrors ClassificationField's wrongCardReveals.
  const wrongSlotReveals = useMemo(() => {
    if (!graded) return [];
    return items
      .map((_, i) => {
        const expected = correctOrdering![i];
        if (!expected) return null;
        if (slots[i] !== "" && answerMatches(expected, slots[i])) return null;
        return { index: i, expected };
      })
      .filter((x): x is { index: number; expected: string } => x !== null);
  }, [graded, items, correctOrdering, slots]);

  const inviting = interactive && !!selected;

  /** One sentence chip — in a slot or in the tray. */
  const renderSentence = (text: string, state?: "correct" | "wrong") => {
    const isSel = selected === text;
    const edge =
      state === "correct"
        ? theme.palette.success.main
        : state === "wrong"
          ? theme.palette.error.main
          : isSel
            ? theme.palette.primary.main
            : theme.palette.divider;
    const tint =
      state === "correct"
        ? `rgba(${themeVars.palette.success.mainChannel} / 0.1)`
        : state === "wrong"
          ? `rgba(${themeVars.palette.error.mainChannel} / 0.1)`
          : "background.paper";
    return (
      <Box
        draggable={interactive}
        onDragStart={(e: DragEvent) => e.dataTransfer.setData("text/plain", text)}
        onClick={() => onItemClick(text)}
        sx={{
          display: "flex",
          alignItems: "flex-start",
          gap: 1,
          px: 1.25,
          py: 1,
          width: "100%",
          border: "1.5px solid",
          borderColor: edge,
          borderRadius: `${radius.sm}px`,
          bgcolor: tint,
          fontSize: { xs: "0.9rem", sm: "0.95rem" },
          lineHeight: 1.5,
          wordBreak: "break-word",
          cursor: interactive ? "grab" : "default",
          userSelect: "none",
          boxShadow: isSel
            ? `0 0 0 2px ${theme.palette.primary.main}, ${theme.shadows[4]}`
            : "none",
          transform: isSel && !reduce ? "translateY(-2px)" : "none",
          transition: `transform ${motion.fast} ${motion.ease}, box-shadow ${motion.fast} ${motion.ease}, border-color ${motion.fast} ${motion.ease}, background-color ${motion.fast} ${motion.ease}`,
          ...(interactive && {
            "&:hover": {
              borderColor: theme.palette.primary.light,
              boxShadow: theme.shadows[3],
            },
            "&:active": { cursor: "grabbing" },
          }),
        }}
      >
        {interactive ? (
          <GripIcon size={16} sx={{ mt: 0.25, color: "text.disabled", flexShrink: 0 }} />
        ) : null}
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
          <MathText text={text} />
        </Box>
        {state === "correct" ? (
          <CheckCircleIcon size={16} sx={{ mt: 0.25, color: "success.main", flexShrink: 0 }} />
        ) : state === "wrong" ? (
          <XIcon size={16} sx={{ mt: 0.25, color: "error.main", flexShrink: 0 }} />
        ) : null}
      </Box>
    );
  };

  return (
    <Box sx={{ mt: 1 }}>
      {interactive ? (
        <Typography variant="caption" sx={{ display: "block", mb: 1, color: "text.secondary" }}>
          {t("courses.quiz.orderingTapHint")}
        </Typography>
      ) : null}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
          gap: 2,
          alignItems: "start",
        }}
      >
        {/* Slots. Left column on sm+, below the tray on xs (see the tray's `order`). */}
        <Stack spacing={1}>
          {slots.map((text, i) => {
            const state = slotState(i);
            const active = overZone === `slot-${i}`;
            const empty = text === "";
            return (
              <Stack
                key={i}
                direction="row"
                sx={{ alignItems: "flex-start", gap: 1 }}
                onClick={() => onZoneClick(i)}
                onDrop={onDrop(i)}
                onDragOver={allowDrop(`slot-${i}`)}
                onDragLeave={() => setOverZone(null)}
              >
                <NumberBadge n={i + 1} sx={{ mt: 0.75, flexShrink: 0 }} />
                {empty ? (
                  <Box
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 52,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      px: 1.25,
                      border: "1.5px dashed",
                      borderColor: active
                        ? "primary.main"
                        : inviting
                          ? "primary.light"
                          : state === "wrong"
                            ? "error.main"
                            : "divider",
                      borderRadius: `${radius.sm}px`,
                      bgcolor: active ? "action.hover" : "background.default",
                      cursor: inviting ? "pointer" : "default",
                      transition: `border-color ${motion.base} ${motion.ease}, background-color ${motion.base} ${motion.ease}`,
                    }}
                  >
                    {interactive ? (
                      <Typography
                        variant="caption"
                        sx={{
                          color: selected ? "primary.main" : "text.disabled",
                          fontWeight: selected ? 600 : 400,
                        }}
                      >
                        {t(
                          selected
                            ? "courses.quiz.orderingSlotEmptyTap"
                            : "courses.quiz.orderingSlotEmpty",
                        )}
                      </Typography>
                    ) : null}
                  </Box>
                ) : (
                  <Box sx={{ flex: 1, minWidth: 0 }}>{renderSentence(text, state)}</Box>
                )}
              </Stack>
            );
          })}
        </Stack>

        {/* Tray of unplaced sentences. Also a drop target that un-places. */}
        <Box sx={{ order: { xs: -1, sm: 0 } }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, mb: 0.75 }}>
            <Typography
              variant="caption"
              sx={{
                fontWeight: 700,
                color: "text.secondary",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              {t("courses.quiz.orderingTrayLabel")}
            </Typography>
          </Stack>
          <Box
            onClick={() => onZoneClick(null)}
            onDrop={onDrop(null)}
            onDragOver={allowDrop("__tray__")}
            onDragLeave={() => setOverZone(null)}
            sx={{
              p: 1,
              minHeight: 60,
              display: "flex",
              flexDirection: "column",
              gap: 1,
              border: "1.5px dashed",
              borderColor:
                overZone === "__tray__" ? "primary.main" : inviting ? "primary.light" : "divider",
              borderRadius: `${radius.md}px`,
              bgcolor: overZone === "__tray__" ? "action.hover" : "background.default",
              cursor: inviting ? "pointer" : "default",
              transition: `border-color ${motion.base} ${motion.ease}, background-color ${motion.base} ${motion.ease}`,
            }}
          >
            {trayItems.length ? (
              trayItems.map((text) => (
                <Box key={text} sx={{ width: "100%" }}>
                  {renderSentence(text)}
                </Box>
              ))
            ) : (
              <Typography
                variant="caption"
                sx={{ color: "text.disabled", px: 1, alignSelf: "center", py: 1 }}
              >
                {t("courses.quiz.orderingTrayEmpty")}
              </Typography>
            )}
          </Box>
        </Box>
      </Box>

      {/* Review reveal: the sentence that belongs in each slot the learner missed. */}
      {wrongSlotReveals.length ? (
        <Stack spacing={0.25} sx={{ mt: 1.5 }}>
          {wrongSlotReveals.map(({ index, expected }) => (
            <Typography
              key={index}
              data-testid={`ordering-reveal-${index}`}
              variant="caption"
              component="div"
              sx={{ color: "success.main" }}
            >
              {index + 1}. <MathText text={expected} />
            </Typography>
          ))}
        </Stack>
      ) : null}
    </Box>
  );
}
```

- [ ] **Step 2: Verify the gate**

Run: `npm run lint`
Expected: no errors. If lint objects to the non-null assertions on `correctOrdering!`,
restructure with a local `const key = correctOrdering ?? []` rather than disabling the rule.
Run: `npm run build`
Expected: build completes.

- [ ] **Step 3: Commit**

```bash
git add src/app/courses/components/OrderingField.tsx
git commit -m "feat(quiz): OrderingField learner UI with slot swap + review reveal (D-254)"
```

---

## Task 8: Player wiring

**Files:**

- Modify: `src/app/courses/components/QuizQuestionItem.tsx` — `QuestionData` type (`:85-92`),
  `QResult` (`:116-140`), `unansweredKey` (new branch after `:312`, GROUP arm at `:322-324`),
  render dispatch (after `:568`)
- Modify: `src/app/courses/components/GroupField.tsx` — new branch after `:207`
- Modify: `src/app/courses/components/VideoLessonPlayer.tsx:155`

**Interfaces:**

- Consumes: `OrderingField` (Task 7), `PublicOrderingData` + `OrderingData` (Task 2),
  `QResult.correctOrdering` (Task 4), `LeafResult.correctOrdering` (Task 5).
- Produces: nothing new — this task makes the type visible to learners.

- [ ] **Step 1: Extend the client types**

In `QuizQuestionItem.tsx`, add to the `QuestionData` interface (the block ending at `:92`):

```ts
  /** Learner shape carries the shuffled texts; owner preview carries the authored order. */
  ordering?: PublicOrderingData | OrderingData;
```

and to `QResult` (`:116-140`), beside `correctClassification`:

```ts
  // ORDERING answer key: the texts in correct order.
  correctOrdering?: string[];
```

Import the two types from `@/lib/ordering-question`. Both shapes are structurally identical
here (`{ items, partialCredit }`), which is the point — see the design doc §3.2.

- [ ] **Step 2: Teach `unansweredKey` about the type**

Add after the CLASSIFICATION branch (`:307-312`):

```ts
if (q.type === "ORDERING") {
  const total = q.data?.ordering?.items.length ?? 0;
  return Array.from({ length: total }).every((_, i) => (selected[i] ?? "") !== "")
    ? null
    : "courses.quiz.unansweredError";
}
```

and inside the GROUP loop, beside the CLASSIFICATION arm at `:322-324`:

```ts
      } else if (child.type === "ORDERING") {
        const total = child.payload.ordering?.items.length ?? 0;
        done = Array.from({ length: total }).every((_, i) => (sub[i] ?? "") !== "");
```

- [ ] **Step 3: Render the type**

In the render dispatch, add a new arm after the CLASSIFICATION arm (`:557-568`) and before
the GROUP arm. **Extend this chain — do not create a second renderer** (D-183/D-187):

```tsx
        ) : q.type === "ORDERING" ? (
          q.data?.ordering ? (
            <OrderingField
              items={q.data.ordering.items}
              value={selected}
              disabled={disabled}
              onChange={(vals) => setWhole(q, vals)}
              correctOrdering={r?.correctOrdering ?? null}
              t={t}
            />
          ) : null
```

Import `OrderingField` at the top of the file.

- [ ] **Step 4: Render an ORDERING child inside a GROUP**

In `GroupField.tsx`, after the CLASSIFICATION branch (`:193-207`), reusing the **same**
component:

```tsx
if (child.type === "ORDERING") {
  const o = p.ordering;
  if (!o) return null;
  return (
    <OrderingField
      items={o.items}
      value={selected}
      disabled={disabled}
      onChange={onSelect}
      correctOrdering={cr?.correctOrdering ?? null}
      t={t}
    />
  );
}
```

Import `OrderingField` here too.

- [ ] **Step 5: Size the in-video checkpoint dialog**

`VideoLessonPlayer.tsx:155`:

```ts
const RICH_TYPES = new Set(["MATCHING", "CHART", "CLASSIFICATION", "ORDERING", "GROUP"]);
```

A two-column drag surface in the default `"sm"` dialog is unusable. Nothing else in this
file changes: `answersFor` (`:163`) passes a plain `string[]` through untouched, and the `""`
empties survive its `:false` filter with their indices intact.

- [ ] **Step 6: Verify the gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes.

- [ ] **Step 7: Commit**

```bash
git add src/app/courses/components/QuizQuestionItem.tsx src/app/courses/components/GroupField.tsx src/app/courses/components/VideoLessonPlayer.tsx
git commit -m "feat(quiz): render ORDERING in the player and inside GROUP (D-254)"
```

---

## Task 9: Authoring editor

The largest task, and the one with the known trap. `QuizEditor.tsx` is ~3963 lines; use the
line references and read each site before editing.

**Files:**

- Modify: `src/app/teach/components/QuizEditor.tsx` — draft type (`:194`), `emptyOrdering`
  (near `:203`), `baseQuestionFields` (`:219-243`), `mapWireQuestion` (`:352-362`),
  `serializeChild` (`:392-402`), type-picker guard (`:880-903`) + padlock (`:911-928`),
  top-level fields dispatch (`:988-1002`), **GROUP-child fields dispatch (`:2525-2570`)**,
  new `OrderingFields` component (after `ClassificationFields`, which ends at `:2217`),
  save blockers (`:2958-2962`, `:3504`, `:3510-3513`, `:3519-3523`), `isDirty` (`:2942-2950`),
  `save()` (`:3437-3468`)
- Modify: `src/app/teach/components/BankManager.tsx:55`

**Interfaces:**

- Consumes: `OrderingData`, `splitOrderingLines`, `duplicateItemTexts` (Task 2); the i18n
  keys from Task 6; the existing `canClassify` / `onLockedClassify` props (already threaded
  through `QuestionCard` at `:666-667`, `:690-691` — do **not** add new props).
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Draft state**

Add to the `Question` draft type (the block ending at `:194`):

```ts
// ORDERING config incl. the answer key = the array order (D-254).
ordering: OrderingData;
```

Add a constructor next to `emptyClassification` (`:203-215`):

```ts
const emptyOrdering = (): OrderingData => ({ items: [], partialCredit: true });
```

and register it in `baseQuestionFields()` (`:219-243`), beside `classification`:

```ts
  ordering: emptyOrdering(),
```

Import `OrderingData` (type), `splitOrderingLines` and `duplicateItemTexts` from
`@/lib/ordering-question`.

- [ ] **Step 2: Load a stored question into the draft**

In `mapWireQuestion`, beside the `classification:` mapping (`:352-362`):

```ts
    ordering: q.data?.ordering
      ? {
          items: [...q.data.ordering.items],
          partialCredit: q.data.ordering.partialCredit ?? true,
        }
      : emptyOrdering(),
```

- [ ] **Step 3: Serialize on save — both paths**

In `serializeChild` (`:392-402`), extend the nested ternary so an ORDERING child persists
its payload:

```ts
          : c.type === "ORDERING"
            ? { ordering: { items: c.ordering.items, partialCredit: c.ordering.partialCredit } }
```

In `save()` (`:3450-3468`), add the matching arm to the top-level ternary:

```ts
                      : q.type === "ORDERING"
                        ? {
                            ordering: {
                              items: q.ordering.items,
                              partialCredit: q.ordering.partialCredit,
                            },
                          }
```

and add `ORDERING` to the list of types that persist **no** `options` rows (`:3437-3443`):

```ts
q.type === "FILL_BLANK" ||
  q.type === "MATCHING" ||
  q.type === "CHART" ||
  q.type === "CLASSIFICATION" ||
  q.type === "ORDERING" ||
  q.type === "GROUP";
```

- [ ] **Step 4: Gate the type picker**

At the type-change handler (`:880-903`), add a guard beside the CLASSIFICATION one at `:884`
— reusing the **same** flag, since the entitlement is shared:

```ts
if (newType === "ORDERING" && !canClassify) {
  onLockedClassify();
  return;
}
```

Read `:880-890` first and copy the exact shape of the neighbouring guards (the early-return
and where `patch` is built).

Then in the padlock computation (`:912-915`):

```ts
const locked =
  (type === "CHART" && !canChart) ||
  (type === "CLASSIFICATION" && !canClassify) ||
  (type === "ORDERING" && !canClassify) ||
  (type === "GROUP" && !canGroup);
```

`canClassify` comes from `useOwnerFeature` (`:58`, `:666`) — the **owner-tier** hook. Do not
switch it to `useFeature`: a co-teacher whose own tier differs from the owner's would see
the wrong padlock (D-219).

- [ ] **Step 5: Render the fields editor — BOTH dispatch sites**

There are **two** independent fields dispatches in this file, and missing the second one is a
silent bug: an ORDERING child of a GROUP would fall through to the `else` arm and show the
teacher a _choice-options_ editor, so the payload would never be authored and every save
would fail server validation with "ordering config required".

**5a — top level.** In the fields dispatch, after the CLASSIFICATION arm (`:988-1002`):

```tsx
          ) : q.type === "ORDERING" ? (
            <Box>
              {errors.ordering ? (
                <ModernAlert severity="error" sx={{ mb: 1.5 }}>
                  {errors.ordering}
                </ModernAlert>
              ) : null}
              <OrderingFields
                q={q}
                qi={qi}
                updateQuestion={updateQuestion}
                t={t}
                onOpenMathEditor={onOpenMathEditor}
              />
            </Box>
```

`errors` is already `Record<string, string>` (`:694`), so `errors.ordering` needs no type
change.

**5b — GROUP child.** `GroupFields` has its own dispatch at `:2525-2570`. Add an arm after
the CLASSIFICATION one (`:2544-2551`), using the **same** `OrderingFields` component — a
private copy for children is exactly the bug D-187 fixed. Note the child arms take `qi={ci}`
and `updateQuestion={updateChild}`, and pass no `errors`; match the neighbours:

```tsx
              ) : child.type === "ORDERING" ? (
                <OrderingFields
                  q={child}
                  qi={ci}
                  updateQuestion={updateChild}
                  t={t}
                  onOpenMathEditor={onOpenMathEditor}
                />
```

Both arms call `OrderingFields`, which Step 6 defines — write Step 6 first if your editor
complains about the unresolved name.

- [ ] **Step 6: Write `OrderingFields`**

Add after `ClassificationFields` (which ends at `:2217`):

```tsx
/**
 * ORDERING editor (D-254): ONE textarea, one sentence per line, in the correct order.
 *
 * Newline is the separator on purpose — the CLASSIFICATION answers field splits on `,`/`;`
 * and tears a sentence containing a comma in two, which is the defect this type exists to
 * avoid. There is deliberately no per-slot naming and no second column: the array order is
 * the answer key, so the teacher pastes the paragraph once and is done.
 */
function OrderingFields({
  q,
  qi,
  updateQuestion,
  t,
  onOpenMathEditor,
}: {
  q: Question;
  qi: number;
  updateQuestion: (qi: number, patch: Partial<Question>) => void;
  t: TFn;
  onOpenMathEditor: OpenMathEditor;
}) {
  const o = q.ordering;
  const itemsRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const setO = (patch: Partial<OrderingData>) =>
    updateQuestion(qi, { ordering: { ...o, ...patch } });

  // Raw textarea text, decoupled from the normalized item list so a trailing newline is
  // not swallowed while the items are rebuilt each keystroke (same trick as
  // ClassificationFields' `texts` buffer).
  const [raw, setRaw] = useState<string | null>(null);
  const text = raw ?? o.items.join("\n");
  const setText = (next: string) => {
    setRaw(next);
    setO({ items: splitOrderingLines(next) });
  };

  const dupes = duplicateItemTexts(o.items);

  return (
    <Box>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1 }}>
        <Typography variant="caption">{t("teach.quiz.ordering.itemsLabel")}</Typography>
        <ModernHelpTooltip
          title={t("teach.quiz.ordering.hint")}
          variant="info"
          bare
          ariaLabel={t("teach.quiz.ordering.itemsLabel")}
        />
      </Stack>

      <ModernTextField
        inputRef={(el) => {
          itemsRef.current = el;
        }}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("teach.quiz.ordering.itemsPlaceholder")}
        size="small"
        fullWidth
        kind="textarea"
        minRows={5}
        slotProps={{
          input: {
            endAdornment: (
              <FormulaAdornment
                t={t}
                onFormula={() => onOpenMathEditor(text, (val) => setText(val), itemsRef.current)}
              />
            ),
          },
        }}
      />

      {/* Each line previews as its own numbered card, so a formula is checked in place
          before the learner ever sees it. */}
      <Stack spacing={0.5} sx={{ mt: 1 }}>
        {o.items.map((item, i) => (
          <Stack key={i} direction="row" sx={{ alignItems: "flex-start", gap: 1 }}>
            <NumberBadge n={i + 1} size={22} sx={{ mt: 0.25, flexShrink: 0 }} />
            <Typography variant="body2" component="div" sx={{ minWidth: 0 }}>
              <MathText text={item} />
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Typography
        variant="caption"
        sx={{ display: "block", mt: 0.5, textAlign: "right", color: "text.secondary" }}
      >
        {t("teach.quiz.ordering.itemCount", { count: o.items.length })}
      </Typography>

      {o.items.length < 2 ? (
        <ModernAlert severity="warning" sx={{ mt: 1 }}>
          {t("teach.quiz.ordering.minItemsError")}
        </ModernAlert>
      ) : null}
      {dupes.length ? (
        <ModernAlert severity="warning" sx={{ mt: 1 }}>
          {t("teach.quiz.ordering.duplicateError", { items: dupes.join(", ") })}
        </ModernAlert>
      ) : null}

      <Box
        sx={{
          mt: 1.5,
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 1.5,
          py: 0.5,
          borderRadius: `${tokens.radius.sm}px`,
          bgcolor: "primary.50",
        }}
      >
        <FormControlLabel
          sx={{ mr: 0.5 }}
          control={
            <Switch
              size="small"
              checked={o.partialCredit}
              onChange={(e) => setO({ partialCredit: e.target.checked })}
            />
          }
          label={
            <Typography variant="body2" sx={{ fontWeight: 600, color: "primary.dark" }}>
              {t("teach.quiz.ordering.partialCredit")}
            </Typography>
          }
        />
        <ModernHelpTooltip
          title={t("teach.quiz.ordering.partialCreditHint")}
          variant="info"
          bare
          ariaLabel={t("teach.quiz.ordering.partialCredit")}
        />
      </Box>
    </Box>
  );
}
```

`TFn`, `OpenMathEditor`, `FormulaAdornment`, `ModernHelpTooltip`, `ModernAlert`,
`ModernTextField`, `tokens`, `NumberBadge` and `MathText` are all already imported by this
file (they are used by `ClassificationFields`) — verify rather than adding duplicate imports.

- [ ] **Step 7: Block saving an invalid question**

Beside `fillInvalid` / `chartInvalid` (`:2958-2962`) add:

```ts
// A question with <2 sentences or duplicate texts would be rejected by the server's zod
// schema, so stop it here instead of surfacing a 400.
const orderingInvalid = questions.some(
  (q) =>
    q.type === "ORDERING" &&
    (q.ordering.items.length < 2 || duplicateItemTexts(q.ordering.items).length > 0),
);
```

Then add `orderingInvalid` to **every** place `chartInvalid` already appears as a save
blocker — the autosave effect (`:3504`), the `saveStateRef` (`:3510-3513`), the Ctrl+S
handler (`:3519-3523`) and the save button's `disabled`. Search the file for `chartInvalid`
and handle each hit; missing one leaves a path that saves invalid data.

- [ ] **Step 8: The dirty check — the known trap**

In `isDirty` (`:2864-2954`), beside the CLASSIFICATION comparison at `:2942-2947`:

```ts
if (q1.type === "ORDERING" && JSON.stringify(q1.ordering) !== JSON.stringify(q2.ordering)) {
  return true;
}
```

**This step is not optional.** `isDirty` compares fields by hand; a draft field it does not
know about leaves the Save button permanently greyed out and the teacher's change silently
unsaveable — exactly the D-253 bug. The whole-object `JSON.stringify` form is used here (as
CHART/CLASSIFICATION/GROUP do) precisely so no future field can be forgotten.

`setInitialData` (`:3479`) spreads `...q`, so the snapshot side needs no edit.

- [ ] **Step 9: Keep ORDERING out of the question bank**

`src/app/teach/components/BankManager.tsx:53-55`:

```ts
// The bank editor does not yet author CLASSIFICATION/GROUP (D-175) or ORDERING (D-254) —
// those are quiz-only for now.
const BANK_TYPES = QUESTION_TYPES.filter(
  (t) => t !== "CLASSIFICATION" && t !== "GROUP" && t !== "ORDERING",
);
```

- [ ] **Step 10: Verify the gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes.

- [ ] **Step 11: Commit**

```bash
git add src/app/teach/components/QuizEditor.tsx src/app/teach/components/BankManager.tsx
git commit -m "feat(quiz): author ORDERING questions from one line-per-sentence field (D-254)"
```

---

## Task 10: Manual verification

There are no automated tests (see Global Constraints), so this task is the only functional
proof the feature works. Do not skip it, and do not report the feature complete without
having actually seen each box below.

**Files:** none modified.

**Interfaces:** none.

- [ ] **Step 1: Apply the migration to your dev database**

Run: `npm run db:migrate:deploy`
Expected: the `20260725000000_ordering_question_type` migration applies. If your dev DB is
already ahead, confirm the enum value exists via `npm run db:studio`.

- [ ] **Step 2: Start the dev server**

Run: `npm run dev`
Open `http://localhost:3000`.

- [ ] **Step 3: Author a question as a Premium teacher**

Sign in as a **premium or ultra** teacher, open a quiz lesson under `/teach`, add a question
and pick "Sắp xếp thứ tự kéo-thả". Paste five sentences, one per line, **including at least
one with a comma inside it**. Confirm:

- the comma does **not** split that sentence into two items,
- the numbered preview under the textarea shows exactly five items,
- the Save button becomes enabled (the D-253 trap — if Save stays grey, Task 9 Step 8 is
  wrong or missing),
- Save succeeds, then reload the page and the five sentences come back in the authored
  order.

- [ ] **Step 4: Check the duplicate and minimum guards**

Make two lines identical → the duplicate warning appears and Save is blocked. Delete lines
until one remains → the minimum warning appears and Save is blocked. Undo both.

- [ ] **Step 5: Check the free-tier padlock**

Sign in as a **free** teacher and open the type picker: "Sắp xếp thứ tự kéo-thả" shows a
padlock and selecting it opens the upsell instead of switching type.

- [ ] **Step 6: Take the quiz as a student**

Sign in as an enrolled student and open the lesson. Confirm:

- the tray order differs from the authored order,
- dragging a sentence into a slot works, and **dropping onto an occupied slot swaps** the
  two rather than losing one,
- dragging a placed sentence back to the tray un-places it,
- tapping a sentence then tapping a slot places it (test with the browser in a narrow /
  mobile viewport),
- Submit is blocked while any slot is empty,
- after submitting, correct slots go green, wrong ones red, and each missed slot (including
  one left empty) shows the sentence that belonged there.

- [ ] **Step 7: Confirm the answer key does not leak**

With the student still unsubmitted, open DevTools → Network → the `GET /api/lessons/<id>/quiz`
response. Confirm `data.ordering.items` is **shuffled**, not in the authored order. Repeat for
a pooled/timed exam via `POST /api/lessons/<id>/quiz/start` — that is the second serve path
and the one most likely to have been missed.

- [ ] **Step 8: Confirm the teacher preview matches**

Back as the teacher, preview the same question. The tray must appear **scrambled**, not in
the authored order. If it appears in order, the mount shuffle in `OrderingField` is missing
(design doc §3.2) and teachers would be previewing the answer key.

- [ ] **Step 9: Check a GROUP child and an in-video checkpoint**

Add a GROUP question with an ORDERING child and confirm it renders and grades. Then add an
ORDERING checkpoint to a video lesson and confirm the checkpoint dialog opens wide enough to
use both columns.

- [ ] **Step 10: Final gate**

Run: `npm run lint`
Expected: no errors.
Run: `npm run build`
Expected: build completes.

---

## Task 11: Close-out documentation

**Files:**

- Modify: `src/app/help/content/quiz.mdx`
- Modify: `docs/changelogs.html` (append to the `DECISIONS[]` array)
- Modify: `docs/superpowers/specs/2026-07-25-ordering-question-design.md` (status line)
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\MEMORY.md` + a new memory file

- [ ] **Step 1: Document the type for teachers**

In `src/app/help/content/quiz.mdx`, add a section for the new type next to the existing
classification one. Match the surrounding voice and length; state the three things a teacher
must know: one sentence per line in the correct order, commas are safe, and partial credit
is per absolute position (a whole-block shift scores zero).

- [ ] **Step 2: Append the Decision Log entry**

Do **not** read all of `docs/changelogs.html` (~100k tokens). `Edit` the `];` tail of the
`DECISIONS[]` array to append one object, matching the shape of the existing entries (read
the last ~20 lines first to copy the exact field names). Content to record:

- **id** `D-254`
- **decision:** new `ORDERING` question type — learner drags shuffled sentences into
  numbered slots; payload at `Question.data.ordering` as `{ items, partialCredit }` where
  the array order is the answer key.
- **notes:** wire and grading copy `MATCHING` (text at the slot index via `answerMatches`),
  **not** `CLASSIFICATION` — grading by item id would leak the order, because `cid()` is a
  monotonic counter. Item texts must therefore be unique, enforced strictly (no legacy rows
  to spare). Shuffling happens twice on purpose: server-side to protect the key, and once on
  mount in `OrderingField` so the owner-preview path (`quiz/route.ts:132` returns raw data
  for an owner) does not show teachers the answer in order. Partial credit is per **absolute**
  position, so a whole-block off-by-one shift scores 0 — chosen for consistency with every
  other `partialCredit` in the codebase; adjacent-pair scoring was considered and rejected.
  Reuses the `interactive_classification` entitlement (premium+) rather than adding a feature
  key, because a new key without a production `PlanFeature` row resolves to its `false`
  registry default and would lock out paying Premium teachers. Not offered in the question
  bank. No test coverage — testing is paused (see D-245 and the 2026-07-25 directive).

- [ ] **Step 3: Flip the spec's status line**

In the design doc header, change `**Status:** approved design, not yet implemented` to
`**Status:** implemented (D-254)`.

- [ ] **Step 4: Update auto-memory**

Create a memory file `ordering-question-epic.md` in the memory directory recording only what
the repo cannot tell you: that the owner approved a new type after rejecting both zero-code
workarounds and why, the deliberate absolute-position partial-credit trade-off, the shared
entitlement decision, and the current ship state (branch, whether pushed, whether the
migration is applied to production, whether the owner has live-tested). Add a one-line
pointer to `MEMORY.md`. Link `[[test-writing-paused-debt]]` for the test debt.

- [ ] **Step 5: Refresh the knowledge graph**

Run: `graphify update .`
Expected: `Rebuilt: … nodes, … edges`.

- [ ] **Step 6: Commit**

```bash
git add src/app/help/content/quiz.mdx docs/changelogs.html docs/superpowers/specs/2026-07-25-ordering-question-design.md
git commit -m "docs: record the ORDERING question type (D-254)"
```

- [ ] **Step 7: Report, do not push**

Report to the owner: what shipped, that `lint` + `build` are green, the results of every
Task 10 check, and the two things still outstanding — the production migration
(`db:migrate:deploy` against the real database, **before** the code goes live) and the test
debt. Ask before pushing or merging.
