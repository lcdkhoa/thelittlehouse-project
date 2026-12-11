# F-029 Course Invites

Domain: Catalog & content
Status: as-is (verified 2026-12-12)

## Summary

Course owners and admins manage an email-based allowlist (`CourseInvite`) for `PRIVATE` courses via `GET` / `POST /api/courses/{id}/invites` and `DELETE /api/courses/{id}/invites/{inviteId}`. Invites are stored by normalized lowercase email so teachers can invite learners before they sign up; if the invitee already has an account, `POST` creates a transactional notification linking to `/courses/{slug}`. `CourseInvite` grants `canViewOverview` and catalog visibility (`courseListWhere`) on `PRIVATE` courses: invited `student`s can then self-enroll into the course's `OPEN` class (F-007) to read lesson content, whereas invited non-team `teacher`s (who cannot enroll per `assertLearner`) are granted `canViewContent` directly.

## Roles

| Role          | Access                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| student       | see S-029-3, S-029-4 (403 on invite API; invited email grants `PRIVATE` overview & enroll eligibility) |
| teacher-owner | see S-029-1, S-029-2 (lists, creates, and revokes invites for own course)                              |
| co-teacher    | see S-029-1, S-029-3 (403 on invite API — owner-only)                                                  |
| admin         | see S-029-1, S-029-2 (lists, creates, and revokes invites on any course)                               |
| teacher       | see S-029-3, S-029-4 (403 on invite API; invited email grants `PRIVATE` overview & content access)     |
| anonymous     | see S-029-3 (401 on invite API)                                                                        |

## Rules

- **BR-029-1:** `GET /api/courses/{id}/invites`, `POST /api/courses/{id}/invites`, and `DELETE /api/courses/{id}/invites/{inviteId}` look up `getCourseOwner(id)` (404 if missing) and authorize via `requirePermission(req, ..., "course", { ownerId: owner.ownerId })` — admitting only `teacher-owner` and `admin`, and rejecting `ACCEPTED` `co-teacher`, non-team `teacher`, and `student` with 403 (`anonymous` with 401).
  Evidence:
  - decision: D-41
  - code: src/app/api/courses/[id]/invites/route.ts#GET
  - code: src/app/api/courses/[id]/invites/route.ts#POST
  - code: src/app/api/courses/[id]/invites/[inviteId]/route.ts#DELETE
  - code: src/lib/auth.ts#requirePermission
  - test: src/app/api/courses/[id]/invites/route.test.ts › GET /api/courses/[id]/invites › maps an RBAC denial to 403
  - test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › maps an RBAC denial to 403
  - test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › maps an RBAC denial to 403
- **BR-029-2:** `POST /api/courses/{id}/invites` validates `courseInviteSchema` (trimmed, lowercased email; 400 on invalid email), upserts `CourseInvite` keyed by `(courseId, email)` with `invitedBy: ctx.user.id` (201, idempotent), and sends a `createTransactionalNotification` linking to `/courses/${course.slug}` only if a `User` with that email already exists; it does not check `Course.visibility`.
  Evidence:
  - code: src/app/api/courses/[id]/invites/route.ts#POST
  - code: src/lib/validation.ts#courseInviteSchema
  - test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › creates an invite and returns 201
  - test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › returns 400 on an invalid email (zod validation)
- **BR-029-3:** `DELETE /api/courses/{id}/invites/{inviteId}` deletes with `where: { id: inviteId, courseId: id }` so an invite id from another course cannot be revoked, returning 404 when `count === 0` and 200 `{ id: inviteId }` otherwise.
  Evidence:
  - code: src/app/api/courses/[id]/invites/[inviteId]/route.ts#DELETE
  - test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › revokes an invite scoped by courseId and returns it
  - test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › returns 404 when the invite is not found
- **BR-029-4:** On a `PRIVATE` course, a matching `CourseInvite` (`email === viewer.email`) grants `canViewOverview` (allowing `student`s to self-enroll via F-007) and surfaces the course in `courseListWhere`; `canViewContent` requires enrollment for `student`s but admits invited non-team `teacher`s directly without enrollment because `assertLearner` blocks `teacher`s from enrolling.
  Evidence:
  - decision: D-41
  - decision: D-150
  - code: src/lib/course-access.ts#canViewOverview
  - code: src/lib/course-access.ts#canViewContent
  - code: src/utils/get-course.ts#courseListWhere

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
Then `POST` upserts `CourseInvite` (201) and notifies existing users, and `DELETE` revokes only an invite belonging to that `courseId` (200, or 404 if missing)
Evidence:

- code: src/app/api/courses/[id]/invites/route.ts#POST
- code: src/app/api/courses/[id]/invites/[inviteId]/route.ts#DELETE
- test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › creates an invite and returns 201
- test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › revokes an invite scoped by courseId and returns it

### S-029-3 Non-owners and unauthenticated callers are denied invite management

Role: student, co-teacher, teacher, anonymous
Given a `student`, `ACCEPTED` `co-teacher`, non-team `teacher`, or `anonymous` caller
When they call `GET`/`POST /api/courses/{id}/invites` or `DELETE /api/courses/{id}/invites/{inviteId}`
Then `requirePermission` rejects with 401 (`anonymous`) or 403 (`student`, `co-teacher`, `teacher`)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/invites/route.test.ts › GET /api/courses/[id]/invites › maps an RBAC denial to 403
- test: src/app/api/courses/[id]/invites/route.test.ts › POST /api/courses/[id]/invites › maps an RBAC denial to 403
- test: src/app/api/courses/[id]/invites/[inviteId]/route.test.ts › DELETE /api/courses/[id]/invites/[inviteId] › maps an RBAC denial to 403

### S-029-4 Invited email grants PRIVATE overview access (and content access for non-team teachers)

Role: student, teacher
Given a `PRIVATE` course with a `CourseInvite` matching `user.email`
When the invited `student` or non-team `teacher` views the catalog or opens `/courses/[slug]`
Then `courseListWhere` and `canViewOverview` grant access; `student` can enroll into the `OPEN` class (F-007) to unlock lesson content, while non-team `teacher` receives `canViewContent` directly without enrolling
Evidence:

- code: src/lib/course-access.ts#canViewOverview
- code: src/lib/course-access.ts#canViewContent
- code: src/utils/get-course.ts#courseListWhere
- test: src/utils/get-course.test.ts › courseListWhere › returns OR clause for a regular user

## Endpoints

| Method & Path                               | Purpose                                  |
| ------------------------------------------- | ---------------------------------------- |
| GET /api/courses/{id}/invites               | List `CourseInvite` rows for a course    |
| POST /api/courses/{id}/invites              | Add an email to the course invite list   |
| DELETE /api/courses/{id}/invites/{inviteId} | Revoke a `CourseInvite` scoped by course |

## UI surfaces

- **teacher-owner, admin:** Add and remove email invites in `ShareCourseDialog`, mounted in `CourseEditor` (Settings drawer, gated on `isOwner`, mounted by `CourseEditorPage` at `/teach/courses/[id]`).
  Evidence:
  - code: src/app/teach/components/ShareCourseDialog.tsx#ShareCourseDialog
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage

## Data

- `CourseInvite`

## Open questions

None.
