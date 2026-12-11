# Quiz save keeps question and option ids (#45) — implementation plan

Owner decision 2026-12-11 (issue triage): **diff-update questions by id** instead of replace-all.
Decision Log entry: D-488 (reverses the replace-all part of D-23). Specs: F-013 BR-013-1, F-014 OQ-014-3.

## Why

`PUT /api/lessons/{id}/quiz` (`src/app/api/lessons/[id]/quiz/route.ts`, transaction after the
gates) runs `tx.question.deleteMany({ where: { quizId } })` and recreates every question and option
with new ids. What breaks for learners:

- A pending exam attempt stores `servedQuestions = [{ questionId, optionIds? }]` (D-137) and is
  graded against those ids. After any teacher save they match nothing ⇒ score 0.
- Choice answers are graded by option id (`src/lib/quiz-grade.ts:216` builds `correctOptionIds`
  from `o.id`), so recreated options also break a pending answer.
- `QuizAudioPlay.questionId` and `CheckpointFirstAnswer.questionId` have no FK ⇒ play budgets and
  first answers orphan on every save (D-250).

Ids INSIDE a question are already stable: `mapWireQuestion` keeps the GROUP child id (`childId =
q.id`) and the CLASSIFICATION category/card ids from the wire. Only `Question.id` and
`QuestionOption.id` are lost, because the zod schemas strip `id` and the editor never keeps them.

## Design

Server, inside the existing `$transaction` (keep `timeout: 15000`):

1. Read the quiz's current questions: `select: { id: true, options: { select: { id: true } } }`.
2. Walk the payload in order (`qi` = new `sortOrder`). A payload question **claims** an existing row
   when its `id` belongs to THIS quiz and no earlier payload question claimed it. A claimed row is
   updated in place (every column the create path writes today, including `type`, `data`, media,
   `atSeconds`, computed GROUP `points`, `sortOrder`). Its options are diffed the same way: an
   incoming option `id` that belongs to THAT question and is unclaimed ⇒ update (`text`,
   `isCorrect`, `sortOrder`, media); otherwise ⇒ create; leftover options of that question ⇒
   delete. An unclaimed payload question (no id, a foreign id, or a duplicate id) ⇒ create, exactly
   as today; its `id` is never used.
3. Delete the existing questions that no payload question claimed (`deleteMany` with
   `id: { in: [...] }` and `quizId`).
4. Return `{ ok: true, questions: [{ id, optionIds: string[] }] }` in payload order, so the editor
   can adopt the ids of rows it just created.

An id is accepted ONLY by membership in the quiz loaded inside the transaction — never by a
`where: { id }` alone. Ids are opaque strings: `z.string().trim().min(1).max(64).optional()` on
`quizQuestionSchema` and `quizOptionSchema` (`src/lib/validation.ts`). Read every other user of those
two schemas first (GROUP children, bank, JSON import) and make sure an optional `id` changes nothing
there.

Client (`src/app/teach/components/QuizEditor.tsx`, `quiz/questionDraft.ts`):

1. Drafts gain `serverId?: string` on `Question` and on `Option`. Set them ONLY on the GET load path
   (`QuizEditor.tsx` ~line 2689, where `json.data.questions` are mapped). `.docx` / JSON import and
   the bank picker go through `mapWireQuestion` and must NOT set them. Any action that copies a
   question or an option must drop `serverId`. GROUP children and CLASSIFICATION ids are untouched.
2. The PUT body sends `id: q.serverId` and, per option, `id: o.serverId` (omitted when undefined).
3. After a successful save, adopt the returned ids — but only when the `questions` state is still
   the exact array that was sent (compare with a ref). If the teacher edited during the request,
   skip; the next save sends those questions without an id, the server creates them again and
   deletes the rows it created the first time. Correct, just not id-stable for a question born in
   that window.
4. `questionFingerprint` / the dirty check must ignore `serverId`, so adopting ids does not mark the
   editor dirty or trigger another autosave.

## Tasks

### Task 1 — schemas accept optional ids
`src/lib/validation.ts`. Tests in `src/lib/validation.test.ts`: an id is kept on question and
option; over 64 chars ⇒ 400 path; absent ⇒ still valid.

### Task 2 — PUT diff-updates by id
`src/app/api/lessons/[id]/quiz/route.ts`. Tests in its `route.test.ts` (observable on the mocked
`tx`): (a) a payload with the existing ids ⇒ `question.update` for each, no `deleteMany` of those
ids, no `question.create`; (b) a new question without id ⇒ created; (c) a question missing from the
payload ⇒ deleted, and only it; (d) a foreign id (not in this quiz) ⇒ created, never updated;
(e) the same id twice ⇒ the first updates, the second is created; (f) options: kept id ⇒ updated,
new ⇒ created, removed ⇒ deleted, an option id from ANOTHER question ⇒ created; (g) the response
lists `{ id, optionIds }` in payload order; (h) a type change on a kept id updates the row in place.
Keep every existing test green (gates, edit log, media index, GROUP points).

### Task 3 — editor keeps and sends ids
`quiz/questionDraft.ts` + `QuizEditor.tsx` as in the Design. Tests in the existing QuizEditor test
files (pick the one whose mocks fit): load ⇒ save sends the loaded ids; add a question ⇒ sent with
no id; after the response the next save sends the returned ids; an edit during the request ⇒ ids not
adopted; adopting ids does not trigger a second save / dirty state; imported (JSON/.docx/bank)
questions are sent without ids.

### Task 4 — a pending attempt survives a teacher save (proof)
One test that reproduces the issue end to end at the grading level: build `servedQuestions` from a
quiz, run the PUT diff (or its extracted helper) with an edited prompt but the same ids, then grade
the attempt against the saved rows ⇒ the score is NOT 0. If the route is too mocked for this, extract
the diff into a pure helper `planQuizSave(existing, payload)` in a new `src/lib/quiz-save-plan.ts`
(+ sibling test) that returns `{ updates, creates, deletes }`, use it from the route, and test the
scenario on the plan. Prefer the helper — it also makes Task 2 tests clearer.

## Out of scope

- `course-backup-restore.ts` still deletes and recreates questions on restore (its comment says
  "identical to the live PUT"). Note it in your final message; do not change it.
- The comment on `CheckpointFirstAnswer` in `prisma/schema.prisma` — the controller updates docs.
- No schema change, no migration.

## Gates

Vitest on every changed test file plus `src/app/api/lessons/[id]/quiz`, `src/lib/quiz-*.test.ts`,
`src/app/teach/components/QuizEditor*.test.tsx`; `npx tsc --noEmit`; `npm run lint`.
