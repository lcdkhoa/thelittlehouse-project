# F-014 Quiz Attempts & Grading

Domain: Assessment
Status: as-is (verified 2026-12-11)

## Summary

Learners take quizzes and in-video/audio lesson quizzes through `GET /api/lessons/{id}/quiz` (which strips answer keys, shuffles `ORDERING`/`MATCHING` items, deduplicates `MATCHING` `dropdown` rights per D-400, flags `mathBlanks`, and exposes review results once `COMPLETED`), `POST /api/lessons/{id}/quiz/start` (for exam quizzes with `timeLimitSeconds`, `poolSize`, `shuffleQuestions`, or `shuffleOptions`, creating a pending `QuizAttempt` with `servedQuestions` and `startedAt`), `POST /api/lessons/{id}/quiz/audio-play` (server-side play budget in `QuizAudioPlay`), and `POST /api/lessons/{id}/quiz/submit`. Server-side grading runs through `gradeQuestion` (`quiz-grade-core` + `math-answer`), enforces `Quiz.maxAttempts` (D-226) and server-side `timeLimitSeconds` (`QUIZ_TIME_EXPIRED` 409 `autoabandon`), updates `Enrollment.lastLessonId`, upserts `LessonProgress` keeping the best score across retakes (D-466, see F-008), triggers `checkAndIssueCert`, and for `QUIZ` lessons stores `QuizAttempt` (`answers`, `questionResults`, `retakeReflection`, `durationSeconds`). Mid-video checkpoint grading (`POST /api/lessons/{id}/quiz/check`) is specced in F-012.

## Roles

| Role          | Access                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-014-1, S-014-2, S-014-3, S-014-4, S-014-5, S-014-6, S-014-7, S-014-8, S-014-13, S-014-14                                                                |
| teacher-owner | see S-014-9, S-014-11 (ephemeral preview/simulate; non-preview submit denied: 403 non-exam, 400/409 exam)                                                     |
| co-teacher    | see S-014-9, S-014-11 (ephemeral preview/simulate; non-preview submit denied: 403 non-exam, 400/409 exam)                                                     |
| admin         | see S-014-9, S-014-10 (exempt from `assertLearner` on non-preview/non-simulate real attempt paths)                                                            |
| teacher       | see S-014-11, S-014-13 (denied `start`, limited `audio-play`, and non-exam `submit` with 403; 400/409 on exam `submit`; 404 on `?share=` without view access) |
| anonymous     | see S-014-12 (401 via `requireAuth`; anonymous `?share=` access was removed in D-465)                                                                         |

## Rules

- **BR-014-1:** For non-staff callers (or staff with `?simulate=1`), `GET /api/lessons/{id}/quiz` strips `isCorrect` and `explanation`, removes answer keys per type (`FILL_BLANK` `mathBlanks` + shuffled `blankOptions`, `MATCHING` `lefts`/`rights` with duplicate rights deduplicated only when `matchStyle === "dropdown"` per D-400, `CHART`, `CLASSIFICATION`, shuffled `ORDERING`, `GROUP`), attaches `audioMaxPlays`/`audioPlaysUsed` and `audioTranscript` (D-251), and includes `lastAttempt.results` only when `userProgress.status === "COMPLETED"` and `!isExamQuiz(quiz)` (D-220).
  Evidence:
  - decision: D-183
  - decision: D-216
  - decision: D-220
  - decision: D-251
  - decision: D-400
  - code: src/app/api/lessons/[id]/quiz/route.ts#GET
  - code: src/lib/matching-question.ts#assembleRights
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › strips the answer key for a learner
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › gộp đáp án trùng của MATCHING dropdown, giữ nguyên khi ở style connect
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › returns best score, attempt count and a re-graded reviewable last attempt once completed
- **BR-014-2:** For exam quizzes (`isExamQuiz(quiz)` true), `POST /api/lessons/{id}/quiz/start` enforces `assertLearner` (unless `ephemeral`), verifies `Enrollment` (403), checks `Quiz.maxAttempts` inside a `Serializable` transaction (429 when exhausted), creates a pending `QuizAttempt` (`score: null`, `servedQuestions`, `startedAt`), and returns the sanitized served questions using the same per-type stripping rules.
  Evidence:
  - decision: D-205
  - decision: D-226
  - code: src/app/api/lessons/[id]/quiz/start/route.ts#POST
  - code: src/lib/quiz-exam.ts#drawServed
  - test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › consumes an attempt and returns the served questions (answer key stripped)
  - test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › 429 when the teacher attempt cap is exhausted (D-226)
