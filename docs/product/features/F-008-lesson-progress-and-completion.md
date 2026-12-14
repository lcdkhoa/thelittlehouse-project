# F-008 Lesson Progress & Completion

Domain: Learner progress
Status: as-is (verified 2026-12-10)

## Summary

Enrolled learners (`student` and `admin`) record `IN_PROGRESS` or `COMPLETED` status on unlocked lessons via `POST /api/lessons/{id}/progress`, which moves `Enrollment.lastLessonId`, enforces server-side completion prerequisites (`QUIZ` requires quiz submission, `ASSIGNMENT` requires a `Submission`, and `VIDEO`/`AUDIO` with a required quiz require `LessonProgress.score >= passingScore` when `completionEnforced !== false`), and triggers `checkAndIssueCert` on completion. (`POST /api/lessons/{id}/quiz/submit` and `POST /api/lessons/{id}/submissions`, in the Assessment domain, are the other `LessonProgress` writers.) Enrolled `student` users (excluding `admin`, `teacher`, and staff) also send periodic `open`/`beat` heartbeats via `POST /api/lessons/{id}/activity` into `LessonActivity`, which is read by the classroom/research progress exports (`buildClassroomWorkbook` in `classroom-excel.ts` and `addItemProgressSheet` in `research-export-progress.ts`, D-469) and wiped by the teacher reset (`resetLearnerProgress`, D-469). Completion rules per lesson type are defined in `rulesForType`, course completion percentage counts only `optional: false` lessons via `computeCourseProgress`, and admins can wipe `LessonProgress` for a course, learner, or lesson via `POST /api/admin/courses/{id}/reset-progress` (while class-level resets live in F-002 BR-002-8).

## Roles

| Role          | Access                                                                    |
| ------------- | ------------------------------------------------------------------------- |
| student       | see S-008-1, S-008-2, S-008-3, S-008-4, S-008-5, S-008-7, S-008-9         |
| teacher-owner | see S-008-6, S-008-7, S-008-9 (blocked from learner progress/activity)    |
| co-teacher    | see S-008-6, S-008-7, S-008-9 (blocked from learner progress/activity)    |
| admin         | see S-008-1, S-008-7, S-008-8 (progress allowed if enrolled; no activity) |
| teacher       | see S-008-6, S-008-7, S-008-9                                             |
| anonymous     | see S-008-10                                                              |

## Rules

- **BR-008-1:** `POST /api/lessons/{id}/progress` requires `assertLearner` (blocking `teacher`-role callers with 403), a viewable unlocked lesson (`getLessonGate`, where `admin` bypasses locks as staff), and an existing `Enrollment` (`updateMany` count > 0, else 403), and ignores any client-supplied `score`.
  Evidence:
  - decision: D-150
  - decision: D-151
  - code: src/app/api/lessons/[id]/progress/route.ts#POST
  - code: src/lib/course-access.ts#getLessonGate
  - test: src/app/api/lessons/[id]/progress/route.test.ts › ignores a client-supplied score and leaves LessonProgress.score untouched
  - test: src/app/api/lessons/[id]/progress/route.test.ts › returns 403 when the learner is not enrolled (updateMany count 0)
  - test: src/app/api/lessons/[id]/progress/route.test.ts › blocks a teacher via assertLearner (403)
- **BR-008-2:** Marking a lesson `COMPLETED` via `POST /api/lessons/{id}/progress` is rejected with 400 for `QUIZ` lessons (which are graded via quiz submission), and when `completionEnforced !== false`, requires a `Submission` for `ASSIGNMENT` (`SUBMIT_REQUIRED`) or `LessonProgress.score >= passingScore` for `VIDEO`/`AUDIO` with `quiz.required === true` (`QUIZ_PASS_REQUIRED`); `WATCH_END`, `MIN_TIME`, and `SCROLL_END` remain client-enforced.
  Evidence:
  - decision: D-464
  - code: src/app/api/lessons/[id]/progress/route.ts#POST
  - test: src/app/api/lessons/[id]/progress/route.test.ts › rejects declaring a QUIZ lesson COMPLETED (400 — graded via quiz submit)
  - test: src/app/api/lessons/[id]/progress/route.test.ts › rejects COMPLETED on an ASSIGNMENT lesson with no submission (400 SUBMIT_REQUIRED)
  - test: src/app/api/lessons/[id]/progress/route.test.ts › allows COMPLETED when the teacher disabled completionEnforced
  - test: src/app/api/lessons/[id]/progress/route.test.ts › rejects COMPLETED on a VIDEO lesson with a required quiz below passing (400 QUIZ_PASS_REQUIRED)
