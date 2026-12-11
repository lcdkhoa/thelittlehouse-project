# F-013 Quiz Authoring

Domain: Assessment
Status: as-is (verified 2026-12-11)

## Summary

Teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`) author quizzes on `QUIZ`, `VIDEO`, and `AUDIO` lessons through a `PUT /api/lessons/{id}/quiz` save that upserts `Quiz` and diff-updates `Question` and `QuestionOption` rows by id in a 15-second transaction (D-488), forces `Lesson.completionEnforced = true` when `required` is true, indexes JSONB media references via `syncBodyMediaRefs`, and logs `CourseEditLog`. Quizzes support nine `QuestionType` values (`SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `TRUE_FALSE`, `FILL_BLANK`, `MATCHING`, `CHART`, `CLASSIFICATION`, `ORDERING`, `GROUP`), passing score (`passingScore`), teacher-set retry cap (`maxAttempts`), retake reflection (`askRetakeReflection`), time limit (`timeLimitSeconds`), and randomized draws (`poolSize`, `shuffleQuestions`, `shuffleOptions`). Advanced capabilities on `PUT` are gated on the course owner's tier via `requireFeatureForTier`, and so are the `.docx` and `.json` imports (`import-docx`, `import-json`), which return unsaved drafts gated by `quiz_import_docx` (D-489); admin bypasses every owner-tier gate (D-487). `DELETE /api/lessons/{id}/quiz` idempotently removes the quiz and clears `QUIZ` media refs.

## Roles

| Role          | Access                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------- |
| student       | see S-013-5 (denied `PUT`/`DELETE`/import with 403; learner `GET` is covered in F-014)          |
| teacher-owner | see S-013-1, S-013-2, S-013-3, S-013-4, S-013-6, S-013-7, S-013-8                               |
| co-teacher    | see S-013-1, S-013-2, S-013-3, S-013-4, S-013-6, S-013-7 (authoring gates follow owner tier)    |
| admin         | see S-013-1, S-013-2, S-013-3, S-013-4, S-013-6, S-013-7 (bypasses the owner-tier gates, D-487) |
| teacher       | see S-013-5 (non-team teacher is denied `PUT`/`DELETE`/import with 403)                         |
| anonymous     | see S-013-9                                                                                     |

## Rules

