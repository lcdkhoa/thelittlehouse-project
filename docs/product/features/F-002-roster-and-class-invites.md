# F-002 Roster & Class Invites

Domain: Classes & rosters
Status: as-is (verified 2026-12-10)

## Summary

Teaching staff admit learners to an `ACTIVE` `MANAGED` class via `POST /api/classes/{id}/members` using `userIds` or `emails`, or send invite-only invitations via `POST /api/classes/{id}/invites`. Already-enrolled students are admitted immediately (consuming one seat each), while unknown emails, unenrolled accounts, and `teacher`-role accounts receive a `PENDING` `ClassInvite` with identical responses to prevent account enumeration. Learners view their pending invites on `/api/class-invites` and accept (consuming a seat and enrolling if needed) or decline them; staff can revoke invites, remove members back to the `OPEN` class, or reset a learner's course progress.

## Roles

| Role          | Access                                                   |
| ------------- | -------------------------------------------------------- |
| student       | see S-002-8, S-002-9, S-002-10, S-002-11, S-002-12       |
| teacher-owner | see S-002-1, S-002-2, S-002-4, S-002-5, S-002-6, S-002-7 |
| co-teacher    | see S-002-3, S-002-4, S-002-5, S-002-6                   |
| admin         | see S-002-1, S-002-2, S-002-4, S-002-5, S-002-6          |
| teacher       | see S-002-3 (PENDING co-teacher is denied)               |

## Rules

- **BR-002-1:** Admitting by `emails` immediately admits only non-`teacher` accounts already enrolled in the course; unknown emails, unenrolled accounts, and `teacher` accounts all receive a `PENDING` `ClassInvite` with identical API responses.
  Evidence:
  - decision: D-288
  - test: src/app/api/classes/[id]/members/route.test.ts › three kinds of email get identical responses
  - test: src/app/api/classes/[id]/members/route.test.ts › teacher account that still has an Enrollment (role switched, D-374) ⇒ invited, not admitted
- **BR-002-2:** Admitting by `userIds` rejects `teacher`-role accounts (`TEACHER_ACCOUNT`) and non-enrolled/non-existent users (`NOT_ENROLLED`), and rejects learners already in another `ACTIVE` `MANAGED` class (`IN_OTHER_CLASS`) unless `transfer: true` is passed.
  Evidence:
  - decision: D-290
  - test: src/app/api/classes/[id]/members/route.test.ts › F1: userId tài khoản teacher ⇒ rejected, KHÔNG gọi admit với id đó (D-150)
  - test: src/app/api/classes/[id]/members/route.test.ts › không gửi transfer ⇒ em ở lớp khác thành rejected IN_OTHER_CLASS kèm tên lớp
  - test: src/app/api/classes/[id]/members/route.test.ts › transfer:true ⇒ admitToClass nhận allowTransfer:true
- **BR-002-3:** `POST /api/classes/{id}/members` is rate-limited to 30 requests per 60 seconds per user (429 when exceeded).
  Evidence:
  - code: src/app/api/classes/[id]/members/route.ts#POST
  - test: src/app/api/classes/[id]/members/route.test.ts › rate limited ⇒ 429, nothing written
- **BR-002-4:** Creating `ClassInvite` rows does not consume seats; seats are checked inside `admitToClass` (for immediate admits) and inside `acceptClassInvite` (when a learner accepts). Invite-only batches succeed even when no seats remain, whereas a batch with at least one immediate admit fails with 403 `FEATURE_LOCKED` before writing any invites.
  Evidence:
  - decision: D-290
  - test: src/app/api/classes/[id]/members/route.test.ts › no seats: unknown email and not-enrolled student both 200
  - test: src/app/api/classes/[id]/members/route.test.ts › no seats: enrolled student ⇒ 403 and no invites written
- **BR-002-5:** `GET /api/class-invites` returns only `PENDING` invites matching the caller's lowercased email for `MANAGED` `ACTIVE` classes.
  Evidence:
  - decision: D-294
  - test: src/app/api/class-invites/route.test.ts › chỉ trả lời mời PENDING của chính mình (lọc theo email)
  - test: src/app/api/class-invites/route.test.ts › lời mời trỏ tới lớp ENDED hoặc OPEN không nằm trong payload (lọc ở where)