- **BR-008-3:** `rulesForType` maps each `LessonType` to its allowed `CompletionRule` list (`READING` → `MANUAL`/`SCROLL_END`/`MIN_TIME`; `VIDEO`/`AUDIO` → `MANUAL`/`WATCH_END`; `QUIZ` → `PASS_QUIZ`; `ASSIGNMENT` → `SUBMIT_ASSIGNMENT`; `DISCUSSION` → `MANUAL`), with default thresholds `WATCH_END_DEFAULT_PCT` (90) and `MIN_TIME_DEFAULT_SEC` (30).
  Evidence:
  - decision: D-282
  - code: src/lib/lesson-completion.ts#rulesForType
  - code: src/lib/lesson-completion.ts#effectiveThreshold
  - test: src/lib/lesson-completion.test.ts › rulesForType › returns the ordered rule set per lesson type
  - test: src/lib/lesson-completion.test.ts › effectiveThreshold › falls back to per-rule defaults for missing / non-positive values
- **BR-008-4:** `computeCourseProgress` counts only `optional: false` lessons across all modules, returning `{ total: 0, completed: 0, percent: 0 }` when there are no required lessons.
  Evidence:
  - decision: D-203
  - code: src/utils/course-progress.ts#computeCourseProgress
  - test: src/utils/course-progress.test.ts › computeCourseProgress — only required lessons count (D-203) › counts only required lessons, so an optional lesson cannot block completion
  - test: src/utils/course-progress.test.ts › computeCourseProgress — only required lessons count (D-203) › is 0% for a course made entirely of optional lessons
- **BR-008-5:** `POST /api/lessons/{id}/activity` is rate-limited (12/60s per `userId:lessonId` and 60/60s per `userId`), rejects `teacher` (`assertLearner`), `admin` (`role === "admin"`), `gate.isOwnerOrAdmin` (defence in depth, since `getLessonGate` sets `isOwnerOrAdmin` only for `admin`/`teacher`), locked modules, and unenrolled users with 403; `applyActivityEvent` credits `activeSeconds` only when `0 < deltaSec <= ACTIVITY_MAX_GAP_SEC` (45s; longer gaps credit `0`) and increments `visitCount` when `kind === "open"` after `ACTIVITY_REVISIT_GAP_SEC` (600s) in a `Serializable` transaction. `LessonActivity` is read only by `buildClassroomWorkbook` (gradebook progress sheet) and `addItemProgressSheet` (research export).
  Evidence:
  - decision: D-469
  - code: src/app/api/lessons/[id]/activity/route.ts#POST
  - code: src/lib/course-access.ts#getLessonGate
  - code: src/lib/lesson-activity.ts#recordLessonActivity
  - code: src/lib/lesson-activity.ts#applyActivityEvent
  - code: src/lib/classroom-excel.ts#buildClassroomWorkbook
  - code: src/lib/research-export-progress.ts#addItemProgressSheet
  - test: src/app/api/lessons/[id]/activity/route.test.ts › học sinh ghi được
  - test: src/app/api/lessons/[id]/activity/route.test.ts › admin 403
  - test: src/app/api/lessons/[id]/activity/route.test.ts › rate limit 429 (theo học sinh × bài)
- **BR-008-6:** `POST /api/admin/courses/{id}/reset-progress` requires `requireAdmin`, validates optional `userId` and `lessonId` (confirming `lessonId` belongs to the course), deletes ONLY `LessonProgress` rows while preserving `Enrollment`, `QuizAttempt`, `VideoWatch`, `CheckpointFirstAnswer`, `LessonActivity`, unlock rows, and `Certificate` (`D-468` kept the admin route unchanged, contrasting with the F-002 teacher reset), and records an `AdminAuditLog` (`course.progress.reset`).
  Evidence:
  - decision: D-47
  - decision: D-468
  - code: src/app/api/admin/courses/[id]/reset-progress/route.ts#POST
  - test: src/app/api/admin/courses/[id]/reset-progress/route.test.ts › wipes course-wide progress (no scope)

## Scenarios

### S-008-1 Enrolled student or admin marks a lesson IN_PROGRESS or COMPLETED

Role: student, admin
Given an enrolled `student` (on an unlocked non-`QUIZ` lesson) or enrolled `admin` (on any non-`QUIZ` lesson, including learner-locked ones since `getLessonGate` bypasses locks for staff) whose completion prerequisites are met
When the user sends `POST /api/lessons/{id}/progress` with `{ status: "COMPLETED" }` (or `"IN_PROGRESS"`)
Then `Enrollment.lastLessonId` is updated, `LessonProgress` is upserted, `checkAndIssueCert` runs when `COMPLETED`, and 200 is returned
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/progress/route.test.ts › records COMPLETED on an existing enrollment and issues a cert
- test: src/app/api/lessons/[id]/progress/route.test.ts › allows IN_PROGRESS on an ASSIGNMENT lesson without a submission (rule only applies to COMPLETED)

