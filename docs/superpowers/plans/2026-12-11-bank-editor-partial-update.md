# Question bank editor: partial PATCH + authorable types (#42) — implementation plan

Owner decision 2026-12-11 (issue triage, accepted recommendation): use `withoutDefaults` in the bank
update schema, send `null` to clear the explanation, and drop `FILL_BLANK`/`MATCHING` from the bank
**editor's** type picker for now. Decision Log: D-490. Spec: F-015 OQ-015-1, OQ-015-2.

Skills to load: `learning-platform` (quiz conventions), `rbac` (API route), `component-reuse` (UI).

## Why

- `bankQuestionUpdateSchema` (`src/lib/validation.ts` ~line 1191) is `.partial()` over
  `bankQuestionShape`, which has `.default()` on `type`/`points`/`tags`/`options`. `.partial()` keeps the
  defaults (D-279/D-280), so every PATCH writes `type: "SINGLE_CHOICE"`, `points: 1`, `tags: []` and
  replaces the option set with `[]` when the body omits them.
- `QuestionDialog` (`src/app/teach/components/BankManager.tsx` ~line 575) sends
  `explanation: trim() || undefined`, so a cleared explanation is never cleared.
- The dialog type picker lists every `BANK_TYPES` value, including `FILL_BLANK` and `MATCHING`, but has
  no blanks/pairs editor and sends no `data`: create/edit of those types always returns 400.

## Scope

- **In:** `bankQuestionUpdateSchema`, `PATCH /api/bank/questions/[id]`, `QuestionDialog`, `bank-types.ts`,
  i18n vi + en for one new key.
- **Out:** `bankQuestionCreateSchema` and the create route (unchanged); the list filter in `BankManager`
  and `BankPickerDialog` (keep `BANK_TYPES` — imported FILL_BLANK/MATCHING rows must stay filterable and
  insertable); a blanks/pairs editor (backlog); clearing a stale `data.chart` when a CHART row changes to
  a choice type (pre-existing, not in this issue); course backup/restore.

## Tasks

### Task 1 — schema: no defaults on PATCH, nullable explanation, merged answer check

File: `src/lib/validation.ts`.

- `bankQuestionUpdateSchema = z.object({ ...withoutDefaults(bankQuestionShape), explanation:
  z.string().trim().min(1).nullable() }).partial()`. Remove its `superRefine` (the route now validates the
  merged row, Task 2). `bankQuestionCreateSchema` does not change.
- Export a helper `assertBankAnswerShape(q: { type: string; data?: unknown; options: unknown[] })` that
  runs the existing `bankQuestionRefine` through zod (for example `z.custom().superRefine(...)` or
  `z.any().superRefine(...)` + `.parse`) so a failure throws a `ZodError` (⇒ 400 via `handleApiError`)
  with the same messages/paths as today.
- Update the comment above the schema (D-279/D-280, why `withoutDefaults`, why the refine moved).