- **BR-013-1:** `PUT /api/lessons/{id}/quiz` saves by id inside a 15-second `prisma.$transaction`: it upserts `Quiz` (`passingScore`, `required`, `timeLimitSeconds`, `shuffleQuestions`, `shuffleOptions`, `poolSize`, `maxAttempts`, optional `askRetakeReflection`), sets `Lesson.completionEnforced = true` when `required` is true, then diffs the payload against the quiz's current rows with `planQuizSave`: a payload question whose `id` belongs to THIS quiz (first claim wins) is updated in place, every column rewritten including `type` and cleared nullable fields (`null` / `JsonNull`); its options are diffed the same way within that question (kept id ⇒ update, otherwise create, leftovers deleted); a question with no id, a foreign id or a duplicate id is created; existing questions the payload does not claim are deleted (scoped to the quiz). `GROUP` `points` are computed via `groupPoints`. The response carries `questions: [{ id, optionIds }]` in payload order, which `QuizEditor` adopts only when its question list is unchanged since the request was sent. It then runs `syncBodyMediaRefs` (`source: "QUIZ"`) and `recordCourseEdit` outside the transaction. Stable ids keep an in-flight `QuizAttempt.servedQuestions`, choice answers (graded by option id) and `QuizAudioPlay` budgets valid across a teacher save (D-488). An in-flight attempt is graded against the answer key as it is at submit time (a kept question the teacher edited mid-attempt grades on its new key; a deleted option the learner picked grades wrong); submitted attempts are not regraded. Ids sent by the client are trusted only through that membership check, and both updates are additionally scoped (`quizId` / `questionId`); only top-level quiz questions and options accept `id` — the GROUP-child and bank option schemas drop it; `.docx`, JSON and bank imports reach the editor without ids.
  Evidence:
  - decision: D-23
  - decision: D-226
  - decision: D-488
  - code: src/app/api/lessons/[id]/quiz/route.ts#PUT
  - code: src/lib/quiz-save-plan.ts#planQuizSave
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT — diff-update by id (#45) › (a) payload with existing ids updates each question in place, no deleteMany, no create
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT — diff-update by id (#45) › (c) question missing from payload is deleted, and only it
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT — diff-update by id (#45) › (d) foreign id not in this quiz is created, never updated
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT — diff-update by id (#45) › (e) same id twice: first updates, second is created
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT — diff-update by id (#45) › (f) options: kept id updated, new created, removed deleted, foreign option id created
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT — diff-update by id (#45) › (g) response lists { id, optionIds } in payload order
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT — diff-update by id (#45) › (i) cleared nullable fields on a kept question and option are written as null / JsonNull
  - test: src/app/teach/components/QuizEditor.test.tsx › QuizEditor — question & option ids (#45) › load => save sends the loaded question and option ids
  - test: src/app/teach/components/QuizEditor.test.tsx › QuizEditor — question & option ids (#45) › edit during save request => returned ids are NOT adopted
  - test: src/app/teach/components/QuizEditor.test.tsx › QuizEditor — question & option ids (#45) › bank-imported questions are sent without ids even if bank payload has id
  - code: src/lib/validation.ts#quizSchema
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › upserts the quiz and returns ok
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › gates GROUP questions on the course OWNER's tier (question_groups) and stores the computed points total
- **BR-013-2:** `PUT /api/lessons/{id}/quiz` gates advanced features on the **course owner's** effective tier via `requireFeatureForTier(ctx.ownerTier, ...)` only when present in the payload (clearing or omitting them is always free): `QUIZ_RANDOM_POOL` (`poolSize > 0`, `shuffleQuestions`, or `shuffleOptions`), `QUIZ_MEDIA` (`questionsUseMedia`), `INTERACTIVE_CHART` (`questionsUseChart`), `INTERACTIVE_CLASSIFICATION` (`questionsUseClassification` or `questionsUseOrdering` — `ORDERING` shares this key per D-254), and `QUESTION_GROUPS` (`questionsUseGroup`); `timeLimitSeconds` and `maxAttempts` are ungated. An `admin` bypasses all five gates (`{ isAdmin }` from the route's `requirePermission` user, D-487), and `LessonEditorPage` builds the owner snapshot with `buildOwnerSnapshot`, so the `QuizEditor` padlocks open for an admin too. Because the check inspects the full saved payload, a downgraded owner (and any `co-teacher`, since the gate reads the owner's tier) cannot save any edit to a quiz that still holds gated content until that gated content is removed (`PUT` returns 403 `FEATURE_LOCKED`; this is the state `BR-013-5`'s `QUIZ_ADVANCED_READONLY` transfer warning predicts).
  Evidence:
  - decision: D-140
  - decision: D-203
  - decision: D-219
  - decision: D-226
  - decision: D-254
  - code: src/app/api/lessons/[id]/quiz/route.ts#PUT
  - code: src/lib/entitlements.ts#requireFeatureForTier
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › gates quiz media on the course OWNER's tier, not the editing co-teacher's
  - decision: D-487
  - code: src/lib/entitlements-core.ts#buildOwnerSnapshot
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › on a free-tier owner: admin bypasses all 5 quiz gates (200 + write); owner and co-teacher get 403 FEATURE_LOCKED
  - test: src/app/teach/lessons/[id]/page.test.tsx › LessonEditorPage (/teach/lessons/[id]) › passes admin viewer role to buildOwnerSnapshot on a free-tier owner (D-487)
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › gates CHART questions on the course OWNER's tier (interactive_chart)
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › gates CLASSIFICATION questions on the course OWNER's tier (interactive_classification)
- **BR-013-3:** `POST /api/lessons/{id}/quiz/import-docx` and `POST /api/lessons/{id}/quiz/import-json` look up `getLessonContext` (404 when missing), then call `requirePermission(req, "update", "quiz", { courseId })` (owner, `ACCEPTED` co-teacher or admin), then `requireFeatureForTier(ctx.ownerTier, FEATURES.QUIZ_IMPORT_DOCX, { isAdmin })` — the gate resolves on the course **owner's** tier (D-489), so a co-teacher's own plan does not matter; then they parse uploaded `.docx` (max 5 MB, `PK` zip magic bytes) or `.json` files into draft questions without writing to the database or recording `CourseEditLog`.
  Evidence:
  - decision: D-248
  - decision: D-489
  - code: src/app/api/lessons/[id]/quiz/import-docx/route.ts#POST
  - code: src/app/api/lessons/[id]/quiz/import-json/route.ts#POST
  - code: src/lib/entitlements.ts#requireFeatureForTier
  - test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 403 FEATURE_LOCKED when owner is on free tier
  - test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 200 for ACCEPTED co-teacher on free tier when owner is premium
  - test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 403 FEATURE_LOCKED for co-teacher on premium tier when owner is free
  - test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 200 for admin even when owner is on free tier
  - test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › 403 FEATURE_LOCKED when owner is on free tier
  - test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › 200 for admin even when owner is on free tier
  - test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › 200 for ACCEPTED co-teacher on free tier when owner is premium
  - test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › 403 FEATURE_LOCKED for co-teacher on premium tier when owner is free
  - test: src/app/teach/components/QuizEditor.owner-gate.test.tsx › QuizEditor — owner-tier gating (D-203/BUG#5 co-teacher mismatch) › QUIZ_IMPORT_DOCX: unlocks both .docx and JSON import when the owner snapshot has it, even though the actor lacks it
  - test: src/app/teach/components/QuizEditor.owner-gate.test.tsx › QuizEditor — owner-tier gating (D-203/BUG#5 co-teacher mismatch) › QUIZ_IMPORT_DOCX: locks .docx import when the owner snapshot lacks it, even though the actor has it
  - test: src/app/teach/components/QuizEditor.owner-gate.test.tsx › QuizEditor — owner-tier gating (D-203/BUG#5 co-teacher mismatch) › QUIZ_IMPORT_DOCX: locks JSON import when the owner snapshot lacks it, even though the actor has it
  - test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › parses an uploaded .docx and returns the draft quiz
  - test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › parses a valid JSON upload into wire-shaped questions
- **BR-013-4:** `DELETE /api/lessons/{id}/quiz` deletes the `Quiz` idempotently via `deleteMany` (cascading `Question` and `QuestionOption` rows), clears `QUIZ` `MediaBodyRef` entries for `lessonId` via `syncBodyMediaRefs`, and logs `CourseEditLog` (`action: "DELETE"`).
  Evidence:
  - code: src/app/api/lessons/[id]/quiz/route.ts#DELETE
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › DELETE /api/lessons/[id]/quiz › deletes the quiz idempotently
  - test: src/app/api/lessons/[id]/quiz/route.test.ts › DELETE /api/lessons/[id]/quiz › xoá ref QUIZ — ref neo theo lessonId nên KHÔNG cascade theo quiz
- **BR-013-5:** During course ownership transfer evaluation (D-265), `evaluateTransfer` emits a `QUIZ_ADVANCED_READONLY` warning whenever the course contains `QUIZ_MEDIA`, `CHART`, `CLASSIFICATION`, `ORDERING`, `GROUP`, or `QUIZ_RANDOM_POOL` content that the recipient's tier lacks, because the recipient cannot save edits to those quizzes until the gated content is removed.
  Evidence:
  - decision: D-265
  - code: src/lib/owner-transfer-core.ts#evaluateTransfer
  - test: src/lib/owner-transfer-core.test.ts › C-10: QUIZ_ADVANCED_READONLY when any advanced content lacks the matching flag
  - test: src/lib/owner-transfer-core.test.ts › includes ORDERING alongside CLASSIFICATION (same feature gate as QuizEditor)

## Scenarios

### S-013-1 Staff reads the full quiz for authoring

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` with view access (and without `?simulate=1`)
When the user calls `GET /api/lessons/{id}/quiz`
Then `staffBypass` is true and the server returns the full `Quiz` with `isCorrect`, `explanation`, `data`, and `proctor` intact (or `null` if no quiz exists yet)
Evidence:

- code: src/app/api/lessons/[id]/quiz/route.ts#GET
- code: src/lib/course-access.ts#getLessonGate
- test: src/lib/course-access.test.ts › getLessonGate › D-410: co-teacher ACCEPTED bỏ qua khoá nhóm
- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › returns the full quiz (answer key included) for the owner
- test: src/app/api/lessons/[id]/quiz/route.test.ts › GET /api/lessons/[id]/quiz › returns null when no quiz exists

### S-013-2 Staff saves or replaces a quiz when owner tier permits

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` (`requirePermission` with `{ courseId }`) and a valid `quizSchema` payload whose advanced features are enabled on the course owner's tier
When the user calls `PUT /api/lessons/{id}/quiz`
Then the quiz, questions, and options are replaced in one transaction, `Lesson.completionEnforced` is forced `true` if `required` is true, JSONB media refs and `CourseEditLog` are updated, and `{ ok: true }` is returned with 200
Evidence:

- code: src/app/api/lessons/[id]/quiz/route.ts#PUT
- code: src/lib/auth.ts#requirePermission
- test: src/lib/auth.test.ts › allows an accepted co-teacher
- test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › upserts the quiz and returns ok
- test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › gates randomized draws (pool/shuffle) on the owner tier and stores the exam fields

### S-013-3 Staff is blocked with 403 FEATURE_LOCKED when owner tier lacks an advanced quiz feature

Role: teacher-owner, co-teacher
Given a course whose owner's tier lacks `quiz_random_pool`, `quiz_media`, `interactive_chart`, `interactive_classification`, or `question_groups`
When a `teacher-owner` or `ACCEPTED` `co-teacher` saves a quiz using that feature via `PUT /api/lessons/{id}/quiz`
Then `requireFeatureForTier(ctx.ownerTier, ...)` rejects with 403 `FEATURE_LOCKED` without modifying the database; an `admin` saving the same quiz gets 200 (D-487)
Evidence:

- code: src/app/api/lessons/[id]/quiz/route.ts#PUT
- code: src/lib/entitlements.ts#requireFeatureForTier
- test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › gates quiz media on the course OWNER's tier, not the editing co-teacher's
- test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › gates GROUP questions on the course OWNER's tier (question_groups) and stores the computed points total
- test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › on a free-tier owner: admin bypasses all 5 quiz gates (200 + write); owner and co-teacher get 403 FEATURE_LOCKED

### S-013-4 Staff deletes a quiz idempotently

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When the user calls `DELETE /api/lessons/{id}/quiz`
Then the `Quiz` (if any) is deleted, `QUIZ` `MediaBodyRef` rows for the lesson are cleared, `CourseEditLog` records `DELETE`, and `{ ok: true }` is returned with 200
Evidence:

- code: src/app/api/lessons/[id]/quiz/route.ts#DELETE
- code: src/lib/auth.ts#requirePermission
- test: src/lib/auth.test.ts › allows an accepted co-teacher
- test: src/app/api/lessons/[id]/quiz/route.test.ts › DELETE /api/lessons/[id]/quiz › deletes the quiz idempotently
- test: src/app/api/lessons/[id]/quiz/route.test.ts › DELETE /api/lessons/[id]/quiz › xoá ref QUIZ — ref neo theo lessonId nên KHÔNG cascade theo quiz

### S-013-5 Students and non-team teachers are denied quiz authoring endpoints

Role: student, teacher
Given a `student` or a non-team `teacher`
When the user calls `PUT /api/lessons/{id}/quiz`, `DELETE /api/lessons/{id}/quiz`, `POST /api/lessons/{id}/quiz/import-docx`, or `POST /api/lessons/{id}/quiz/import-json`
Then `requirePermission` rejects the request with 403 (on the import routes it runs before the owner-tier feature gate)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › maps an AuthError from requirePermission to 403
- test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 403 when teacher is not on the course
- test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › 403 when teacher is not on the course

### S-013-6 Staff imports questions from .docx or .json into an unsaved draft

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` on a course whose **owner's** tier has `quiz_import_docx` (or `admin`, who bypasses the owner-tier gate)
When the user uploads a valid `.docx` to `POST /api/lessons/{id}/quiz/import-docx` or `.json` to `POST /api/lessons/{id}/quiz/import-json`
Then the server returns the parsed draft questions and warnings/errors with 200 without persisting to the database or recording `CourseEditLog`
Evidence:

- code: src/app/api/lessons/[id]/quiz/import-docx/route.ts#POST
- code: src/app/api/lessons/[id]/quiz/import-json/route.ts#POST
- code: src/lib/auth.ts#requirePermission
- test: src/lib/auth.test.ts › allows an accepted co-teacher
- test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › does not record an edit (import does not persist)
- test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › does not record an edit (import does not persist)

### S-013-7 Invalid quiz payload or invalid import file returns 400/404/413/415/422

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller
When they send an invalid `PUT` payload (e.g., empty `questions`), upload a missing/empty file (400), >5 MB file (413), non-`.docx` file (415), or corrupt/questionless `.docx` (422), or target a non-existent lesson (404)
Then the server returns the corresponding 4xx status without modifying the database
Evidence:

- test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › 400 when the questions array is empty (zod)
- test: src/app/api/lessons/[id]/quiz/route.test.ts › PUT /api/lessons/[id]/quiz › 404 when the lesson does not exist
- test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 415 when the file is not a .docx by name
- test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 422 when the parser finds no questions

### S-013-8 Owner transfer warns when recipient lacks advanced quiz features

Role: teacher-owner
Given a course containing saved `QUIZ_MEDIA`, `CHART`, `CLASSIFICATION`, `ORDERING`, `GROUP`, or `QUIZ_RANDOM_POOL` questions/settings
When `evaluateTransfer` checks a transfer to a recipient whose plan lacks the matching feature flag
Then `warnings` includes `QUIZ_ADVANCED_READONLY`
Evidence:

- decision: D-265
- code: src/lib/owner-transfer-core.ts#evaluateTransfer
- test: src/lib/owner-transfer-core.test.ts › C-10: QUIZ_ADVANCED_READONLY when any advanced content lacks the matching flag

### S-013-9 Anonymous visitors receive 401/404 on quiz authoring routes

Role: anonymous
Given an unauthenticated visitor
When the visitor calls `PUT /api/lessons/{id}/quiz`, `DELETE /api/lessons/{id}/quiz`, `POST /api/lessons/{id}/quiz/import-docx`, or `POST /api/lessons/{id}/quiz/import-json`
Then every route looks up `getLessonContext(id)` first (404 if the lesson does not exist) and otherwise returns 401 from `requirePermission`; the import feature gate runs only after the permission check (D-489)
Evidence:

- code: src/app/api/lessons/[id]/quiz/route.ts#PUT
- code: src/app/api/lessons/[id]/quiz/route.ts#DELETE
- code: src/lib/auth.ts#requirePermission
- test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 401 when signed out on a free-owner course (not FEATURE_LOCKED)
- test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 403 when teacher is not on a free-owner course (not FEATURE_LOCKED)
- test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › 401 when signed out on a free-owner course (not FEATURE_LOCKED)
- test: src/app/api/lessons/[id]/quiz/import-json/route.test.ts › POST /api/lessons/[id]/quiz/import-json › 403 when teacher is not on a free-owner course (not FEATURE_LOCKED)
- test: src/app/api/lessons/[id]/quiz/import-docx/route.test.ts › POST /api/lessons/[id]/quiz/import-docx › 404 when the lesson does not exist (even for free caller)

## Endpoints

| Method & Path                           | Purpose                                                    |
| --------------------------------------- | ---------------------------------------------------------- |
| GET /api/lessons/{id}/quiz              | Read full quiz with answer keys for staff authoring        |
| PUT /api/lessons/{id}/quiz              | Replace-all save of quiz settings, questions, and options  |
| DELETE /api/lessons/{id}/quiz           | Idempotently delete quiz and clear `QUIZ` media references |
| POST /api/lessons/{id}/quiz/import-docx | Parse `.docx` upload into an unsaved quiz draft            |
| POST /api/lessons/{id}/quiz/import-json | Parse `.json` upload into an unsaved quiz draft            |

## UI surfaces

- **teacher-owner, co-teacher, admin:** On `/teach/lessons/[id]` (`LessonEditorPage`, gated by `user.role === "admin" || isCourseTeacher`), `LessonEditor` mounts `QuizEditor` for `type === "QUIZ"` (full quiz mode) and `type === "VIDEO"` / `type === "AUDIO"` (`videoMode` checkpoints). `QuizEditor` loads and saves via `GET`/`PUT`/`DELETE /api/lessons/{id}/quiz`, shows the import toolbar (`.docx`, `.json`, bank picker) only when `enabled` is true (`!videoMode`, or in `videoMode` after toggling checkpoints on), gates advanced question types and random pool controls on `useOwnerFeature` (seeded from `OwnerEntitlementProvider` with `buildOwnerSnapshot(catalog, ownerTier, viewerRole)`, so an admin viewer sees them unlocked, D-487), and gates the `.docx`/`.json` import buttons on the same owner snapshot (`useOwnerFeature(FEATURES.QUIZ_IMPORT_DOCX)`, D-489). The bank import in `BankManager` stays on the actor's `useFeature`, because the question bank belongs to the actor.
  Evidence:
  - decision: D-261
  - code: src/app/teach/lessons/[id]/page.tsx#LessonEditorPage
  - code: src/app/teach/components/LessonEditor.tsx#LessonEditor
  - code: src/app/teach/components/QuizEditor.tsx#QuizEditor
- **student, teacher, anonymous:** None — `src/proxy.ts` guards `/teach/*` and `LessonEditorPage` returns `notFound()` when unauthenticated or when the caller is neither `admin` nor on the course teaching team.
  Evidence:
  - code: src/proxy.ts#proxy
  - code: src/app/teach/lessons/[id]/page.tsx#LessonEditorPage

## Data

- `Quiz`
- `Question`
- `QuestionOption`
- `QuestionType`
- `QuizMediaKind`
- `Lesson`
- `MediaBodyRef`
- `CourseEditLog`

## Open questions

None.
