# F-018 Submissions & Versions

Domain: Assessment
Status: as-is (verified 2026-12-11)

## Summary

Learners submit assignment work through `POST /api/lessons/{id}/submissions` (writing text or per-question `{ answers: { [questionId]: value } }` bodies to R2 and optionally attaching files uploaded via `POST /api/lessons/{id}/submissions/upload`). Every successful submit upserts `Submission` (`status: "SUBMITTED"`), preserves the prior body to an immutable R2 version key, appends a `SubmissionVersion` row (`versionNo = max + 1`, with optional `revisionReason` on resubmissions), marks `LessonProgress` `COMPLETED` (`SUBMIT_ASSIGNMENT`, see F-008), triggers `checkAndIssueCert`, and notifies the teaching team only when the learner belongs to a `MANAGED` class. `OPEN`-class ("self-check") learners may submit text but are blocked from uploading or attaching files (`403 FREE_LEARNER_NO_ATTACHMENTS`), and `GET /api/lessons/{id}/submissions` returns either a learner's own submission (with `selfCheckOnly` and `versionCount`) or all `MANAGED`-class submissions (with student `email` and `name`) for teaching staff. Teaching staff download versioned attachment files through `GET /api/submissions/{id}/versions/{n}/files/{k}` (302 to a 300-second presigned R2 URL, gated on the course owner's `gradebook_export` entitlement).

## Roles