Tests (`src/lib/validation.test.ts`), RED first against the current schema:
(a) `parse({ prompt: "x" })` returns exactly `{ prompt: "x" }` — no `type`/`points`/`tags`/`options`
keys; (b) `explanation: null` parses to `null`; `explanation: ""` is rejected; (c) `parse({ type:
"MATCHING" })` succeeds at schema level (the merged check is the route's job); (d)
`assertBankAnswerShape` throws for `{ type: "MATCHING", data: { pairs: [one pair] }, options: [] }`, for
`{ type: "SINGLE_CHOICE", options: [one] }`, and passes for a valid choice and a valid FILL_BLANK. Replace
the old test "update re-validates the answer shape (zod 4 applies defaults under partial)" — its premise
is the bug.

### Task 2 — route: write only what was sent, validate the merged answer shape

File: `src/app/api/bank/questions/[id]/route.ts` (PATCH only).

- The existing lookup also selects `type`, `data` and `options: { select: { id: true } }` (only the count
  is needed by the refine).
- After parse: if the body carries `type`, `options` or `data`, call `assertBankAnswerShape({ type:
  data.type ?? existing.type, data: data.data !== undefined ? data.data : existing.data, options:
  data.options ?? existing.options })` **before** any gate or write. A body with none of the three (a
  metadata-only edit: prompt/points/tags/explanation/media) skips the check, so a legacy row whose stored
  answer is incomplete can still be renamed.
- `explanation: null` writes `null`; absent leaves it.
- Delete the `/* v8 ignore next -- defensive: ... zod-default ... */` comments: those branches are now
  reachable and must be covered by tests. Keep the `Prisma.JsonNull` ignore only if still unreachable
  (`questionDataSchema` is still not nullable).
- Keep the order: 404 → `requirePermission` → parse → merged check → media/chart gates → write.

Tests (`route.test.ts` beside the route), behaviour over mock calls (assert the `data` object given to
`bankQuestion.update` and whether options were replaced):
(a) `{ prompt }` only ⇒ 200, the update writes only `prompt`, options are **not** deleted/recreated;
(b) `{ points: 3 }` on a row with tags ⇒ tags not written; (c) `{ explanation: null }` ⇒ writes
`explanation: null`; (d) `{ type: "FILL_BLANK" }` on a SINGLE_CHOICE row with no `data` ⇒ 400, nothing
written; (e) `{ options: [one] }` on a SINGLE_CHOICE row ⇒ 400; (f) `{ options: [two, one correct] }` with
no `type` on a SINGLE_CHOICE row ⇒ 200 and the option set replaced; (g) `{ prompt, points, tags }` on an
imported MATCHING row (stored pairs) ⇒ 200, `type`/`data` untouched; (h) roles: owner 200, admin on
another teacher's question 200, other teacher 403, signed out 401, unknown id 404 (keep existing tests
if they already cover these). RED first for (a), (b), (c), (d) side-effect-free, (g).

### Task 3 — dialog: authorable types only, null to clear the explanation

Files: `src/app/teach/components/bank-types.ts`, `src/app/teach/components/BankManager.tsx`
(`QuestionDialog` only), `src/i18n/messages/vi.*` + `en.*` (find the `teach.bank` block).

- `bank-types.ts`: add `BANK_AUTHORABLE_TYPES = BANK_TYPES.filter((t) => t !== "FILL_BLANK" && t !==
  "MATCHING")` with a comment (no blanks/pairs editor yet, #42 / D-490). `BANK_TYPES` stays as it is for
  the list filter and `BankPickerDialog`.
- Type picker in `QuestionDialog` maps `BANK_AUTHORABLE_TYPES`.
- Editing a row whose `type` is not authorable (imported FILL_BLANK/MATCHING): the type field is
  `disabled` and shows that one type as its only option; below it a short helper text (new key
  `teach.bank.answerNotEditable`, vi: "Dạng câu này chỉ sửa được đề, điểm, giải thích và thẻ; đáp án giữ
  nguyên.", en: "For this question type you can edit the prompt, points, explanation and tags; the answer
  stays as it is."). Save sends **no** `type`, `options` or `data` for that row.
- Explanation: on edit send `explanation: explanation.trim() || null`; on create keep `trim() ||
  undefined` (create schema is not nullable).
- Read `src/components/ModernTextField/ModernTextField.stories.tsx` before touching the select (`disabled`,
  `helperText`). No new `Modern*` prop.

Tests (`src/app/teach/components/BankManager.test.tsx`), RED first:
(a) create dialog: picker options do not include FILL_BLANK or MATCHING; include SINGLE_CHOICE and
CHART; (b) the list type filter still offers FILL_BLANK and MATCHING; (c) edit an imported MATCHING row:
type field disabled, helper text shown, change the prompt, save ⇒ PATCH body has `prompt` and no
`type`/`options`/`data` keys; (d) edit a choice row, clear the explanation, save ⇒ body has
`explanation: null`; (e) create with an empty explanation ⇒ body has no `explanation` key.

## Gates

Vitest: `src/lib/validation.test.ts`, `src/app/api/bank/questions/**`, `src/app/teach/components/Bank*`,
plus `npm run test:i18n` (or the repo's i18n check script); `npx tsc --noEmit`; `npm run lint`. Mutation
per new test (controller).

## Docs (controller)

D-490; F-015: BR-015-3 + the UI paragraph rewritten to the new behaviour, OQ-015-1 and OQ-015-2 removed
(blanks/pairs editor recorded as out of scope in the spec's backlog/notes).