- **BR-002-6:** `acceptClassInvite` rejects `teacher`-role callers (403 `TEACHERS_CANNOT_ENROLL`), mismatched emails (403 `CLASS_INVITE_NOT_YOURS`), non-`PENDING` invites (409 `CLASS_INVITE_ALREADY_ANSWERED`), `OPEN` classes (403 `CLASS_OPEN_IMMUTABLE`), and `ENDED` classes (409 `CLASS_ALREADY_ENDED`), without checking `getCourseViewAccess`. It blocks only `role === "teacher"`, so an `admin` whose email matches can accept and be enrolled.
  Evidence:
  - code: src/lib/class-invite-service.ts#acceptClassInvite
  - test: src/app/api/class-invites/[id]/accept/route.test.ts › role teacher ⇒ 403 (S7a / D-150)
  - test: src/app/api/class-invites/[id]/accept/route.test.ts › lời mời đã trả lời ⇒ 409
- **BR-002-7:** Removing a member from a `MANAGED` class (`DELETE /api/classes/{id}/members/{userId}`) moves their `Enrollment` back to the `OPEN` class and closes `ClassMembership.leftAt` without revoking certificates; it is idempotent (`{ removed: false }` if not in the class).
  Evidence:
  - test: src/lib/class-lifecycle.admit.test.ts › chuyển ghi danh về lớp OPEN và đóng leftAt (học viên VẪN xem được bài)
  - test: src/lib/class-lifecycle.admit.test.ts › KHÔNG thu hồi chứng chỉ đã cấp (§13.8 luật 7)
  - test: src/app/api/classes/[id]/members/[userId]/route.test.ts › người không ở trong lớp ⇒ {removed:false} 200 (idempotent)
- **BR-002-8:** Resetting a learner's progress (`POST /api/classes/{id}/reset-progress`) deletes `LessonProgress`, `QuizAttempt`, `ModuleUnlock`, `SectionUnlock`, `LessonUnlock`, `VideoWatch`, `CheckpointFirstAnswer`, and `LessonActivity` and clears `Enrollment.completedAt`, while preserving `Submission`, `LessonNote`, `Certificate`, and `Enrollment.classId`, and writes an `AdminAuditLog`.
  Evidence:
  - code: src/lib/class-lifecycle.ts#resetLearnerProgress
  - test: src/lib/class-lifecycle.admit.test.ts › KHÔNG xoá Submission (bài đã nộp + điểm giáo viên chấm là HỒ SƠ)
  - test: src/lib/class-lifecycle.admit.test.ts › KHÔNG đổi classId (đặt lại tiến độ ≠ chuyển lớp — hai công tắc độc lập, Đ11)
  - test: src/app/api/classes/[id]/reset-progress/route.test.ts › CHỦ KHÓA đặt lại được + ghi audit đúng action/resource

## Scenarios

### S-002-1 Owner or admin admits enrolled students by userIds

Role: teacher-owner, admin
Given an `ACTIVE` `MANAGED` class and students already enrolled in the course
When the owner or admin sends `POST /api/classes/{id}/members` with `{ userIds }`
Then the students are admitted to the class, seats are consumed, and 200 is returned
Evidence:

- test: src/app/api/classes/[id]/members/route.test.ts › CHỦ KHÓA nhận học viên bằng userIds
- test: src/app/api/classes/[id]/members/route.test.ts › ADMIN nhận được

### S-002-2 Owner or admin invites or admits by email

Role: teacher-owner, admin
Given an `ACTIVE` `MANAGED` class
When the owner or admin sends `POST /api/classes/{id}/members` with `{ emails }` containing both enrolled students and unknown/unenrolled emails
Then enrolled students are admitted and the remaining emails receive `PENDING` `ClassInvite` rows
Evidence:

- test: src/app/api/classes/[id]/members/route.test.ts › email of an enrolled student ⇒ admitted (owner)
- test: src/app/api/classes/[id]/members/route.test.ts › email of an enrolled student ⇒ admitted as admin
- test: src/app/api/classes/[id]/members/route.test.ts › email chưa có tài khoản ⇒ invited (batch createMany)

### S-002-3 Co-teacher admits or invites to a class; pending co-teacher is denied

Role: co-teacher, teacher
Given an `ACCEPTED` co-teacher on the course (and contrasting a `PENDING` co-teacher)
When the `ACCEPTED` co-teacher or `PENDING` co-teacher calls `POST /api/classes/{id}/members`
Then the `ACCEPTED` co-teacher succeeds with 200, whereas the `PENDING` co-teacher receives 403
Evidence:

