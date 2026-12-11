# F-005 Co-Teachers & Owner Transfer

Domain: Classes & rosters
Status: as-is (verified 2026-12-11)

## Summary

Course owners (and admins) manage co-teachers (`CourseTeacher`) via `GET`/`POST /api/courses/{id}/teachers` and `DELETE /api/courses/{id}/teachers/{userId}`, while invited teachers accept or decline via `POST /api/teacher-invites/{id}/respond`. Co-teacher invitations require an existing `teacher`-role user and count `PENDING` + `ACCEPTED` rows against `co_teachers_per_course` on the owner's tier. Course ownership handover (`CourseOwnerTransfer`) is a two-step flow: the owner (or admin) previews blockers (`POST /api/courses/{id}/transfer/preview`), sends or cancels an invite (`/api/courses/{id}/transfer`), and **only the invitee** (no admin bypass) can accept or decline via `POST /api/owner-transfers/{id}/respond`, moving ownership, media assets, and attachments atomically.

## Roles

| Role          | Access                                    |
| ------------- | ----------------------------------------- |
| student       | see S-005-3, S-005-9                      |
| teacher-owner | see S-005-1, S-005-5, S-005-6             |
| co-teacher    | see S-005-4                               |
| admin         | see S-005-6, S-005-10, S-005-11, S-005-12 |
| teacher       | see S-005-2, S-005-7, S-005-8, S-005-9    |

## Rules

- **BR-005-1:** Managing co-teachers (`GET`/`POST /api/courses/{id}/teachers`, `DELETE /api/courses/{id}/teachers/{userId}`) is owner-only (`requireOwner: true`); `ACCEPTED` co-teachers and students receive 403.
  Evidence:
  - decision: D-139
  - test: src/app/api/courses/[id]/teachers/route.test.ts › POST /api/courses/[id]/teachers › maps an RBAC denial to 403
  - test: src/app/api/courses/[id]/teachers/[userId]/route.test.ts › maps an RBAC denial to 403 (owner-only)
- **BR-005-2:** Inviting a co-teacher requires an existing `teacher`-role user who is not the course owner, and checks `co_teachers_per_course` (`PENDING` + `ACCEPTED`) against the course owner's tier (403 `FEATURE_LOCKED` if exceeded), unless the requester is an `admin` (who bypasses the quota check). Re-inviting a user who is already an `ACCEPTED` co-teacher returns 409 `ALREADY_CO_TEACHER` and writes nothing, for owner and admin alike, also when the invitee accepts between the check and the write (the write is conditional on `status <> ACCEPTED`); re-inviting a `PENDING` invitee skips the quota check (the row is already counted), keeps `PENDING` and sends the notification again; a `DECLINED` invitee is re-invited like a new one, quota included.
  Evidence:
  - code: src/app/api/courses/[id]/teachers/route.ts#POST
  - test: src/app/api/courses/[id]/teachers/route.test.ts › POST /api/courses/[id]/teachers › returns 409 ALREADY_CO_TEACHER when owner re-invites an ACCEPTED co-teacher
  - test: src/app/api/courses/[id]/teachers/route.test.ts › POST /api/courses/[id]/teachers › returns 409 ALREADY_CO_TEACHER when admin re-invites an ACCEPTED co-teacher
  - test: src/app/api/courses/[id]/teachers/route.test.ts › POST /api/courses/[id]/teachers › returns 409 ALREADY_CO_TEACHER without notifying when invitee accepts concurrently (updateMany count 0)
  - test: src/app/api/courses/[id]/teachers/route.test.ts › POST /api/courses/[id]/teachers › skips quota gate and re-sends notification when owner re-invites a PENDING co-teacher at cap
  - test: src/app/api/courses/[id]/teachers/route.test.ts › POST /api/courses/[id]/teachers › returns 403 FEATURE_LOCKED when owner re-invites a DECLINED co-teacher at cap
  - test: src/app/api/courses/[id]/teachers/route.test.ts › returns 400 when the invitee is not a teacher-role user
  - test: src/app/api/courses/[id]/teachers/route.test.ts › returns 400 when inviting the owner
  - test: src/app/api/courses/[id]/teachers/route.test.ts › returns 403 FEATURE_LOCKED when the co-teacher quota is exceeded
