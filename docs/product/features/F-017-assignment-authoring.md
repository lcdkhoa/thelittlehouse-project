# F-017 Assignment Authoring

Domain: Assessment
Status: as-is (verified 2026-12-11)

## Summary

Every `ASSIGNMENT` lesson receives a 1:1 `Assignment` configuration row (auto-upserted when a lesson is created as or switched to `ASSIGNMENT` via `POST /api/modules/{id}/lessons` or `PATCH /api/lessons/{id}`, and never deleted when switching away, D-255). Teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`) configure `maxPoints`, `dueAt`, `allowLate`, `askRevisionReason`, `submissionTypes` (`TEXT` and/or `FILE`), `maxFileSizeMB`, `maxFiles`, and either a `rubric` (gated on the course owner's `grading_rubric` entitlement via `requireFeatureForTier`) or up to 20 `questions` (`SHORT`, `LONG`, or `CHOICE` per D-256 and D-420) via `PUT /api/lessons/{id}/assignment`, or remove the configuration with `DELETE /api/lessons/{id}/assignment`. Learners read the configuration through `GET /api/lessons/{id}/assignment` (which resolves class-level `dueAt` overrides and strips `sample`/`explanation` into `hasAnswerKey`) and fetch answer keys separately via `GET /api/lessons/{id}/assignment/hints` once `hintsUnlocked` is true (submitted, permanently closed past `dueAt` with `allowLate: false`, or staff).

## Roles

| Role          | Access                                                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-017-5, S-017-6, S-017-7, S-017-9, S-017-10 (read config with stripped keys; unlock hints only after submit or permanent close; denied writes) |
| teacher-owner | see S-017-1, S-017-2, S-017-3, S-017-4, S-017-8 (read/write/delete assignment config and read hints)                                                |
| co-teacher    | see S-017-1, S-017-2, S-017-3, S-017-4, S-017-8, S-017-9 (via `requirePermission` / `getLessonGate`; rubric gated on owner tier)                    |
| admin         | see S-017-1, S-017-2, S-017-3, S-017-4, S-017-8 (bypasses `requirePermission` and the owner-tier gates, D-487)                          |
| teacher       | see S-017-6, S-017-9, S-017-10 (non-team `teacher` denied `PUT`/`DELETE`; `GET` follows `canView` and strips keys)                                  |
| anonymous     | see S-017-11 (401 via `requireAuth` on `GET`, or 401 via `requirePermission` on `PUT`/`DELETE` after lesson lookup)                                 |

## Rules

- **BR-017-1:** An `ASSIGNMENT` lesson receives a default `Assignment` row on creation (`POST /api/modules/{id}/lessons`) and on any `PATCH /api/lessons/{id}` where `updated.type === "ASSIGNMENT"` (switching away never deletes the row), while `DELETE /api/lessons/{id}/assignment` removes the row (leaving no `Assignment` until the next `PATCH` or `PUT`, cascading `Submission` and `SubmissionVersion` rows in Postgres while leaving R2 objects intact; no UI calls `DELETE`). `MAX_ASSIGNMENTS_PER_COURSE` (`requireWithinForTier(ctx.ownerTier, …, { isAdmin })`: the owner's tier for owner and co-teacher, while an `admin` is never capped, D-487) is enforced on `POST /api/modules/{id}/lessons` and on `PATCH /api/lessons/{id}` when it changes a lesson that is not yet `ASSIGNMENT` to `type: "ASSIGNMENT"` (403 `FEATURE_LOCKED` before the lesson is updated); a PATCH on a lesson that is already `ASSIGNMENT` is not counted against itself.
  Evidence:
  - decision: D-135
  - decision: D-203
  - decision: D-255
  - code: src/app/api/modules/[id]/lessons/route.ts#POST
  - code: src/app/api/lessons/[id]/route.ts#PATCH
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — assignment cap (#51) › owner, READING -> ASSIGNMENT at the cap => 403 FEATURE_LOCKED, lesson not updated, no Assignment row
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — assignment cap (#51) › ASSIGNMENT -> ASSIGNMENT at the cap => 200 (not counted against itself)
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — assignment cap (#51) › ACCEPTED co-teacher on a course whose owner tier is at the cap => 403 (owner tier wins)
  - decision: D-487
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — assignment cap (#51) › admin on a free-tier owner at the cap => 200 and Assignment upserted
  - test: src/app/api/modules/[id]/lessons/route.test.ts › POST /api/modules/[id]/lessons › on a free-tier owner at the cap: admin bypasses max_assignments_per_course (201 + write); owner and co-teacher get 403 FEATURE_LOCKED
  - test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › requireWithinForTier opts into admin bypass only when { isAdmin: true }
- **BR-017-2:** `PUT /api/lessons/{id}/assignment` authorizes via `getLessonContext` (404 if missing) followed by `requirePermission(req, "update", "assignment", { courseId: ctx.courseId })` (allowing `teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`), parses `assignmentSchema`, replaces the entire `Assignment` config (omitted fields reset to `maxPoints: 100`, `allowLate: true`, `maxFileSizeMB: 10`, `maxFiles: 3`, `dueAt: null`, `rubric: null`, `questions: null`; only `askRevisionReason` is partial so omitting it leaves the stored flag untouched), and records a `COURSE` edit log entry (`targetType: "ASSIGNMENT"`, `action: "UPDATE"`).
  Evidence:
  - code: src/app/api/lessons/[id]/assignment/route.ts#PUT
  - code: src/lib/auth.ts#requirePermission
  - code: src/lib/validation.ts#assignmentSchema
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › upserts a config without a rubric (no feature gate)
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › course edit log on /api/lessons/[id]/assignment › PUT records UPDATE ASSIGNMENT with lessonId
- **BR-017-3:** On `PUT /api/lessons/{id}/assignment`, a non-null `rubric` gates on `requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC, { isAdmin })` (owner and co-teacher resolve on the owner's tier; `admin` bypasses, D-487; clearing `rubric` to `null` is never gated), requires unique trimmed criterion titles whose `maxPoints` sum to `data.maxPoints`, and is mutually exclusive with non-empty `questions` (400 if both are sent); `questions` (up to `MAX_ASSIGNMENT_QUESTIONS = 20`) require unique `id` values and `questionPointsSum(questions) === data.maxPoints`.
  Evidence:
  - decision: D-256
  - code: src/app/api/lessons/[id]/assignment/route.ts#PUT
  - code: src/lib/entitlements.ts#requireFeatureForTier
  - code: src/lib/validation.ts#rubricSchema
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › gates a rubric behind grading_rubric and validates the points sum
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › returns 400 when both questions and a rubric are provided
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › returns 400 when rubric criteria do not sum to maxPoints
- **BR-017-4:** Each question in `Assignment.questions` supports `inputKind` `"SHORT" | "LONG" | "CHOICE"` (all manually graded, no auto-grading), optional warning-only `minWords`/`maxWords` and `minChars`/`maxChars`, public `context` and pre-submit `hint`, and secret `sample`/`explanation`; `CHOICE` questions require `choice` (`multiple`, 2–12 unique-id `options`, `allowOther`, optional `otherLabel`/`explainLabel`) with `minChars`/`maxChars <= MAX_CHOICE_TEXT_CHARS` (10000) when `explainLabel` is set, and are ungated on all plans.
  Evidence:
  - decision: D-256
  - decision: D-420
  - decision: D-422
  - code: src/lib/assignment-questions.ts#ASSIGNMENT_INPUT_KINDS
  - code: src/lib/validation.ts#assignmentSchema
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › T-11: the teaching team saves a CHOICE question and its config reaches the DB intact
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › T-11: a CHOICE question without its config ⇒ 400, nothing saved
- **BR-017-5:** `GET /api/lessons/{id}/assignment` requires `requireAuth` and `getLessonGate` (`canView` 404, non-owner `lock.locked` 403), returning `null` if no `Assignment` row exists; for `gate.isOwnerOrAdmin` it returns the raw row (course `dueAt`, full `questions` including `sample`/`explanation`), whereas for non-staff callers it resolves class-specific `dueAt` via `resolveDueAt(assignment.dueAt, gate.lessonOverride)` and strips `sample`/`explanation` via `stripQuestionHints` (emitting `hasAnswerKey: boolean` only).
  Evidence:
  - decision: D-256
  - decision: D-426
  - code: src/app/api/lessons/[id]/assignment/route.ts#GET
  - code: src/lib/assignment-questions.ts#stripQuestionHints
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › GET /api/lessons/[id]/assignment › strips sample and explanation from questions for a student
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › GET /api/lessons/[id]/assignment › P3-2: học sinh thấy hạn của lớp; giáo viên thấy hạn khoá
- **BR-017-6:** `GET /api/lessons/{id}/assignment/hints` enforces `requireAuth` and `getLessonGate` (`canView` 404, non-owner `lock.locked` 403), filters `questions` to those with `sample` or `explanation` (never the public `hint` field), returns `{ available: false, locked: true, hints: [] }` when none exist, and unlocks (`locked: false, hints: [...]`) via `hintsUnlocked` when `gate.isOwnerOrAdmin`, any `Submission` row exists (including `SUBMITTED`/`RETURNED` while resubmittable — `D-427` hides the under-question key only on the client and records owner acceptance for the hints rail tab), or `resolvedDueAt != null && !allowLate && now > resolvedDueAt`; additionally, `GET /api/submissions/{id}` returns raw `assignment.questions` (including `sample`/`explanation`) to the owning student.
  Evidence:
  - decision: D-256
  - decision: D-427
  - code: src/app/api/lessons/[id]/assignment/hints/route.ts#GET
  - code: src/app/api/submissions/[id]/route.ts#GET
  - code: src/lib/assignment-questions.ts#hintsUnlocked
  - test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › locks hints for a student with no submission while due is open
  - test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › review #8: a question with only a public `hint` does not make the answer key available
- **BR-017-7:** `DELETE /api/lessons/{id}/assignment` checks `getLessonContext` (404 if missing) and `requirePermission(req, "update", "assignment", { courseId })`, deletes the `Assignment` row idempotently (`deleteMany`, cascading `Submission` and `SubmissionVersion` rows), and records a `DELETE` edit-log entry.
  Evidence:
  - code: src/app/api/lessons/[id]/assignment/route.ts#DELETE
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › DELETE /api/lessons/[id]/assignment › removes the assignment config (idempotent)
  - test: src/app/api/lessons/[id]/assignment/route.test.ts › course edit log on /api/lessons/[id]/assignment › DELETE records DELETE ASSIGNMENT with lessonId

## Scenarios

### S-017-1 Staff saves assignment settings and questions without a rubric

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, an `ACCEPTED` `co-teacher`, or an `admin` on an existing lesson
When they send a valid `assignmentSchema` payload without `rubric` (e.g. `SHORT`, `LONG`, or `CHOICE` questions summing to `maxPoints`, or legacy free-form with `questions: null`) to `PUT /api/lessons/{id}/assignment`
Then `requirePermission` admits the caller, no entitlement check runs, `Assignment` is upserted (omitted fields reset to defaults/`null` except `askRevisionReason`), `recordCourseEdit` logs `UPDATE`, and the saved row is returned with 200
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/lib/auth.test.ts › allows an accepted co-teacher
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › upserts a config without a rubric (no feature gate)
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › T-11: the teaching team saves a CHOICE question and its config reaches the DB intact
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › PUT không gửi askRevisionReason thì không ghi đè cờ

### S-017-2 Staff saves a rubric gated on the course owner's plan

Role: teacher-owner, co-teacher, admin
Given a lesson whose course owner has `grading_rubric` enabled, or a `free` owner
When `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` sends `PUT /api/lessons/{id}/assignment` with a non-null `rubric` whose criterion `maxPoints` sum to `maxPoints` and no `questions`
Then `requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC)` passes on `premium`/`ultra` owners (saving the rubric and returning 200) and throws 403 `FEATURE_LOCKED` on `free` owners for the owner and a co-teacher, while `admin` saves on any owner tier (D-487)
Evidence:

- code: src/app/api/lessons/[id]/assignment/route.ts#PUT
- code: src/lib/entitlements.ts#requireFeatureForTier
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › gates a rubric behind grading_rubric and validates the points sum
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › on a free-tier owner: admin bypasses grading_rubric (200 + write); owner and co-teacher get 403 FEATURE_LOCKED

### S-017-3 Invalid assignment configuration is rejected with 400

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller
When they send `PUT /api/lessons/{id}/assignment` with empty `submissionTypes`, both `questions` and `rubric` (on an entitled owner, or for `admin` on any owner; on a `free` owner the owner and a co-teacher hit `requireFeatureForTier` first and get 403 `FEATURE_LOCKED`), `rubric` or `questions` whose `maxPoints` do not sum to `data.maxPoints`, duplicate `question.id`s, or a `CHOICE` question missing `choice`
Then the route returns 400 (or 403 `FEATURE_LOCKED` for the owner or a co-teacher on a `free` owner with `rubric`) without writing to `Assignment`
Evidence:

- code: src/app/api/lessons/[id]/assignment/route.ts#PUT
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › returns 400 on an empty submissionTypes (zod)
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › returns 400 when both questions and a rubric are provided
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › returns 400 when rubric criteria do not sum to maxPoints
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › T-11: a CHOICE question without its config ⇒ 400, nothing saved

### S-017-4 Staff reads full assignment config and unlocked answer-key hints

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` (`gate.isOwnerOrAdmin` true)
When they call `GET /api/lessons/{id}/assignment` or `GET /api/lessons/{id}/assignment/hints` (even if the module is locked)
Then `GET /assignment` returns the raw `Assignment` row including course `dueAt` and `sample`/`explanation`, and `GET /assignment/hints` returns `{ available: true, locked: false, hints }` without querying `Submission`
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/assignment/route.test.ts › GET /api/lessons/[id]/assignment › P3-2: học sinh thấy hạn của lớp; giáo viên thấy hạn khoá
- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › unlocks for teacher/owner without a submission lookup

