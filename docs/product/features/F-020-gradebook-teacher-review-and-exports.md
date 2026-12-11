# F-020 Gradebook, Teacher Review & Exports

Domain: Assessment
Status: as-is (verified 2026-12-11)

## Summary

Teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`) monitor class grading and proctoring in the two-tier `/teach/classroom` hub (D-257) and `/teach/classroom/[courseId]/gradebook` (D-440), and query `GET /api/courses/{id}/gradebook` (paginated matrix; students receive only their own row with `integrity`, `integrityReviewedAt`, `integrityAttemptIds`, and `questionTimes` stripped per D-442). `GET /api/courses/{id}/gradebook/export` exports a single `MANAGED` class's gradebook as UTF-8 BOM CSV or multi-sheet `.xlsx` (`gradebook`, `progress` with D-473 study-time columns, `attempts`, `video`, `discussion`, plus optional research sheets `catalog`, `itemProgress`, `quizAttempts`, `quizQuestions`, `submissions`, `perItem` per D-467/D-469), gated on the course owner's `gradebook_export` entitlement (admin bypasses, no rate limit). Teachers also lazy-load per-question audio listening timelines via `GET /api/courses/{id}/audio-plays` (D-252), mark quiz proctoring alerts reviewed via `POST /api/lessons/{id}/integrity-review` (link F-016), and load course management counts in `CourseEditor` via `GET /api/courses/{id}/ops-summary`. Class/roster and seat rules live in F-001 and F-002.

## Roles

| Role          | Access                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-020-2, S-020-5, S-020-8, S-020-10 (own gradebook row without proctoring fields; 403 on export, audio-plays, review, ops)                                 |
| teacher-owner | see S-020-1, S-020-3, S-020-4, S-020-6, S-020-7, S-020-9 (full matrix, export when Ultra, audio plays, integrity review, ops-summary)                          |
| co-teacher    | see S-020-1, S-020-3, S-020-4, S-020-6, S-020-7, S-020-8, S-020-9 (via `isOwnerOrAdmin` / `requirePermission`; export gated on owner's tier; `PENDING` denied) |
| admin         | see S-020-1, S-020-3, S-020-4, S-020-6, S-020-7, S-020-9 (bypasses ownership and `gradebook_export` tier gate)                                                 |
| teacher       | see S-020-2, S-020-5, S-020-8, S-020-10 (non-team `teacher` with view access gets empty student row on gradebook; 403 elsewhere)                               |
| anonymous     | see S-020-11 (401 via `requireAuth` / `requirePermission` on all five endpoints)                                                                               |

## Rules

- **BR-020-1:** `GET /api/courses/{id}/gradebook` requires `requireAuth` (401) and `getCourseViewAccess(courseId, user)` (`canView` false → 404); for `access.isOwnerOrAdmin` it paginates `buildGradebook(courseId)` without `classId` (`page`, `pageSize` 1..100, default 20), covering all enrolled students including `OPEN`-class learners (unlike `GET /api/lessons/{id}/submissions`, which lists `MANAGED` members only), whereas for non-staff callers (`student` or non-team `teacher`) it returns only their own row (`userIds: [user.id]`) with cells filtered to `ALLOWED_STUDENT_CELL_KEYS` (`score`, `status`, `missing`, `audio`) so proctoring fields (`integrity`, `integrityReviewedAt`, `integrityAttemptIds`, `questionTimes`) are never exposed.
  Evidence:
  - decision: D-442
  - code: src/app/api/courses/[id]/gradebook/route.ts#GET
  - code: src/lib/gradebook.ts#buildGradebook
  - test: src/app/api/courses/[id]/gradebook/route.test.ts › GET /api/courses/[id]/gradebook › returns the paginated teacher matrix for an owner/admin
  - test: src/app/api/courses/[id]/gradebook/route.test.ts › GET /api/courses/[id]/gradebook › không trả dữ liệu giám sát và lọc theo danh sách cho phép cho học sinh
- **BR-020-2:** `GET /api/courses/{id}/gradebook/export` requires `requireAuth` (401) and `getCourseViewAccess` (`!access?.isOwnerOrAdmin` → 403 `"errors.forbidden"`), gates non-admin callers on `requireFeatureForTier(owner?.ownerTier, FEATURES.GRADEBOOK_EXPORT)`, requires `?class=` of a `MANAGED` class belonging to `{id}` (400 `classRequired`/`openClass`, 404 `classNotFound`), and exports either UTF-8 BOM CSV (`Student,Email,...`, API-only; `gradebookToCsv` runs `sanitizeExcelText` on every text cell — item titles, student name, email — before escaping `",\n`; scores stay bare numbers) or `.xlsx` (`parseSheetSelection` defaulting to 5 sheets `gradebook,progress,attempts,video,discussion`, 400 `noSheets` if none match, optional `finalModule` verified in course → 400 `finalModuleNotFound`) with `Asia/Ho_Chi_Minh` timestamps and formula-injection sanitization (`sanitizeExcelText`); there is no rate limit.
  Evidence:
  - decision: D-406
  - decision: D-407
  - decision: D-469
  - decision: D-473
  - code: src/app/api/courses/[id]/gradebook/export/route.ts#GET
  - code: src/lib/export-sheets.ts#parseSheetSelection
  - code: src/lib/classroom-excel.ts#buildClassroomWorkbook
  - code: src/lib/spreadsheet-sanitize.ts#sanitizeExcelText
  - test: src/lib/gradebook.test.ts › gradebookToCsv › sanitizes formula-injection triggers in text cells while keeping numeric scores bare
  - test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET /api/courses/[id]/gradebook/export — roles & owner-tier gate › co-teacher on Free, owner on Ultra ⇒ 200 (inherits the owner's plan)
  - test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET /api/courses/[id]/gradebook/export — roles & owner-tier gate › co-teacher on Ultra, owner on Free ⇒ 403 FEATURE_LOCKED (the actor's plan does not count)
  - test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET …/export — chọn trang tính bằng sheets= (spec 2026-11-24 §7) › sheets=xyz ⇒ 400 errors.gradebookExport.noSheets, không dựng workbook
- **BR-020-3:** Personal data in gradebook exports is split by format and sheet family: CSV exports carry `Student`, `Email`, and item scores only (no student code); `.xlsx` default sheets (`gradebook`, `progress`, `attempts`) include `colName`, `colEmail`, and `colStudentCode`; the research sheets (`video`, `discussion`, and the 6 `research-export` sheets `catalog`, `itemProgress`, `quizAttempts`, `quizQuestions`, `submissions`, `perItem`) emit `code`, `name`, `classTitle`, `"HS"`, and `unit` via `commonCells` without email addresses (D-469), while `submissions` and `perItem` also carry learner answers, `revisionReason`, `feedback`, and download links to `GET /api/submissions/{id}/versions/{n}/files/{k}` (with `?name=`).
  Evidence:
  - decision: D-467
  - decision: D-469
  - code: src/lib/gradebook.ts#gradebookToCsv
  - code: src/lib/classroom-excel.ts#buildClassroomWorkbook
  - code: src/lib/research-export-common.ts#commonCells
  - code: src/lib/research-export.ts#addResearchExportSheets
- **BR-020-4:** `GET /api/courses/{id}/audio-plays` enforces `requireAuth` (401), `getCourseViewAccess` (`!access?.canView` → 404, `!access.isOwnerOrAdmin` → 403), `audioPlaysQuerySchema` (`userId`, `lessonId` → 400), and course ownership of `lessonId` (404), returning budgeted (`maxPlays > 0`) `AUDIO` questions on that quiz with their `QuizAudioPlay` rows (`attemptKey`, `plays`, `exceeded`, `playedAt[]`).
  Evidence:
  - decision: D-252
  - code: src/app/api/courses/[id]/audio-plays/route.ts#GET
  - test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › returns the per-question timeline for an owner
  - test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › 403s an enrolled student — a learner never reads this report
- **BR-020-5:** `POST /api/lessons/{id}/integrity-review` requires `requireAuth` (401), looks up the `Lesson` (404 if missing), enforces `requirePermission(req, "update", "submission", { courseId })` BEFORE checking `lesson.type === "QUIZ"` (so unauthorized callers on existing non-`QUIZ` lessons receive 403 rather than 404, while missing lessons return 404 first), parses `integrityReviewSchema` (`attemptIds` 1..500), and stamps `integrityReviewedAt` + `integrityReviewedById` on matching `QuizAttempt` rows where `integrity !== null` and `integrityReviewedAt === null` (`D-441`).
  Evidence:
  - decision: D-441
  - code: src/app/api/lessons/[id]/integrity-review/route.ts#POST
  - test: src/app/api/lessons/[id]/integrity-review/route.test.ts › POST /api/lessons/[id]/integrity-review › giáo viên chủ khoá ⇒ 200 và đánh dấu đúng cảnh báo được chọn
  - test: src/app/api/lessons/[id]/integrity-review/route.test.ts › POST /api/lessons/[id]/integrity-review › học sinh + bài không phải QUIZ ⇒ 403 (không phải 404) và không cập nhật gì
- **BR-020-6:** `GET /api/courses/{id}/ops-summary` enforces `requirePermission(req, "update", "course", { courseId })` first (401 for `anonymous`, 403 for `student` or non-team `teacher` even on a missing `courseId`), then checks `Course` existence (404 for `admin` if missing) and returns `{ coTeachers, announcements, certEnabled, certIssued, proctorEnabled, attachments }` (degrading `announcements` to `0` on error).
  Evidence:
  - code: src/app/api/courses/[id]/ops-summary/route.ts#GET
  - test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › chủ khoá nhận đủ các con số trạng thái
  - test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › co-teacher ACCEPTED cũng đọc được (cùng mức quyền với panel Thông báo)

## Scenarios

### S-020-1 Staff reads paginated gradebook matrix

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` (`access.isOwnerOrAdmin` true)
When they call `GET /api/courses/{id}/gradebook` with optional `page` and `pageSize`
Then the server returns `{ role: "teacher", items, students, page, pageSize, total }` covering all enrolled students (including `OPEN`-class learners) and proctoring/timing cell fields
Evidence:

- code: src/lib/course-access.ts#getCourseViewAccess
- test: src/app/api/courses/[id]/gradebook/route.test.ts › GET /api/courses/[id]/gradebook › returns the paginated teacher matrix for an owner/admin
- test: src/app/api/courses/[id]/gradebook/route.test.ts › GET /api/courses/[id]/gradebook › vẫn trả dữ liệu giám sát cho giáo viên

### S-020-2 Student or non-team teacher with view access reads only own sanitized row

Role: student, teacher
Given an authenticated `student` or non-team `teacher` with `canView` on a course
When they call `GET /api/courses/{id}/gradebook`
Then the server returns `{ role: "student", items, student }` with only their own row (empty `cells` if not enrolled) and cells stripped to `{ score, status, missing, audio }`
Evidence:

- test: src/app/api/courses/[id]/gradebook/route.test.ts › GET /api/courses/[id]/gradebook › returns only the student's own row for a learner
- test: src/app/api/courses/[id]/gradebook/route.test.ts › GET /api/courses/[id]/gradebook › không trả dữ liệu giám sát và lọc theo danh sách cho phép cho học sinh

### S-020-3 Teaching staff exports a managed class gradebook as CSV or multi-sheet Excel

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner` or `ACCEPTED` `co-teacher` whose course owner has `gradebook_export` (or `admin`, who bypasses the gate) and a `MANAGED` class `?class=` in the course
When they call `GET /api/courses/{id}/gradebook/export` (default CSV, or `format=xlsx` with optional `sheets=` and `finalModule=`)
Then the server returns UTF-8 BOM CSV (no locale/brand/timestamp formatting) or an `.xlsx` workbook in the request locale/brand with `Asia/Ho_Chi_Minh` timestamps and `sanitizeExcelText` applied to text cells in both formats
Evidence:

- code: src/lib/course-access.ts#getCourseViewAccess
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET /api/courses/[id]/gradebook/export — roles & owner-tier gate › owner (Ultra) ⇒ 200
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET /api/courses/[id]/gradebook/export — roles & owner-tier gate › co-teacher on Free, owner on Ultra ⇒ 200 (inherits the owner's plan)
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET /api/courses/[id]/gradebook/export — roles & owner-tier gate › admin ⇒ 200 even when the owner is on Free
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET …/export — xlsx › MANAGED class ⇒ .xlsx named so-diem-[slug]-[class]-[YYYYMMDD] (spec §2.4.6)
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET …/export — CSV (legacy) › owner CSV export of a class whose student name starts with '=' carries '=' prefixed with quote (#53)

### S-020-4 Invalid export params or unentitled owner tier returns 400, 403, or 404

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller on `GET /api/courses/{id}/gradebook/export`
When the course owner lacks `gradebook_export` (non-admin → 403 `FEATURE_LOCKED`), `?class=` is missing (400) or `OPEN` (400) or belongs to another course (404), `sheets=` has no known IDs (400), or `finalModule=` is not in the course (400)
Then the server returns the corresponding error code without building the export
Evidence:

- code: src/app/api/courses/[id]/gradebook/export/route.ts#GET
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET /api/courses/[id]/gradebook/export — roles & owner-tier gate › co-teacher on Ultra, owner on Free ⇒ 403 FEATURE_LOCKED (the actor's plan does not count)
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET …/export — chọn trang tính bằng sheets= (spec 2026-11-24 §7) › sheets=xyz ⇒ 400 errors.gradebookExport.noSheets, không dựng workbook
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › module kiểm tra tổng kết bằng finalModule= (D-473) › finalModule khoá khác (findFirst trả null) ⇒ 400 errors.gradebookExport.finalModuleNotFound

### S-020-5 Students and non-team teachers are denied gradebook export

Role: student, teacher
Given a `student` or non-team `teacher` (or a missing course where `!access?.isOwnerOrAdmin`)
When they call `GET /api/courses/{id}/gradebook/export`
Then the server returns 403 `"errors.forbidden"` before checking entitlements or class/module parameters
Evidence:

- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › GET /api/courses/[id]/gradebook/export — roles & owner-tier gate › student ⇒ 403 with an i18n key, no data built
- test: src/app/api/courses/[id]/gradebook/export/route.test.ts › module kiểm tra tổng kết bằng finalModule= (D-473) › học sinh vẫn 403 trước khi tới bước kiểm tra module (không query module)

### S-020-6 Teaching staff reads per-question audio play timelines for a learner

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `GET /api/courses/{id}/audio-plays` with `?userId=&lessonId=` for a quiz lesson in the course
Then the server returns budgeted (`maxPlays > 0`) `AUDIO` questions with their `QuizAudioPlay` rows (`attemptKey`, `plays`, `exceeded`, `playedAt[]`), or 404 if the lesson belongs to another course
Evidence:

- test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › returns the per-question timeline for an owner
- test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › allows an ACCEPTED co-teacher (resolved as isOwnerOrAdmin)
- test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › allows an admin
- test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › 404s when the lesson belongs to a different course

### S-020-7 Teaching staff marks quiz proctoring alerts reviewed

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `POST /api/lessons/{id}/integrity-review` with `attemptIds` on a `QUIZ` lesson
Then matching unreviewed `QuizAttempt` rows with non-null `integrity` are stamped with `integrityReviewedAt` and `integrityReviewedById`, returning `{ reviewed: count }` (404 if missing or non-`QUIZ`)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/lessons/[id]/integrity-review/route.test.ts › POST /api/lessons/[id]/integrity-review › giáo viên chủ khoá ⇒ 200 và đánh dấu đúng cảnh báo được chọn
- test: src/app/api/lessons/[id]/integrity-review/route.test.ts › POST /api/lessons/[id]/integrity-review › co-teacher ACCEPTED ⇒ 200
- test: src/app/api/lessons/[id]/integrity-review/route.test.ts › POST /api/lessons/[id]/integrity-review › admin ⇒ 200

### S-020-8 Non-team teachers, pending co-teachers, and students are denied audio-plays and integrity review

Role: student, teacher, co-teacher
Given a `student`, non-team `teacher`, or `PENDING` `co-teacher`
When they call `GET /api/courses/{id}/audio-plays` or `POST /api/lessons/{id}/integrity-review`
Then `audio-plays` returns 403 (if `canView`) or 404 (if `!canView`), and `integrity-review` returns 403 via `requirePermission` (even on non-`QUIZ` lessons)
Evidence:

- test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › 403s an enrolled student — a learner never reads this report
- test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › 403s a pending co-teacher (canView but not isOwnerOrAdmin)
- test: src/app/api/lessons/[id]/integrity-review/route.test.ts › POST /api/lessons/[id]/integrity-review › co-teacher PENDING ⇒ 403 và không cập nhật gì
- test: src/app/api/lessons/[id]/integrity-review/route.test.ts › POST /api/lessons/[id]/integrity-review › học sinh + bài không phải QUIZ ⇒ 403 (không phải 404) và không cập nhật gì

### S-020-9 Teaching staff loads course ops-summary counts

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `GET /api/courses/{id}/ops-summary`
Then the server returns `{ coTeachers, announcements, certEnabled, certIssued, proctorEnabled, attachments }` (404 for `admin` if the course does not exist)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › chủ khoá nhận đủ các con số trạng thái
- test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › co-teacher ACCEPTED cũng đọc được (cùng mức quyền với panel Thông báo)
- test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › admin đọc được

### S-020-10 Students and non-team teachers are denied ops-summary

Role: student, teacher
Given a `student` or non-team `teacher`
When they call `GET /api/courses/{id}/ops-summary`
Then `requirePermission` rejects with 403 before checking whether the course exists
Evidence:

- code: src/app/api/courses/[id]/ops-summary/route.ts#GET
- test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › student bị requirePermission chặn 403

### S-020-11 Anonymous callers receive 401 across all five endpoints

Role: anonymous
Given an unauthenticated visitor
When they call `GET /api/courses/{id}/gradebook`, `GET /api/courses/{id}/gradebook/export`, `GET /api/courses/{id}/audio-plays`, `POST /api/lessons/{id}/integrity-review`, or `GET /api/courses/{id}/ops-summary`
Then `requireAuth` (or `requirePermission` on `ops-summary`) rejects with 401
Evidence:

- code: src/app/api/courses/[id]/gradebook/export/route.ts#GET
- test: src/app/api/courses/[id]/gradebook/route.test.ts › GET /api/courses/[id]/gradebook › maps an AuthError from requireAuth to 401
- test: src/app/api/courses/[id]/audio-plays/route.test.ts › GET /api/courses/[id]/audio-plays › 401s a guest
- test: src/app/api/lessons/[id]/integrity-review/route.test.ts › POST /api/lessons/[id]/integrity-review › khách + bài không tồn tại ⇒ 401 (không phải 404)

## Endpoints

| Method & Path                           | Purpose                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------- |
| GET /api/courses/{id}/gradebook         | Read paginated teacher gradebook matrix or own sanitized student row       |
| GET /api/courses/{id}/gradebook/export  | Export one `MANAGED` class's gradebook as CSV or multi-sheet `.xlsx`       |
| GET /api/courses/{id}/audio-plays       | Lazy-load per-question `QuizAudioPlay` timeline for one student and lesson |
| POST /api/lessons/{id}/integrity-review | Mark displayed quiz proctoring alerts as reviewed                          |
| GET /api/courses/{id}/ops-summary       | Read course management summary counts for `CourseEditor`                   |

## UI surfaces

- **teacher-owner, co-teacher, admin:** `/teach/classroom` (`ClassroomHubPage`, D-257) renders the cross-course grading queue, attention items (`AttentionItemRow`, calling `POST /api/lessons/{id}/integrity-review` for `INTEGRITY` alerts), student search, and course table. `/teach/classroom/[courseId]/gradebook` (`ClassroomGradebookPage`, redirected from `/teach/courses/[id]/gradebook` via `LegacyGradebookRedirect`) renders `GradebookView` with scale-10 averages (D-440), `ExportSheetsDialog` (`GET /api/courses/{id}/gradebook/export` with `format=xlsx`, locked via `user.role === "admin" || useOwnerFeature(FEATURES.GRADEBOOK_EXPORT)`), and `IntegrityDetailDialog` (`GET /api/courses/{id}/audio-plays` + `POST /api/lessons/{id}/integrity-review`). Inside `CourseEditor` (`/teach/courses/[id]`), the management menu fetches `GET /api/courses/{id}/ops-summary`.
  Evidence:
  - decision: D-257
  - decision: D-440
  - code: src/app/teach/classroom/page.tsx#ClassroomHubPage
  - code: src/app/teach/classroom/components/AttentionItemRow.tsx#AttentionItemRow
  - code: src/app/teach/classroom/[courseId]/gradebook/page.tsx#ClassroomGradebookPage
  - code: src/app/teach/courses/[id]/gradebook/page.tsx#LegacyGradebookRedirect
  - code: src/app/teach/components/GradebookView.tsx#GradebookView
  - code: src/app/teach/components/IntegrityDetailDialog.tsx#IntegrityDetailDialog
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
- **student:** None — `GET /api/courses/{id}/gradebook` is API-only (no student gradebook UI is mounted under `src/app/courses/`), and `/teach/*` is blocked by `src/proxy.ts` and `TeachLayout`.
  Evidence:
  - code: src/proxy.ts#proxy
- **teacher, anonymous:** None — `src/proxy.ts` and `/teach/*` loaders block `anonymous` (redirect to `/login`) and non-team `teacher` (`notFound()`).
  Evidence:
  - code: src/proxy.ts#proxy
  - code: src/app/teach/classroom/[courseId]/gradebook/page.tsx#ClassroomGradebookPage

## Data

- `Assignment`
- `Submission`
- `SubmissionVersion`
- `QuizAttempt`
- `QuizAudioPlay`
- `Class`
- `ClassMembership`
- `ClassStudentCode`
- `LessonActivity`
- `LessonProgress`

## Open questions

- **OQ-020-1:** `docs/learning-platform-redesign.md` (Phase 11 row) describes the gradebook as "teacher matrix + student view, CSV export", but no UI calls `GET /api/courses/{id}/gradebook` (teacher pages call `buildGradebook` server-side), there is no student gradebook UI in `src/app/courses/`, and CSV export is API-only (`GradebookView` always requests `format=xlsx`). Tracked in #54.
  Evidence:
  - code: src/app/api/courses/[id]/gradebook/route.ts#GET
  - code: src/app/teach/components/GradebookView.tsx#GradebookView