- **BR-005-3:** Only the invited user can respond (`accept` or `decline`) to a `PENDING` `CourseTeacher` invite via `POST /api/teacher-invites/{id}/respond`; non-invitees get 403 and already-answered invites return 400.
  Evidence:
  - test: src/app/api/teacher-invites/[id]/respond/route.test.ts › returns 403 when the responder is not the invitee
  - test: src/app/api/teacher-invites/[id]/respond/route.test.ts › returns 400 when the invite was already responded to
- **BR-005-4:** At most one `PENDING` `CourseOwnerTransfer` can exist per course (409 `ACTIVE_TRANSFER_EXISTS`). A cooldown applies after an accepted transfer unless handing back to the previous owner (409 `TRANSFER_COOLDOWN`), and blocker checks (`TRANSFER_BLOCKED`) prevent creating or accepting a transfer when the recipient lacks required entitlements or quota.
  Evidence:
  - decision: D-263
  - test: src/app/api/courses/[id]/transfer/route.test.ts › returns 409 ACTIVE_TRANSFER_EXISTS when a PENDING invite remains
  - test: src/app/api/courses/[id]/transfer/route.test.ts › returns 409 TRANSFER_COOLDOWN unless handing back to the previous owner
  - test: src/app/api/courses/[id]/transfer/route.test.ts › returns 409 TRANSFER_BLOCKED and does not create a row
- **BR-005-5:** Responding to an owner transfer (`POST /api/owner-transfers/{id}/respond`) is strictly invitee-only with **no admin bypass** (non-invitees including admins receive 404). Expired invites flip to `EXPIRED` outside the accept transaction and return 400 `EXPIRED`.
  Evidence:
  - decision: D-263
  - test: src/app/api/owner-transfers/[id]/route.test.ts › returns 404 when a non-invitee (including admin) tries to respond
  - test: src/app/api/owner-transfers/[id]/route.test.ts › flips EXPIRED outside any accept path and returns 400
- **BR-005-6:** Accepting an owner transfer runs `acceptOwnerTransfer`, transferring `Course.ownerId`, course `MediaAsset`s (restoring trashed referenced media first) and attachments, optionally keeping the old owner as an `ACCEPTED` co-teacher without a quota check, clearing the guest share token when leaving, and writing an audit log.
  Evidence:
  - test: src/lib/owner-transfer.test.ts › hands over ownership, moves media, clears share when leaving, audits inside the txn
  - test: src/lib/owner-transfer.test.ts › keeps the old owner as a co-teacher without a quota check when keepAsCoTeacher

## Scenarios

### S-005-1 Owner lists, invites, and removes co-teachers

Role: teacher-owner
Given a course owned by the teacher
When the owner calls `GET /api/courses/{id}/teachers`, `POST /api/courses/{id}/teachers`, or `DELETE /api/courses/{id}/teachers/{userId}`
Then the co-teacher list is returned, a `PENDING` invite is created (201), or the co-teacher is removed idempotently (`removed: true`)
Evidence:

- test: src/app/api/courses/[id]/teachers/route.test.ts › lists co-teachers for the owner
- test: src/app/api/courses/[id]/teachers/route.test.ts › invites a teacher-role user and returns 201
- test: src/app/api/courses/[id]/teachers/[userId]/route.test.ts › removes a co-teacher (idempotent) and returns removed:true

### S-005-2 Invited teacher accepts or declines a co-teacher invite

Role: teacher
Given a `PENDING` `CourseTeacher` invite for the signed-in teacher
When the invitee sends `POST /api/teacher-invites/{id}/respond` with `{ action: "accept" }` or `{ action: "decline" }`
Then the invite status updates to `ACCEPTED` or `DECLINED`
Evidence:

- test: src/app/api/teacher-invites/[id]/respond/route.test.ts › accepts a pending invite for the invitee
- test: src/app/api/teacher-invites/[id]/respond/route.test.ts › declines a pending invite

### S-005-3 Non-owner caller cannot access co-teacher or transfer management endpoints