### S-017-5 Enrolled student reads sanitized assignment config with class due date

Role: student
Given an authenticated `student` with view access and an unlocked module
When the student calls `GET /api/lessons/{id}/assignment`
Then the server returns the `Assignment` config with `dueAt` resolved through the student's class override (`resolveDueAt`) and `questions` stripped of `sample` and `explanation` (carrying `hasAnswerKey` and public `context`/`hint`/`choice` config)
Evidence:

- test: src/app/api/lessons/[id]/assignment/route.test.ts › GET /api/lessons/[id]/assignment › strips sample and explanation from questions for a student
- test: src/app/api/lessons/[id]/assignment/route.test.ts › GET /api/lessons/[id]/assignment › T-13: a student gets the CHOICE options but not the answer key
- test: src/app/api/lessons/[id]/assignment/route.test.ts › GET /api/lessons/[id]/assignment › P3-2: học sinh thấy hạn của lớp; giáo viên thấy hạn khoá

### S-017-6 Locked module or missing view access denies assignment and hints reads

Role: student, teacher
Given a `student` or non-team `teacher`
When they call `GET /api/lessons/{id}/assignment` or `GET /api/lessons/{id}/assignment/hints` for a missing or non-viewable lesson (`!gate?.canView`) or a locked module (`gate.lock.locked`)
Then the server responds with 404 (not viewable) or 403 `"This module is locked"`
Evidence:

