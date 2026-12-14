# F-032 Course Announcements

Domain: Communication
Status: as-is (verified 2026-12-12)

## Summary

Course owners, `ACCEPTED` co-teachers, and admins compose and review per-class announcements via `GET` and `POST /api/courses/{id}/announcements` (there is no edit or delete endpoint, so posted announcements cannot be withdrawn). Each announcement creates a single `Notification` row with `type = "TRANSACTIONAL"` and `audience = "COURSE"` scoped to a `classId` (and optional `publishAt` schedule and internal `ctaUrl`), fanned out on read to active and former `ClassMembership` holders of that class (while teaching staff see all course announcements regardless of class membership). Sending an announcement is rate-limited to 10 requests per hour per course (checked after auth and before zod validation); optionally checking `sendEmail: true` emails `getClassMemberIds(classId)` immediately — open memberships (`leftAt: null`) for an `ACTIVE` class, or every past and present member (including `leftAt != null`) for an `ENDED` class — even when `publishAt` is in the future, and is gated on the course owner's `announcement_email` entitlement (`Ultra`, bypassed when `user.role === "admin"`).

## Roles

| Role          | Access                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------ |
| student       | see S-032-7, S-032-8, S-032-9 (403 on announcement APIs; receives class announcements)           |
| teacher-owner | see S-032-1, S-032-2, S-032-3, S-032-4, S-032-6, S-032-10, S-032-11 (lists, composes, emails)    |
| co-teacher    | see S-032-1, S-032-2, S-032-3, S-032-4, S-032-6, S-032-10, S-032-11 (same as owner via courseId) |
| admin         | see S-032-1, S-032-2, S-032-3, S-032-5, S-032-6, S-032-10, S-032-11 (bypasses email tier gate)   |
| teacher       | see S-032-7 (403 on announcement APIs for courses they do not teach)                             |
| anonymous     | see S-032-7 (401 on existing course; 404 on unknown course id)                                   |

## Rules

- **BR-032-1:** Both `GET` and `POST /api/courses/{id}/announcements` look up `getCourseOwner(id)` first (returning 404 if the course does not exist, even for `anonymous`) and authorize via `requirePermission(req, ..., "course", { courseId: id })` — admitting `teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`, and rejecting `student`, non-team `teacher` (403), and `anonymous` (401).
  Evidence:
  - decision: D-139
  - code: src/app/api/courses/[id]/announcements/route.ts#GET
  - code: src/app/api/courses/[id]/announcements/route.ts#POST
  - code: src/lib/auth.ts#requirePermission
  - test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › returns 404 when the course does not exist
  - test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › maps an AuthError to 403
  - test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › maps an AuthError to 403
- **BR-032-2:** `GET /api/courses/{id}/announcements` accepts an optional `?class=` filter validated via `resolveClassForCourse` (404 if missing or from another course) and returns `{ items, canAnnounce, classes }`, where `items` is the newest-first list (up to 50) of every `audience = "COURSE"` row for the course (including live-session reminders and `classId: null` owner-transfer notices) and `canAnnounce` is `true` only when the course has at least one `MANAGED` class; no edit or delete endpoint exists to withdraw a posted announcement.
  Evidence:
  - code: src/app/api/courses/[id]/announcements/route.ts#GET
  - code: src/lib/notifications.ts#listCourseAnnouncements
  - test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › returns history + canAnnounce + classes for the teaching team
  - test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › khóa không có lớp MANAGED ⇒ canAnnounce: false (S6a)
  - test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › classId của khóa khác trên ?class= ⇒ 404 (S4)
- **BR-032-3:** `POST /api/courses/{id}/announcements` enforces `enforceRateLimit("announce:${id}", { name: "announce", limit: 10, windowSec: 3600 })` after `requirePermission` and BEFORE `courseAnnouncementSchema.parse` (so invalid payloads consume the 10/hour per-course quota), validates `courseAnnouncementSchema` (`title` 1–140 chars, `body` 1–2000 chars, optional `internalPath` `ctaUrl`, optional `publishAt`, `sendEmail` default `false`, required `classId`), and checks `resolveClassForCourse(classId, id)` (404 if missing or belonging to another course; does not reject `ClassKind.OPEN` on the server — since `OPEN` classes have no `ClassMembership` rows, an announcement targeting an `OPEN` class reaches teaching staff only and `getClassMemberIds` returns `[]` so no emails are sent; see `OQ-032-3`).
  Evidence:
  - decision: D-139
  - code: src/app/api/courses/[id]/announcements/route.ts#POST
  - code: src/lib/validation.ts#courseAnnouncementSchema
  - test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › classId thiếu ⇒ 400
  - test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › classId của khóa khác ⇒ 404 (S4)
  - test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › returns 400 on an empty title (zod validation)