Role: student
Given a caller denied by RBAC (such as a student)
When the caller invokes co-teacher management or course transfer endpoints
Then the server responds with 403
Evidence:

- test: src/app/api/courses/[id]/teachers/route.test.ts › GET /api/courses/[id]/teachers › maps an RBAC denial to 403
- test: src/app/api/courses/[id]/transfer/route.test.ts › maps an RBAC denial to 403
- test: src/app/api/courses/[id]/transfer/preview/route.test.ts › maps an RBAC denial to 403

### S-005-4 Existing co-teacher cannot manage co-teachers or initiate transfers

Role: co-teacher
Given an `ACCEPTED` co-teacher who is not `Course.ownerId`
When the co-teacher calls `POST /api/courses/{id}/teachers` or `DELETE /api/courses/{id}/teachers/{userId}`
Then `requirePermission` (`requireOwner: true`) denies the request with 403
Evidence:

- code: src/app/api/courses/[id]/teachers/route.ts#POST
- test: src/app/api/courses/[id]/teachers/[userId]/route.test.ts › maps an RBAC denial to 403 (owner-only)

### S-005-5 Owner previews a course transfer without side effects

Role: teacher-owner
Given a course owned by the teacher and a candidate teacher email
When the owner calls `POST /api/courses/{id}/transfer/preview`
Then recipient info and blocker/warning evaluation are returned without creating a transfer row
Evidence:

- test: src/app/api/courses/[id]/transfer/preview/route.test.ts › returns recipient + evaluation without creating anything

### S-005-6 Owner or admin creates, inspects, or cancels a transfer invite

Role: teacher-owner, admin
Given an eligible recipient teacher and no active blockers or cooldown
When the owner (or admin, using `Course.ownerId` as `fromUserId`) calls `GET`, `POST`, or `DELETE /api/courses/{id}/transfer`
Then the pending invite + cooldown state is returned, a `PENDING` invite is created (201), or the pending invite is cancelled
Evidence:

- test: src/app/api/courses/[id]/transfer/route.test.ts › returns pending invite + cooldown for the owner
- test: src/app/api/courses/[id]/transfer/route.test.ts › creates a PENDING invite and returns 201 with warnings
- test: src/app/api/courses/[id]/transfer/route.test.ts › uses the course owner as fromUserId even when an admin acts
- test: src/app/api/courses/[id]/transfer/route.test.ts › cancels a pending invite and notifies the recipient

### S-005-7 Recipient teacher inspects and accepts or declines an owner transfer

Role: teacher
Given a `PENDING` `CourseOwnerTransfer` addressed to the signed-in teacher
When the invitee calls `GET /api/owner-transfers/{id}` or `POST /api/owner-transfers/{id}/respond`
Then `GET` returns detail + fresh evaluation, `decline` notifies the owner and audits, and `accept` transfers course ownership via `acceptOwnerTransfer`
Evidence:

- test: src/app/api/owner-transfers/[id]/route.test.ts › lets the invitee read detail + a fresh evaluation
- test: src/app/api/owner-transfers/[id]/route.test.ts › declines, notifies the previous owner, and audits the decline
- test: src/app/api/owner-transfers/[id]/route.test.ts › accepts via acceptOwnerTransfer and announces students when effect says so

### S-005-8 Recipient cannot accept when ownership changed concurrently

Role: teacher
Given a `PENDING` transfer whose `fromUserId` no longer matches `Course.ownerId`
When the invitee calls `POST /api/owner-transfers/{id}/respond` with `accept`
Then `acceptOwnerTransfer` returns `OWNER_CHANGED` and ownership is not mutated
Evidence:

- test: src/app/api/owner-transfers/[id]/route.test.ts › maps OWNER_CHANGED from acceptOwnerTransfer

### S-005-9 Stranger cannot inspect an owner transfer

Role: student, teacher
Given a `CourseOwnerTransfer` belonging to other users
When an unrelated user calls `GET /api/owner-transfers/{id}`
Then the server returns 404 without leaking existence
Evidence:

- test: src/app/api/owner-transfers/[id]/route.test.ts › returns 404 to a stranger (does not leak existence)

### S-005-10 Admin can inspect an owner transfer detail

