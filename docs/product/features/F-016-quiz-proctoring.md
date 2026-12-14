# F-016 Quiz Proctoring

Domain: Assessment
Status: as-is (verified 2026-12-10)

## Summary

Course owners and admins configure per-course exam proctoring (`CourseProctorConfig`: `enabled`, `awayGraceSeconds`, `pledgeText`) via `GET` and `PUT /api/courses/{id}/proctor`, gated by `requireProctorOwner`. Enabling proctoring (`enabled: true`) requires `FEATURES.QUIZ_PROCTORING` on the course owner's effective tier (`effectiveTier`), whereas reading or disabling (`enabled: false`) is never tier-gated so a downgraded owner can always turn it off; `admin` bypasses both ownership and tier checks. When a course has `enabled: true`, `getProctorPolicy` attaches the `ProctorPolicy` to `GET /api/lessons/{id}/quiz`, and `QuizRunner` arms `useQuizProctor` strictly while an attempt is active (`active = hasStarted && !result`, per D-350) to monitor tab-away intervals (`awayEvents`, `awayCount`, `awayTotalMs`), trigger a retyped-pledge overlay after `awayGraceSeconds`, prepend an identity/AI-warning poison block on copy/cut (`buildPoisonBlock`), count paste events, and track per-question elapsed time (`questionTimes`). On `POST /api/lessons/{id}/quiz/submit`, the server validates `integrity` and `questionTimes`, recomputes `risk` (`low` / `medium` / `high`) via `summarizeIntegrity` (ignoring any client-sent `risk`), persists them on `QuizAttempt`, and notifies the course owner on `high` risk.

## Roles

| Role          | Access                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------- |
| student       | see S-016-3, S-016-4, S-016-5, S-016-6 (denied `GET`/`PUT /proctor` with 403; monitored during active attempts) |
| teacher-owner | see S-016-1, S-016-2 (configures proctoring; preview/simulate monitors client-side only)                        |
| co-teacher    | see S-016-3 (denied `GET`/`PUT /proctor` with 403 — owner-only power)                                           |
| admin         | see S-016-1 (bypasses both ownership and `quiz_proctoring` tier check)                                          |
| teacher       | see S-016-3 (non-team teacher denied `GET`/`PUT /proctor` with 403)                                             |
| anonymous     | see S-016-7                                                                                                     |

## Rules

- **BR-016-1:** `requireProctorOwner` allows only `Course.ownerId` or `admin` (`AuthError(403)` for `co-teacher`, non-team `teacher`, `student`, or missing course) and checks `FEATURES.QUIZ_PROCTORING` via `requireFeatureForTier(ownerTier, ...)` using `effectiveTier` only when `opts.gate` is true (`body.enabled === true`) and `user.role !== "admin"`; `GET` and `PUT` with `enabled: false` are never tier-gated, and `PUT` records a `CourseEditLog` (`fields: ["proctor"]`).
  Evidence:
  - decision: D-182
  - decision: D-205
  - code: src/lib/proctor-config.ts#requireProctorOwner
  - code: src/app/api/courses/[id]/proctor/route.ts#GET
  - code: src/app/api/courses/[id]/proctor/route.ts#PUT
  - test: src/lib/proctor-config.test.ts › requireProctorOwner › gates enabling on the owner's EFFECTIVE tier — an expired paid tier reads as free
  - test: src/lib/proctor-config.test.ts › requireProctorOwner › does not gate the disable path (a downgraded owner can always turn it off)
  - test: src/lib/proctor-config.test.ts › requireProctorOwner › lets an admin bypass ownership AND the tier gate
  - test: src/app/api/courses/[id]/proctor/route.test.ts › PUT /api/courses/[id]/proctor › records UPDATE proctor edit log
- **BR-016-2:** `getProctorPolicy` collapses missing or disabled `CourseProctorConfig` rows to `null` without re-checking the owner's tier, so courses already proctored remain proctored after a downgrade until disabled.
  Evidence:
  - decision: D-182
  - code: src/lib/proctor-config.ts#getProctorPolicy
  - test: src/lib/proctor-config.test.ts › getProctorPolicy › returns the policy when the course is proctored
  - test: src/lib/proctor-config.test.ts › getProctorPolicy › collapses a disabled config to null
- **BR-016-3:** `useQuizProctor` is armed only when `policy !== null && active === true` (`hasStarted && !result` in `QuizRunner`, D-350): before start and after result it attaches no listeners and records nothing; while active, it records `visibilitychange` away intervals (firing the pledge overlay when an absence exceeds `awayGraceSeconds`, cleared when `norm(input) === norm(pledgeText)` using trim + case-insensitive matching), poisons copy/cut selections with `buildPoisonBlock`, counts paste events without reading clipboard text, and accumulates per-question visible time.
  Evidence:
  - decision: D-182
  - decision: D-350
  - code: src/hooks/useQuizProctor.ts#useQuizProctor
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
  - test: src/hooks/useQuizProctor.test.tsx › useQuizProctor › only armed while the attempt is active › records nothing and never fires the pledge before the learner starts
  - test: src/hooks/useQuizProctor.test.tsx › useQuizProctor › only armed while the attempt is active › stops recording once the attempt is over (result on screen)
  - test: src/hooks/useQuizProctor.test.tsx › useQuizProctor › fires the pledge after an absence longer than the grace threshold
  - test: src/hooks/useQuizProctor.test.tsx › useQuizProctor › clipboard guard (copy/cut poisoning + paste count) › poisons the clipboard and counts a copy when text is selected
