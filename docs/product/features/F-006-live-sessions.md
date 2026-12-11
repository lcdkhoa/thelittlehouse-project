# F-006 Live Sessions

Domain: Classes & rosters
Status: as-is (verified 2026-12-10)

## Summary

Teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`) can schedule, update, and delete external live sessions (`LiveSession`) for a course (`classId = null`) or a specific `ACTIVE` `MANAGED` class via `/api/courses/{id}/sessions` and `/api/sessions/{id}`. Creating or editing a session requires the `live_sessions` feature on the **course owner's** effective tier (with admin bypass; deleting is never gated), an `https` join URL, and a future `startsAt`, and upserts a reminder `Notification` 30 minutes before start. On `GET /api/courses/{id}/sessions`, teaching staff see all sessions and always receive the join URL, whereas learners see only whole-course sessions plus their enrolled class's sessions and receive the join URL only within the join window (`[startsAt - duration, startsAt + duration]`).

## Roles

| Role          | Access                                                   |
| ------------- | -------------------------------------------------------- |
| student       | see S-006-2, S-006-3, S-006-6                            |
| teacher-owner | see S-006-1, S-006-4, S-006-5, S-006-7, S-006-8, S-006-9 |
| co-teacher    | see S-006-4, S-006-5, S-006-7, S-006-8                   |
| admin         | see S-006-4, S-006-5, S-006-7, S-006-8                   |

## Rules

- **BR-006-1:** `GET /api/courses/{id}/sessions` requires authentication (401) and either course team membership, `admin` role (`isTeamMember` includes `user.role === "admin"` even if not on the course team or enrolled), or course enrollment (403 otherwise).
  Evidence:
  - code: src/app/api/courses/[id]/sessions/route.ts#GET
  - test: src/app/api/courses/[id]/sessions/route.test.ts › maps an AuthError (401) from requireAuth
  - test: src/app/api/courses/[id]/sessions/route.test.ts › returns 403 for a non-enrolled non-team user
- **BR-006-2:** Only `isPrivilegedTeacher` (`admin`, or active `role === "teacher"` who is owner or `ACCEPTED` co-teacher) always receives `url`; students and team members whose active role is `student` (D-373) receive `url: null` outside `[startsAt - duration, startsAt + duration]`.
  Evidence:
  - test: src/app/api/courses/[id]/sessions/route.test.ts › nulls the URL for an enrolled student outside the join window
  - test: src/app/api/courses/[id]/sessions/route.test.ts › withholds the join URL from a course owner whose active role is student (D-373)
  - test: src/app/api/courses/[id]/sessions/route.test.ts › withholds the join URL from an accepted co-teacher whose active role is student (D-373)
- **BR-006-3:** Enrolled students see only sessions with `classId = null` (whole-course) or `classId` matching their current `Enrollment.classId`; `OPEN` class learners see only whole-course sessions.
  Evidence:
  - test: src/app/api/courses/[id]/sessions/route.test.ts › HỌC SINH lớp A thấy buổi cả khoá + buổi lớp A, KHÔNG thấy buổi lớp B
  - test: src/app/api/courses/[id]/sessions/route.test.ts › HỌC SINH tự do (lớp OPEN) chỉ thấy buổi cả khoá
- **BR-006-4:** Creating a live session (`POST /api/courses/{id}/sessions`) checks `live_sessions` on the **course owner's** effective tier (honoring grace period; admin bypasses), requires `startsAt` in the future (`STARTS_AT_FUTURE`, 400) and an `https` URL, and validates `classId` via `resolveSessionClassId` (null, or `ACTIVE` `MANAGED` class of the same course: 404 on other course/missing, 403 on `OPEN`, 409 on `ENDED`).
  Evidence:
  - test: src/app/api/courses/[id]/sessions/route.test.ts › gates creation on the owner's tier (live_sessions)
  - test: src/app/api/courses/[id]/sessions/route.test.ts › returns 400 when startsAt is in the past
  - test: src/app/api/courses/[id]/sessions/route.test.ts › returns 400 on a non-https URL (zod validation)
  - test: src/lib/live-session-class.test.ts › S4: lớp của khoá KHÁC ⇒ 404 CLASS_NOT_FOUND
  - test: src/lib/live-session-class.test.ts › lớp OPEN ⇒ 403
  - test: src/lib/live-session-class.test.ts › lớp ENDED ⇒ 409
- **BR-006-5:** `PATCH /api/sessions/{id}` re-validates `classId` only when `classId` actually changes, so sessions belonging to an `ENDED` class can still be edited.
  Evidence:
  - test: src/app/api/sessions/[id]/route.test.ts › gửi lại đúng lớp hiện tại ⇒ không kiểm lại (sửa buổi của lớp đã ENDED vẫn được)
- **BR-006-6:** Creating or updating a session upserts a reminder `Notification` (`publishAt = max(now, startsAt - 30min)`), and deleting a session deletes its reminder first then deletes the `LiveSession`.
  Evidence:
  - decision: D-139
  - test: src/app/api/sessions/[id]/route.test.ts › updates the session and re-upserts the reminder
  - test: src/app/api/sessions/[id]/route.test.ts › deletes the reminder then the session
- **BR-006-7:** Editing a live session (`PATCH /api/sessions/{id}`) checks `live_sessions` on the **course owner's** effective tier (honoring grace period; admin bypasses, D-487) after authorization and before body validation; the actor's own tier is irrelevant. Deleting a session (`DELETE`) is never gated, so the team can always clear sessions after a downgrade (D-491).
  Evidence:
  - decision: D-491
  - test: src/app/api/sessions/[id]/route.test.ts › (b) blocks owner on free tier with 403 FEATURE_LOCKED and does not write
  - test: src/app/api/sessions/[id]/route.test.ts › (c) allows ACCEPTED co-teacher on free tier when course owner is on premium (200)
  - test: src/app/api/sessions/[id]/route.test.ts › (d) blocks ACCEPTED co-teacher on premium when course owner is on free tier
  - test: src/app/api/sessions/[id]/route.test.ts › (e) allows admin to bypass the gate even when course owner is on free tier (200)
  - test: src/app/api/sessions/[id]/route.test.ts › (f-expired) blocks owner whose premium tier expired 8 days ago (past 7-day grace)
  - test: src/app/api/sessions/[id]/route.test.ts › (f-grace) allows owner whose premium tier expired 2 days ago (within 7-day grace)
  - test: src/app/api/sessions/[id]/route.test.ts › (g) DELETE stays open when course owner is on free tier (200)
  - test: src/app/api/sessions/[id]/route.test.ts › (h) runs the tier gate before body validation so free owner with invalid body gets 403

## Scenarios

### S-006-1 Teaching team lists all course sessions with join URLs

Role: teacher-owner
Given a course with whole-course and class-scoped live sessions
When the `teacher-owner` (with active role `teacher`) calls `GET /api/courses/{id}/sessions`
Then all sessions are returned with their external join `url` regardless of time window
Evidence:

- test: src/app/api/courses/[id]/sessions/route.test.ts › returns sessions with the join URL for the teaching team (owner)

### S-006-2 Enrolled student sees class-filtered sessions with windowed URL

Role: student
Given a student enrolled in `MANAGED` class A (or `OPEN` class)
When the student calls `GET /api/courses/{id}/sessions`
Then only whole-course sessions and class A sessions are returned (`OPEN` sees whole-course only), and `url` is `null` outside the join window
Evidence:

- test: src/app/api/courses/[id]/sessions/route.test.ts › HỌC SINH lớp A thấy buổi cả khoá + buổi lớp A, KHÔNG thấy buổi lớp B
- test: src/app/api/courses/[id]/sessions/route.test.ts › HỌC SINH tự do (lớp OPEN) chỉ thấy buổi cả khoá
- test: src/app/api/courses/[id]/sessions/route.test.ts › nulls the URL for an enrolled student outside the join window

### S-006-3 Non-enrolled user is denied session list

Role: student
Given a student who is neither enrolled nor on the teaching team
When the student calls `GET /api/courses/{id}/sessions`
Then the server responds with 403
Evidence:

- test: src/app/api/courses/[id]/sessions/route.test.ts › returns 403 for a non-enrolled non-team user

### S-006-4 Owner, co-teacher, and admin create a live session

Role: teacher-owner, co-teacher, admin
Given a course whose owner's effective tier includes `live_sessions` (or an `admin` caller bypassing the tier check)
When the `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` sends `POST /api/courses/{id}/sessions` with valid future `startsAt`, `https` `url`, and optional `classId`
Then the `LiveSession` and reminder `Notification` are created and 201 is returned
Evidence:

- test: src/app/api/courses/[id]/sessions/route.test.ts › creates a session (gate passing) and returns 201
- test: src/app/api/courses/[id]/sessions/route.test.ts › chủ khoá và trợ giảng ACCEPTED cho cùng kết quả khi chủ khoá đang ân hạn
- test: src/app/api/courses/[id]/sessions/route.test.ts › (d) admin vẫn 201 và không gọi requireFeatureForTier khi chủ khoá đang ân hạn

### S-006-5 Co-teacher and owner are blocked when owner's grace period has expired

Role: teacher-owner, co-teacher, admin
Given a course whose owner's `live_sessions` tier expired past the grace period
When the `teacher-owner` or `ACCEPTED` `co-teacher` sends `POST /api/courses/{id}/sessions`, compared against an `admin`
Then the owner and co-teacher receive 403 (`FEATURE_LOCKED`), while the `admin` succeeds with 201
Evidence:

- test: src/app/api/courses/[id]/sessions/route.test.ts › hết ân hạn (now - 8d ⇒ free): chủ khoá & trợ giảng ACCEPTED đều 403; admin vẫn 201

### S-006-6 Student is denied creating, updating, or deleting live sessions

Role: student
Given an authenticated student
When the student calls `POST /api/courses/{id}/sessions`, `PATCH /api/sessions/{id}`, or `DELETE /api/sessions/{id}`
Then the server responds with 403
Evidence:

- test: src/app/api/courses/[id]/sessions/route.test.ts › maps an AuthError from requirePermission to 403
- test: src/app/api/sessions/[id]/route.test.ts › maps a 403 from requirePermission

### S-006-7 Teaching staff update a live session (including changing class scope)

Role: teacher-owner, co-teacher, admin
Given an existing `LiveSession`
When the `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` sends `PATCH /api/sessions/{id}`
Then `requirePermission({ courseId })` authorizes the team, `live_sessions` is checked on the course owner's effective tier (admin bypasses), the session is updated, a new `classId` is validated if changed, and the reminder `Notification` is re-upserted
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/sessions/[id]/route.test.ts › updates the session and re-upserts the reminder
- test: src/app/api/sessions/[id]/route.test.ts › đổi sang lớp khác ⇒ kiểm lớp mới, lưu, nhắc chuyển theo
- test: src/app/api/sessions/[id]/route.test.ts › đổi về cả khoá (classId null) ⇒ lưu null và nhắc chuyển về cả khoá

### S-006-8 Teaching staff delete a live session

Role: teacher-owner, co-teacher, admin
Given an existing `LiveSession`
When the `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` sends `DELETE /api/sessions/{id}`
Then `requirePermission({ courseId })` authorizes the team, its reminder `Notification` is deleted first, followed by the `LiveSession`, returning `{ deleted: true }`
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/sessions/[id]/route.test.ts › deletes the reminder then the session

### S-006-9 Missing course or session returns 404

Role: teacher-owner
Given a non-existent `courseId` or `sessionId`
When the owner calls `GET`/`POST /api/courses/{id}/sessions` or `PATCH`/`DELETE /api/sessions/{id}`
Then the server responds with 404
Evidence:

- test: src/app/api/courses/[id]/sessions/route.test.ts › GET /api/courses/[id]/sessions › returns 404 when the course does not exist
- test: src/app/api/sessions/[id]/route.test.ts › PATCH /api/sessions/[id] › returns 404 when the session is missing

## Endpoints

| Method & Path                   | Purpose                                                     |
| ------------------------------- | ----------------------------------------------------------- |
| GET /api/courses/{id}/sessions  | List visible live sessions with role/window-aware join URLs |
| POST /api/courses/{id}/sessions | Schedule a live session and upsert its reminder             |
| PATCH /api/sessions/{id}        | Update a live session and re-upsert its reminder            |
| DELETE /api/sessions/{id}       | Delete a live session and its reminder                      |

## UI surfaces

- **teacher-owner, co-teacher, admin:** Create, edit, and delete live sessions via `LiveSessionsPanel` (`isTeacher={true}`) inside `CourseEditor`.
  Evidence:
  - code: src/app/teach/components/classroom/LiveSessionsPanel.tsx#LiveSessionsPanel
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
- **student:** None — API only. (The only student surface is the 30-minute reminder notification created with the session, linking to `/courses/<slug>`; no session list or join link.)
  Evidence:
  - code: src/app/api/courses/[id]/sessions/route.ts#POST

## Data

- `LiveSession`
- `Class`
- `Course`
- `Enrollment`
- `Notification`

## Open questions

- **OQ-006-2:** Students have a read API (`GET /api/courses/{id}/sessions` with class filtering and join-window URL gating), but no in-app UI renders live sessions for students (`LiveSessionsPanel` is mounted only in `CourseEditor` with `isTeacher={true}`). Tracked in #37.
  Evidence:
  - code: src/app/api/courses/[id]/sessions/route.ts#GET
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