- test: src/app/api/lessons/[id]/assignment/route.test.ts › GET /api/lessons/[id]/assignment › returns 403 when locked for a non-owner
- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › returns 403 when the module is locked for a non-owner
- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › returns 404 when the gate is missing or canView is false

### S-017-7 Student unlocks hints only after submitting or after permanent deadline close

Role: student
Given an authenticated `student` with view access to an unlocked assignment carrying `sample` or `explanation`
When the student calls `GET /api/lessons/{id}/assignment/hints`
Then `locked: true, hints: []` is returned while the student has not submitted and the effective deadline (`resolveDueAt`) is still open (including class extensions), and `locked: false` with `sample`/`explanation` (never public `hint`) is returned once the student has a `Submission` or `dueAt` has passed with `allowLate: false`
Evidence:

- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › locks hints for a student with no submission while due is open
- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › unlocks hints for a student who has submitted
- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › unlocks for a student without submission when submissions are permanently closed
- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › P3-2: lớp gia hạn ⇒ đáp án mẫu vẫn khoá dù hạn khoá đã qua

### S-017-8 Staff deletes assignment config idempotently

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `DELETE /api/lessons/{id}/assignment`
Then `Assignment` is deleted via `deleteMany` (idempotent, 404 if the lesson does not exist), `DELETE` is logged to the course edit log, and `{ ok: true }` is returned with 200
Evidence:

