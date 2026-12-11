# F-029 Course Invites

Domain: Catalog & content
Status: as-is (verified 2026-12-12)

## Summary

Course owners and admins manage an email-based allowlist (`CourseInvite`) for courses via `GET` / `POST /api/courses/{id}/invites` and `DELETE /api/courses/{id}/invites/{inviteId}` with no cap or tier gate. Invites are stored by normalized lowercase email with no acceptance step or status; if the invitee already has an account, `POST` creates an in-app transactional notification (no email; repeat `POST`s re-notify), and if they sign up later, Better Auth's `databaseHooks.user.create.after` backfills an in-app notification for each matching `CourseInvite` (D-43). `CourseInvite` grants `canViewOverview` and catalog visibility (`courseListWhere`) on `PRIVATE` courses: invited `student`s can then self-enroll into the course's `OPEN` class (F-007) to read lesson content, whereas invited non-team `teacher`s (who cannot enroll per `assertLearner`) are granted `canViewContent` directly.

## Roles

| Role          | Access                                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| student       | see S-029-3, S-029-4, S-029-5 (403 on invite API; invited email grants `PRIVATE` overview & enroll)  |
| teacher-owner | see S-029-1, S-029-2 (lists, creates, and revokes invites for own course)                            |
| co-teacher    | see S-029-3 (403 on invite API — owner-only)                                                         |
| admin         | see S-029-1, S-029-2 (lists, creates, and revokes invites on any course)                             |
| teacher       | see S-029-3, S-029-4, S-029-5 (403 on invite API; invited email grants `PRIVATE` overview & content) |
| anonymous     | see S-029-3 (401 on invite API for existing course; 404 on unknown course id)                        |

## Rules

- **BR-029-1:** `GET /api/courses/{id}/invites`, `POST /api/courses/{id}/invites`, and `DELETE /api/courses/{id}/invites/{inviteId}` look up `getCourseOwner(id)` (404 if missing, even for `anonymous`) and authorize via `requirePermission(req, ..., "course", { ownerId: owner.ownerId })` — admitting only `teacher-owner` and `admin`, and rejecting `ACCEPTED` `co-teacher`, non-team `teacher`, and `student` with 403 (`anonymous` with 401).
  Evidence:
  - decision: D-41
  - code: src/app/api/courses/[id]/invites/route.ts#GET
  - code: src/app/api/courses/[id]/invites/route.ts#POST
  - code: src/app/api/courses/[id]/invites/[inviteId]/route.ts#DELETE
  - code: src/lib/auth.ts#requirePermission
  - test: src/app/api/courses/[id]/invites/route.test.ts › GET /api/courses/[id]/invites › maps an RBAC denial to 403
  - test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › maps an RBAC denial to 403
  - test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › maps an RBAC denial to 403
- **BR-029-2:** `POST /api/courses/{id}/invites` validates `courseInviteSchema` (trimmed, lowercased email; 400 on invalid email), upserts `CourseInvite` keyed by `(courseId, email)` with `invitedBy: ctx.user.id` (201, idempotent, no cap, no tier gate, no acceptance step), and if a `User` with that email already exists, sends an in-app `createTransactionalNotification` (no email; repeat `POST`s re-notify) linking to `/courses/${course.slug}`; it does not check `Course.visibility` (`OQ-029-1`).
  Evidence:
  - decision: D-43
  - code: src/app/api/courses/[id]/invites/route.ts#POST
  - code: src/lib/validation.ts#courseInviteSchema
  - test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › creates an invite and returns 201
  - test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › returns 400 on an invalid email (zod validation)
- **BR-029-3:** `DELETE /api/courses/{id}/invites/{inviteId}` deletes with `where: { id: inviteId, courseId: id }` so an invite id from another course cannot be revoked, returning 404 when `count === 0` and 200 `{ id: inviteId }` otherwise.
  Evidence:
  - code: src/app/api/courses/[id]/invites/[inviteId]/route.ts#DELETE
  - test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › revokes an invite scoped by courseId and returns it
  - test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › returns 404 when the invite is not found
- **BR-029-4:** On a `PRIVATE` course, a matching `CourseInvite` (`email === viewer.email` matched at access time) grants `canViewOverview` (allowing `student`s to self-enroll via F-007) and surfaces the course in `courseListWhere`; `canViewContent` requires enrollment for `student`s but admits invited non-team `teacher`s directly without enrollment because `assertLearner` blocks `teacher`s from enrolling.
  Evidence:
  - decision: D-41
  - decision: D-150
  - code: src/lib/course-access.ts#canViewOverview
  - code: src/lib/course-access.ts#canViewContent
  - code: src/utils/get-course.ts#courseListWhere
- **BR-029-5:** When a user signs up with an email that already has `CourseInvite` rows, `databaseHooks.user.create.after` in `src/lib/auth-server.ts` best-effort creates an in-app `createTransactionalNotification` for each matching invite linking to `/courses/${invite.course.slug}` (never blocking signup).
  Evidence:
  - decision: D-43
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.after — invite→notification backfill › turns pending course invites into notifications for the new user
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.after — invite→notification backfill › never throws when the invite lookup fails (best-effort, logs instead)

## Scenarios

### S-029-1 Course owner or admin lists invites

Role: teacher-owner, admin
Given a `teacher-owner` or `admin` for an existing course
When they call `GET /api/courses/{id}/invites`
Then the server returns 200 with `{ id, email, createdAt }` ordered by `createdAt` desc (or 404 if the course does not exist)
Evidence:

- code: src/app/api/courses/[id]/invites/route.ts#GET
- test: src/app/api/courses/[id]/invites/route.test.ts › GET /api/courses/[id]/invites › returns the invite allowlist for the owner
- test: src/app/api/courses/[id]/invites/route.test.ts › GET /api/courses/[id]/invites › returns 404 for an unknown course

### S-029-2 Course owner or admin creates and revokes invites

Role: teacher-owner, admin
Given a `teacher-owner` or `admin`
When they `POST /api/courses/{id}/invites` with a valid email or `DELETE /api/courses/{id}/invites/{inviteId}`
Then `POST` upserts `CourseInvite` (201) and sends an in-app notification if the `User` already exists (no email sent; repeat `POST`s re-notify), and `DELETE` revokes only an invite belonging to that `courseId` (200, or 404 if missing)
Evidence:

- code: src/app/api/courses/[id]/invites/route.ts#POST
- code: src/app/api/courses/[id]/invites/[inviteId]/route.ts#DELETE
- test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › creates an invite and returns 201
- test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › revokes an invite scoped by courseId and returns it

### S-029-3 Non-owners and unauthenticated callers are denied invite management

Role: student, co-teacher, teacher, anonymous
Given a `student`, `ACCEPTED` `co-teacher`, non-team `teacher`, or `anonymous` caller
When they call `GET`/`POST /api/courses/{id}/invites` or `DELETE /api/courses/{id}/invites/{inviteId}`
Then `getCourseOwner` returns 404 before auth if the course id does not exist; on an existing course, `requirePermission` rejects with 401 (`anonymous`) or 403 (`student`, `co-teacher`, `teacher`)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/invites/route.test.ts › GET /api/courses/[id]/invites › maps an RBAC denial to 403
- test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › maps an RBAC denial to 403
- test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › maps an RBAC denial to 403

### S-029-4 Invited email grants PRIVATE overview access (and content access for non-team teachers)

Role: student, teacher
Given a `PRIVATE` course with a `CourseInvite` matching `user.email`
When the invited `student` or non-team `teacher` views the catalog or opens `/courses/[slug]`
Then `courseListWhere` and `canViewOverview` grant access; `student` can enroll into the `OPEN` class (F-007) to unlock lesson content (`canViewContent` is false until enrolled), while non-team `teacher` receives `canViewContent` directly without enrolling
Evidence:

- code: src/lib/course-access.ts#canViewOverview
- code: src/lib/course-access.ts#canViewContent
- code: src/utils/get-course.ts#courseListWhere
- test: src/lib/course-access.test.ts › getCourseViewAccess › §1.4: khóa PRIVATE + học viên chỉ ĐƯỢC MỜI ⇒ canView TRUE, canViewContent FALSE
- test: src/lib/course-access.test.ts › getCourseViewAccess › S1: khóa PRIVATE + GIÁO VIÊN được mời ⇒ cả hai TRUE (họ không ghi danh nổi)
- test: src/utils/get-course.test.ts › courseListWhere › returns OR clause for a regular user

### S-029-5 Pre-signup invitee receives in-app notification on account creation

Role: student, teacher
Given an email with one or more existing `CourseInvite` rows before the user has an account
When the user signs up with that email
Then `databaseHooks.user.create.after` creates an in-app `createTransactionalNotification` linking to `/courses/${invite.course.slug}` for each matching invite without blocking signup
Evidence:

- decision: D-43
- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › databaseHooks.user.create.after — invite→notification backfill › turns pending course invites into notifications for the new user
- test: src/lib/auth-server.test.ts › databaseHooks.user.create.after — invite→notification backfill › never throws when the invite lookup fails (best-effort, logs instead)

## Endpoints

| Method & Path                               | Purpose                                  |
| ------------------------------------------- | ---------------------------------------- |
| GET /api/courses/{id}/invites               | List `CourseInvite` rows for a course    |
| POST /api/courses/{id}/invites              | Add an email to the course invite list   |
| DELETE /api/courses/{id}/invites/{inviteId} | Revoke a `CourseInvite` scoped by course |

## UI surfaces

- **teacher-owner, admin:** Add and revoke email invites in `InvitesManager`, mounted in `CourseEditor` (Settings drawer) only when `meta.visibility === "PRIVATE" && isOwner` (`isOwner` is also true client-side when `!course.ownerId`, while the server still rejects non-admin), mounted by `CourseEditorPage` at `/teach/courses/[id]`.
  Evidence:
  - code: src/app/teach/components/CourseEditor.tsx#InvitesManager
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage
- **teacher-owner, admin:** Add and list (no revoke button) email invites in `ShareCourseDialog`, mounted in `CourseEditor` when `isOwner` regardless of course visibility.
  Evidence:
  - code: src/app/teach/components/ShareCourseDialog.tsx#ShareCourseDialog
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor

## Data

- `CourseInvite`

## Open questions

- **OQ-029-1:** Originating in `D-233`, `ShareCourseDialog` allows adding invites on any visibility (`PUBLIC` and `DRAFT` included) and `POST /api/courses/{id}/invites` does not check `Course.visibility` (while `InvitesManager` is `PRIVATE`-only); on a `DRAFT` course, an existing invitee receives a notification linking to `/courses/<slug>` that 404s, contradicting `D-41` (`"private is invite-only … CourseInvite allowlist"`). Tracked in #68.
  Evidence:
  - decision: D-41
  - decision: D-233
  - code: src/app/api/courses/[id]/invites/route.ts#POST
  - code: src/app/teach/components/ShareCourseDialog.tsx#ShareCourseDialog
  - code: src/app/courses/[slug]/page.tsx#CourseOverviewPage
