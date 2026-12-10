# F-007 Enrollment & My Learning

Domain: Learner progress
Status: as-is (verified 2026-12-10)

## Summary

Learners (`student` and `admin`) self-enroll into a `PUBLIC` course or a `PRIVATE` course (via invite or valid `?share=` token) through `POST /api/courses/{id}/enroll`, which idempotently places them into the course's `OPEN` class without consuming seats. Self-unenroll (`DELETE /api/courses/{id}/enroll`) removes the `Enrollment` and closes any open `ClassMembership.leftAt` while preserving progress and notes, and is blocked with 409 once the course is completed or has a non-revoked certificate; teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, `admin`) can remove any learner via `?userId=`. Enrolled learners view their courses and certificates on `/my-learning` (backed by `getMyLearning` and `GET /api/account/courses`) and update `Enrollment.lastLessonId` when opening unlocked lessons via `POST /api/lessons/{id}/resume`.

## Roles

| Role          | Access                                                                          |
| ------------- | ------------------------------------------------------------------------------- |
| student       | see S-007-1, S-007-2, S-007-4, S-007-5, S-007-6, S-007-8, S-007-9               |
| teacher-owner | see S-007-3, S-007-7, S-007-10                                                  |
| co-teacher    | see S-007-7, S-007-10 (denied self-enroll as `teacher` role, see S-007-3)       |
| admin         | see S-007-1, S-007-7, S-007-8, S-007-10                                         |
| teacher       | see S-007-3, S-007-7, S-007-10 (non-team teacher receives 403 on staff removal) |
| anonymous     | see S-007-11 (redirected/401 on enroll, account, resume, and My Learning)       |

## Rules

- **BR-007-1:** `POST /api/courses/{id}/enroll` enforces `assertLearner` (blocking `teacher`-role accounts with 403, even with a valid `?share=` token), checks overview access (`getCourseViewAccess`) or a valid `?share=` token (`verifyShareToken`), and upserts an `Enrollment` into the course's `OPEN` class (`getOrCreateOpenClass`) with an empty `update: {}` so re-enrolling never moves a learner out of a `MANAGED` class and consumes zero seats.
  Evidence:
  - decision: D-150
  - decision: D-288
  - code: src/app/api/courses/[id]/enroll/route.ts#POST
  - test: src/app/api/courses/[id]/enroll/route.test.ts › ghi danh tự do KHÔNG kiểm sức chứa — lớp OPEN không có trần
  - test: src/app/api/courses/[id]/enroll/route.test.ts › ghi danh lại KHÔNG đá học viên ra khỏi lớp MANAGED (update rỗng)
  - test: src/app/api/courses/[id]/enroll/route.test.ts › giáo viên có token vẫn bị chặn ghi danh
- **BR-007-2:** `DELETE /api/courses/{id}/enroll` preserves `LessonProgress`, `QuizAttempt`, and `LessonNote` rows while deleting `Enrollment` and setting `ClassMembership.leftAt` in a transaction to prevent ghost roster entries.
  Evidence:
  - decision: D-150
  - code: src/app/api/courses/[id]/enroll/route.ts#DELETE
  - test: src/app/api/courses/[id]/enroll/route.test.ts › học viên tự huỷ ghi danh ⇒ cũng đóng leftAt
  - test: src/app/api/courses/[id]/enroll/route.test.ts › staff gỡ học viên khỏi khóa ⇒ đóng leftAt của MỌI ClassMembership đang mở của em đó trong khóa
- **BR-007-3:** Self-unenroll (`DELETE /api/courses/{id}/enroll` with no `userId` query param or `userId === user.id`) returns 409 if the learner holds a non-revoked `Certificate` or `isCourseComplete` is true, and notifies the teaching team best-effort on success; revoked certificates do not block unenrollment.
  Evidence:
  - code: src/app/api/courses/[id]/enroll/route.ts#DELETE
  - test: src/app/api/courses/[id]/enroll/route.test.ts › refuses (409) to unenroll from a completed course
  - test: src/app/api/courses/[id]/enroll/route.test.ts › does not block unenroll on a revoked certificate (falls through to isCourseComplete)
  - test: src/app/api/courses/[id]/enroll/route.test.ts › self-unenroll still succeeds when the teacher-team notification throws (best-effort)
- **BR-007-4:** Staff removal (`DELETE /api/courses/{id}/enroll` with `?userId=` for another user) requires `requirePermission(req, "delete", "course", { courseId })` (`teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`), bypasses the completion guard, is idempotent (`{ removed: false }` if not enrolled), and sends a best-effort notification to the removed learner.
  Evidence:
  - code: src/app/api/courses/[id]/enroll/route.ts#DELETE
  - code: src/lib/auth.ts#requirePermission
  - test: src/app/api/courses/[id]/enroll/route.test.ts › lets staff remove another learner (requirePermission gate)
  - test: src/app/api/courses/[id]/enroll/route.test.ts › returns removed:false for staff removal when the learner wasn't enrolled