### S-008-2 Unmet completion criteria or QUIZ completion returns 400

Role: student
Given an enrolled `student` on a `QUIZ` lesson, an `ASSIGNMENT` lesson without a `Submission`, or a `VIDEO`/`AUDIO` lesson with a required quiz not yet passed (`completionEnforced !== false`)
When the student sends `POST /api/lessons/{id}/progress` with `{ status: "COMPLETED" }`
Then the server responds with 400 (`SUBMIT_REQUIRED`, `QUIZ_PASS_REQUIRED`, or quiz message) without writing `LessonProgress`
Evidence:

- test: src/app/api/lessons/[id]/progress/route.test.ts › rejects declaring a QUIZ lesson COMPLETED (400 — graded via quiz submit)
- test: src/app/api/lessons/[id]/progress/route.test.ts › rejects COMPLETED on an ASSIGNMENT lesson with no submission (400 SUBMIT_REQUIRED)
- test: src/app/api/lessons/[id]/progress/route.test.ts › rejects COMPLETED on a VIDEO lesson with a required quiz below passing (400 QUIZ_PASS_REQUIRED)

### S-008-3 Unenrolled or locked progress write returns 403

Role: student
Given a `student` who is not enrolled in the course or whose lesson is locked
When the student calls `POST /api/lessons/{id}/progress`
Then the server responds with 403 without writing `LessonProgress`
Evidence:

- test: src/app/api/lessons/[id]/progress/route.test.ts › returns 403 when the learner is not enrolled (updateMany count 0)
- test: src/app/api/lessons/[id]/progress/route.test.ts › returns 403 when the module is locked

### S-008-4 Enrolled student records lesson activity open and beat events

Role: student
Given an enrolled `student` on an unlocked, viewable lesson
When the student sends `POST /api/lessons/{id}/activity` with `{ kind: "open" }` or `{ kind: "beat" }`
Then `LessonActivity` is updated and `{ activeSeconds, visitCount }` is returned with 200
Evidence:

- test: src/app/api/lessons/[id]/activity/route.test.ts › học sinh ghi được
- test: src/app/api/lessons/[id]/activity/route.test.ts › bài READING vẫn ghi được (không chặn loại bài)

### S-008-5 Unenrolled, locked, missing, or rate-limited student is rejected on activity

Role: student
Given a `student` who is unenrolled, viewing a locked lesson, targeting a missing lesson, or exceeding the rate limit
When the student calls `POST /api/lessons/{id}/activity`
Then the server responds with 403 (unenrolled/locked), 404 (missing/unviewable), or 429 (rate limit) without calling `recordLessonActivity`
Evidence:

- test: src/app/api/lessons/[id]/activity/route.test.ts › chưa enroll 403
- test: src/app/api/lessons/[id]/activity/route.test.ts › module khoá 403
- test: src/app/api/lessons/[id]/activity/route.test.ts › bài không tồn tại 404
- test: src/app/api/lessons/[id]/activity/route.test.ts › rate limit 429 (theo học sinh × bài)

### S-008-6 Teaching staff and non-team teachers are denied progress and activity writes

Role: teacher-owner, co-teacher, teacher
Given a `teacher-owner`, `co-teacher`, or non-team `teacher`
When the user calls `POST /api/lessons/{id}/progress` or `POST /api/lessons/{id}/activity`
Then `assertLearner` rejects `teacher`-role callers with 403 (with `gate.isOwnerOrAdmin` acting as defence in depth on `/activity`)
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/progress/route.test.ts › blocks a teacher via assertLearner (403)
- test: src/app/api/lessons/[id]/activity/route.test.ts › giáo viên (assertLearner ném) 403
- test: src/app/api/lessons/[id]/activity/route.test.ts › chủ khoá 403 không gọi service
- test: src/app/api/lessons/[id]/activity/route.test.ts › co-teacher ACCEPTED (isOwnerOrAdmin) 403

### S-008-7 Non-admin callers are denied admin progress reset; admin is denied activity tracking

Role: student, teacher-owner, co-teacher, admin, teacher
Given a non-admin calling `POST /api/admin/courses/{id}/reset-progress`, or an `admin` calling `POST /api/lessons/{id}/activity`
When the request is processed
Then the server responds with 403
Evidence:

- test: src/app/api/admin/courses/[id]/reset-progress/route.test.ts › maps a 403 from requireAdmin
- test: src/app/api/lessons/[id]/activity/route.test.ts › admin 403