- test: src/app/api/classes/[id]/members/route.rbac.test.ts › trợ giảng ACCEPTED ⇒ 200, admit chạy
- test: src/app/api/classes/[id]/members/route.rbac.test.ts › trợ giảng PENDING ⇒ 403, không admit

### S-002-4 Teaching staff manage class invites

Role: teacher-owner, co-teacher, admin
Given a `MANAGED` `ACTIVE` class
When the owner creates invites via `POST /api/classes/{id}/invites`, or when the owner, `ACCEPTED` co-teacher, or admin revokes an invite via `DELETE /api/class-invites/{id}`
Then invites are created without consuming seats (201) or deleted (200)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/classes/[id]/invites/route.test.ts › CHỦ KHÓA tạo lời mời ⇒ 201, KHÔNG gọi assertSeatsAvailable
- test: src/app/api/class-invites/[id]/route.test.ts › CHỦ KHÓA thu hồi được
- test: src/app/api/class-invites/[id]/route.test.ts › TRỢ GIẢNG ACCEPTED thu hồi được
- test: src/app/api/class-invites/[id]/route.test.ts › ADMIN thu hồi được

### S-002-5 Teaching staff remove a member from a MANAGED class

Role: teacher-owner, co-teacher, admin
Given a student in a `MANAGED` class
When the owner, `ACCEPTED` co-teacher, or admin calls `DELETE /api/classes/{id}/members/{userId}`
Then the student's `Enrollment` moves to the `OPEN` class and `ClassMembership.leftAt` is set
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/classes/[id]/members/[userId]/route.test.ts › CHỦ KHÓA gỡ được
- test: src/app/api/classes/[id]/members/[userId]/route.test.ts › TRỢ GIẢNG ACCEPTED gỡ được
- test: src/app/api/classes/[id]/members/[userId]/route.test.ts › ADMIN gỡ được

### S-002-6 Teaching staff reset a learner's progress

Role: teacher-owner, co-teacher, admin
Given a learner with an `Enrollment` or `ClassMembership` in the course
When the owner, `ACCEPTED` co-teacher, or admin calls `POST /api/classes/{id}/reset-progress` with `{ userId }`
Then learning progress records are deleted, `completedAt` is cleared, and an audit log is written
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/classes/[id]/reset-progress/route.test.ts › CHỦ KHÓA đặt lại được + ghi audit đúng action/resource
- test: src/app/api/classes/[id]/reset-progress/route.test.ts › TRỢ GIẢNG ACCEPTED đặt lại được
- test: src/app/api/classes/[id]/reset-progress/route.test.ts › ADMIN đặt lại được

### S-002-7 Reset progress for a user not in the course returns 404

Role: teacher-owner
Given a `userId` with neither `Enrollment` nor `ClassMembership` in the course
When the owner calls `POST /api/classes/{id}/reset-progress`
Then the server responds with 404 without calling `resetLearnerProgress`
Evidence:

- test: src/app/api/classes/[id]/reset-progress/route.test.ts › userId lạ (không enrollment / membership) ⇒ 404, không gọi resetLearnerProgress

### S-002-8 Student lists their own pending class invites

Role: student
Given an authenticated student with pending invites
When the student calls `GET /api/class-invites`
Then only `PENDING` invites for `ACTIVE` `MANAGED` classes matching the student's email are returned
Evidence:

- test: src/app/api/class-invites/route.test.ts › không rò lời mời người khác — where luôn khóa email của session

### S-002-9 Student accepts a class invite

Role: student
Given a `PENDING` `ClassInvite` matching the student's email for an `ACTIVE` `MANAGED` class with available seats
When the student calls `POST /api/class-invites/{id}/accept`
Then the invite becomes `ACCEPTED`, the student is enrolled/moved into the class, and one seat is consumed
Evidence:

- test: src/app/api/class-invites/[id]/accept/route.test.ts › học viên đúng email ⇒ 200

### S-002-10 Student cannot accept another user's invite

Role: student
Given a `ClassInvite` addressed to a different email
When the student calls `POST /api/class-invites/{id}/accept`
Then the server responds with 403 `CLASS_INVITE_NOT_YOURS`
Evidence:

- test: src/app/api/class-invites/[id]/accept/route.test.ts › học viên khác email ⇒ 403

### S-002-11 Student declines a class invite

Role: student
Given a `PENDING` `ClassInvite` matching the student's email
When the student calls `POST /api/class-invites/{id}/decline`
Then the invite status becomes `DECLINED` and no seat or enrollment is created
Evidence:

- test: src/app/api/class-invites/[id]/decline/route.test.ts › đúng người ⇒ 200 và status=DECLINED