- **BR-032-4:** When `sendEmail` is `true` and `ctx.user.role !== "admin"`, `POST /api/courses/{id}/announcements` gates on the course owner's `effectiveTier` via `requireFeatureForTier(ownerTier, FEATURES.ANNOUNCEMENT_EMAIL)` before creating the notification (`admin` bypasses the gate); when `sendEmail` passes, it fetches `getClassMemberIds(classId)` — open memberships (`leftAt: null`) for an `ACTIVE` class, or every past and present member (`leftAt` ignored) for an `ENDED` class — and best-effort sends emails immediately (`Promise.allSettled`) with HTML-escaped body (`escapeHtml`) without checking `NotificationPreference.marketingOptIn`, even when `publishAt` is in the future (`OQ-032-2`).
  Evidence:
  - decision: D-139
  - decision: D-487
  - code: src/app/api/courses/[id]/announcements/route.ts#POST
  - code: src/lib/class-roster.ts#getClassMemberIds
  - test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › gates emailing students on the owner's tier (announcement_email)
  - test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › lets an admin bypass the email gate and fans out emails to class members
- **BR-032-5:** In the learner inbox (`getInbox` / `visibilityWhere`), `COURSE`-audience announcements (`type = "TRANSACTIONAL"`) are visible once `publishAt <= now` to teaching staff (`teamCourseIds`) for any class of the course, to active or former `ClassMembership` holders (`activeClassIds` or `formerClassIds`, including after leaving a class when `liveSessionId === null`), and to enrolled learners only for legacy announcements with `classId = null` (so `OPEN`-class-only learners never receive class-scoped announcements).
  Evidence:
  - code: src/lib/notifications.ts#getInbox
  - test: src/lib/notifications.test.ts › getInbox › S6b: team courses see ALL course announcements; enrolled only see classId=null
  - test: src/lib/notifications.test.ts › getInbox › HỌC VIÊN chỉ thấy thông báo của lớp mình đang/đã ở
  - test: src/lib/notifications.test.ts › getInbox › HỌC VIÊN TỰ DO (chỉ ở lớp OPEN) KHÔNG nhận thông báo lớp

## Scenarios

### S-032-1 Teaching staff lists announcement history and eligible classes

Role: teacher-owner, co-teacher, admin
Given an existing course and a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `GET /api/courses/{id}/announcements` (optionally with `?class=<classId>`)
Then the server returns 200 `{ items, canAnnounce, classes }` (with `canAnnounce: false` when no `MANAGED` class exists, or 404 if `?class=` does not belong to the course)
Evidence:

- code: src/app/api/courses/[id]/announcements/route.ts#GET
- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › returns history + canAnnounce + classes for the teaching team
- test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › khóa không có lớp MANAGED ⇒ canAnnounce: false (S6a)
- test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › classId của khóa khác trên ?class= ⇒ 404 (S4)

### S-032-2 Teaching staff posts an in-app class announcement

Role: teacher-owner, co-teacher, admin
Given an existing course and a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `POST /api/courses/{id}/announcements` with `{ title, body, classId }` and `sendEmail: false` (within the 10/hour per-course rate limit)
Then the server creates a `COURSE`-audience `TRANSACTIONAL` `Notification` for `classId` and returns 201 `{ id }` without calling `requireFeatureForTier` or `sendEmail`
Evidence:

- code: src/app/api/courses/[id]/announcements/route.ts#POST
- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › creates an announcement without email and returns 201

### S-032-3 Validation errors and unknown course or cross-course classId are rejected

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they `POST /api/courses/{id}/announcements` with missing `title`, missing `classId`, invalid `ctaUrl`, or a `classId` from another course (or target an unknown course id)
Then the server returns 400 on schema validation failures (after consuming the rate-limit slot) and 404 on an unknown `courseId` or cross-course `classId`
Evidence:

- code: src/app/api/courses/[id]/announcements/route.ts#POST
- test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › classId thiếu ⇒ 400
- test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › classId của khóa khác ⇒ 404 (S4)
- test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › returns 400 on an empty title (zod validation)

### S-032-4 Non-Ultra course owner or co-teacher is blocked from emailing class members

Role: teacher-owner, co-teacher
Given a course whose owner's effective tier lacks `announcement_email`
When a `teacher-owner` or `ACCEPTED` `co-teacher` calls `POST /api/courses/{id}/announcements` with `sendEmail: true`
Then `requireFeatureForTier` rejects with 403 before creating the announcement or sending emails
Evidence:

- code: src/app/api/courses/[id]/announcements/route.ts#POST
- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › gates emailing students on the owner's tier (announcement_email)

### S-032-5 Admin bypasses the announcement_email tier gate and emails ACTIVE or ENDED class members

