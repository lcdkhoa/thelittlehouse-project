# Phase 12 — Question bank & exam features — design spec

**Date:** 2026-07-04 · **Decision Log:** D-135 · **Status:** approved direction, not yet implemented
**Sell-to:** teachers.

## Problem

Questions are welded to a single quiz (`Question.quizId`, prisma/schema.prisma:617): nothing is
reusable across courses, every quiz serves the same questions in the same order to everyone, and
there is no time limit. Teachers who run real tests need a personal question bank, randomized
draws (trộn đề), and timed attempts.

## Scope (v1)

1. **Question bank** owned by a teacher (cross-course), with tags + search.
2. Quiz upgrades: **add-from-bank (copy)**, **random pool draw**, **shuffle** questions/options,
   **time limit**.
3. Docx import can target the bank (reuse the existing `quiz_import_docx` gate + parser).
4. Out of scope v1: sharing banks between teachers, bank-level analytics, versioned questions.

## Data model

Separate bank tables + **copy-on-use snapshot** semantics (editing a bank question never mutates a
live quiz — quizzes keep their own `Question` rows; simpler than making `Question.quizId` nullable
and safer for grading history):

- **`BankQuestion`** — mirrors `Question` minus quiz linkage:
  `id, ownerId (FK User cascade), prompt, type QuestionType, explanation?, points Int @default(1), data Json?, tags String[] @default([]), createdAt, updatedAt, @@index([ownerId])`.
- **`BankQuestionOption`** — mirrors `QuestionOption`: `id, bankQuestionId (FK cascade), text, isCorrect, sortOrder`.
- **`Quiz`** additions (schema.prisma:599):
  `timeLimitSeconds Int?` (null = untimed), `shuffleQuestions Boolean @default(false)`,
  `shuffleOptions Boolean @default(false)`, `poolSize Int?` (null = serve all questions; N = draw N
  random questions per attempt from the quiz's question set).
- **`QuizAttempt`** addition: `servedQuestions Json?` — ordered question ids (+ per-question option
  order when shuffled) drawn at attempt start, plus `startedAt DateTime?`. Grading MUST use this
  snapshot, not the live question list, so a timed/pooled attempt is reproducible.

Pool model note: the pool = the quiz's own `Question` rows (a teacher builds a 30-question quiz,
sets `poolSize=10`). Bank questions enter a quiz only by **copying** into `Question`/`QuestionOption`.
This avoids a join table and keeps the existing server-side grader working on `Question` unchanged.

## Attempt flow changes (`quiz/submit` route + player)

1. New `POST /api/lessons/[id]/quiz/start` → creates the attempt row, draws `servedQuestions`
   (random sample + shuffles, seeded per attempt), stamps `startedAt`, returns the sanitized
   question payload (no `isCorrect`). Existing attempt-count gate (`quiz_retries`) moves here.
2. Submit route validates: answers ⊆ servedQuestions; when `timeLimitSeconds` set, reject (or
   auto-grade what was answered — pick at build time, ask owner) submissions after
   `startedAt + timeLimit + 30s grace`. Timer UI in the player counts down; server time wins.
3. Untimed, un-pooled, un-shuffled quizzes keep the current single-shot flow (backward compatible:
   if no `start` was called and the quiz has none of the new options, accept the legacy submit).

## API

- `GET/POST /api/bank/questions`, `PATCH/DELETE /api/bank/questions/[id]` — owner-only via
  `requirePermission` (extend `Resource` with `bank_question`). List supports `q`/`tags`/`type` +
  server pagination (D-120 pattern).
- `POST /api/bank/questions/import-docx` — behind `withFeature(FEATURES.QUIZ_IMPORT_DOCX, …)`,
  reuse the existing docx parser.
- `POST /api/quizzes/[id]/from-bank` — body `{ bankQuestionIds: [] }`, copies into the quiz
  (snapshot), respects bank ownership.
- Quiz PATCH schema gains the new fields; zod in `src/lib/validation.ts`.

## Plan gates

| key                  | type                    | default (=free) | premium | ultra | category  | enforcement                                                                                        |
| -------------------- | ----------------------- | --------------- | ------- | ----- | --------- | -------------------------------------------------------------------------------------------------- |
| `question_bank_size` | number (unit "câu hỏi") | 50              | 500     | 5000  | Authoring | `requireWithin` on bank create/import (count owner's `BankQuestion`)                               |
| `quiz_random_pool`   | boolean                 | false           | true    | true  | Authoring | `requireFeature` when saving `poolSize`/`shuffleQuestions`/`shuffleOptions` (clearing never gated) |

Time limit is **free** (baseline exam hygiene — don't paywall it). Docx-into-bank rides the
existing `quiz_import_docx` gate. i18n for names (vi+en).

## UI

- **`/teach/questions`** — bank manager page: ModernTable list (tag chips, type filter, search),
  create/edit dialog reusing the existing quiz question editor components, docx import button
  (existing lock-badge pattern), usage meter "x/500 câu" via `useLimit`.
- **Quiz editor** — "Thêm từ ngân hàng" picker (multi-select, copies in); exam settings panel
  (time limit free; pool size + shuffles behind `useFeature("quiz_random_pool")` +
  `ModernPremiumFeature`).
- **Player** — countdown chip when timed; question order comes from the served snapshot.

## Suggested build order

1. Schema (+`db:generate`, migration) + registry/seed/check-feature-sync.
2. Bank CRUD API + `/teach/questions` UI + bank-size gate.
3. Copy-from-bank into quiz + docx-to-bank.
4. Attempt `start` endpoint + served-snapshot grading + timer + pool/shuffle gate.
5. Decision Log entry; blueprint doc 05 (block editor) untouched; consider one line in blueprint 01
   (database) only at phase end if the owner wants it.