- **BR-016-4:** On `POST /api/lessons/{id}/quiz/submit`, `proctorReportSchema` strips any client-sent `risk` and caps `awayEvents` at `MAX_AWAY_EVENTS` (100); when `getProctorPolicy` is non-null and `integrity` is present, the server recomputes `risk` via `summarizeIntegrity`, persists `QuizAttempt.integrity` and `QuizAttempt.questionTimes`, and sends a best-effort notification to `Course.ownerId` when `risk === "high"` (ignoring signals when the course is not proctored).
  Evidence:
  - decision: D-182
  - code: src/lib/quiz-proctor.ts#summarizeIntegrity
  - code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
  - test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › proctoring (D-182) › ignores integrity signals when the course is NOT proctored
  - test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › proctoring (D-182) › recomputes risk server-side, ignoring a client-sent risk level
  - test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › proctoring (D-182) › notifies the course owner on a high-risk submission

## Scenarios

### S-016-1 Owner or admin reads and updates proctoring configuration

Role: teacher-owner, admin
Given a `teacher-owner` whose effective tier includes `quiz_proctoring` (or any `admin`, bypassing ownership and tier)
When the user calls `GET /api/courses/{id}/proctor` or `PUT /api/courses/{id}/proctor`
Then `GET` returns the `CourseProctorConfig` (or `null` if unconfigured) and `PUT` upserts `{ enabled, awayGraceSeconds, pledgeText }`, logs `CourseEditLog`, and returns the saved row
Evidence:

- test: src/app/api/courses/[id]/proctor/route.test.ts › GET /api/courses/[id]/proctor › returns null when the course has no config
- test: src/app/api/courses/[id]/proctor/route.test.ts › PUT /api/courses/[id]/proctor › saves for a premium owner
- test: src/lib/proctor-config.test.ts › requireProctorOwner › lets an admin bypass ownership AND the tier gate

### S-016-2 Downgraded or free-tier owner can disable proctoring but cannot enable it

Role: teacher-owner
Given a `teacher-owner` on a `free` or expired paid tier
When the owner calls `PUT /api/courses/{id}/proctor` with `enabled: true` vs `enabled: false`
Then `enabled: true` fails with 403 `FEATURE_LOCKED`, whereas `enabled: false` (and `GET`) succeeds
Evidence:

- test: src/app/api/courses/[id]/proctor/route.test.ts › PUT /api/courses/[id]/proctor › rejects a free-tier owner enabling proctoring with FEATURE_LOCKED
- test: src/app/api/courses/[id]/proctor/route.test.ts › PUT /api/courses/[id]/proctor › lets a free-tier owner DISABLE proctoring — the downgrade escape hatch
- test: src/lib/proctor-config.test.ts › requireProctorOwner › gates enabling on the owner's EFFECTIVE tier — an expired paid tier reads as free

### S-016-3 Non-owner staff, students, and non-team teachers are denied proctor config endpoints

Role: co-teacher, student, teacher
Given an `ACCEPTED` `co-teacher`, a `student`, or a non-team `teacher`
When the user calls `GET /api/courses/{id}/proctor` or `PUT /api/courses/{id}/proctor`
Then `requireProctorOwner` rejects the request with 403
Evidence:

- code: src/lib/proctor-config.ts#requireProctorOwner
- test: src/app/api/courses/[id]/proctor/route.test.ts › PUT /api/courses/[id]/proctor › rejects a non-owner, non-admin with 403
- test: src/lib/proctor-config.test.ts › requireProctorOwner › throws AuthError(403) when a non-owner non-admin tries to modify

### S-016-4 Learner client monitors an active proctored attempt only after start

Role: student
Given an enrolled `student` on a proctored course (`policy !== null`)
When the student is on the start gate (`hasStarted === false`), then starts the quiz (`hasStarted === true && !result`), and finally submits (`result !== null`)
Then `useQuizProctor` is inert before start and after submit, and while active it tracks away intervals, fires the pledge overlay past `awayGraceSeconds`, poisons copy/cut, counts pastes, and records per-question times
Evidence:

- test: src/hooks/useQuizProctor.test.tsx › useQuizProctor › only armed while the attempt is active › records nothing and never fires the pledge before the learner starts
- test: src/hooks/useQuizProctor.test.tsx › useQuizProctor › only armed while the attempt is active › starts recording once the learner starts the attempt
- test: src/hooks/useQuizProctor.test.tsx › useQuizProctor › only armed while the attempt is active › stops recording once the attempt is over (result on screen)