Role: admin
Given any course (even with a `free`-tier owner) and an `ACTIVE` or `ENDED` `MANAGED` class
When an `admin` calls `POST /api/courses/{id}/announcements` with `sendEmail: true`
Then the admin bypasses `requireFeatureForTier`, creates the in-app `Notification` (201), and emails open memberships (`leftAt: null`) for an `ACTIVE` class or every past and present member (including `leftAt != null`) for an `ENDED` class (`getClassMemberIds(classId)`)
Evidence:

- decision: D-487
- code: src/app/api/courses/[id]/announcements/route.ts#POST
- code: src/lib/class-roster.ts#getClassMemberIds
- test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › lets an admin bypass the email gate and fans out emails to class members

### S-032-6 AnnouncementsManager UI composes and lists class announcements (including ENDED classes)

Role: teacher-owner, co-teacher, admin
Given `AnnouncementsManager` mounted in `CourseEditor`'s classroom drawer (`classroomTab === 0`)
When staff open the tab
Then it loads `GET /api/courses/{id}/announcements`, defaults the class selector to the first `ACTIVE` `MANAGED` class (listing `ENDED` `MANAGED` classes too and excluding `OPEN` classes), disables Send with an info alert when `canAnnounce` is `false`, and renders the composer and history list
Evidence:

- code: src/app/teach/components/classroom/AnnouncementsManager.tsx#AnnouncementsManager
- code: src/app/teach/components/CourseEditor.tsx#CourseEditor
- test: src/app/teach/components/classroom/AnnouncementsManager.test.tsx › AnnouncementsManager › loads and renders announcement history
- test: src/app/teach/components/classroom/AnnouncementsManager.test.tsx › AnnouncementsManager › disables Post and shows noManagedClass when canAnnounce is false
- test: src/app/teach/components/classroom/AnnouncementsManager.test.tsx › AnnouncementsManager › lists only MANAGED classes and defaults to the ACTIVE one

### S-032-7 Non-staff and unauthenticated callers are denied announcement endpoints

Role: student, teacher, anonymous
Given a `student`, non-team `teacher`, or `anonymous` caller
When they call `GET` or `POST /api/courses/{id}/announcements`
Then `getCourseOwner` returns 404 for an unknown course id; for an existing course, `requirePermission` returns 401 (`anonymous`) or 403 (`student`, non-team `teacher`)
Evidence:

- code: src/app/api/courses/[id]/announcements/route.ts#GET
- code: src/app/api/courses/[id]/announcements/route.ts#POST
- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/announcements/route.test.ts › GET /api/courses/[id]/announcements › maps an AuthError to 403
- test: src/app/api/courses/[id]/announcements/route.test.ts › POST /api/courses/[id]/announcements › maps an AuthError to 403

### S-032-8 Active and former MANAGED-class students see class announcements in their inbox

Role: student
Given a `student` who is an active or former member (`ClassMembership`) of a `MANAGED` class
When `getInbox` queries their visible notifications after `publishAt`
Then class announcements (`liveSessionId: null`) for both their current and former `MANAGED` classes appear in their inbox
Evidence:

- code: src/lib/notifications.ts#getInbox
- test: src/lib/notifications.test.ts › getInbox › HỌC VIÊN chỉ thấy thông báo của lớp mình đang/đã ở
- test: src/lib/notifications.test.ts › getInbox › P3-9: lớp ĐANG ở ⇒ thấy mọi thông báo lớp; lớp ĐÃ rời ⇒ không thấy hàng nhắc buổi live

### S-032-9 OPEN-class-only learners do not receive class-scoped announcements

Role: student
Given a `student` enrolled only in a course's `OPEN` class (no `MANAGED` `ClassMembership`)
When `getInbox` queries their visible notifications
Then class-scoped announcements (`classId` non-null) are excluded; only legacy `classId: null` course announcements appear
Evidence:

- code: src/lib/notifications.ts#getInbox
- test: src/lib/notifications.test.ts › getInbox › HỌC VIÊN TỰ DO (chỉ ở lớp OPEN) KHÔNG nhận thông báo lớp
- test: src/lib/notifications.test.ts › getInbox › S6b: team courses see ALL course announcements; enrolled only see classId=null

### S-032-10 Scheduled announcement with sendEmail: true emails immediately before publishAt

Role: teacher-owner, co-teacher, admin
Given an entitled course (`announcement_email`) or `admin` and a future `publishAt`
When staff call `POST /api/courses/{id}/announcements` with `{ publishAt, sendEmail: true }` (or submit both in `AnnouncementsManager`)
Then `POST` creates the scheduled `Notification` (hidden in `getInbox` until `publishAt`) and sends emails immediately to `getClassMemberIds(classId)` (`OQ-032-2`)
Evidence:

- code: src/app/api/courses/[id]/announcements/route.ts#POST
- code: src/app/teach/components/classroom/AnnouncementsManager.tsx#AnnouncementsManager