- test: src/app/api/lessons/[id]/assignment/route.test.ts › DELETE /api/lessons/[id]/assignment › removes the assignment config (idempotent)
- test: src/app/api/lessons/[id]/assignment/route.test.ts › DELETE /api/lessons/[id]/assignment › returns 404 when the lesson context is missing

### S-017-9 Non-team teacher, pending co-teacher, and student are refused assignment writes

Role: student, teacher, co-teacher
Given a `student`, a non-team `teacher`, or a `co-teacher` whose `CourseTeacher.status` is `PENDING`
When they call `PUT /api/lessons/{id}/assignment` or `DELETE /api/lessons/{id}/assignment`
Then `requirePermission` rejects with 403 without modifying `Assignment` (or 404 if the lesson does not exist, since `getLessonContext` runs first)
Evidence:

- code: src/app/api/lessons/[id]/assignment/route.ts#PUT
- code: src/lib/auth.ts#requirePermission
- test: src/lib/auth.test.ts › blocks a co-teacher invite that is still PENDING (not yet accepted)
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › review #7: a co-teacher whose invite is still PENDING is refused (403), nothing saved
- test: src/app/api/lessons/[id]/assignment/route.test.ts › PUT /api/lessons/[id]/assignment › T-11: a student is refused by requirePermission (403)