Role: admin
Given an authenticated admin
When the admin calls `GET /api/owner-transfers/{id}`
Then 200 is returned with the transfer detail and evaluation scoped to the invitee
Evidence:

- test: src/app/api/owner-transfers/[id]/route.test.ts › lets an admin read detail but still scopes evaluation to the invitee

### S-005-11 Admin cannot accept or decline an owner transfer on behalf of the invitee

Role: admin
Given an authenticated admin who is not `toUserId`
When the admin calls `POST /api/owner-transfers/{id}/respond`
Then the server returns 404 (no admin bypass)
Evidence:

- test: src/app/api/owner-transfers/[id]/route.test.ts › returns 404 when a non-invitee (including admin) tries to respond

### S-005-12 Admin lists, invites, and removes co-teachers bypassing quota

Role: admin
Given an authenticated admin
When the admin calls `GET /api/courses/{id}/teachers`, `POST /api/courses/{id}/teachers`, or `DELETE /api/courses/{id}/teachers/{userId}`
Then `requirePermission` allows the action and `POST` bypasses the `co_teachers_per_course` quota check
Evidence:

- code: src/lib/auth.ts#requirePermission
- code: src/app/api/courses/[id]/teachers/route.ts#GET
- code: src/app/api/courses/[id]/teachers/route.ts#POST
- code: src/app/api/courses/[id]/teachers/[userId]/route.ts#DELETE

## Endpoints

| Method & Path                              | Purpose                                                        |
| ------------------------------------------ | -------------------------------------------------------------- |
| GET /api/courses/{id}/teachers             | List co-teachers for a course (owner/admin)                    |
| POST /api/courses/{id}/teachers            | Invite a teacher-role user as co-teacher (owner/admin)         |
| DELETE /api/courses/{id}/teachers/{userId} | Remove a co-teacher from a course (owner/admin)                |
| POST /api/teacher-invites/{id}/respond     | Accept or decline a co-teacher invite (invitee)                |
| POST /api/courses/{id}/transfer/preview    | Preview owner transfer recipient and blockers (owner/admin)    |
| GET /api/courses/{id}/transfer             | Get pending transfer and cooldown status (owner/admin)         |
| POST /api/courses/{id}/transfer            | Create a pending owner transfer invite (owner/admin)           |
| DELETE /api/courses/{id}/transfer          | Cancel a pending owner transfer invite (owner/admin)           |
| GET /api/owner-transfers/{id}              | Get owner transfer detail and fresh evaluation (invitee/admin) |
| POST /api/owner-transfers/{id}/respond     | Accept or decline an owner transfer (invitee only)             |

## UI surfaces

- **teacher-owner, admin:** Manage co-teachers via `CoTeachersManager` (the Co-teachers tab of the Classroom drawer, opened from `CourseActionMenu`) and initiate/cancel ownership transfers via `OwnerTransferPanel` inside the course-settings drawer of `CourseEditor`.
  Evidence:
  - code: src/app/teach/components/classroom/CoTeachersManager.tsx#CoTeachersManager
  - code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu
  - code: src/app/teach/components/classroom/OwnerTransferPanel.tsx#OwnerTransferPanel
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
- **co-teacher:** Sees the Co-teachers tab of the Classroom drawer, opened from `CourseActionMenu`, with an owner-only message (`CoTeachersManager` with `isOwner={false}`); `OwnerTransferPanel` is hidden in the course-settings drawer.
  Evidence:
  - code: src/app/teach/components/classroom/CoTeachersManager.tsx#CoTeachersManager
  - code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
- **teacher:** Inspect and accept/decline an incoming ownership transfer via `OwnerTransferAcceptView` at `/teach/transfers/[id]`.
  Evidence:
  - code: src/app/teach/components/classroom/OwnerTransferAcceptView.tsx#OwnerTransferAcceptView
- **student:** None — teaching-team and ownership flow.

## Data

- `CourseTeacher`
- `TeacherInviteStatus`
- `CourseOwnerTransfer`
- `OwnerTransferStatus`
- `Course`
- `MediaAsset`
- `AdminAuditLog`

## Open questions

None.