### S-016-5 Proctored submit recomputes risk server-side and notifies owner on high risk

Role: student
Given an enrolled `student` submitting a quiz on a proctored course with `integrity` and `questionTimes`
When `POST /api/lessons/{id}/quiz/submit` runs
Then the server recomputes `risk` via `summarizeIntegrity`, persists `QuizAttempt.integrity` and `QuizAttempt.questionTimes`, and creates a best-effort `Notification` for `Course.ownerId` if `risk === "high"`
Evidence:

- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › proctoring (D-182) › persists the report when the course IS proctored
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › proctoring (D-182) › recomputes risk server-side, ignoring a client-sent risk level
- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › proctoring (D-182) › notifies the course owner on a high-risk submission

### S-016-6 Unproctored course ignores client integrity signals

Role: student
Given a course with no `CourseProctorConfig` or `enabled: false`
When a `student` submits `integrity` signals to `POST /api/lessons/{id}/quiz/submit`
Then `getProctorPolicy` returns `null` and `QuizAttempt.integrity` is not written
Evidence:

- test: src/app/api/lessons/[id]/quiz/submit/route.test.ts › proctoring (D-182) › ignores integrity signals when the course is NOT proctored

### S-016-7 Anonymous visitors receive 401 on proctor config endpoints (or 400 on invalid PUT body)

Role: anonymous
Given an unauthenticated visitor
When the visitor calls `GET /api/courses/{id}/proctor` or `PUT /api/courses/{id}/proctor`
Then `GET` rejects with 401 via `requireProctorOwner` (`requireAuth`), while `PUT` runs `proctorConfigSchema.parse` first (returning 400 on a schema-invalid JSON body before auth, or 401 on a valid body)
Evidence:

- code: src/app/api/courses/[id]/proctor/route.ts#GET
- code: src/app/api/courses/[id]/proctor/route.ts#PUT
- code: src/lib/proctor-config.ts#requireProctorOwner

## Endpoints

| Method & Path                 | Purpose                                                                   |
| ----------------------------- | ------------------------------------------------------------------------- |
| GET /api/courses/{id}/proctor | Read `CourseProctorConfig` (`null` if unconfigured) for owner/admin       |
| PUT /api/courses/{id}/proctor | Upsert `CourseProctorConfig` (gates `enabled: true` on `quiz_proctoring`) |

## UI surfaces

- **teacher-owner, admin:** In `CourseEditor` on `/teach/courses/[id]` (`CourseEditorPage`), `isOwner` is `user?.role === "admin" || !course.ownerId || course.ownerId === user?.id`; `CourseActionMenu` renders the proctoring item when `isOwner` is true, opening `ProctorSettings` inside a `ModernFormDrawer` (`ProctorSettings` padlocks enabling on actor-scoped `useFeature(FEATURES.QUIZ_PROCTORING)`). In `QuizRunner` (preview or simulate), `useQuizProctor` also arms when `quiz.proctor` is non-null and `hasStarted && !result` (client-side only; preview submit persists nothing).
  Evidence:
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu
  - code: src/app/teach/components/ProctorSettings.tsx#ProctorSettings
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
- **co-teacher:** `CourseActionMenu` hides the proctoring menu item when `course.ownerId` is set (`isOwner` is false); on an unowned course (`!course.ownerId`), `isOwner` evaluates true so the menu item appears, and `GET`/`PUT /proctor` fail with 403. In `QuizRunner` (`?preview=1` / `?simulate=1`), `useQuizProctor` arms client-side when `quiz.proctor` is non-null and `hasStarted && !result`.
  Evidence:
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
- **student:** In `QuizRunner` (mounted by `LessonPane` for `QUIZ` lessons on `/courses/[slug]/learn`), when `quiz.proctor` is non-null, the start gate displays a proctoring notice and `useQuizProctor` is armed while `hasStarted && !result`, showing the pledge overlay when an away interval exceeds `awayGraceSeconds` and sending `integrity` + `questionTimes` on `POST /submit`.
  Evidence:
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
  - code: src/hooks/useQuizProctor.ts#useQuizProctor
- **teacher:** None for configuration (`/teach/courses/[id]` returns `notFound()`); in `QuizRunner` on a `PUBLIC` course, `useQuizProctor` arms client-side if `quiz.proctor` is non-null and `hasStarted && !result`, though `submit` fails with 403 `assertLearner`.
  Evidence:
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
- **anonymous:** None — `/courses/[slug]/learn` redirects to `/login?next=…` (D-465), and `/teach/courses/[id]` returns `notFound()`.
  Evidence:
  - decision: D-465
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage

## Data

- `CourseProctorConfig`
- `QuizAttempt`
- `CourseEditLog`
- `Notification`

## Open questions

None.