### S-032-11 Exceeding 10 announcements per hour per course returns 429

Role: teacher-owner, co-teacher, admin
Given a course that has already consumed 10 `POST /api/courses/{id}/announcements` requests within 3600 seconds (including 400 validation failures)
When teaching staff send another `POST /api/courses/{id}/announcements`
Then `enforceRateLimit("announce:${id}", { name: "announce", limit: 10, windowSec: 3600 })` throws `RateLimitError` and `handleApiError` returns 429
Evidence:

- code: src/app/api/courses/[id]/announcements/route.ts#POST
- code: src/lib/api-helpers.ts#handleApiError

## Endpoints

| Method & Path                        | Purpose                                                         |
| ------------------------------------ | --------------------------------------------------------------- |
| GET /api/courses/{id}/announcements  | List course announcements (`COURSE`) and `canAnnounce`/classes  |
| POST /api/courses/{id}/announcements | Create a class-scoped announcement and optionally email members |

## UI surfaces

- **teacher-owner, co-teacher, admin:** `AnnouncementsManager` mounted inside `CourseEditor`'s classroom `ModernFormDrawer` (`classroomTab === 0`) at `/teach/courses/[id]` (`CourseEditorPage`). Displays class selector (`MANAGED` only, including `ENDED`), title/body/ctaUrl/publishAt inputs, `sendEmail` checkbox, and announcement history.
  Evidence:
  - code: src/app/teach/components/classroom/AnnouncementsManager.tsx#AnnouncementsManager
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage
- **student:** Views published class announcements in the notification bell (`HeaderNotificationBell`) and `/notification` (`NotificationInbox`) — see F-033.
  Evidence:
  - code: src/components/Header/components/HeaderNotificationBell.tsx#HeaderNotificationBell
  - code: src/components/Notifications/NotificationInbox.tsx#NotificationInbox

## Data

- `Notification`
- `NotificationAudience`
- `NotificationType`
- `Class`
- `ClassMembership`

## Open questions

- **OQ-032-1:** `AnnouncementsManager` checks `useFeature(FEATURES.ANNOUNCEMENT_EMAIL)` (the actor's tier) to lock/unlock the `sendEmail` checkbox, whereas `POST /api/courses/{id}/announcements` enforces `requireFeatureForTier` on the course **owner's** tier (`D-487` / `D-219`, even though `OwnerEntitlementProvider` already wraps `CourseEditorPage`), causing a co-teacher whose tier differs from the owner to see the wrong padlock state: an `ultra` co-teacher on a `free` owner's course sees the checkbox unlocked and gets 403 on the entire `POST` (no announcement created), while a `free` co-teacher on an `ultra` owner's course sees the checkbox disabled and `sendEmail: alsoEmail && emailAllowed` sends `false` (silently dropping email). Contradicts `D-219`. Tracked in #74.
  Evidence:
  - decision: D-219
  - code: src/app/teach/components/classroom/AnnouncementsManager.tsx#AnnouncementsManager
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage
  - code: src/app/api/courses/[id]/announcements/route.ts#POST
- **OQ-032-2:** `POST /api/courses/{id}/announcements` sends `sendEmail` immediately even when `publishAt` is in the future (and `AnnouncementsManager` allows setting both `publishAt` and `sendEmail: true`), so students receive the email before the in-app announcement appears, contradicting the scheduling contract documented on `createCourseAnnouncement` in `src/lib/notifications.ts` (`"publishAt lets a teacher schedule it"`; `D-139` introduced the feature without deciding email timing). Tracked in #75.
  Evidence:
  - decision: D-139
  - code: src/app/api/courses/[id]/announcements/route.ts#POST
  - code: src/lib/notifications.ts#createCourseAnnouncement
  - code: src/app/teach/components/classroom/AnnouncementsManager.tsx#AnnouncementsManager
- **OQ-032-3:** `POST /api/courses/{id}/announcements` accepts `Course.openClassId` via `resolveClassForCourse(classId, id)` without rejecting `ClassKind.OPEN`, unlike `GET /api/courses/{id}/announcements` (`canAnnounce` counts only `MANAGED`, route comment `"UI must lock Send"`, `S6a`), `AnnouncementsManager`, and `courseAnnouncementSchema`'s comment (`"announcements target a class, not free learners"`). The resulting row reaches teaching staff only; no learner or email is affected. Tracked in #76.
  Evidence:
  - code: src/app/api/courses/[id]/announcements/route.ts#POST
  - code: src/app/api/courses/[id]/announcements/route.ts#GET
  - code: src/lib/validation.ts#courseAnnouncementSchema
  - code: src/app/teach/components/classroom/AnnouncementsManager.tsx#AnnouncementsManager
