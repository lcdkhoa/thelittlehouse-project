# Assessment hardening — PR A (issues #43, #44, #51, #52, #53)

Owner approved on 2026-12-11 (triage of 25 open issues, before layer-A domain 4). Five server-side
defects found while writing the as-is feature specs. Each task is **test first**: write the failing
test, run it and see it **red**, then fix, then see it green (`superpowers:test-driven-development`).

Skills to load: `rbac` (every task), `learning-platform` (Tasks 1, 2), `entitlements` (Task 3),
`database` (any Prisma query you add). No schema change, no migration.

Out of scope (do NOT do): magic-byte sniffing of uploads; a cumulative `maxFiles` count at upload
time (see Task 4); the admin bypass of owner-tier gates (that is issue #35, a later PR); any UI change.

---

## Task 1 — #43: strip the answer key when the learner may not review it

**Where:** `src/app/api/lessons/[id]/quiz/submit/route.ts`; new pure helper `src/lib/quiz-redact.ts`
(+ sibling `src/lib/quiz-redact.test.ts`).

**Rule (D-228, D-466; the client copy is `QuizRunner.tsx:650` `reviewAllowed`).** For a **QUIZ**
lesson (`quiz.lesson.type === "QUIZ"`), the response may carry the answer key only when
`reviewAllowed` is true:

- real (persisted) submit: `passed || persistedStatus === "COMPLETED" || lesson.optional`;
- ephemeral submit (owner/admin `preview=1` / `simulate=1`): `passed || lesson.optional`.

`lesson.optional` is `Lesson.optional` (`prisma/schema.prisma` ~line 847). Add it to the
`quiz.lesson` select (today it selects only `type`).

**VIDEO / AUDIO checkpoint quizzes are NOT redacted.** `VideoLessonPlayer.tsx` (~line 1255) shows
the per-question review after the quiz is finalized, pass or fail, by owner directive ("opt 3").
That behaviour stays.

**Redacted shape.** `redactAnswerKey(results)` maps every `QuestionGrade` (`src/lib/quiz-grade.ts`)
to: `questionId`, `correct`, `earned`, `points`, `correctOptionIds: []` (the field is required by the
type). It drops `correctBlanks`, `correctPairs`, `correctChart`, `correctClassification`,
`correctOrdering`, `explanation`, and the route-added `audioTranscript`. A `group` keeps
`group.children` with only `childId`, `type`, `prompt`, `correct`, `earned`, `points` of each
`LeafResult` (`src/lib/group-question.ts:224`). Everything else in the response (`score`, `passed`,
`passingScore`, `earned`, `totalPoints`, `durationSeconds`, `lessonCompleted`) is unchanged. The
persisted `questionResults` snapshot (`buildQuestionResults`) is NOT changed: teachers read it.

**Tests (route, `route.test.ts` beside the route):**

1. student, required QUIZ, fail, lesson not completed before ⇒ no answer-key field in any
   `results[]` item, `correct` still present;
2. student, required QUIZ, pass ⇒ key present (unchanged behaviour);
3. student, **optional** QUIZ, fail ⇒ key present;
4. student, required QUIZ, fail, lesson already COMPLETED (D-466) ⇒ key present;
5. student, VIDEO checkpoint, fail ⇒ key present;
6. owner preview (`preview=1`), required QUIZ, fail ⇒ no key; pass ⇒ key;
7. GROUP question on a failed required quiz ⇒ children carry no key fields.

Unit tests for `redactAnswerKey` cover every key field listed above.

## Task 2 — #44: the audio budget key must be a real attempt of this learner

**Where:** `src/app/api/lessons/[id]/quiz/audio-play/route.ts`.

**Rule (D-250: "the client never decides, and does not get a fresh budget").** On the real-learner
path (after `assertLearner` + enrollment, before the `quizAudioPlay.upsert`):

- `attemptId` present ⇒ it must name a `QuizAttempt` with `id = attemptId`, `userId = user.id`,
  `lessonId = id` (pending **or** graded — after submit the result screen can still render the
  player with the same id). Not found ⇒ `jsonError(404, "Attempt not found")`, and **no**
  `quizAudioPlay` write.
- `attemptId` absent on an **exam** quiz (`isExamQuiz` from `src/lib/quiz-exam.ts`) ⇒
  `jsonError(400, "Missing attemptId for a timed/pooled quiz")` (same text as quiz submit), no write.
  Load the four exam fields with the question (`quiz: { select: { timeLimitSeconds, poolSize,
shuffleQuestions, shuffleOptions } }`). Reason: without this, omitting the id falls back to the
  lifetime budget `""`, which is one extra budget.
- `attemptId` absent on a non-exam quiz ⇒ unchanged (lifetime key `""`).
- Owner/admin and unlimited questions keep the early return (unchanged, before these checks).

**Tests:** random id ⇒ 404 + no upsert; another user's attempt ⇒ 404; another lesson's attempt ⇒
404; own pending attempt ⇒ 200 with the budget of that attempt; own graded attempt ⇒ 200; exam quiz
with no id ⇒ 400 + no upsert; plain quiz with no id ⇒ 200 (unchanged); owner and admin ⇒ unlimited
(unchanged).

## Task 3 — #51: the assignment cap also applies when PATCH turns a lesson into an ASSIGNMENT

**Where:** `src/app/api/lessons/[id]/route.ts` (PATCH). The create path to mirror is
`src/app/api/modules/[id]/lessons/route.ts:31-42`.

**Rule (D-135, D-203).** When `data.type === "ASSIGNMENT"` and the lesson's **current** type is not
`ASSIGNMENT`, count the ASSIGNMENT lessons of the course and call
`requireWithinForTier(ctx.ownerTier, FEATURES.MAX_ASSIGNMENTS_PER_COURSE, used)` **before**
`prisma.lesson.update`. Owner's tier, never the actor's. A PATCH that keeps an existing ASSIGNMENT
as ASSIGNMENT is not counted against itself. Read the current type with a narrow
`findUnique({ select: { type: true } })`.

Admin: `requireWithinForTier` has no admin bypass today, same as the create path. Keep it that way
here (issue #35 decides admin bypass for all owner-tier gates).

**Tests:** owner, READING → ASSIGNMENT at the cap ⇒ 403 `FEATURE_LOCKED`, lesson not updated, no
`Assignment` row; under the cap ⇒ 200 + `Assignment` upserted; ASSIGNMENT → ASSIGNMENT at the cap ⇒
200; ACCEPTED co-teacher on a course whose owner's tier is at the cap ⇒ 403 (owner tier wins); a
PATCH with no `type` at the cap ⇒ 200 (not counted).

## Task 4 — #52: no upload after the deadline or after grading

**Where:** `src/app/api/lessons/[id]/submissions/upload/route.ts`. The rules to mirror are in
`src/app/api/lessons/[id]/submissions/route.ts:160-163` (deadline) and `:218-224` (GRADED).

**Rule.** After the assignment is loaded and **before** `req.formData()` (so no body is read and no
R2 object is written):

- `const dueAt = resolveDueAt(assignment.dueAt, gate.lessonOverride)`; `dueAt && !assignment.allowLate
&& new Date() > dueAt` ⇒ `jsonError(403, "The due date has passed")`;
- an existing `Submission` (`assignmentId_userId`) with `status === "GRADED"` ⇒
  `jsonError(409, "This submission has already been graded")`.

Keep the same messages as submit so the client shows the same text.

**Not in this task:** a cumulative `maxFiles` count. There is no server-side draft: files stay on the
client until submit, and submit already enforces `maxFiles` (`submissions/route.ts:185`). Counting
would mean listing R2 objects. Uploads stay bounded by the existing rate limit (20/60 s). The
controller records this on the issue.

**Tests:** past due, `allowLate=false` ⇒ 403 and `uploadSubmissionFile` not called; past due,
`allowLate=true` ⇒ 200; class override moves the due date into the future ⇒ 200; existing GRADED ⇒
409 and no upload; existing RETURNED ⇒ 200; existing SUBMITTED ⇒ 200; teacher ⇒ 403 (unchanged).

## Task 5 — #53: the CSV export uses the same formula-injection sanitiser as xlsx

**Where:** `src/lib/gradebook.ts#gradebookToCsv`; `sanitizeExcelText` lives in
`src/lib/classroom-excel.ts:34`.

`classroom-excel.ts` imports `gradebook.ts`, so `gradebook.ts` must NOT import `classroom-excel.ts`
(cycle, and it would pull `exceljs`). Move `sanitizeExcelText` unchanged into a new pure module
`src/lib/spreadsheet-sanitize.ts` (no `server-only`, no imports) with a sibling test. In
`classroom-excel.ts`, import it from there and keep `export { sanitizeExcelText }` so existing
imports keep working.

In `gradebookToCsv`, run `sanitizeExcelText` on every **text** cell (header titles, student name,
email) before the CSV escaping. Numeric score cells stay numbers.

**Tests:** a student name `=HYPERLINK("http://x","y")` and a lesson title `+cmd` come out prefixed
with `'` and still CSV-quoted where needed; `@`, `-`, tab, CR leading characters are prefixed;
scores stay bare numbers; an ordinary name is unchanged. Route test: owner CSV export of a class
whose student name starts with `=` ⇒ the body carries `'=`.

---

## Gates (implementer runs them; the controller re-runs them)

- `npx vitest run <every changed or new test file>` green;
- `npx tsc --noEmit` clean; `npm run lint` clean;
- `npx prettier --write <changed files>` only.

Controller after implementation: mutation check for each new test, `npm run docs:api` (commit the
diff if any), update the four feature specs (F-014 OQ-014-1/2, F-017 OQ-017-2, F-018 OQ-018-1,
F-020 OQ-020-2) to the new behaviour, one Decision Log entry, reviewer (4 lenses).
