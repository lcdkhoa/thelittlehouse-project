# ORDERING question type (drag sentences into the correct sequence) — design

**Date:** 2026-07-25
**Status:** shipped (D-254). Owner confirmed authoring/save on 2026-07-26 after the
client-validator fix; the remaining walkthrough items (drag + swap, DevTools check of both serve
paths, teacher preview, GROUP child, video checkpoint) are not individually confirmed.
**Decision Log:** D-254

## 1. Goal

Customers teaching **APTIS** need the reading task where a paragraph has been cut into
sentences and shuffled: the learner drags each sentence into the correct position to
rebuild the paragraph. The reference UI (customer's own screenshot, from a third-party
tool — `grep` over `src/` for `"Auto shuffle"` / `"Show Key"` / `"Kéo câu vào đây"`
returns nothing, so it is **not** our app) is two columns: empty numbered slots on the
left, a tray of shuffled sentences on the right.

This ships as a **new** `QuestionType` value, `ORDERING`.

## 2. Why a new type, and not a flag on CLASSIFICATION

The owner first tried the two zero-code workarounds. Both failed for reasons that are
structural, not user error:

| Workaround                                                | Why it fails                                                                                                                                                 | Evidence                                                                                                                                                                                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLASSIFICATION` with categories named "1".."5"           | The card textarea splits on **every** `,` and `;`, protecting only `$…$` math runs. A sentence containing a comma becomes two cards. No escape hatch exists. | `QuizEditor.tsx:2024` → `splitOutsideMath`; `math-answer.ts:91` `if (!inMath && (ch === "," \|\| ch === ";"))`. The placeholder confirms the field was designed for short answers: _"…ngăn cách bằng dấu , hoặc ; (VD: 150, 152; 155)"_ |
| `MATCHING` with `matchStyle: "dropdown"`, left = "1".."5" | Both columns are mandatory, so the teacher fills a meaningless left cell for every row; and the dropdown lets the same sentence be picked for two slots.     | `validation.ts:362-363` `left`/`right` both `.trim().min(1)`; `MatchingField.tsx:325-327` comment: _"duplicates are legal here"_                                                                                                        |

Bolting an `orderMode` flag onto `CLASSIFICATION` was rejected on evidence:
`classificationDataSchema` (`validation.ts:426-460`) requires `categories.min(2)` with
non-empty labels and validates every `card.categoryId` against that list. An ordering
question would have to persist N dummy categories with fake labels purely to satisfy a
schema built for a different feature. The ordering payload is strictly simpler — the
array order _is_ the answer key.

### 2.1 The correct base is MATCHING's wire, not CLASSIFICATION's

The UI is drag-and-drop (visually a sibling of `CLASSIFICATION`), but the **data layer**
must copy `MATCHING`:

- `CLASSIFICATION` wire is a JSON placement `{"card":id,"cat":id}` per placed card
  (`classification-question.ts:99-101`), graded by **card id** against the answer key
  (`classification-question.ts:148-150`).
- Reusing ids here would **leak the answer**. `cid()` is a monotonic counter
  (`QuizEditor.tsx:200-201`), so authored ids come out `item0, item1, item2…` in
  correct order. Shuffling the array while shipping those ids hands the learner the key.
- `MATCHING` instead grades **by text at index i** (`quiz-grade-core.ts:96`
  `pairMatches(p.right, given[i] ?? "")`), and ships no ids at all. Stateless, no leak.

So: **wire = `answers[qid][i]` is the text the learner placed in slot `i`** (`""` =
empty slot), exactly MATCHING's shape. `quizSubmitSchema` is
`z.record(z.string(), z.array(z.string()))` (`validation.ts:702`) — empty strings are
already legal, no schema change.

Consequence: **item texts must be unique**, or grading is ambiguous. This is the same
constraint D-249 already solved for distractors, with a helper to copy:
`duplicateRightTexts` (`matching-question.ts:110-124`), which compares through
`answerMatches` so "detected as duplicate" and "graded as correct" can never disagree.

## 3. Data model

No new tables or columns — the payload lives in `Question.data.ordering`, like every
other rich type.

```ts
// src/lib/ordering-question.ts (new, pure — no "server-only", no Prisma, no React)