- **BR-014-3:** `POST /api/lessons/{id}/quiz/submit` grades via `gradeQuestion` (`quiz-grade-core` + `answerMatches` for math-aware normalization, never raw `trim().toLowerCase()`), enforces server-side `timeLimitSeconds` (`isAttemptOverdue` → closes pending `QuizAttempt` with `score: 0, passed: false` and throws 409 `QUIZ_TIME_EXPIRED`), checks `maxAttempts` in-transaction for legacy non-exam `QUIZ` lessons, updates `Enrollment.lastLessonId`, upserts `LessonProgress` keeping the highest score and never un-completing a `COMPLETED` lesson (D-466), snapshots `questionResults`, saves `retakeReflection` only when `askRetakeReflection && priorGradedAttempts > 0`, and triggers `checkAndIssueCert` when `COMPLETED`. For a `QUIZ` lesson the response carries the answer key (`correctOptionIds`, `correctBlanks`, `correctPairs`, `correctChart`, `correctClassification`, `correctOrdering`, `explanation`, `audioTranscript`, and the same fields of `GROUP` children) only when review is allowed — `passed`, or the lesson is `COMPLETED` after this submit (D-466), or `Lesson.optional`; ephemeral preview/simulate uses `passed || Lesson.optional`. Otherwise `redactAnswerKey` keeps only `questionId`, `correct`, `earned`, `points` (and the same per `GROUP` child) with `correctOptionIds: []`; the stored `questionResults` snapshot is unchanged. `VIDEO`/`AUDIO` checkpoint quizzes always carry the key (the player shows the review after the quiz is finalized).
  Evidence:
  - decision: D-183
  - decision: D-228
  - decision: D-225
  - decision: D-226
  - code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
  - code: src/lib/quiz-grade.ts#gradeQuestion
  - code: src/lib/quiz-grade-core.ts#blankMatches
  - code: src/lib/quiz-exam.ts#isAttemptOverdue
  - test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › grades a correct answer as 100 and marks the lesson complete
  - test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › returns 429 (no upsell) when the teacher attempt cap is reached (D-226)
  - test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — keep best result (D-466) › keeps a COMPLETED score and status when a retake scores lower
  - code: src/lib/quiz-redact.ts#redactAnswerKey
  - test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — answer-key redaction (#43) › 1. student, required QUIZ, fail, not completed before => strips answer key, keeps correct
- **BR-014-4:** `POST /api/lessons/{id}/quiz/audio-play` enforces `assertLearner`, `Enrollment` (403), and a 60/60s rate limit (`enforceRateLimit`) for limited-play audio questions (`audioMaxPlays > 0`) when `!gate.isOwnerOrAdmin`, atomically increments `QuizAudioPlay.plays` and appends to `playedAt` (capped at `PLAY_TIMELINE_CAP = 12` earliest entries) keyed by `(userId, questionId, attemptKey)`: only an exam quiz (`isExamQuiz`) on a `QUIZ` lesson is budgeted per attempt — it requires `attemptId` (400 without) and the id must be the caller's most recent `QuizAttempt` on this lesson (`orderBy: createdAt desc`; 404 `"Attempt not found"` otherwise), both before any `QuizAudioPlay` write — while every other quiz (plain `QUIZ`, `VIDEO`/`AUDIO` checkpoints) ignores any client `attemptId` and uses the lifetime key `""`; and returns 403 `AUDIO_PLAYS_EXHAUSTED` without the audio URL once `plays > maxPlays` (or 400 when the question has no audio); unlimited (`0`) and `isOwnerOrAdmin` calls return the URL without writing `QuizAudioPlay`.
  Evidence:
  - decision: D-250
  - decision: D-252
  - code: src/app/api/lessons/[id]/quiz/audio-play/route.ts#POST
  - code: src/lib/quiz-audio-plays.ts#attemptKeyOf
  - test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › enrolled student, first play: returns the url and one play left, and PERSISTS the count
  - test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › budget exhausted: 403 and NO url is handed out
  - test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST audio-play — play timeline (D-251) › trims the timeline back to the cap, keeping the earliest entries
  - test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST audio-play — per-attempt vs lifetime budget (#44) › plain QUIZ + learner's own attemptId => 200, upsert key is '', and quizAttempt.findFirst is NOT called
  - test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST audio-play — per-attempt vs lifetime budget (#44) › exam QUIZ + id of an older attempt (latest is another id) => 404, no upsert
  - test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST audio-play — per-attempt vs lifetime budget (#44) › exam QUIZ + no id => 400, no upsert
  - test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST audio-play — per-attempt vs lifetime budget (#44) › VIDEO lesson quiz with shuffleOptions: true and no attemptId => 200, key ''
- **BR-014-5:** For a non-`QUIZ` lesson (`VIDEO` or `AUDIO`) without exam settings (`QuizEditor` nulls exam fields in `videoMode`), `POST /api/lessons/{id}/quiz/submit` creates no `QuizAttempt` row, applies no `maxAttempts` cap, never raises `LessonProgress.status` to `COMPLETED` (D-466), and persists no proctoring `integrity`.
  Evidence:
  - decision: D-466
  - code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
  - test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — gate & persistence branches › keeps a VIDEO checkpoint COMPLETED and never re-gates retries

## Scenarios

### S-014-1 Student reads sanitized quiz and completed review state

Role: student
Given an authenticated `student` with view access and an unlocked module
When the student calls `GET /api/lessons/{id}/quiz`
Then the server returns the quiz with answer keys stripped, per-question audio play usage, and `lastAttempt.results` only if `userProgress.status === "COMPLETED"` and `!isExamQuiz(quiz)`
Evidence:

- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › strips the answer key for a learner
- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › never reveals the answer key before the lesson is completed
- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › does not build a review payload for an exam quiz

### S-014-2 Enrolled student starts an exam quiz attempt

Role: student
Given an enrolled `student` on an unlocked exam quiz (`isExamQuiz(quiz)` true) with remaining `maxAttempts`
When the student calls `POST /api/lessons/{id}/quiz/start`
Then a pending `QuizAttempt` (`score: null`, `servedQuestions`, `startedAt`) is created and the sanitized served questions are returned with 200
Evidence:

- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › consumes an attempt and returns the served questions (answer key stripped)
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › allows a fresh start when maxAttempts is null despite many prior attempts (D-226)

### S-014-3 Enrolled student submits quiz answers and updates progress

Role: student
Given an enrolled `student` on an unlocked quiz (with an active `attemptId` if exam)
When the student calls `POST /api/lessons/{id}/quiz/submit` within the time limit and attempt cap
Then the server grades all served questions, records the `QuizAttempt` (finalizes the pending exam attempt, or creates one for a `QUIZ` lesson), updates `Enrollment.lastLessonId` and `LessonProgress` (best score, `COMPLETED` if `isQuiz && passed`), runs `checkAndIssueCert` if completed, and returns `{ score, passed, passingScore, earned, totalPoints, results, durationSeconds, lessonCompleted }`, where `results` of a failed required `QUIZ` that is not yet `COMPLETED` carry no answer key (only `correct`/`earned`/`points` per question)
Evidence:

- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › grades a correct answer as 100 and marks the lesson complete
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › persists the submitted answers on the attempt for later review (D-220)
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — keep best result (D-466) › raises the stored score but keeps the original completedAt
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — answer-key redaction (#43) › 1. student, required QUIZ, fail, not completed before => strips answer key, keeps correct
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — answer-key redaction (#43) › 3. student, optional QUIZ, fail => answer key present
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — answer-key redaction (#43) › 4. student, required QUIZ, fail, lesson already COMPLETED (D-466) => answer key present
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — answer-key redaction (#43) › 5. student, VIDEO checkpoint, fail => answer key present

### S-014-4 Student exceeding time limit or attempt cap is rejected

Role: student
Given an enrolled `student` whose `maxAttempts` is exhausted or whose exam attempt exceeds `timeLimitSeconds + EXAM_SUBMIT_GRACE_SECONDS`
When the student calls `POST /api/lessons/{id}/quiz/start` or `POST /api/lessons/{id}/quiz/submit`
Then the server returns 429 (cap reached) or closes the pending attempt with `score: 0, passed: false` and returns 409 `QUIZ_TIME_EXPIRED`
Evidence:

- code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › 429 when the teacher attempt cap is exhausted (D-226)
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › returns 429 (no upsell) when the teacher attempt cap is reached (D-226)
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › 409 QUIZ_TIME_EXPIRED khi nộp quá hạn + grace, và KHÔNG ghi tiến độ (H2)

### S-014-5 Student claims a limited audio play on the server

Role: student
Given an enrolled `student` on an unlocked quiz question with `audioMaxPlays > 0`
When the student calls `POST /api/lessons/{id}/quiz/audio-play`
Then `QuizAudioPlay.plays` increments (scoped by `attemptKey`), `playedAt` records the timestamp up to `PLAY_TIMELINE_CAP`, and `{ url, maxPlays, playsUsed, remaining, unlimited: false }` is returned with 200 — or 403 `AUDIO_PLAYS_EXHAUSTED` without `url` once `plays > maxPlays`; on an exam `QUIZ`, an `attemptId` that is not the student's latest attempt on this lesson returns 404 and spends nothing; on a plain quiz a client `attemptId` is ignored
Evidence:

- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › enrolled student, first play: returns the url and one play left, and PERSISTS the count
- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › budget exhausted: 403 and NO url is handed out
- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST audio-play — per-attempt vs lifetime budget (#44) › exam QUIZ + id equal to the latest attempt => 200, key = that id (query scoped to userId + lessonId, ordered createdAt desc)
- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST audio-play — per-attempt vs lifetime budget (#44) › exam QUIZ + random id (no attempt at all) => 404, no upsert

### S-014-6 Unenrolled student is rejected on start, submit, and limited audio-play

Role: student
Given a `student` with view access (e.g. `PUBLIC` course) who has no `Enrollment` row
When the student calls `POST /api/lessons/{id}/quiz/start`, `POST /api/lessons/{id}/quiz/submit`, or `POST /api/lessons/{id}/quiz/audio-play` (for limited audio)
Then the server responds with 403 `"Enroll in this course to take the quiz"`
Evidence:

- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › 403 when the learner is not enrolled
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — gate & persistence branches › 403 when the learner has no enrollment (count 0)
- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › a student who is not enrolled cannot claim a play

### S-014-7 Locked module rejects student quiz read, start, submit, and audio-play with 403

Role: student
Given a `student` whose module/section/lesson is locked
When the student calls `GET /api/lessons/{id}/quiz`, `POST /api/lessons/{id}/quiz/start`, `POST /api/lessons/{id}/quiz/submit`, or `POST /api/lessons/{id}/quiz/audio-play`
Then the server responds with 403 `"This module is locked"`
Evidence:

- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › 403 when the module is locked for a non-owner
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start — gate & sparse-data branches › 403 when the module is locked for a non-owner
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — gate & persistence branches › 403 when the module is locked for a non-owner
- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › 403 when the module is locked for a non-owner

### S-014-8 Student cannot spoof ?preview=1 or ?simulate=1

Role: student
Given an enrolled `student` passing `?preview=1` or `?simulate=1`
When the student calls `GET /api/lessons/{id}/quiz`, `POST /api/lessons/{id}/quiz/start`, or `POST /api/lessons/{id}/quiz/submit`
Then `gate.isOwnerOrAdmin` is false, so `ephemeral` stays false and normal attempt tracking, caps, and persistence apply
Evidence:

- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › simulate (D-349) › HỌC SINH không đổi gì khi có/không có cờ
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start — preview (D-227) › ignores ?preview=1 for a non-owner (student) — the real attempt path still runs
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › học sinh ghi danh gắn ?simulate=1 ⇒ vẫn ghi nhận QuizAttempt và LessonProgress (ephemeral=false)

### S-014-9 Staff preview and simulate run ephemerally without persistence

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` passing `?preview=1` or `?simulate=1`
When the staff member calls `GET ?simulate=1`, `POST /start?preview=1|simulate=1`, or `POST /submit?preview=1|simulate=1`
Then `ephemeral` is true: `?simulate=1` enforces module locks and strips answer keys on `GET`, `/start` draws questions without creating a `QuizAttempt`, `/submit` grades (using `servedQuestionIds` if sent) without writing `QuizAttempt` or `LessonProgress`, and `/audio-play` short-circuits as unlimited
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/lib/course-access.test.ts › getLessonGate › D-410: co-teacher ACCEPTED bỏ qua khoá nhóm
- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › simulate (D-349) › CHỦ KHÓA mô phỏng nhận payload ĐÃ STRIP: không isCorrect, không explanation
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start — preview (D-227) › draws the served set for an owner preview without creating an attempt or requiring enrollment
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start — simulate (D-349) › không tạo QuizAttempt nào cho chủ khóa đang mô phỏng
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › chủ khoá ?simulate=1 ⇒ chấm điểm, 0 QuizAttempt, 0 LessonProgress

### S-014-10 Admin calling without ?preview=1 or ?simulate=1 takes real attempts if enrolled

Role: admin
Given an `admin` calling `POST /api/lessons/{id}/quiz/start` or `POST /api/lessons/{id}/quiz/submit` without `?preview=1` or `?simulate=1`
When `ephemeral` is false
Then `assertLearner` exempts `admin`, so the request follows the real learner path (requiring `Enrollment`, recording `QuizAttempt` and `LessonProgress`)
Evidence:

- code: src/lib/auth.ts#assertLearner
- code: src/app/api/lessons/[id]/quiz/start/route.ts#POST
- code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST

### S-014-11 Teachers are denied real attempt writes

Role: teacher-owner, co-teacher, teacher
Given a `teacher`-role user (`teacher-owner` or `co-teacher` without `?preview=1`/`?simulate=1`, or a non-team `teacher` with view access on a `PUBLIC` or invited course)
When the user calls `POST /api/lessons/{id}/quiz/start`, `POST /api/lessons/{id}/quiz/submit` on a non-exam quiz, or `POST /api/lessons/{id}/quiz/audio-play` (for a non-team teacher on limited audio)
Then `assertLearner` rejects the request with 403 `"Teachers cannot participate in courses as learners"` (note: on an exam quiz, `/submit` looks up the caller's pending `QuizAttempt` before `assertLearner`; since a teacher cannot start one, omitting `attemptId` returns 400 `"Missing attemptId for a timed/pooled quiz"` and sending any `attemptId` returns 409 `"No active attempt — start the quiz again"`)
Evidence:

- code: src/lib/auth.ts#assertLearner
- code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › maps an AuthError (teacher blocked by assertLearner) to 403
- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › teachers do not learn (D-150): assertLearner rejection propagates

### S-014-12 Anonymous visitors receive 401 on all quiz attempt endpoints

Role: anonymous
Given an unauthenticated visitor (with or without a `?share=` token)
When the visitor calls `GET /api/lessons/{id}/quiz`, `POST /api/lessons/{id}/quiz/start`, `POST /api/lessons/{id}/quiz/submit`, or `POST /api/lessons/{id}/quiz/audio-play`
Then `requireAuth` rejects with 401; anonymous `?share=` access was removed (D-465, reversing the guest part of D-398)
Evidence:

- decision: D-465
- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › không phiên ⇒ 401 kể cả có token share
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › không phiên ⇒ 401 kể cả có token share và guestTicket
- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › 401 when unauthenticated

### S-014-13 Signed-in user with ?share= token but no view access gets 404

Role: student, teacher
Given an authenticated `student` or non-team `teacher` not enrolled in a `PRIVATE` course, passing a valid `?share=` token
When the user calls `GET /api/lessons/{id}/quiz`, `POST /api/lessons/{id}/quiz/start`, or `POST /api/lessons/{id}/quiz/submit`
Then `getLessonGate` ignores the share token and returns `canView: false`, so the route responds with 404
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › có phiên, chưa ghi danh PRIVATE, ?share= hợp lệ ⇒ 404
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › có phiên, chưa ghi danh PRIVATE, ?share= hợp lệ ⇒ 404, 0 QuizAttempt
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit › có phiên, chưa ghi danh PRIVATE, ?share= hợp lệ ⇒ 404, 0 QuizAttempt

### S-014-14 Invalid quiz attempt state or non-audio question returns 400 or 409

Role: student
Given an enrolled `student`
When the student calls `POST /start` on a non-exam quiz (400 `"This quiz has no exam settings"`), `POST /submit` on an exam quiz without `attemptId` (400 `"Missing attemptId"`) or with a missing/already-graded `attemptId` (409 `"No active attempt"`), or `POST /audio-play` on a question without audio (400)
Then the server responds with 400 or 409 without recording a grade or play
Evidence:

- code: src/app/api/lessons/[id]/quiz/start/route.ts#POST
- code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
- code: src/app/api/lessons/[id]/quiz/audio-play/route.ts#POST
- test: src/app/api/lessons/[id]/quiz/start/route.test.ts › POST /api/lessons/[id]/quiz/start › 400 when the quiz has no exam settings
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — exam attempts › 400 when an exam submission omits attemptId
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › POST /api/lessons/[id]/quiz/submit — exam attempts › 409 when the pending attempt no longer exists
- test: src/app/api/lessons/[id]/quiz/audio-play/route.test.ts › POST /api/lessons/[id]/quiz/audio-play › 400 when the question has no audio on its prompt

## Endpoints

| Method & Path                          | Purpose                                                               |
| -------------------------------------- | --------------------------------------------------------------------- |
| GET /api/lessons/{id}/quiz             | Read sanitized quiz for learners, audio budgets, and completed review |
| POST /api/lessons/{id}/quiz/start      | Start an exam attempt, draw `servedQuestions`, and enforce cap        |
| POST /api/lessons/{id}/quiz/submit     | Grade answers server-side, record `QuizAttempt` and `LessonProgress`  |
| POST /api/lessons/{id}/quiz/audio-play | Claim one server-counted audio play for a limited-play question       |

## UI surfaces

- **student:** On `/courses/[slug]/learn` (`CoursePlayerPage` → `LessonPane`), `QuizRunner` mounts only when `type === "QUIZ"` and `!lesson.lock.locked` (otherwise `LockedView` renders); `preview` and `simulate` are always `false`. `QuizRunner` loads `GET /api/lessons/{id}/quiz`, gates exam quizzes behind a start screen (`POST /start` with timer countdown), enforces audio play caps via `POST /audio-play`, submits via `POST /submit`, and offers per-question review (`QuizQuestionItem`) only when `result.passed || lessonCompleted || optional` (D-228/D-466). For `VIDEO` / `AUDIO` lessons, `VideoLessonPlayer` fetches `GET /api/lessons/{id}/quiz` and renders end-of-lesson or checkpoint quizzes.
  Evidence:
  - decision: D-228
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
  - code: src/app/courses/components/QuizQuestionItem.tsx#QuizQuestionItem
  - code: src/app/courses/components/VideoLessonPlayer.tsx#VideoLessonPlayer
- **teacher-owner, co-teacher, admin:** On `/courses/[slug]/learn`, `preview = sp.preview === "1" && data.isOwnerOrAdmin` and `simulate = preview && sp.simulate === "1"`. Without `?preview=1`, `QuizRunner` runs in learner mode (`preview = false`), so `GET /api/lessons/{id}/quiz` without `simulate` returns the full payload including answer keys (`staffBypass`). With `?preview=1`, `QuizRunner` sends `?preview=1` (ephemeral); with `?preview=1&simulate=1`, `QuizRunner` sends both `?preview=1&simulate=1` (ephemeral, stripped answer keys, local audio play counter).
  Evidence:
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
- **teacher:** On viewable `PUBLIC` courses at `/courses/[slug]/learn`, `preview` and `simulate` are `false`; `QuizRunner` renders the learner view, and calling `start` or `submit` fails with 403 from `assertLearner`. On a `PRIVATE` course opened with a valid `?share=` token, a non-team `teacher` opens the player, but `GET /api/lessons/{id}/quiz` returns 404 because `getLessonGate` ignores the share token.
  Evidence:
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
  - code: src/lib/course-access.ts#getLessonGate
- **anonymous:** None — `/courses/[slug]/learn` redirects to `/login?next=…` (D-465).
  Evidence:
  - decision: D-465
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage

## Data

- `Quiz`
- `Question`
- `QuestionOption`
- `QuizAttempt`
- `QuizAudioPlay`
- `LessonProgress`
- `Enrollment`
- `MediaAsset`

## Open questions

- **OQ-014-3:** `PUT /api/lessons/{id}/quiz` replace-all save (D-23) deletes and recreates `Question` rows with new IDs (`quiz/route.ts#PUT`). Because `QuizAudioPlay.questionId` has no FK, play counts orphan and the budget resets after any teacher save; additionally, an in-flight exam attempt's `servedQuestions` no longer match the new `Question.id` values on submit, so `gradableQuestions` becomes `[]` and scores 0 (`submit/route.ts#POST`), contradicting `D-137` ("`submit` accepts `attemptId`, grades ONLY the served snapshot") and `D-250`. Tracked in #45.
  Evidence:
  - decision: D-23
  - decision: D-137
  - decision: D-250
  - code: src/app/api/lessons/[id]/quiz/route.ts#PUT
  - code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