- **BR-007-5:** `GET /api/account/courses` and `getMyLearning` exclude `DRAFT` courses unless the caller is `admin` or the course's `ownerId`, and report revoked certificates as not earned (`code: null`, `issuedAt: null`, `revoked: true`).
  Evidence:
  - code: src/app/api/account/courses/route.ts#GET
  - code: src/app/my-learning/data.ts#getMyLearning
  - test: src/app/api/account/courses/route.test.ts › reports a revoked certificate as not-earned (no code)
- **BR-007-6:** `POST /api/lessons/{id}/resume` updates `Enrollment.lastLessonId` only on an existing enrollment (`tracked: false` for unenrolled viewers), returns 404 for unviewable lessons and 403 for locked lessons, and skips DB writes (`{ tracked: false }`) when `gate.isOwnerOrAdmin` is true or `user.role === "teacher"`.
  Evidence:
  - decision: D-150
  - decision: D-151
  - code: src/app/api/lessons/[id]/resume/route.ts#POST
  - test: src/app/api/lessons/[id]/resume/route.test.ts › reports tracked:false for an unenrolled viewer (count 0)
  - test: src/app/api/lessons/[id]/resume/route.test.ts › skips tracking (no DB write) for an owner/admin viewer
  - test: src/app/api/lessons/[id]/resume/route.test.ts › skips tracking for a teacher-role viewer
- **BR-007-7:** `/my-learning` is guarded by `<AuthGuard roles={["student", "admin"]} noAccessPath="/teach">`, so `teacher`-role accounts are redirected to `/teach`.
  Evidence:
  - code: src/app/my-learning/layout.tsx#MyLearningLayout

## Scenarios

### S-007-1 Student or admin self-enrolls in a viewable course

Role: student, admin
Given an authenticated `student` or `admin` and a `PUBLIC` course (or `PRIVATE` course with an invite or valid `?share=` token, or any `DRAFT` course for `admin` since `getCourseViewAccess.canView` is true)
When the user calls `POST /api/courses/{id}/enroll`
Then an `Enrollment` in the course's `OPEN` class is upserted and 201 is returned
Evidence:

- code: src/lib/course-access.ts#getCourseViewAccess
- test: src/app/api/courses/[id]/enroll/route.test.ts › HỌC VIÊN ghi danh được
- test: src/app/api/courses/[id]/enroll/route.test.ts › ADMIN ghi danh được vào khóa của người khác
- test: src/app/api/courses/[id]/enroll/route.test.ts › khóa PRIVATE: người được MỜI ghi danh ĐƯỢC dù chưa xem được nội dung
- test: src/app/api/courses/[id]/enroll/route.test.ts › kèm ?share= › học sinh KHÔNG được mời vẫn ghi danh được khi token hợp lệ

### S-007-2 Self-enroll returns 404 for missing, DRAFT, or uninvited PRIVATE courses

Role: student
Given an authenticated `student` and a non-existent course, `DRAFT` course, or `PRIVATE` course without an invite or valid `?share=` token
When the student calls `POST /api/courses/{id}/enroll`
Then the server responds with 404 without creating an `Enrollment`
Evidence:

- test: src/app/api/courses/[id]/enroll/route.test.ts › khóa DRAFT / người ngoài ⇒ 404
- test: src/app/api/courses/[id]/enroll/route.test.ts › khóa không tồn tại ⇒ 404
- test: src/app/api/courses/[id]/enroll/route.test.ts › kèm ?share= › token sai / đã xoay vòng ⇒ vẫn 404, không ghi danh

### S-007-3 Teacher-role users are denied self-enrollment

Role: teacher-owner, co-teacher, teacher
Given an authenticated user with `role === "teacher"` (whether owner, co-teacher, or non-team teacher, even with a `?share=` token)
When the user calls `POST /api/courses/{id}/enroll`
Then `assertLearner` rejects the request with 403
Evidence:

- test: src/app/api/courses/[id]/enroll/route.test.ts › GIÁO VIÊN (chủ khóa hoặc trợ giảng) ⇒ 403 — assertLearner, D-150
- test: src/app/api/courses/[id]/enroll/route.test.ts › kèm ?share= › giáo viên có token vẫn bị chặn ghi danh

### S-007-4 Student self-unenrolls from an incomplete course

Role: student
Given an enrolled `student` whose course is not completed and has no active certificate
When the student calls `DELETE /api/courses/{id}/enroll` (or passes `?userId=<self>`)
Then the `Enrollment` is deleted, open `ClassMembership.leftAt` is closed, the teaching team is notified best-effort, and `{ removed: true }` is returned with 200
Evidence:

- test: src/app/api/courses/[id]/enroll/route.test.ts › self-unenrolls a learner who has not completed the course
- test: src/app/api/courses/[id]/enroll/route.test.ts › treats ?userId=<self> as a normal self-unenroll, not staff removal
- test: src/app/api/courses/[id]/enroll/route.test.ts › returns removed:false for self-unenroll when there was no enrollment

### S-007-5 Student cannot self-unenroll after completing the course

Role: student
Given an enrolled `student` with a non-revoked `Certificate` or `isCourseComplete === true`
When the student calls `DELETE /api/courses/{id}/enroll`
Then the server responds with 409 without deleting the `Enrollment`
Evidence:

- test: src/app/api/courses/[id]/enroll/route.test.ts › refuses (409) to unenroll from a completed course
- test: src/app/api/courses/[id]/enroll/route.test.ts › refuses (409) when isCourseComplete is true even with no certificate row

### S-007-6 Student is denied staff removal of another learner

Role: student
Given an authenticated `student` passing `?userId=<other>`
When the student calls `DELETE /api/courses/{id}/enroll` with `?userId=<other>`
Then `requirePermission` rejects the request with 403
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/enroll/route.test.ts › maps staff-removal RBAC denial to 403

### S-007-7 Teaching staff remove a learner; non-team teacher is denied

Role: teacher-owner, co-teacher, admin, teacher
Given a target learner `userId` in a course
When `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` calls `DELETE /api/courses/{id}/enroll` with `?userId=<target>`, or a non-team `teacher` calls the same endpoint
Then staff succeed with 200 (removing `Enrollment` and setting `ClassMembership.leftAt`), whereas the non-team `teacher` receives 403 from `requirePermission`
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/enroll/route.test.ts › lets staff remove another learner (requirePermission gate)
- test: src/app/api/courses/[id]/enroll/route.test.ts › maps staff-removal RBAC denial to 403

### S-007-8 Student or admin lists enrolled courses and certificates

Role: student, admin
Given an authenticated user
When the user calls `GET /api/account/courses`
Then their non-`DRAFT` enrollments (plus own/all `DRAFT` for owner/admin) are returned with earned certificate metadata (200)
Evidence:

- code: src/app/api/account/courses/route.ts#GET
- test: src/app/api/account/courses/route.test.ts › joins enrollments with an earned certificate

### S-007-9 Student updates resume pointer on an unlocked lesson

Role: student
Given an enrolled `student` opening an unlocked, viewable lesson
When the student calls `POST /api/lessons/{id}/resume`
Then `Enrollment.lastLessonId` is updated and `{ tracked: true }` is returned (or 403 if locked, 404 if unviewable)
Evidence:

- test: src/app/api/lessons/[id]/resume/route.test.ts › moves the resume pointer for an enrolled learner (tracked:true)
- test: src/app/api/lessons/[id]/resume/route.test.ts › returns 403 when the module is locked
- test: src/app/api/lessons/[id]/resume/route.test.ts › returns 404 when the lesson is not viewable

### S-007-10 Staff and teacher viewers are not tracked by resume

Role: teacher-owner, co-teacher, admin, teacher
Given a `teacher-owner`, `co-teacher`, `admin`, or non-team `teacher` viewing a lesson
When `POST /api/lessons/{id}/resume` is called
Then 200 `{ tracked: false }` is returned without writing to `Enrollment`
Evidence:

- test: src/app/api/lessons/[id]/resume/route.test.ts › skips tracking (no DB write) for an owner/admin viewer
- test: src/app/api/lessons/[id]/resume/route.test.ts › skips tracking for a teacher-role viewer

### S-007-11 Anonymous callers receive 401 on enrollment, account courses, and resume endpoints

Role: anonymous
Given an unauthenticated visitor
When the visitor calls `POST /api/courses/{id}/enroll`, `GET /api/account/courses`, or `POST /api/lessons/{id}/resume`
Then the server responds with 401
Evidence:

- test: src/app/api/courses/[id]/enroll/route.test.ts › chưa đăng nhập ⇒ 401
- test: src/app/api/account/courses/route.test.ts › maps a 401 from requireAuth
- test: src/app/api/lessons/[id]/resume/route.test.ts › maps an AuthError from requireAuth to 401

## Endpoints

| Method & Path                   | Purpose                                                              |
| ------------------------------- | -------------------------------------------------------------------- |
| POST /api/courses/{id}/enroll   | Idempotently enroll a learner into the course's `OPEN` class         |
| DELETE /api/courses/{id}/enroll | Self-unenroll (if incomplete) or staff-remove a learner (`?userId=`) |
| GET /api/account/courses        | List the caller's enrolled courses joined with certificate status    |
| POST /api/lessons/{id}/resume   | Move `Enrollment.lastLessonId` to the opened lesson if enrolled      |