### S-017-10 Non-owner teacher or student on an assignment without hints gets unavailable

Role: student, teacher
Given an authenticated `student` or non-team `teacher` with view access on an unlocked assignment that has no `Assignment` row or only public `hint` fields (no `sample`/`explanation`)
When they call `GET /api/lessons/{id}/assignment/hints`
Then the server returns 200 `{ available: false, locked: true, hints: [] }`
Evidence:

- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › returns unavailable when there is no assignment or no hint-bearing questions
- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › review #8: a question with only a public `hint` does not make the answer key available

### S-017-11 Anonymous callers receive 401 (or 404 on missing lesson for PUT/DELETE)

Role: anonymous
Given an unauthenticated visitor (with or without `?share=`)
When they call `GET /api/lessons/{id}/assignment` or `GET /api/lessons/{id}/assignment/hints`
Then `requireAuth` returns 401; on `PUT` or `DELETE /api/lessons/{id}/assignment`, `getLessonContext` runs first (returning 404 if the lesson does not exist) before `requirePermission` rejects with 401
Evidence:

- code: src/app/api/lessons/[id]/assignment/route.ts#PUT
- code: src/app/api/lessons/[id]/assignment/route.ts#DELETE
- test: src/app/api/lessons/[id]/assignment/route.test.ts › GET /api/lessons/[id]/assignment › không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài
- test: src/app/api/lessons/[id]/assignment/hints/route.test.ts › GET /api/lessons/[id]/assignment/hints › không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài

## Endpoints

| Method & Path                          | Purpose                                                                             |
| -------------------------------------- | ----------------------------------------------------------------------------------- |
| GET /api/lessons/{id}/assignment       | Read assignment config (strips answer keys and resolves class `dueAt` for learners) |
| PUT /api/lessons/{id}/assignment       | Upsert assignment settings, questions, or owner-tier-gated rubric                   |
| DELETE /api/lessons/{id}/assignment    | Delete assignment configuration idempotently                                        |
| GET /api/lessons/{id}/assignment/hints | Read `sample` and `explanation` answer keys once `hintsUnlocked` is true            |