### S-002-12 Student is denied staff roster and invite management endpoints

Role: student
Given an authenticated student
When the student calls `POST /api/classes/{id}/members`, `DELETE /api/classes/{id}/members/{userId}`, `GET /api/classes/{id}/invites`, `DELETE /api/class-invites/{id}`, or `POST /api/classes/{id}/reset-progress`
Then the server responds with 403
Evidence:

- test: src/app/api/classes/[id]/members/route.test.ts › HỌC VIÊN ⇒ 403
- test: src/app/api/classes/[id]/members/[userId]/route.test.ts › HỌC VIÊN ⇒ 403
- test: src/app/api/classes/[id]/invites/route.test.ts › GET /api/classes/[id]/invites — 4 vai (D-213) › HỌC VIÊN ⇒ 403
- test: src/app/api/class-invites/[id]/route.test.ts › HỌC VIÊN ⇒ 403
- test: src/app/api/classes/[id]/reset-progress/route.test.ts › HỌC VIÊN ⇒ 403

## Endpoints

| Method & Path                             | Purpose                                                            |
| ----------------------------------------- | ------------------------------------------------------------------ |
| POST /api/classes/{id}/members            | Admit enrolled learners or send class invites by email             |
| DELETE /api/classes/{id}/members/{userId} | Remove a learner from a `MANAGED` class back to `OPEN`             |
| GET /api/classes/{id}/invites             | List all invites for a class                                       |
| POST /api/classes/{id}/invites            | Create `PENDING` `ClassInvite` rows for emails                     |
| POST /api/classes/{id}/reset-progress     | Reset a learner's course progress and audit the action             |
| GET /api/class-invites                    | List the caller's `PENDING` invites for `ACTIVE` `MANAGED` classes |
| POST /api/class-invites/{id}/accept       | Accept a class invite (consumes a seat)                            |
| POST /api/class-invites/{id}/decline      | Decline a class invite                                             |
| DELETE /api/class-invites/{id}            | Revoke a class invite                                              |

## UI surfaces

- **teacher-owner, co-teacher, admin:** Manage roster, admit open learners or emails, view/revoke pending invites, and reset learner progress under `/teach/classroom/[courseId]/students`.
  Evidence:
  - code: src/app/teach/classroom/[courseId]/students/page.tsx#ClassroomStudentsPage
  - code: src/app/teach/classroom/[courseId]/students/RosterTable.tsx#RosterTable
  - code: src/app/teach/classroom/[courseId]/students/OpenLearnersPanel.tsx#OpenLearnersPanel
  - code: src/app/teach/classroom/[courseId]/students/PendingInvitesList.tsx#PendingInvitesList
  - code: src/app/teach/classroom/[courseId]/students/ResetProgressDialog.tsx#ResetProgressDialog
- **student:** View and accept/decline pending class invites on `/my-learning` (`ClassInvitesPanel`) and on the course overview page (`ClassInviteBanner`).
  Evidence:
  - code: src/app/my-learning/components/ClassInvitesPanel.tsx#ClassInvitesPanel
  - code: src/app/courses/components/overview/ClassInviteBanner.tsx#ClassInviteBanner

## Data

- `Class`
- `ClassMembership`
- `ClassInvite`
- `ClassInviteStatus`
- `Enrollment`
- `Notification`
- `AdminAuditLog`

## Open questions

- **OQ-002-1:** `POST /api/classes/{id}/invites` (unlike `POST /api/classes/{id}/members`) sends notifications to all matching `User` emails without filtering out `role === "teacher"`, even though `acceptClassInvite` rejects `teacher`-role callers with 403 `TEACHERS_CANNOT_ENROLL`, and its notification text is hard-coded Vietnamese. Tracked in #34.
  Evidence:
  - code: src/app/api/classes/[id]/invites/route.ts#POST
  - code: src/lib/class-invite-service.ts#acceptClassInvite
- **OQ-002-2:** `POST /api/classes/{id}/invites` awaits the notification loop inside the response path and has no rate limit, whereas `POST /api/classes/{id}/members` moved the same loop into `after()` as a timing-oracle defence (H3) and enforces a 30/60s rate limit (`enforceRateLimit`), so response time and unthrottled requests on `/invites` can reveal which invited emails have accounts. Tracked in #34.
  Evidence:
  - code: src/app/api/classes/[id]/invites/route.ts#POST
  - code: src/app/api/classes/[id]/members/route.ts#POST