| Role          | Access                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-018-1, S-018-2, S-018-3, S-018-4, S-018-5, S-018-6, S-018-7, S-018-8, S-018-12, S-018-14 (own submissions; 403 on version file route)       |
| teacher-owner | see S-018-9, S-018-10, S-018-11 (lists managed-class submissions; 302 version file download if owner has `gradebook_export`; 403 on submit)       |
| co-teacher    | see S-018-9, S-018-10, S-018-11 (via `getLessonGate` / `isCourseTeacher`; file download gated on owner's `gradebook_export`)                      |
| admin         | see S-018-9, S-018-10, S-018-11 (bypasses `assertLearner` on submit/upload if enrolled, and bypasses `gradebook_export` on version file download) |
| teacher       | see S-018-8, S-018-10, S-018-12 (non-team `teacher` denied submit/upload via `assertLearner` and file download with 403)                          |
| anonymous     | see S-018-13 (401 via `requireAuth` on all four endpoints)                                                                                        |

## Rules

- **BR-018-1:** `GET /api/lessons/{id}/submissions` requires `requireAuth` and `getLessonGate` (`canView` 404, non-owner `lock.locked` 403); for `gate.isOwnerOrAdmin` it returns `{ role: "teacher", assignment, submissions }` scoped to `getManagedMemberIds(gate.courseId)` (any user who has ever held a `ClassMembership` in any `MANAGED` class of the course, including former members with `leftAt` set and `ENDED` classes; when `?class=` is provided, it intersects with `getClassMemberIds(classId)`, which drops members with `leftAt` set unless the class is `ENDED` — 404 if the class is not in the course) including student `{ id, name, email, image }`, while for non-staff callers it returns `{ role: "student", assignment: publicAssignment, submission, versionCount, selfCheckOnly }` with `dueAt` resolved via `resolveDueAt` and answer keys stripped via `stripQuestionHints`.
  Evidence:
  - decision: D-256
  - code: src/app/api/lessons/[id]/submissions/route.ts#GET
  - code: src/lib/class-roster.ts#getManagedMemberIds
  - code: src/lib/class-roster.ts#getClassMemberIds
  - test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › returns every submission to the teaching team
  - test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › Đ9: teacher list empty when course has no MANAGED members
  - test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › Đ9: free learner GET has selfCheckOnly: true
- **BR-018-2:** `POST /api/lessons/{id}/submissions/upload` enforces `requireAuth` (401), `enforceRateLimit` (20 requests per 60s per `user.id`, 429), `assertLearner` (403 for `teacher`, exempting `admin`), `getLessonGate` (`canView` 404, non-owner `lock.locked` 403), `assignment` existence (404) and `submissionTypes.includes("FILE")` (400), an existing `Enrollment` (403), `hasManagedMembership` (403 `FREE_LEARNER_NO_ATTACHMENTS`), the same effective deadline as submit (`resolveDueAt(assignment.dueAt, gate.lessonOverride)`, `!allowLate && now > dueAt` → 403 `"The due date has passed"`) and a `GRADED` `Submission` (409 `"This submission has already been graded"`) — both before the request body is read — and server-side file presence / client-declared `file.type` against `ALLOWED_MIME` (content is not sniffed) / `maxFileSizeMB` checks (400) before uploading to R2 and returning `{ key, name, size, mime }`; it does not check cumulative `maxFiles` (see `OQ-018-1`).
  Evidence:
  - code: src/app/api/lessons/[id]/submissions/upload/route.ts#POST
  - code: src/lib/auth.ts#assertLearner
  - test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › enrolled MANAGED-class student uploads (200, key returned)
  - test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › enrolled student outside any MANAGED class is rejected 403 FREE_LEARNER_NO_ATTACHMENTS
  - test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › rate limit exceeded returns 429 and uploads nothing
  - test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload — deadline & graded lock (#52) › past due, allowLate=false => 403 and uploadSubmissionFile not called
  - test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload — deadline & graded lock (#52) › class override moves the due date into the future => 200
  - test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload — deadline & graded lock (#52) › existing GRADED submission => 409 and no upload
  - test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload — deadline & graded lock (#52) › existing RETURNED submission => 200
- **BR-018-3:** `POST /api/lessons/{id}/submissions` enforces `requireAuth` (401), `assertLearner` (403 for `teacher`), `getLessonGate` (`canView` 404, non-owner `lock.locked` 403), `assignment` (404), `submissionCreateSchema` (400), effective deadline (`resolvedDueAt && !allowLate && now > resolvedDueAt` → 403), `hasManagedMembership` for attachments (`403 FREE_LEARNER_NO_ATTACHMENTS`), `isSubmissionFileKey` and `maxFiles` (400), per-question `sanitizeAnswer` (`400 ASSIGNMENT_ANSWER_INVALID` with field `answers.<id>`) and non-empty check (400), and rejects resubmitting a `GRADED` submission with 409 (while `RETURNED` or `SUBMITTED` may resubmit).
  Evidence:
  - decision: D-420
  - decision: D-424
  - code: src/app/api/lessons/[id]/submissions/route.ts#POST
  - code: src/lib/assignment-questions.ts#sanitizeAnswer
  - test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › rejects resubmitting an already-GRADED submission (409)
  - test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › allows resubmitting when the prior submission was RETURNED, not GRADED
  - test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › P3-2: lớp gia hạn qua ngày mai ⇒ nộp được dù hạn khoá đã qua
- **BR-018-4:** On a valid `POST /api/lessons/{id}/submissions`, the server writes the immutable version object (`submissionVersionKey`) and current R2 key (`writeSubmissionContent`) after calling `preserveCurrentVersion`, then inside `prisma.$transaction` verifies `Enrollment` (`updateMany` `lastLessonId`, throwing 403 if `count === 0` per `D-151`), upserts `Submission` (`status: "SUBMITTED"`, clearing prior `grade`, `rubricScores`, `feedback`, `gradedById`, `gradedAt`), creates a `SubmissionVersion` (`recordSubmissionVersion`; any `P2002` inside the transaction triggers exactly one retry because `isVersionNoConflict` treats a missing `meta.target` as a version conflict and Prisma 7 driver-adapter errors carry no `target`, so a concurrent first submit retries as an update and returns 201 (if the race surfaces as `P2002`, after one retry as an update; 409 occurs only if the retry hits `P2002` again — note that the route test mocks `meta.target: ["submissionId", "versionNo"]`, a shape Prisma 7 does not produce); storing `revisionReason` only when `askRevisionReason && existing`), and marks `LessonProgress` `COMPLETED` (`SUBMIT_ASSIGNMENT`); because the `409` `GRADED` check runs outside `$transaction` (and `PATCH` has no status precondition), a concurrent grade landing before upsert is cleared or mirrored onto the new version. After `$transaction` commits, `checkAndIssueCert` runs and `ownerId` + `ACCEPTED` co-teachers are notified only when `hasManagedMembership` is true.
  Evidence:
  - decision: D-151
  - decision: D-469
  - code: src/app/api/lessons/[id]/submissions/route.ts#POST
  - code: src/lib/submission-versions.ts#preserveCurrentVersion
  - code: src/lib/submission-versions.ts#recordSubmissionVersion
  - test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › submits text, writes R2, completes the lesson, returns 201
  - test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › Đ9: free learner text submit ⇒ 201, no teacher notification
- **BR-018-5:** `GET /api/submissions/{id}/versions/{n}/files/{k}` requires `requireAuth` (401), looks up the `Submission` (404), admits only `admin` or `isCourseTeacher(user.id, courseId)` (403 `"errors.forbidden"` for everyone else including the submitting student), gates non-admin callers on the course owner's `FEATURES.GRADEBOOK_EXPORT` via `requireFeatureForTier`, resolves version `n` (falling back to `Submission.attachments` for `n = 1` when `versionCount === 0`), verifies `isSubmissionFileKey`, sanitizes `?name=` (or `attachment.name`, stripping control/RLO characters and forbidden ASCII, capped at 150 chars), and returns `302` to a 300-second presigned R2 URL with `Cache-Control: no-store`.
  Evidence:
  - decision: D-469
  - code: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.ts#GET
  - test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › chủ khoá ⇒ 302 tới URL ký 300 giây
  - test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › tier chủ khoá thiếu gradebook_export ⇒ 403 không presign

## Scenarios

### S-018-1 Enrolled student submits and resubmits text and creates immutable versions

Role: student
Given an enrolled `student` on an unlocked assignment whose effective `dueAt` is open (or `allowLate: true`) and whose `Submission` is absent, `SUBMITTED`, or `RETURNED`
When the student posts text or per-question `answers` (with optional `revisionReason` when `askRevisionReason` is enabled on a resubmission) to `POST /api/lessons/{id}/submissions`
Then the server preserves any prior body, writes the immutable version object and current R2 key, upserts `Submission` (`SUBMITTED`, clearing prior grade/feedback), records a `SubmissionVersion`, marks `LessonProgress` `COMPLETED`, calls `checkAndIssueCert`, notifies the teaching team if in a `MANAGED` class (skipping notifications if `OPEN`-class), and returns 201 `{ ok: true, selfCheckOnly }`
Evidence:

- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › submits text, writes R2, completes the lesson, returns 201
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › allows resubmitting when the prior submission was RETURNED, not GRADED
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › Đ9: free learner text submit ⇒ 201, no teacher notification

### S-018-2 Managed-class student uploads attachments and submits files

Role: student
Given an enrolled `student` in a `MANAGED` class on an assignment with `"FILE"` in `submissionTypes`
When the student uploads an allowed MIME file within `maxFileSizeMB` via `POST /api/lessons/{id}/submissions/upload` (within the 20/60s rate limit) and submits the returned `{ key, name, size, mime }` descriptors (up to `maxFiles`) to `POST /api/lessons/{id}/submissions`
Then `upload` writes the file to R2 and returns 200 with the descriptor, and `submit` stores `attachments` on `Submission` and `SubmissionVersion` (ignoring `attachments` if `"FILE"` is not in `submissionTypes`)
Evidence:

- test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › enrolled MANAGED-class student uploads (200, key returned)
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › accepts a file-only submission when text is not allowed
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › ignores submitted attachments when the assignment doesn't allow files

### S-018-3 Never-managed (open-class) learner is blocked from uploading or attaching files

Role: student
Given an enrolled `student` who has never been a member of any `MANAGED` class for the course (`hasManagedMembership` false; former members still count)
When the student calls `POST /api/lessons/{id}/submissions/upload` or submits non-empty `attachments` to `POST /api/lessons/{id}/submissions`
Then the server responds with 403 `FREE_LEARNER_NO_ATTACHMENTS` (while `GET /api/lessons/{id}/submissions` returns `selfCheckOnly: true`)
Evidence:

- test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › enrolled student outside any MANAGED class is rejected 403 FREE_LEARNER_NO_ATTACHMENTS
- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › Đ9: free learner GET has selfCheckOnly: true

### S-018-4 Student reads own submission with stripped assignment config

Role: student
Given an authenticated `student` with view access and an unlocked module
When the student calls `GET /api/lessons/{id}/submissions`
Then the server returns `{ role: "student", assignment, submission, versionCount, selfCheckOnly }` with `dueAt` resolved for their class, `sample`/`explanation` stripped, `orphanAnswers` surfaced for deleted questions, and presigned `attachments` URLs
Evidence:

- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › returns the student's own submission with R2 content + presigned attachment URLs
- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › T-12: a student gets the CHOICE config, context and hint — never the answer key
- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › P3-2: học sinh thấy hạn của lớp, không phải hạn khoá

### S-018-5 Graded submission or closed deadline rejects resubmission

Role: student
Given an enrolled `student` whose `Submission.status` is `GRADED` or whose effective `dueAt` has passed with `allowLate: false`
When the student calls `POST /api/lessons/{id}/submissions`
Then the server returns 403 `"The due date has passed"` (deadline closed) or 409 `"This submission has already been graded"` (`GRADED` lock) without modifying `Submission`
Evidence:

- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › rejects a late submission when late is disallowed (403)
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › P3-2: lớp rút hạn về hôm qua ⇒ 403 dù hạn khoá còn mai
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › rejects resubmitting an already-GRADED submission (409)

### S-018-6 Unenrolled student is rejected on upload and submit

Role: student
Given a `student` with view access (`PUBLIC` course) who has no `Enrollment` row
When the student calls `POST /api/lessons/{id}/submissions/upload` or `POST /api/lessons/{id}/submissions`
Then the server responds with 403 `"Enroll in this course to submit"` (note: `POST /submissions` writes the R2 body before rolling back the DB transaction)
Evidence:

- code: src/app/api/lessons/[id]/submissions/route.ts#POST
- test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › student not enrolled is rejected 403
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › 403 when the learner is not enrolled (count 0)

### S-018-7 Invalid upload, rate limit, or invalid submission payload returns 400 or 429

Role: student
Given an enrolled `student`
When they exceed 20 uploads/60s (429), upload a missing/disallowed-MIME/oversized file or to a text-only assignment (400), or submit empty content, >`maxFiles` attachments, a foreign attachment key, or an invalid `CHOICE` answer (400 `ASSIGNMENT_ANSWER_INVALID`)
Then the server returns 400 or 429 without creating a `Submission` or `SubmissionVersion`
Evidence:

- code: src/app/api/lessons/[id]/submissions/route.ts#POST
- test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › rejects a disallowed mime (400)
- test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › rate limit exceeded returns 429 and uploads nothing
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › rejects an empty submission with no text and no files (400)
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › rejects more attachments than maxFiles (400)

### S-018-8 Locked module or missing view access rejects submission reads and writes

Role: student, teacher
Given a `student` or non-team `teacher` without view access (`!gate?.canView`) or on a locked module (`gate.lock.locked`)
When they call `GET /api/lessons/{id}/submissions`, `POST /api/lessons/{id}/submissions`, or `POST /api/lessons/{id}/submissions/upload`
Then the server returns 404 (`!canView`) or 403 (`locked` on `GET`, `POST`, and `upload`, or `assertLearner` 403 for `teacher` before `getLessonGate` on `POST`)
Evidence:

- code: src/app/api/lessons/[id]/submissions/route.ts#POST
- code: src/app/api/lessons/[id]/submissions/upload/route.ts#POST
- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › returns 404 when the lesson is not viewable
- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › 403 when the module is locked for a learner

### S-018-9 Staff lists managed-class submissions and bypasses module locks

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` (`gate.isOwnerOrAdmin` true)
When they call `GET /api/lessons/{id}/submissions` (optionally with `?class=`)
Then the server returns `{ role: "teacher", assignment, submissions }` containing only `MANAGED`-class members' rows (including student `id`, `name`, `email`, `image`), even if the module is locked, or 404 if `?class=` does not belong to the course
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › returns every submission to the teaching team
- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › lets the owner/admin view a locked module (not 403)

### S-018-10 Teachers cannot submit or upload as learners (admin is exempt)

Role: teacher-owner, co-teacher, admin, teacher
Given a `teacher`-role user (`teacher-owner`, `co-teacher`, or non-team `teacher`) or an `admin`
When they call `POST /api/lessons/{id}/submissions` or `POST /api/lessons/{id}/submissions/upload`
Then `assertLearner` rejects all `teacher`-role users with 403 `"Teachers cannot participate in courses as learners"`, whereas `admin` passes `assertLearner` and follows the learner path if enrolled
Evidence:

- code: src/lib/auth.ts#assertLearner
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › blocks a teacher via assertLearner (403)
- test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › teacher (course owner) is rejected 403
- test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › admin enrolled + member uploads

### S-018-11 Teaching team downloads versioned submission files via 302 presigned URL

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher` (when the course owner's plan has `gradebook_export`), or `admin` (who bypasses `gradebook_export`)
When they call `GET /api/submissions/{id}/versions/{n}/files/{k}` with valid version `n` and attachment index `k` (or `n=1` on a legacy submission with 0 versions)
Then the server returns `302` to a 300-second presigned R2 URL with sanitized filename and `Cache-Control: no-store` (or 403 `FEATURE_LOCKED` if owner lacks `gradebook_export`, 404 if `n`/`k`/key is invalid)
Evidence:

- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › chủ khoá ⇒ 302 tới URL ký 300 giây
- test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › co-teacher ⇒ 302
- test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › admin ⇒ 302 và không kiểm tier
- test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › tier chủ khoá thiếu gradebook_export ⇒ 403 không presign

### S-018-12 Students and non-team teachers are denied versioned file download

Role: student, teacher
Given a `student` (including the submission's author) or a non-team `teacher`
When they call `GET /api/submissions/{id}/versions/{n}/files/{k}`
Then the server returns 403 `"errors.forbidden"` (or 404 if the `Submission` does not exist)
Evidence:

- test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › học sinh nộp bài ⇒ 403
- test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › học sinh khác ⇒ 403

### S-018-13 Anonymous visitors receive 401 on all submission endpoints

Role: anonymous
Given an unauthenticated visitor (with or without `?share=`)
When they call `GET`/`POST /api/lessons/{id}/submissions`, `POST /api/lessons/{id}/submissions/upload`, or `GET /api/submissions/{id}/versions/{n}/files/{k}`
Then `requireAuth` rejects with 401 before any submission data or presigned URL is returned
Evidence:

- test: src/app/api/lessons/[id]/submissions/route.test.ts › GET /api/lessons/[id]/submissions › không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài
- test: src/app/api/lessons/[id]/submissions/upload/route.test.ts › POST /api/lessons/[id]/submissions/upload › maps a 401 from requireAuth
- test: src/app/api/submissions/[id]/versions/[n]/files/[k]/route.test.ts › GET /api/submissions/[id]/versions/[n]/files/[k] › chưa đăng nhập ⇒ 401

### S-018-14 Returned submission after a closed deadline blocks resubmission

Role: student
Given an enrolled `student` whose `Submission.status` is `RETURNED` after the effective `dueAt` (`resolveDueAt`) has passed with `allowLate: false`
When the student receives the `"Bài của bạn cần chỉnh sửa"` notification and opens `/courses/[slug]/learn` or calls `POST /api/lessons/{id}/submissions`
Then `AssignmentSubmit` hides editing (`canEdit = !graded && !closed`), `POST` returns 403 `"The due date has passed"`; there is no per-student extension, and the only remedy is a class-level due override (`resolveDueAt`) (product gap: the `RETURNED` notification asks for a revision the deadline forbids; `D-136` enforces due/late on resubmit and no decision exempts `RETURNED`)
Evidence:

- decision: D-136
- code: src/app/api/lessons/[id]/submissions/route.ts#POST
- code: src/app/courses/components/AssignmentSubmit.tsx#AssignmentSubmit
- code: src/lib/class-schedule-core.ts#resolveDueAt
- test: src/app/api/lessons/[id]/submissions/route.test.ts › POST /api/lessons/[id]/submissions › P3-2: lớp gia hạn qua ngày mai ⇒ nộp được dù hạn khoá đã qua

## Endpoints

| Method & Path                                    | Purpose                                                                          |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| GET /api/lessons/{id}/submissions                | Read own submission (student) or managed-class submissions list (staff)          |
| POST /api/lessons/{id}/submissions               | Submit/resubmit work, create `SubmissionVersion`, mark `LessonProgress` complete |
| POST /api/lessons/{id}/submissions/upload        | Upload one attachment to R2 (rate-limited, managed-class learners only)          |
| GET /api/submissions/{id}/versions/{n}/files/{k} | Redirect (302) to short-lived presigned R2 URL for a version's attachment        |

## UI surfaces

- **student:** On `/courses/[slug]/learn` (`LessonPane`, when `type === "ASSIGNMENT"` and `!lesson.lock.locked`), `AssignmentSubmit` loads `GET /api/lessons/{id}/submissions`, renders text/per-question (`AssignmentQuestionField` for `SHORT`/`LONG`/`CHOICE`) and renders the file dropzone whenever `FILE` is allowed (also for `selfCheckOnly` learners, whose upload then fails with `403 FREE_LEARNER_NO_ATTACHMENTS` — a UI product gap), shows `revisionReason` when `askRevisionReason` is enabled on resubmissions, and displays status (`SUBMITTED`, `GRADED`, `RETURNED`, or `selfCheckOnly` note), `versionCount`, and attachments.
  Evidence:
  - decision: D-424
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/AssignmentSubmit.tsx#AssignmentSubmit
  - code: src/app/courses/components/AssignmentQuestionField.tsx#AssignmentQuestionField
- **teacher-owner, co-teacher, admin:** On `/courses/[slug]/learn`, `LessonPane` passes `preview = sp.preview === "1" && data.isOwnerOrAdmin` and `simulate = preview && sp.simulate === "1"` to `AssignmentSubmit`. When `(preview && !simulate) || (role === "teacher" && !simulate)`, `AssignmentSubmit` renders read-only with `previewNote`; when `simulate` is true, `AssignmentSubmit` blocks file uploads and submission network calls client-side (D-349). Teaching-team submission listing and file links live on `/teach/grading/[lessonId]` (see F-019) and in the exported `submissions`/`perItem` sheets (see F-020).
  Evidence:
  - decision: D-349
  - code: src/app/courses/components/AssignmentSubmit.tsx#AssignmentSubmit
- **teacher:** On viewable `PUBLIC` courses at `/courses/[slug]/learn`, `LessonPane` mounts `AssignmentSubmit` without an `isTeacher` check; `GET /api/lessons/{id}/submissions` returns `role: "student"` (the non-staff branch), so `readOnly` evaluates to `false` and the non-team `teacher` sees an editable submission form and file dropzone, though submitting or uploading fails with 403 from `assertLearner` (accepted edge per `D-150`).
  Evidence:
  - decision: D-150
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/AssignmentSubmit.tsx#AssignmentSubmit
  - code: src/app/api/lessons/[id]/submissions/route.ts#GET
- **anonymous:** None — `/courses/[slug]/learn` redirects to `/login?next=…` (D-465).
  Evidence:
  - decision: D-465
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage

## Data

- `Submission`
- `SubmissionVersion`
- `SubmissionStatus` (`SUBMITTED`, `GRADED`, `RETURNED`)
- `Assignment`
- `LessonProgress`
- `Enrollment`

## Open questions

- **OQ-018-1:** `POST /api/lessons/{id}/submissions/upload` does not count files cumulatively against `maxFiles` (contradicting `D-136`'s "per-assignment size/count limits" on upload): files stay on the client until submit, which enforces `maxFiles`, so uploads that are never submitted leave orphaned R2 objects, bounded only by the 20/60s rate limit. MIME validation trusts the client-declared `file.type` without content sniffing. The deadline and `GRADED` parts were fixed in #52; this residue stays open on #52.
  Evidence:
  - decision: D-136
  - code: src/app/api/lessons/[id]/submissions/upload/route.ts#POST