### S-008-8 Admin resets course, learner, or lesson progress

Role: admin
Given an `admin` and a valid course (and optional `userId` and/or `lessonId` belonging to that course)
When the admin calls `POST /api/admin/courses/{id}/reset-progress`
Then matching `LessonProgress` rows are deleted, an `AdminAuditLog` is written, and `{ deleted }` is returned with 200 (or 404 if the course or scoped lesson is missing)
Evidence:

- test: src/app/api/admin/courses/[id]/reset-progress/route.test.ts › wipes course-wide progress (no scope)
- test: src/app/api/admin/courses/[id]/reset-progress/route.test.ts › returns 404 when the course is missing
- test: src/app/api/admin/courses/[id]/reset-progress/route.test.ts › returns 404 when a scoped lesson is not in this course

### S-008-9 Bad payloads return 400 on progress and activity

Role: student
Given an authenticated `student` sending an invalid status to `POST /api/lessons/{id}/progress` or an invalid `kind` to `POST /api/lessons/{id}/activity`
When zod validation runs
Then the server responds with 400 without writing to the DB
Evidence:

- test: src/app/api/lessons/[id]/progress/route.test.ts › returns 400 on an invalid status (zod)
- test: src/app/api/lessons/[id]/activity/route.test.ts › kind lạ 400

### S-008-10 Anonymous callers receive 401 on progress and activity

Role: anonymous
Given an unauthenticated visitor
When the visitor calls `POST /api/lessons/{id}/progress` or `POST /api/lessons/{id}/activity`
Then `requireAuth` rejects the request with 401
Evidence:

- code: src/lib/auth.ts#requireAuth
- test: src/app/api/lessons/[id]/progress/route.test.ts › returns 401 when unauthenticated (anon)

## Endpoints

| Method & Path                               | Purpose                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| POST /api/lessons/{id}/progress             | Record `IN_PROGRESS` or `COMPLETED` progress and issue cert if complete |
| POST /api/lessons/{id}/activity             | Record `open` or `beat` activity heartbeat for enrolled students        |
| POST /api/admin/courses/{id}/reset-progress | Admin wipe of `LessonProgress` scoped by course, user, or lesson        |

## UI surfaces

- **student:** In the course player (`LessonPane`), clicking Complete & Next calls `POST /api/lessons/{id}/progress`, and `useLessonActivity` sends `open` and 30s `beat` heartbeats to `POST /api/lessons/{id}/activity` when `isAuthenticated && enrolled && !isTeacher && !preview && !simulate && !lesson.lock.locked`. Course progress bars on `/my-learning` (`ResumeHero`, `CourseList`) render `computeCourseProgress`.
  Evidence:
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/useLessonActivity.ts#useLessonActivity
  - code: src/app/my-learning/components/ResumeHero.tsx#ResumeHero
  - code: src/app/my-learning/components/CourseList.tsx#CourseList
- **teacher-owner, co-teacher:** In `LessonEditor`, staff select `completionRule` (`rulesForType`) and `completionThreshold` per lesson type. In `LessonPane` outside preview (`!preview`), Complete & Next is hidden (`!(isTeacher && !preview)`) and `useLessonActivity` is off (`!isTeacher`); in preview mode (`preview=true`), completion stays local without calling `/progress`.
  Evidence:
  - code: src/app/teach/components/LessonEditor.tsx#LessonEditor
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
- **teacher:** In `LessonPane` (`!preview` is always true for non-team teachers), Complete & Next is hidden (`!(isTeacher && !preview)`) and `useLessonActivity` is off (`!isTeacher`).
  Evidence:
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
- **admin:** Under `/admin/courses/[id]` (`AdminCourseProgressPage` → `CourseProgressPanel`), admins inspect per-learner and per-lesson progress and trigger `POST /api/admin/courses/{id}/reset-progress`. In `LessonPane` outside preview/simulate, an enrolled `admin` can post `POST /api/lessons/{id}/progress` via Complete & Next (`isTeacher` is false), and `useLessonActivity` is enabled so every heartbeat receives 403 `"Admins are not tracked"` from `POST /api/lessons/{id}/activity`.
  Evidence:
  - code: src/app/admin/courses/[id]/page.tsx#AdminCourseProgressPage
  - code: src/app/admin/courses/[id]/CourseProgressPanel.tsx#CourseProgressPanel
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/api/lessons/[id]/activity/route.ts#POST

## Data

- `LessonProgress`
- `ProgressStatus`
- `LessonActivity`
- `Enrollment`
- `Lesson`
- `Submission`
- `AdminAuditLog`

## Open questions

None.
