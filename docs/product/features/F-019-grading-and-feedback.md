# F-019 Grading & Feedback

Domain: Assessment
Status: as-is (verified 2026-12-10)

## Summary

Teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`) inspect individual submissions via `GET /api/submissions/{id}` (which returns the row, R2 text/answers body, and presigned attachment URLs; students may read only their own) and grade or return them for revision via `PATCH /api/submissions/{id}`. Grading validates `grade <= maxPoints`, validates `rubricScores` against either `Assignment.rubric` (unique trimmed criterion titles within each criterion's `maxPoints`, summing to `grade`) or `Assignment.questions` (known `questionId`s within each question's `maxPoints`, summing to `grade`), updates `Submission` and mirrors the grade snapshot onto the latest `SubmissionVersion` in one transaction (`mirrorGradeToLatestVersion`), and sends a transactional `Notification` to the student. Staff also manage personal reusable feedback snippets (`CommentTemplate`, max 50 per teacher/admin, strictly scoped to `ownerId === user.id` including for `admin`) via `GET`/`POST /api/comment-templates` and `DELETE /api/comment-templates/{id}`.

## Roles

| Role          | Access                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| student       | see S-019-4, S-019-5, S-019-8, S-019-10 (read own submission; denied grading and all comment-template routes with 403)               |
| teacher-owner | see S-019-1, S-019-2, S-019-3, S-019-6, S-019-7, S-019-9 (read/grade course submissions; manage own comment templates)               |
| co-teacher    | see S-019-1, S-019-2, S-019-3, S-019-6, S-019-7, S-019-9 (via `isCourseTeacher` / `requirePermission`; manage own comment templates) |
| admin         | see S-019-1, S-019-2, S-019-3, S-019-6, S-019-7, S-019-9 (bypasses course team checks; comment templates remain strictly personal)   |
| teacher       | see S-019-5, S-019-6, S-019-7, S-019-9 (non-team `teacher` denied `GET`/`PATCH /submissions/{id}` with 403; own templates only)      |
| anonymous     | see S-019-11 (401 via `requireAuth` on `GET` / templates, or 404 before 401 on `PATCH /api/submissions/{id}`)                        |

## Rules

- **BR-019-1:** `GET /api/submissions/{id}` requires `requireAuth` (401), loads the `Submission` (404 if missing), admits only `user.role === "admin"`, `isCourseTeacher(user.id, courseId)`, or `user.id === sub.userId` (403 `"You cannot view this submission"` otherwise), and returns the row with R2 `content` and presigned `attachments` URLs (`null` for invalid keys).
  Evidence:
  - code: src/app/api/submissions/[id]/route.ts#GET
  - code: src/lib/auth.ts#isCourseTeacher
  - test: src/app/api/submissions/[id]/route.test.ts › GET /api/submissions/[id] › resolves presigned URLs for valid attachments and null for invalid keys
- **BR-019-2:** `PATCH /api/submissions/{id}` loads the `Submission` first (404 if missing), enforces `requirePermission(req, "update", "submission", { courseId })` (`teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`), parses `submissionGradeSchema` (`grade >= 0`, optional `rubricScores`, optional `feedback <= 5000`, `status: "GRADED" | "RETURNED"` defaulting to `"GRADED"`), rejects `grade > assignment.maxPoints` (400), and when `(hasRubric || hasQuestions) && data.rubricScores` validates criterion uniqueness/existence/maxPoints (or `questionId` existence/maxPoints) and `sum === data.grade` (400).
  Evidence:
  - decision: D-256
  - decision: D-439
  - code: src/app/api/submissions/[id]/route.ts#PATCH
  - code: src/lib/validation.ts#submissionGradeSchema
  - test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › rejects a grade above maxPoints (400)
  - test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › requires rubric scores to sum to the grade (400)
  - test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] — rubric criterion validation (D-439) › rejects a criterion score above that criterion's maxPoints (400)
- **BR-019-3:** `PATCH /api/submissions/{id}` updates `Submission` (`grade`, `rubricScores`, `feedback`, `gradedAt`, `gradedById`, `status`) and mirrors the grade snapshot onto the latest `SubmissionVersion` (`mirrorGradeToLatestVersion`) inside a single `prisma.$transaction`, then sends a transactional `Notification` to `sub.userId` with `ctaUrl: "/courses/<slug>/learn?lesson=<lessonId>"` and status-specific copy (`GRADED` vs `RETURNED`).
  Evidence:
  - decision: D-469
  - code: src/app/api/submissions/[id]/route.ts#PATCH
  - code: src/lib/submission-versions.ts#mirrorGradeToLatestVersion
  - test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › grades the submission and notifies the student
  - test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › notifies with the 'needs revision' copy when status is RETURNED
  - test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] — nhân bản điểm lên bản mới nhất › chấm ghi điểm/góp ý lên bản mới nhất
- **BR-019-4:** `GET /api/comment-templates` and `POST /api/comment-templates` require `requireAuth` (401) and `teacher` or `admin` role (403 for `student`, via role check on `GET` and `requirePermission` on `POST`), scope queries strictly to `{ ownerId: user.id }` (including for `admin`), deduplicate `POST` by `(ownerId, text)` inside `withAdvisoryLock("comment_template:<userId>")` (returning `200` with the existing row), and enforce `MAX_TEMPLATES_PER_TEACHER = 50` (400 `COMMENT_TEMPLATE_LIMIT_REACHED`).
  Evidence:
  - decision: D-439
  - code: src/app/api/comment-templates/route.ts#GET
  - code: src/app/api/comment-templates/route.ts#POST
  - test: src/app/api/comment-templates/route.test.ts › GET /api/comment-templates › admin thao tác mẫu của chính mình (chỉ thấy mẫu admin tạo)
  - test: src/app/api/comment-templates/route.test.ts › POST /api/comment-templates › text đã tồn tại ⇒ trả mẫu cũ với 200, không tạo mới
  - test: src/app/api/comment-templates/route.test.ts › POST /api/comment-templates › POST mẫu thứ 51 ⇒ lỗi nghiệp vụ (khoá i18n)
- **BR-019-5:** `DELETE /api/comment-templates/{id}` requires `requireAuth` (401) and `requirePermission(req, "delete", "comment_template", { ownerId: user.id })` (403 for `student`), looks up the row (404 if missing), and enforces `existing.ownerId === user.id` (403 even for `admin`, because comment templates are personal).
  Evidence:
  - decision: D-439
  - code: src/app/api/comment-templates/[id]/route.ts#DELETE
  - test: src/app/api/comment-templates/[id]/route.test.ts › DELETE /api/comment-templates/[id] › admin xoá mẫu của người khác ⇒ 403 (mẫu là cá nhân)

## Scenarios

### S-019-1 Teaching staff inspects a submission

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `GET /api/submissions/{id}`
Then the server returns 200 with the `Submission`, student `{ id, name, email, image }`, `assignment` config, R2 `content`, and presigned `attachments` URLs
Evidence:

- code: src/app/api/submissions/[id]/route.ts#GET
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/submissions/[id]/route.test.ts › GET /api/submissions/[id] › resolves presigned URLs for valid attachments and null for invalid keys

### S-019-2 Teaching staff grades or returns a submission and notifies the student

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they send a valid `submissionGradeSchema` payload to `PATCH /api/submissions/{id}` with `status: "GRADED"` or `"RETURNED"`
Then `Submission` and the latest `SubmissionVersion` are updated atomically in `$transaction`, a `Notification` is sent to `sub.userId`, and the updated `Submission` is returned with 200
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › grades the submission and notifies the student
- test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › notifies with the 'needs revision' copy when status is RETURNED
- test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] — nhân bản điểm lên bản mới nhất › trả lại (RETURNED) cũng ghi lên bản mới nhất

### S-019-3 Invalid grade, rubric mismatch, or missing submission returns 400 or 404

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller
When they `PATCH /api/submissions/{id}` for a missing `id` (404), with `grade > maxPoints`, duplicate/unknown/excess rubric criterion scores, unknown/excess `questionId` scores, or `rubricScores` whose sum !== `grade` (400)
Then the server returns 404 or 400 without updating `Submission` or sending a notification
Evidence:

- code: src/app/api/submissions/[id]/route.ts#PATCH
- test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › returns 404 when the submission is missing
- test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › rejects a grade above maxPoints (400)
- test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] — rubric criterion validation (D-439) › rejects a score for a criterion that is not in the rubric (400)

### S-019-4 Student reads own submission and post-grading feedback

Role: student
Given an authenticated `student` who owns `Submission` `{id}`
When the student calls `GET /api/submissions/{id}`
Then the server returns 200 with their `Submission` (`grade`, `rubricScores`, `feedback`, `status`), R2 `content`, and presigned `attachments` URLs
Evidence:

- code: src/app/api/submissions/[id]/route.ts#GET
- test: src/app/api/submissions/[id]/route.test.ts › GET /api/submissions/[id] › resolves presigned URLs for valid attachments and null for invalid keys

### S-019-5 Non-team user or unrelated student is denied reading or grading a submission

Role: student, teacher
Given a `student` who does not own `{id}`, a non-team `teacher`, or a `student` attempting to grade
When they call `GET /api/submissions/{id}` (not own, not team) or `PATCH /api/submissions/{id}`
Then `GET` returns 403 `"You cannot view this submission"` and `PATCH` returns 403 via `requirePermission` (or 404 if `{id}` does not exist)
Evidence:

- code: src/app/api/submissions/[id]/route.ts#GET
- test: src/app/api/submissions/[id]/route.test.ts › PATCH /api/submissions/[id] › maps a 403 from requirePermission

### S-019-6 Teachers and admins list and create personal comment templates

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` or `admin`
When they call `GET /api/comment-templates` or `POST /api/comment-templates` with valid `text` (1–500 chars)
Then `GET` returns only their own templates ordered newest-first, and `POST` returns the existing template with 200 if identical `text` exists or creates a new one with 201 (up to 50)
Evidence:

- test: src/app/api/comment-templates/route.test.ts › GET /api/comment-templates › teacher chỉ thấy mẫu của mình
- test: src/app/api/comment-templates/route.test.ts › POST /api/comment-templates › teacher tạo được mẫu hợp lệ
- test: src/app/api/comment-templates/route.test.ts › POST /api/comment-templates › text đã tồn tại ⇒ trả mẫu cũ với 200, không tạo mới

### S-019-7 Exceeding 50 comment templates or blank/oversized text returns 400

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` or `admin`
When they send blank or >500-char `text`, or create a 51st template on `POST /api/comment-templates`
Then the server returns 400 (`COMMENT_TEMPLATE_LIMIT_REACHED` at 50, or zod field error on `text`)
Evidence:

- test: src/app/api/comment-templates/route.test.ts › POST /api/comment-templates › POST mẫu thứ 51 ⇒ lỗi nghiệp vụ (khoá i18n)
- test: src/app/api/comment-templates/route.test.ts › POST /api/comment-templates › text rỗng hoặc chỉ khoảng trắng ⇒ 400 có field text
- test: src/app/api/comment-templates/route.test.ts › POST /api/comment-templates › text > 500 ký tự ⇒ 400 có field text

### S-019-8 Students are denied all comment-template endpoints with 403

Role: student
Given an authenticated `student`
When the student calls `GET`, `POST /api/comment-templates`, or `DELETE /api/comment-templates/{id}`
Then the server responds with 403 without reading or mutating `CommentTemplate`
Evidence:

- test: src/app/api/comment-templates/route.test.ts › GET /api/comment-templates › student ⇒ 403
- test: src/app/api/comment-templates/route.test.ts › POST /api/comment-templates › student ⇒ 403
- test: src/app/api/comment-templates/[id]/route.test.ts › DELETE /api/comment-templates/[id] › student ⇒ 403

### S-019-9 Only the creator (never another teacher or admin) can delete a comment template

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` or `admin`
When they call `DELETE /api/comment-templates/{id}`
Then the server returns 200 `{ id, deleted: true }` when `existing.ownerId === user.id`, 404 when missing, and 403 when `existing.ownerId !== user.id` (even for `admin`)
Evidence:

- test: src/app/api/comment-templates/[id]/route.test.ts › DELETE /api/comment-templates/[id] › teacher xoá mẫu của chính mình ⇒ 200
- test: src/app/api/comment-templates/[id]/route.test.ts › DELETE /api/comment-templates/[id] › admin xoá mẫu của người khác ⇒ 403 (mẫu là cá nhân)
- test: src/app/api/comment-templates/[id]/route.test.ts › DELETE /api/comment-templates/[id] › không tìm thấy mẫu ⇒ 404

### S-019-10 Graded submission displays score, feedback, and answer key to the student

Role: student
Given an enrolled `student` whose `Submission.status` is `GRADED` (or `RETURNED`)
When the student opens the assignment in `/courses/[slug]/learn`
Then `AssignmentSubmit` displays their `grade`, `rubricScores` breakdown, `feedback`, and status, and when `GRADED` locks resubmission and enables `answerKeyUnderQuestions` so reference answers appear under each question (D-427)
Evidence:

- decision: D-427
- code: src/app/courses/components/AssignmentSubmit.tsx#AssignmentSubmit
- code: src/lib/assignment-questions.ts#answerKeyUnderQuestions

### S-019-11 Anonymous callers receive 401 (or 404 on missing submission for PATCH)

Role: anonymous
Given an unauthenticated visitor
When they call `GET /api/submissions/{id}`, `GET`/`POST /api/comment-templates`, or `DELETE /api/comment-templates/{id}`
Then `requireAuth` returns 401; on `PATCH /api/submissions/{id}`, `loadSubmission` runs before `requirePermission`, returning 404 if the submission is missing or 401 if it exists
Evidence:

- code: src/app/api/submissions/[id]/route.ts#PATCH
- test: src/app/api/submissions/[id]/route.test.ts › GET /api/submissions/[id] › maps an AuthError from requireAuth to its HTTP status
- test: src/app/api/comment-templates/route.test.ts › GET /api/comment-templates › khách ⇒ 401
- test: src/app/api/comment-templates/[id]/route.test.ts › DELETE /api/comment-templates/[id] › khách ⇒ 401

## Endpoints

| Method & Path                      | Purpose                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------- |
| GET /api/submissions/{id}          | Read submission row, R2 content, and presigned attachment URLs             |
| PATCH /api/submissions/{id}        | Grade or return a submission, mirror to latest version, and notify student |
| GET /api/comment-templates         | List caller's personal `CommentTemplate` rows                              |
| POST /api/comment-templates        | Create (or deduplicate) a personal `CommentTemplate` (max 50)              |
| DELETE /api/comment-templates/{id} | Delete caller's own `CommentTemplate`                                      |

## UI surfaces

- **teacher-owner, co-teacher, admin:** `/teach/grading/[lessonId]` (`GradingPage`, guarded by `requireClassroomAccess` and redirected from legacy `/teach/lessons/[id]/submissions` via `LegacySubmissionsRedirect`) mounts `GradingDesk`, which loads `GET /api/lessons/{id}/submissions`, `GET /api/submissions/{id}`, `GET`/`POST /api/comment-templates`, and `DELETE /api/comment-templates/{id}`, lets staff score overall/rubric/per-question points and write feedback with reusable templates (`PATCH /api/submissions/{id}`), and lists overdue students.
  Evidence:
  - decision: D-439
  - code: src/app/teach/grading/[lessonId]/page.tsx#GradingPage
  - code: src/app/teach/lessons/[id]/submissions/page.tsx#LegacySubmissionsRedirect
  - code: src/app/teach/components/grading/GradingDesk.tsx#GradingDesk
- **student:** On `/courses/[slug]/learn` (`LessonPane`, `type === "ASSIGNMENT"` and `!lesson.lock.locked`), `AssignmentSubmit` renders the graded score, `rubricScores`, `feedback`, and (when `status === "GRADED"`) locks resubmission and reveals `AssignmentAnswerKey` under each question (D-427).
  Evidence:
  - decision: D-427
  - code: src/app/courses/components/AssignmentSubmit.tsx#AssignmentSubmit
- **teacher, anonymous:** None — `/teach/grading/[lessonId]` is blocked by `src/proxy.ts` and `requireClassroomAccess` (`notFound()` for non-team `teacher`, redirect to `/login` for `anonymous`), and `/courses/[slug]/learn` redirects `anonymous` to `/login` (D-465).
  Evidence:
  - decision: D-465
  - code: src/proxy.ts#proxy
  - code: src/app/teach/grading/[lessonId]/page.tsx#GradingPage

## Data

- `Submission`
- `SubmissionVersion`
- `SubmissionStatus` (`SUBMITTED`, `GRADED`, `RETURNED`)
- `Assignment`
- `CommentTemplate`
- `Notification`

## Open questions

None.