## UI surfaces

- **student:** On course overview (`/courses/[slug]`), `EnrollCta` triggers `POST /api/courses/{id}/enroll`, links to `/courses/[slug]/learn`, or opens `UnenrollDialog` when `canUnenroll` is true; `ShareClaimGate` handles `?share=` enrollment in `/courses/[slug]/learn`.
  Evidence:
  - code: src/app/courses/components/overview/EnrollCta.tsx#EnrollCta
  - code: src/app/courses/components/ShareClaimGate.tsx#ShareClaimGate
- **student, admin:** `/my-learning` (`MyLearningPage`, `ResumeHero`, `CourseList`) displays in-progress courses, resume hero, momentum, upcoming deadlines, and unenroll action (`UnenrollDialog`); `/my-learning/completed` (`MyLearningCompletedPage`) lists 100%-completed courses; `/my-learning/certificates` (`MyLearningCertificatesPage` → `CertificatesSection`) fetches `/api/account/courses`. In `/courses/[slug]/learn`, an unenrolled non-teacher viewer outside preview/simulate sees an Enroll button (`LessonPane` `handleEnroll`) in place of Complete & Next — `admin`'s only UI enroll path (since `EnrollCta` renders Preview/Manage whenever `isOwnerOrAdmin` is true); opening an unlocked lesson fires `POST /api/lessons/{id}/resume`.
  Evidence:
  - decision: D-151
  - code: src/app/my-learning/page.tsx#MyLearningPage
  - code: src/app/my-learning/completed/page.tsx#MyLearningCompletedPage
  - code: src/app/my-learning/certificates/page.tsx#MyLearningCertificatesPage
  - code: src/app/my-learning/components/ResumeHero.tsx#ResumeHero
  - code: src/app/my-learning/components/CourseList.tsx#CourseList
  - code: src/components/UnenrollDialog/index.tsx#UnenrollDialog
  - code: src/components/Auth/CertificatesSection.tsx#CertificatesSection
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
- **teacher-owner, co-teacher, admin:** On `/teach/classroom/[courseId]/students` (`RosterTable` and `[userId]/page.tsx`), `RemoveStudentButton` calls `DELETE /api/courses/{id}/enroll` with `?userId=`. On `/courses/[slug]`, `isOwnerOrAdmin` in `EnrollCta` sees Preview (`?preview=1`) and Manage (`/teach/courses/{id}`).
  Evidence:
  - code: src/app/teach/classroom/[courseId]/students/RemoveStudentButton.tsx#RemoveStudentButton
  - code: src/app/teach/classroom/[courseId]/students/RosterTable.tsx#RosterTable
  - code: src/app/courses/components/overview/EnrollCta.tsx#EnrollCta
- **teacher:** On `/courses/[slug]`, `EnrollCta` with `isTeacher` renders a blocked-enrollment notice (`teacherCannotEnroll`). Navigating to `/my-learning` redirects to `/teach` via `MyLearningLayout`. On `/courses/[slug]/learn` with a valid `?share=` token, `CoursePlayerPage` grants a view-only player (`shareGranted`), but player APIs using `getLessonGate` (`GET /api/lessons/{id}/notes`, `POST /api/lessons/{id}/quiz/check`, `POST /api/lessons/{id}/video-play`) return 404, while `POST /api/lessons/{id}/notes` runs `assertLearner` before the gate and returns 403.
  Evidence:
  - code: src/app/courses/components/overview/EnrollCta.tsx#EnrollCta
  - code: src/app/my-learning/layout.tsx#MyLearningLayout
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/lib/course-access.ts#getLessonGate
  - code: src/app/api/lessons/[id]/notes/route.ts#POST
- **anonymous:** On `/courses/[slug]`, `EnrollCta` renders a sign-in link (`/login?next=...`).
  Evidence:
  - code: src/app/courses/components/overview/EnrollCta.tsx#EnrollCta

## Data

- `Enrollment`
- `Class`
- `ClassMembership`
- `Certificate`
- `LessonProgress`
- `Notification`
- `Course`

## Open questions

- **OQ-007-1:** `docs/learning-platform-redesign.md` §7 Phase 9 row is stale vs §7.1 ("Classes & cohorts", which states seats replaced the time-windowed enrolment cap) and still lists an "enrollment cap" tier gate, whereas `POST /api/courses/{id}/enroll` has no cap (`D-288`). Tracked in #TBD.
  Evidence:
  - decision: D-288
  - code: src/app/api/courses/[id]/enroll/route.ts#POST