/** Authoring payload. `items` is stored IN CORRECT ORDER — the array order is the key. */
export interface OrderingData {
  items: string[];
  /** true = per-slot partial credit; false = all-or-nothing. */
  partialCredit: boolean;
}

/** Served to learners: the same texts, SHUFFLED. No ids, no positions. */
export interface PublicOrderingData {
  items: string[];
  partialCredit: boolean;
}

export function stripOrdering(o: OrderingData): PublicOrderingData;
/** Texts that collide under `answerMatches` (validation) — mirrors duplicateRightTexts. */
export function duplicateItemTexts(items: string[]): string[];
/** Split a textarea into items: ONE PER LINE, trimmed, empties dropped. */
export function splitOrderingLines(raw: string): string[];
```

Grading goes in `quiz-grade-core.ts` next to `gradeMatchingPairs`, because CLAUDE.md
requires all answer comparison to route through that module:

```ts
export function gradeOrdering(
  items: string[], // correct order
  given: string[], // slot i → placed text
  partialCredit: boolean | undefined,
  points: number,
): { correct: boolean; earned: number; correctCount: number };
// slot i correct iff answerMatches(items[i], given[i] ?? "")
```

### 3.1 Partial credit is per-slot and absolute-position — and that is harsh on purpose

A learner who gets the relative order perfectly right but shifts everything down by one
slot scores **0**, not 4/5. This is a real pedagogical cost and it is a **chosen**
behaviour, not an oversight.

Rejected alternative: score adjacent pairs (how many consecutive pairs are in the right
relative order — a Kendall-tau-style measure), which forgives a whole-block shift. It was
rejected because it breaks the meaning `partialCredit` has everywhere else in this
codebase — per blank (`gradeFillBlank`, `quiz-grade-core.ts:46-62`), per pair
(`gradeMatchingPairs`, `:90-106`), per card (`gradeClassification`,
`classification-question.ts:141-154`). All three award credit per **gradable unit placed
correctly**, and for an ordering task the unit is a slot. A second, cleverer meaning of
the same checkbox would be a trap for teachers, who cannot see which rule applies.

Mitigation available to the teacher today, no code needed: leave `partialCredit` **off**
for a strict all-or-nothing task, or keep it on and accept that near-misses score low.
If teachers report the harshness in practice, adjacent-pair scoring is a self-contained
follow-up — it changes only `gradeOrdering` and would need its own decision entry.

`splitOrderingLines` splitting on newline is what fixes the comma bug: a `,` inside a
sentence is now just a character. There is no precedent for line-splitting in the repo
(`grep` over `src/lib`, `src/app/teach/components`, `src/app/api` for
`split(/\r?\n/)` → no hits), so this is a new helper — small and pure.

### 3.2 Both shapes keep the field name `items` — and both layers shuffle

`PublicOrderingData` deliberately uses the **same** field name and type as the authoring
payload. That means the renderer reads `q.data.ordering.items` on both paths and needs no
discriminator — the trick `CLASSIFICATION` already relies on, where public and authoring
payloads share `categories`/`cards` (`QuizQuestionItem.tsx:557-568`).

The shuffle then has to happen in **two** places, for two different reasons, and skipping
either one is a bug:

1. **Server (`stripOrdering`) — answer-key protection.** Without it the correct order
   ships inside `data.ordering.items` and is readable in DevTools. This is the same
   principle as the transcript note at `QuizQuestionItem.tsx:106-112`: _"a
   hidden-but-shipped transcript would be readable in DevTools"_ — there is no such thing
   as a client-side gate on an answer key.
2. **Client (`OrderingField`, once on mount) — the teacher-preview path.** Owner preview
   feeds the renderer the **raw authoring payload**, never a stripped one: the quiz GET
   route returns early for the owner —
   `if (gate.isOwnerOrAdmin) return jsonOk(responseData)` at
   `src/app/api/lessons/[id]/quiz/route.ts:132`, **before** the per-type strip at `:198`.
   The `normalizeData` comments at `QuizQuestionItem.tsx:164-178` describe the same split.
   So without a client shuffle a teacher previewing their own question would see the tray
   already in correct order while a student sees it scrambled — precisely the
   two-code-paths trap of D-213.

`MatchingField` already does exactly this and is the pattern to copy: a lazy `useState`
initialiser shuffles once on mount and stays stable across re-renders
(`MatchingField.tsx:85-95`). Re-shuffling on reload is acceptable and matches MATCHING's
existing behaviour; grading is by text at the slot index, so display order never affects
correctness.

## 4. Authoring UX (fixes the "copy twice" complaint)

One textarea per question. The teacher pastes the whole paragraph, **one sentence per
line, in the correct order**. Nothing else: no slot names, no second column, no
per-item id. Plus one checkbox, `partialCredit`, default **on** (matching
`ClassificationData.partialCredit` default at `classification-question.ts:44-45` and the
zod `.default(true)` at `validation.ts:445`).

New component `OrderingFields` in `QuizEditor.tsx`, modelled on `ClassificationFields`
(`QuizEditor.tsx:1993`), keeping its raw-text buffer trick: hold the textarea string in
local state so a trailing newline isn't swallowed while the item array is rebuilt each
keystroke (`QuizEditor.tsx:2012-2020`).

Formula insert: every answer-bearing field must offer it per D-186, so the textarea gets
the same `FormulaAdornment` + `MathPreview` treatment as the classification answers
field (`QuizEditor.tsx:2133-2146`), and every learner-facing render goes through
`MathText`.

Inline validation blocks save when: fewer than 2 items, or two items collide under
`answerMatches`. Surfaced through the existing `errors` object + `ModernAlert` pattern
(`QuizEditor.tsx:988-994`).

## 5. Learner UX

New component `src/app/courses/components/OrderingField.tsx`, built by copying
`ClassificationField`'s proven interaction model, **not** by extending it (the payloads
have nothing in common).

- **Layout:** slots left, tray right on `sm+`; stacked on `xs` with the tray first —
  the same order `ClassificationField` uses (`ClassificationField.tsx:270-312`).
- **Slots:** exactly `items.length` of them, each holding **at most one** sentence. This
  is the constraint `CLASSIFICATION` deliberately lacks — a bin there renders N cards
  (`ClassificationField.tsx:327`). The 1..N numbering is a UI label rendered from the slot
  index (`NumberBadge`, as used at `QuizQuestionItem.tsx:398`); it is never stored or sent.
- **Tray order:** shuffled once on mount via a lazy `useState` initialiser, per §3.2.
- **Drop onto an occupied slot = swap.** If the dragged sentence came from slot `j`, the
  displaced sentence moves to slot `j`; if it came from the tray, the displaced sentence
  returns to the tray. Nothing is ever silently lost.
- **Tap-to-place** (tap sentence, tap slot) alongside HTML5 drag — mandatory for touch,
  and the primary interaction per `ClassificationField.tsx:257-259`.
- **Tray** = items not currently in any slot, derived from `value`; no separate state. The
  tray is itself a drop/tap target that **un-places** a sentence, so a learner can always
  undo — the `onDrop(null)` / `onZoneClick(null)` pair at
  `ClassificationField.tsx:286-288`. Without it a placed sentence would be stuck.
- **Locked once graded:** all interaction stops when the question is disabled _or_ a
  result has arrived, matching `interactive = !disabled && !graded`
  (`ClassificationField.tsx:72-73`).
- **After grading:** each filled slot self-marks correct/wrong, and every slot the
  learner got wrong (including one left empty) reveals the sentence that belongs there.
  This is required by D-216, and mirrors the `wrongCardReveals` caption at
  `ClassificationField.tsx:441-457`.

State is derived entirely from `value: string[]` — no `useState` mirror of the answer, so
there is no desync path.

## 6. Answer-key reveal payload

`gradeQuestion` returns `correctOrdering: string[]` (the texts in correct order), added to:

- `QuestionGrade` in `quiz-grade.ts`
- `QResult` in `QuizQuestionItem.tsx:116-140`
- `LeafResult` (GROUP children) in `group-question.ts`

Serving the key only _after_ grading is the same channel `correctPairs`/
`correctClassification` already use, so the "answer hidden until submit" property is
inherited, not re-invented.

## 7. Integration surface

Every touch point, derived from where `CLASSIFICATION` appears today.

**Schema / DB**

- `prisma/schema.prisma:339-354` — add `ORDERING` to `enum QuestionType`.
- New hand-authored migration `prisma/migrations/<ts>_ordering_question_type/migration.sql`:
  `ALTER TYPE "littlehouse"."QuestionType" ADD VALUE IF NOT EXISTS 'ORDERING';`
  Non-destructive; apply with `npm run db:migrate:deploy` (pattern copied verbatim from
  `20260711000000_classification_group_question_types/migration.sql`).

**Pure libs**

- `src/lib/ordering-question.ts` — new (types, `stripOrdering`, `duplicateItemTexts`,
  `splitOrderingLines`).
- `src/lib/quiz-grade-core.ts` — add `gradeOrdering`.
- `src/lib/quiz-grade.ts:142`-style branch — dispatch `ORDERING`, return `correctOrdering`.

**Validation** (`src/lib/validation.ts`)

- `:130` `QUESTION_TYPES` — add `"ORDERING"`.
- `:426`-area — new `orderingDataSchema` (`items` min 2 max 20, each `.trim().min(1)`;
  `partialCredit` `.default(true)`; `superRefine` rejects `duplicateItemTexts`).
  Bounds: 2 is the smallest question that means anything; 20 is a generous ceiling — a
  paragraph task is typically 5–8 sentences, and nothing breaks above that except the
  usability of a very long slot column. Compare `cards.min(1).max(60)`
  (`validation.ts:443-444`), which is looser because a card is a short phrase.
  **The duplicate check is strict from day one**, unlike `duplicateRightTexts`, which
  deliberately spares pre-existing duplicate pair rights so teachers can still edit old
  questions (`matching-question.ts:104-108`). `ORDERING` is a brand-new type with no rows
  in any database, so there is no legacy data to protect and no reason to be lenient.
- `:492` `questionDataSchema` and `:549` — add `ordering:` field.
- `:519` GROUP-child branch and `:605` top-level branch — require the payload when
  `type === "ORDERING"`.
- `:785` bank-question branch — same requirement, for symmetry with CLASSIFICATION.
- `:674` area — new `questionsUseOrdering(questions)`, detecting top-level **and**
  GROUP-child ORDERING, exactly as `questionsUseClassification` does at `:674-685`.

**Serve routes (answer-key stripping — both paths, or the key leaks)**

- `src/app/api/lessons/[id]/quiz/route.ts:228` — `ORDERING` → `stripOrdering`.
- `src/app/api/lessons/[id]/quiz/start/route.ts:217` — same.
- `route.ts:300` — gate: `if (questionsUseOrdering(data.questions)) await
requireFeatureForTier(ctx.ownerTier, FEATURES.INTERACTIVE_CLASSIFICATION)`.

**GROUP support** (`src/lib/group-question.ts`)

- `:36-42` `GROUP_CHILD_TYPES` — add `"ORDERING"`.
- `:84` `LeafData` + `:133` `PublicLeafPayload` — add `ordering`.
- `:173` `stripLeaf` — add branch.
- `:260` `gradeLeaf` — add branch returning `correctOrdering`.

**Player**

- `QuizQuestionItem.tsx:307` (`unansweredKey`) — every slot must be non-empty, same rule
  as MATCHING at `:293-298`.
- `QuizQuestionItem.tsx:322` — the GROUP-child arm of the same check.
- `QuizQuestionItem.tsx:557` — render `<OrderingField>`. **Extend this dispatch only**;
  a second renderer is the bug D-183/D-187 fixed.
- `GroupField.tsx:193` — render the child through the _same_ `OrderingField`.
- `VideoLessonPlayer.tsx:155` `RICH_TYPES` — add `"ORDERING"` so the checkpoint dialog
  opens at `maxWidth="md"` (`:1206`). A two-column drag surface in a `"sm"` dialog would
  be unusable.

**Editor** (`src/app/teach/components/QuizEditor.tsx`)

- `:194` `Question` draft — add `ordering: OrderingData` (the draft shape is identical to
  the stored payload: `items` + `partialCredit`; the raw textarea string stays local to
  `OrderingFields`, mirroring the `texts` buffer at `QuizEditor.tsx:2014`). `:219`
  `baseQuestionFields()` — add `ordering: emptyOrdering()`, returning
  `{ items: [], partialCredit: true }`.
- `:352` `mapWireQuestion` — read `q.data?.ordering` back into the draft.
- `:398` `serializeChild` and `:3457` `save()` — write `{ ordering: … }`.
- `:3437-3443` — add `ORDERING` to the list of types that persist **no** `options` rows.
- `:911` type picker + `:884`-style guard — show a padlock and refuse the switch when
  the gate is closed, reusing `canClassify`.
- `:988` — render `OrderingFields`.
- `:2471` `GROUP_CHILD_TYPES.map` — inherited automatically once the constant grows.
- **`:2864` `isDirty` — add `if (q1.type === "ORDERING" && JSON.stringify(q1.ordering)
!== JSON.stringify(q2.ordering)) return true;`** next to the CLASSIFICATION line at
  `:2942-2947`. Omitting this leaves Save permanently greyed out and the change silently
  unsaveable — the exact D-253 bug, and the whole-object `JSON.stringify` form avoids
  repeating it per-field. `setInitialData` (`:3479`) spreads `...q`, so the snapshot side
  needs no edit.

**Visual identity / copy**

- `questionTypeMeta.tsx:26-38` — add
  `ORDERING: { palette: "secondary", Icon: NumberedListIcon }`. Both already exist and are
  exported (`src/components/icons/index.ts:78`); `GripIcon` (`index.ts:40`) supplies the
  per-sentence drag affordance the reference screenshot shows. All six palette values are
  already taken and duplication is precedented (`TRUE_FALSE` + `CLASSIFICATION` are both
  `secondary`, `MULTIPLE_CHOICE` + `GROUP` both `info`), so `secondary` is chosen
  deliberately: it groups the two drag-and-drop types in one colour family. The value is
  read by the lesson-stats bar (`LessonEditor.tsx:1669,1681`) and the editor card
  (`QuizEditor.tsx:736,757`).
- `src/i18n/messages/vi.ts` + `en.ts` — **both** files (hard rule):
  - `teach.quiz.types.ORDERING`
  - `teach.quiz.ordering.*` — `hint`, `itemsLabel`, `itemsPlaceholder`, `itemCount`,
    `partialCredit`, `duplicateError`, `minItemsError`
  - `courses.quiz.ordering*` — `tapHint`, `slotEmpty`, `slotEmptyTap`, `trayLabel`,
    `trayEmpty`
  - **Reword the existing `features.names.interactive_classification`**
    (`vi.ts:2464`, `en.ts:2471`) to cover both types — e.g. vi _"Câu hỏi kéo-thả (phân
    loại & sắp xếp thứ tự)"_. i18n only; the DB `Feature.name` column is unused by the UI.
- `src/app/help/content/quiz.mdx` — document the new type.

**Verified to need NO change** (checked, so nobody has to re-derive it)

- `src/app/api/lessons/[id]/quiz/check/route.ts` — the in-video required-checkpoint
  grader calls the same `gradeQuestion` (`:44-50`) and special-cases only _choice_ types
  with zero options (`:37-40`). `ORDERING` is not in `CHOICE_TYPES`, so it flows through
  once the `quiz-grade.ts` dispatch grows.
- **Course backup / restore** — `course-backup-schema.ts:52` validates the type with
  `z.enum(QUESTION_TYPES)` and `:57` the payload with `questionDataSchema`. Both are the
  shared definitions this spec already edits, so backup/restore support arrives for free.
- **Score pipeline / gradebook** — `submit/route.ts:96-100` sums `grade.earned` and `:114`
  turns it into a percentage. Fractional credit is already in use by MATCHING partial
  scoring, so per-slot fractions need nothing new.
- **`normalizeData`** (`QuizQuestionItem.tsx:155`) — not extended. Like `CLASSIFICATION`
  (`:557-568`), the ORDERING arm reads `q.data.ordering` directly; §3.2 explains why that
  is safe for both payload shapes.
- `VideoLessonPlayer.tsx:163` `answersFor` — the wire is a plain `string[]` with no
  `:false` markers, and `""` empties survive its filter with indices intact.
- `QuizRunner` — `setIndexed` already writes index-keyed answers.
- `quizSubmitSchema` (`validation.ts:702`) — `z.array(z.string())` already permits the
  `""` an empty slot sends.
- `questionsUseMedia` (`validation.ts:648`) — no ORDERING arm, since items carry no media.

**Deliberately excluded — and the edit that enforces it**

- `BankManager.tsx:55` — add `t !== "ORDERING"` to the filter, so the type never appears
  in the question bank. The bank does not author CLASSIFICATION/GROUP either.
- No per-item media (`OrderingData.items` is `string[]`). This type is for sentences.
- No separate title above the slots — the question's own `prompt` serves that role.

## 8. Entitlement

**Reuses `FEATURES.INTERACTIVE_CLASSIFICATION` (premium+). No new feature key.**

Rationale: `prisma/seed-content/plans.ts:349` (premium) and `:378` (ultra) already have
`interactive_classification: { enabled: true }`, so reuse means **zero DB work** — no
`SEED_FEATURES` entry, no matrix rows, no new `features.names.*` keys, no
`check-feature-sync` churn. Precedent: D-248 reused `quiz_import_docx` for JSON import.

This matters operationally, not just for tidiness: per CLAUDE.md, `getCatalog` builds the
feature set from `FEATURE_REGISTRY` rather than from DB rows, so a **new** key without a
matching `PlanFeature` row on production degrades to its registry default (`false`) and
would leave paying Premium teachers locked out until someone re-seeded the live database.

Server gate resolves on the **course owner's** tier via `requireFeatureForTier`
(`route.ts:301`), never the actor's — D-203/D-219, so an ACCEPTED co-teacher authoring in
an Ultra owner's course is not blocked by their own free tier.

Client gate reuses `canClassify`, which comes from `useOwnerFeature`
(`QuizEditor.tsx:58, 666`) — the owner-scoped hook D-219 mandates. Using the actor's
`useFeature` here would show a co-teacher the wrong padlock.

Accepted trade-off: the two question types now share one switch, so selling "ordering"
separately later means splitting the key and back-filling `PlanFeature` rows.

Learners are never gated: an already-authored ORDERING question renders for everyone
regardless of the owner's tier, matching the `interactive_classification` comment at
`features.ts:185-187`.

## 9. Modules and boundaries

| Unit                                    | Responsibility                                                    | Depends on                            |
| --------------------------------------- | ----------------------------------------------------------------- | ------------------------------------- |
| `ordering-question.ts`                  | payload types, strip-for-serving, duplicate detection, line split | `math-answer.ts` (`answerMatches`)    |
| `gradeOrdering` in `quiz-grade-core.ts` | slot-by-slot correctness + partial credit                         | `answerMatches`                       |
| `OrderingField.tsx`                     | the whole learner interaction; derives all state from `value`     | `MathText`, i18n `t`                  |
| `OrderingFields` in `QuizEditor.tsx`    | one textarea → `items[]`, inline validation                       | `ordering-question.ts`, `MathPreview` |

Each is independently testable: the two libs are pure, and both components take plain
props with no data fetching.

## 10. Testing

Testing is **paused** by owner directive (CLAUDE.md, 2026-07-25): do not write new tests
and do not run the suite. The quality gate for this work is `npm run build` +
`npm run lint`, both green.

Test debt this feature creates, to be paid when the pause lifts — and it must be
role-aware per D-213 (student serve path vs teacher preview path are different code):

- `ordering-question.test.ts` — strip shuffles and drops nothing; duplicate detection via
  `answerMatches`; line split keeps commas and drops blank lines.
- `gradeOrdering` — all-correct, partial, all-or-nothing, empty slots, math-bearing items,
  and one test pinning the deliberate harshness of §3.1: a whole-block off-by-one shift
  scores 0, so nobody later "fixes" it without reading the rationale.
- `OrderingField` — swap on occupied slot, tray round-trip (place then un-place),
  tap-to-place, locked after grading, post-grade reveal for a wrong slot **and** for an
  empty slot.
- Teacher preview vs student serve produce a tray in the **same** scrambled state
  (§3.2) — the D-213 regression this design is most likely to reintroduce.
- Serve routes — the answer key never ships pre-grading, on **both** `quiz` and
  `quiz/start`, and the teacher-preview path renders the same shuffled tray a student sees.
- Gate — free owner blocked, premium owner allowed, free co-teacher of a premium owner
  allowed, admin bypass.

## 11. Out of scope

- Per-item media, and any second column of labels.
- Adding `ORDERING` to the question bank.
- A dictionary / double-click-to-look-up tip (also deferred by D-253).
- Splitting the entitlement into its own `interactive_ordering` key.
- Importing ORDERING questions via the JSON or docx importers.