## UI surfaces

- **teacher-owner, co-teacher, admin:** On `/teach/lessons/[id]` (`LessonEditorPage`, which calls `notFound()` unless `admin` or `isCourseTeacher`), when `lesson.type === "ASSIGNMENT"`, `LessonEditor` renders the instructions `BlockEditor` and `AssignmentConfigPanel` (always sending the full config on save, with `AssignmentQuestionList` and `AssignmentQuestionEditor` for `SHORT`/`LONG`/`CHOICE` questions, `askRevisionReason` toggle, and `rubric` builder gated via `useOwnerFeature(FEATURES.GRADING_RUBRIC)` from `OwnerEntitlementProvider`). On `/courses/[slug]/learn`, in non-simulated preview (`sp.preview === "1" && data.isOwnerOrAdmin && !simulate`), no rail renders (`railEnabled` requires `!preview` in `LessonPane`) and no answer key appears in the player (`AssignmentAnswerKey` renders only inside `StatusCard`, which requires a submission; the key is visible only in `AssignmentConfigPanel`); in `simulate`, a local mock submission renders `StatusCard` (no network call), but the under-question `AssignmentAnswerKey` stays hidden — the teacher branch returns no `selfCheckOnly`, the mock is never `GRADED`, and the form is hidden once `closed` (so the answer key appears only if the deadline passes after a mock submit). Non-preview staff: `LessonSideRail`'s hints tab is unlocked (`hintsLessonId={lesson.type === "ASSIGNMENT" ? lesson.id : null}`).
  Evidence:
  - code: src/app/teach/lessons/[id]/page.tsx#LessonEditorPage
  - code: src/app/teach/components/LessonEditor.tsx#LessonEditor
  - code: src/app/teach/components/AssignmentConfigPanel.tsx#AssignmentConfigPanel
  - code: src/app/teach/components/AssignmentQuestionList.tsx#AssignmentQuestionList
  - code: src/app/teach/components/AssignmentQuestionEditor.tsx#AssignmentQuestionEditor
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/LessonSideRail.tsx#LessonSideRail
- **student:** On `/courses/[slug]/learn` (`LessonPane`, when `type === "ASSIGNMENT"` and `!lesson.lock.locked`), `LessonSideRail` fetches `GET /api/lessons/{id}/assignment/hints` and shows the hints tab when `hints.available` is true; `AssignmentSubmit` fetches `GET /api/lessons/{id}/assignment/hints` via `useAssignmentAnswerKey` to render `AssignmentAnswerKey` under each question only when `answerKeyUnderQuestions` is true (`graded || closed || selfCheckOnly`, D-427).
  Evidence:
  - decision: D-427
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/LessonSideRail.tsx#LessonSideRail
  - code: src/app/courses/components/AssignmentSubmit.tsx#AssignmentSubmit
  - code: src/lib/assignment-questions.ts#answerKeyUnderQuestions
- **teacher:** On viewable `PUBLIC` courses at `/courses/[slug]/learn`, `LessonPane` mounts `LessonSideRail` and `AssignmentSubmit` with `preview = false`; `/teach/lessons/[id]` returns `notFound()`.
  Evidence:
  - code: src/app/teach/lessons/[id]/page.tsx#LessonEditorPage
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
- **anonymous:** None — `/teach/lessons/[id]` is guarded by `src/proxy.ts` and `LessonEditorPage` (`notFound()`), and `/courses/[slug]/learn` redirects to `/login?next=…` (D-465).
  Evidence:
  - decision: D-465
  - code: src/proxy.ts#proxy
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage

## Data

- `Assignment`
- `Lesson`
- `LessonType` (`ASSIGNMENT`)
- `ClassScheduleOverride`

## Open questions

- **OQ-017-2:** The per-course assignment cap values differ between the North Star (`free`/`premium` 2/20 in `docs/learning-platform-redesign.md`) and the seeded plan values (3/40 in `prisma/seed-content/plans.ts`). Folded into #40 (North Star lines out of date).
  Evidence:
  - code: prisma/seed-content/plans.ts#SEED_FEATURES
