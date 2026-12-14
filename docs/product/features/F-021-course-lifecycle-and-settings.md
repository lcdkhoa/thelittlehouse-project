# F-021 Course Lifecycle & Settings

Domain: Catalog & content
Status: as-is (verified 2026-12-14)

## Summary

Teaching staff (`teacher` and `admin`) create courses via `POST /api/courses`, which atomically creates the course and its `OPEN` self-study class (`Course.openClassId`) in a transaction and logs `CREATE` to `CourseEditLog`. `GET /api/courses/{id}` returns course structure and metadata according to `getCourseViewAccess`, stripping `shareToken` (D-444) and blanking all lesson media for unauthenticated callers (D-465). `PATCH /api/courses/{id}` allows `teacher-owner`, `ACCEPTED` `co-teacher`, and `admin` to edit general metadata (such as `title`, `description`, `categoryId`), while restricting `visibility`, `accentKey`, course background (`bgType`/`bgColor`/`bgImage`), and `seriesId`/`seriesOrder` to `teacher-owner` or `admin`, and reserving `sortOrder` for `admin` (D-464); `DELETE /api/courses/{id}` is owner-or-admin only and cleans up R2 lesson bodies best-effort. `GET` and `PUT /api/courses/{id}/settings` check `getCourseViewAccess` (404 when missing/`!canView`, 403 when `!canViewContent`) and manage each permitted user's personal player reading preferences (`CourseSetting`), seeding new learner rows from `access.ownerId`'s reading defaults (`fontScale`, `contentWidth`) without plan gates (`D-498`, `#64`). `GET /api/courses/{id}/ops-summary` returns live counts and flags for the course editor's Course Management menu (D-330).

## Roles

| Role          | Access                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| student       | see S-021-2, S-021-6, S-021-7 (reads viewable courses; manages own `CourseSetting`; denied CRUD/ops)    |
| teacher-owner | see S-021-1, S-021-2, S-021-3, S-021-4, S-021-5, S-021-7, S-021-8, S-021-9                              |
| co-teacher    | see S-021-2, S-021-3, S-021-4, S-021-7, S-021-8 (edits general metadata & reads ops-summary; no delete) |
| admin         | see S-021-1, S-021-2, S-021-3, S-021-4, S-021-5, S-021-7, S-021-8, S-021-9 (bypasses all gates)         |
| teacher       | see S-021-1, S-021-6, S-021-7, S-021-9 (can create new courses; denied editing/deleting/ops)            |
| anonymous     | see S-021-2, S-021-6 (reads PUBLIC metadata with media stripped; 401 on writes and personal settings)   |

## Rules

- **BR-021-1:** `POST /api/courses` requires `requirePermission(req, "create", "course")` (`teacher` or `admin`), stamps `ownerId` from the caller, drops `sortOrder` for non-admin callers (D-464), checks `CourseSeries` ownership when `seriesId` is set (404 if missing, 403 if owned by another teacher unless `admin`), gates `visibility: "PRIVATE"` against `MAX_PRIVATE_COURSES` via `requireWithin` (admin bypasses), creates the `Course` and its `OPEN` `Class` (`kind: "OPEN"`, `status: "ACTIVE"`) and sets `Course.openClassId` in one `prisma.$transaction`, and records `CREATE` in `CourseEditLog` best-effort.
  Evidence:
  - decision: D-287
  - decision: D-464
  - code: src/app/api/courses/route.ts#POST
  - test: src/app/api/courses/route.test.ts › POST /api/courses › tạo khóa kèm một lớp OPEN và trỏ openClassId sang nó
  - test: src/app/api/courses/route.test.ts › POST /api/courses › không tạo khóa nào nếu lớp OPEN tạo hỏng (cùng một transaction)
  - test: src/app/api/courses/route.test.ts › POST /api/courses › teacher POST cannot set sortOrder (dropped before create)
  - test: src/app/api/courses/route.test.ts › POST /api/courses › admin POST keeps sortOrder
- **BR-021-2:** `GET /api/courses/{id}` checks `getCourseViewAccess(id, ctx.user)` (returning 404 if `!access?.canView`), loads `getCourseDetailById`, strips `shareToken` from the response (D-444), and when `!ctx.user` blanks `videoUrl`, `bunnyVideoId`, `audioUrl`, and `audioTranscript` on every lesson across all modules (D-465).
  Evidence:
  - decision: D-444
  - decision: D-465
  - code: src/app/api/courses/[id]/route.ts#GET
  - test: src/app/api/courses/[id]/route.test.ts › GET /api/courses/[id] › không phiên trên khoá PUBLIC: 200, mọi bài có media rỗng (kể cả bài đầu), không shareToken trong body
  - test: src/app/api/courses/[id]/route.test.ts › GET /api/courses/[id] › share token trên khoá PRIVATE › khách không phiên + share trên khoá PRIVATE ⇒ 404 (token không còn mở khoá)
- **BR-021-3:** `PATCH /api/courses/{id}` authorizes general metadata edits (including `title`, `excerpt`, `description`, `categoryId`, `level`, `tags`, `outcomes`) via `requirePermission(req, "update", "course", { courseId: id })` (owner, `ACCEPTED` co-teacher, admin), drops `sortOrder` for non-admin callers (D-464), and re-checks `requirePermission(..., { courseId: id, requireOwner: true })` whenever `visibility`, `accentKey`, `bgType`/`bgColor`/`bgImage`, or `seriesId`/`seriesOrder` actually change (allowing owner and admin, denying co-teacher with 403).
  Evidence:
  - decision: D-147
  - decision: D-464
  - code: src/app/api/courses/[id]/route.ts#PATCH
  - code: src/lib/auth.ts#requirePermission
  - test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › content background › 403s a co-teacher who tries to repaint the course
  - test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › co-teacher PATCH sortOrder is ignored
  - test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › admin PATCH sortOrder: 5 is written
- **BR-021-4:** On `PATCH /api/courses/{id}`, transitioning `visibility` into `"PRIVATE"` gates `MAX_PRIVATE_COURSES` on the course owner's effective tier via `requireWithinForTier` (skipped for `admin`), while setting a non-null `accentKey` or changing `bgType`/`bgColor`/`bgImage` with effective `bgType !== "none"` gates `CUSTOMIZE_APPEARANCE` via `requireFeature` (which bypasses `admin`); clearing `accentKey` to `null` or `bgType` to `"none"` is never gated, and `recordCourseEdit` logs only changed fields best-effort.
  Evidence:
  - decision: D-121
  - decision: D-203
  - decision: D-278
  - code: src/app/api/courses/[id]/route.ts#PATCH
  - code: src/lib/entitlements.ts#requireFeature
  - test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › gates the flip into PRIVATE on the OWNER's tier, not the requester's
  - test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › skips the private-course gate entirely for an admin requester
  - test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › content background › never gates clearing it, so a lapsed plan can still switch it off
  - test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › logs only the fields that changed
- **BR-021-5:** `DELETE /api/courses/{id}` authorizes via `requirePermission(req, "delete", "course", { ownerId: existing.ownerId })` (owner or admin only, never co-teacher) after looking up the course (404 if missing), deletes the `Course` row — every `Course` relation in `prisma/schema.prisma` is `onDelete: Cascade` except `MediaAsset` (`onDelete: SetNull`), so deleting a course destroys enrollments, progress, submissions, grades, issued certificates, and `LessonAttachment` rows while leaving R2 attachment objects intact (accepted by D-329) — and best-effort deletes each lesson's R2 body via `deleteLessonContent`, returning `{ id, filesDeleted }`.
  Evidence:
  - decision: D-329
  - code: src/app/api/courses/[id]/route.ts#DELETE
  - test: src/app/api/courses/[id]/route.test.ts › DELETE /api/courses/[id] › deletes the course and its R2 lesson bodies
  - test: src/app/api/courses/[id]/route.test.ts › DELETE /api/courses/[id] › reports filesDeleted:false when an R2 delete throws
- **BR-021-6:** `GET` and `PUT /api/courses/{id}/settings` call `requireAuth(req)` (401) and then `getCourseViewAccess(courseId, user)` before any `CourseSetting` query: `!access || !access.canView` returns 404 `"Course not found"`, and `!access.canViewContent` returns 403 `"You do not have access to this course"` (a non-team `teacher` on a share link, L2 in `src/app/courses/[slug]/learn/page.tsx`, only reaches the L2 branch on DRAFT or uninvited PRIVATE courses — PUBLIC or invited PRIVATE viewers already have `canViewContent` — so L2 gets 404, never 403; `D-498`, `#64`). Permitted callers store per-user reading preferences (`fontScale` 80–160, `contentWidth`, `focusMode`, `hideWidgets`) in `CourseSetting` with no plan gates (`courseSettingSchema` strips course background fields); if `user.id !== access.ownerId`, a newly created row seeds `fontScale` and `contentWidth` from `access.ownerId`'s `CourseSetting` via `courseDefaultsFromOwner` while keeping `focusMode` and `hideWidgets` at system defaults.
  Evidence:
  - decision: D-278
  - code: src/app/api/courses/[id]/settings/route.ts#GET
  - code: src/app/api/courses/[id]/settings/route.ts#PUT
  - code: src/lib/course-access.ts#getCourseViewAccess
  - code: src/lib/course-settings.ts#courseDefaultsFromOwner
  - test: src/app/api/courses/[id]/settings/route.test.ts › GET /api/courses/[id]/settings › returns 404 for a DRAFT course when caller is an outsider student
  - test: src/app/api/courses/[id]/settings/route.test.ts › GET /api/courses/[id]/settings › returns 403 for a PRIVATE course when caller is invited but not enrolled
  - test: src/app/api/courses/[id]/settings/route.test.ts › PUT /api/courses/[id]/settings › returns 404 for a non-team teacher on a DRAFT course without upsert
  - test: src/app/api/courses/[id]/settings/route.test.ts › PUT /api/courses/[id]/settings › returns 200 for enrolled student and seeds from the owner's row
  - test: src/app/api/courses/[id]/settings/route.test.ts › PUT /api/courses/[id]/settings › ignores a background sent by %s
  - test: src/app/api/courses/[id]/settings/route.test.ts › PUT /api/courses/[id]/settings › returns 400 on an out-of-range fontScale (zod validation)
- **BR-021-7:** `GET /api/courses/{id}/ops-summary` requires `requirePermission(req, "update", "course", { courseId })` (owner, `ACCEPTED` co-teacher, admin), returns 404 if the course is missing, and returns `{ coTeachers, announcements, certEnabled, certIssued, proctorEnabled, attachments }` (counting only `ACCEPTED` co-teachers and non-revoked certificates, and falling back to `announcements: 0` if `listCourseAnnouncements` throws).
  Evidence:
  - decision: D-330
  - code: src/app/api/courses/[id]/ops-summary/route.ts#GET
  - test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › chủ khoá nhận đủ các con số trạng thái
  - test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › thông báo hỏng không làm sập cả bảng — trả 0 thay vì 500

## Scenarios

### S-021-1 Teacher or admin creates a course with an OPEN class

Role: teacher-owner, teacher, admin
Given an authenticated `teacher` or `admin`
When they call `POST /api/courses` with a valid `courseCreateSchema` body
Then the course and its `OPEN` `Class` (`openClassId`) are created atomically (201), `MAX_PRIVATE_COURSES` is checked if `visibility === "PRIVATE"` (admin bypasses), `sortOrder` is kept only for `admin`, and `CourseEditLog` records `CREATE`
Evidence:

- test: src/app/api/courses/route.test.ts › POST /api/courses › creates a public course and returns 201
- test: src/app/api/courses/route.test.ts › POST /api/courses › tạo khóa kèm một lớp OPEN và trỏ openClassId sang nó
- test: src/app/api/courses/route.test.ts › POST /api/courses › gates a PRIVATE course through the max_private_courses quota
- test: src/app/api/courses/route.test.ts › POST /api/courses › records CREATE edit log with course id and title

### S-021-2 Viewable course detail hides shareToken and anonymous media

Role: student, teacher-owner, co-teacher, admin, anonymous
Given a course that `getCourseViewAccess` permits the caller to view
When they call `GET /api/courses/{id}`
Then `shareToken` is omitted, signed-in viewers receive module/lesson details with lock-aware media, and unauthenticated callers receive `PUBLIC` metadata with all lesson media (`videoUrl`, `bunnyVideoId`, `audioUrl`, `audioTranscript`) nulled; non-viewable courses return 404
Evidence:

- test: src/app/api/courses/[id]/route.test.ts › GET /api/courses/[id] › returns the course detail when the viewer has access
- test: src/app/api/courses/[id]/route.test.ts › GET /api/courses/[id] › không phiên trên khoá PUBLIC: 200, mọi bài có media rỗng (kể cả bài đầu), không shareToken trong body
- test: src/app/api/courses/[id]/route.test.ts › GET /api/courses/[id] › học sinh ghi danh / chủ khoá / co-teacher ACCEPTED / admin: giữ nguyên media bài thứ hai, không áp rate limit khách
- test: src/app/api/courses/[id]/route.test.ts › GET /api/courses/[id] › returns 404 when the viewer cannot see the course

### S-021-3 Teaching team updates general course metadata

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `PATCH /api/courses/{id}` with general fields (`title`, `excerpt`, `description`, `categoryId`, `level`, `tags`, `outcomes`) without changing `visibility`, `accentKey`, background, or `seriesId`/`seriesOrder`
Then `requirePermission` admits the caller, `sortOrder` is dropped unless `admin`, changed fields are logged via `recordCourseEdit`, and the updated course is returned with 200
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/lib/auth.test.ts › allows an accepted co-teacher
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › updates course metadata and returns 200
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › records caller id as actor when co-teacher updates course, not ownerId

### S-021-4 Owner or admin changes visibility, appearance, or series while co-teacher is denied

Role: teacher-owner, co-teacher, admin
Given a `PATCH /api/courses/{id}` payload that changes `visibility`, `accentKey`, `bgType`/`bgColor`/`bgImage`, or `seriesId`/`seriesOrder`
When a `teacher-owner`, `admin`, or `ACCEPTED` `co-teacher` submits it
Then `teacher-owner` and `admin` are subject to plan gates (`MAX_PRIVATE_COURSES` on owner tier with admin bypass, `CUSTOMIZE_APPEARANCE` on enabling accent/background with admin bypass) and series ownership before saving, whereas `ACCEPTED` `co-teacher` is rejected with 403 by `requireOwner: true`
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › content background › 403s a co-teacher who tries to repaint the course
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › gates the flip into PRIVATE on the OWNER's tier, not the requester's
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › skips the private-course gate entirely for an admin requester
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › allows an admin to assign any series

### S-021-5 Owner or admin deletes a course

Role: teacher-owner, admin
Given a `teacher-owner` or `admin`
When they call `DELETE /api/courses/{id}`
Then the `Course` row is deleted (cascading enrollments, progress, submissions, grades, issued certificates, and `LessonAttachment` rows while setting `MediaAsset.courseId` to `null` and leaving R2 attachment objects intact per D-329) and R2 lesson bodies are removed best-effort, returning `{ id, filesDeleted }` with 200
Evidence:

- code: src/app/api/courses/[id]/route.ts#DELETE
- test: src/app/api/courses/[id]/route.test.ts › DELETE /api/courses/[id] › deletes the course and its R2 lesson bodies
- test: src/app/api/courses/[id]/route.test.ts › DELETE /api/courses/[id] › reports filesDeleted:false when an R2 delete throws

### S-021-6 Unauthorized callers are denied course writes and ops-summary

Role: student, teacher, anonymous
Given an unauthenticated caller, a `student`, or a non-team `teacher`
When they call `POST /api/courses` (student/anonymous), `PATCH` or `DELETE /api/courses/{id}`, `GET /api/courses/{id}/ops-summary`, or `GET`/`PUT /api/courses/{id}/settings` (anonymous)
Then `requirePermission` or `requireAuth` rejects with 401 (unauthenticated) or 403 (forbidden), except `PATCH` and `DELETE /api/courses/{id}` look up the course before `requirePermission` and therefore return 404 to an anonymous caller when the course id does not exist
Evidence:

- test: src/app/api/courses/route.test.ts › POST /api/courses › maps an AuthError from requirePermission to its HTTP status
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › maps an AuthError from requirePermission to 403
- test: src/app/api/courses/[id]/route.test.ts › DELETE /api/courses/[id] › maps an AuthError from requirePermission to 403
- test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › student bị requirePermission chặn 403
- test: src/app/api/courses/[id]/settings/route.test.ts › GET /api/courses/[id]/settings › returns 401 when signed out
- test: src/app/api/courses/[id]/settings/route.test.ts › PUT /api/courses/[id]/settings › returns 404 for a non-team teacher on a DRAFT course without upsert

### S-021-7 Permitted user reads and updates personal course reading settings

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user whose `getCourseViewAccess` permits `canViewContent` (whereas unknown/`!canView` courses — including L2 non-team `teacher` on a `DRAFT` or uninvited `PRIVATE` share link — return 404, and `!canViewContent` returns 403; `D-498`, `#64`)
When they call `GET` or `PUT /api/courses/{id}/settings` with valid `courseSettingSchema` fields
Then `GET` returns normalized settings (defaults if unsaved) and `PUT` upserts their `CourseSetting` row seeded from `access.ownerId` for non-owners (400 on invalid values, stripping any background fields)
Evidence:

- test: src/app/api/courses/[id]/settings/route.test.ts › GET /api/courses/[id]/settings › returns normalized defaults when no row is saved
- test: src/app/api/courses/[id]/settings/route.test.ts › PUT /api/courses/[id]/settings › returns 200 for enrolled student and seeds from the owner's row
- test: src/app/api/courses/[id]/settings/route.test.ts › PUT /api/courses/[id]/settings › returns 404 for an unknown course
- test: src/app/api/courses/[id]/settings/route.test.ts › PUT /api/courses/[id]/settings › returns 404 for a non-team teacher on a DRAFT course without upsert

### S-021-8 Teaching team reads course ops-summary

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `GET /api/courses/{id}/ops-summary`
Then the server returns `{ coTeachers, announcements, certEnabled, certIssued, proctorEnabled, attachments }` with 200 (or 404 if the course does not exist)
Evidence:

- test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › chủ khoá nhận đủ các con số trạng thái
- test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › co-teacher ACCEPTED cũng đọc được (cùng mức quyền với panel Thông báo)
- test: src/app/api/courses/[id]/ops-summary/route.test.ts › GET /api/courses/[id]/ops-summary › admin đọc được

### S-021-9 Series assignment rejects missing series (404) and another teacher's series (403)

Role: teacher-owner, teacher, admin
Given a `teacher-owner`, `teacher`, or `admin` sending `seriesId` on `POST /api/courses` or `PATCH /api/courses/{id}`
When the target `CourseSeries` does not exist, or belongs to a different owner and the caller is not `admin`
Then the route returns 404 (`Series not found`) or 403 (`You can only assign your own series`) without creating or updating the course
Evidence:

- test: src/app/api/courses/route.test.ts › POST /api/courses › returns 404 when the target series does not exist
- test: src/app/api/courses/route.test.ts › POST /api/courses › refuses to attach a course to another teacher's series (403)
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › 404 when assigning a series that does not exist
- test: src/app/api/courses/[id]/route.test.ts › PATCH /api/courses/[id] › 403 when assigning a series owned by someone else

## Endpoints

| Method & Path                     | Purpose                                                                |
| --------------------------------- | ---------------------------------------------------------------------- |
| POST /api/courses                 | Create a course and its `OPEN` class                                   |
| GET /api/courses/{id}             | Read course detail and structure (access- and media-gated)             |
| PATCH /api/courses/{id}           | Update course metadata, visibility, appearance, series, or `sortOrder` |
| DELETE /api/courses/{id}          | Delete course and best-effort delete R2 lesson bodies                  |
| GET /api/courses/{id}/settings    | Read caller's personal `CourseSetting` preferences                     |
| PUT /api/courses/{id}/settings    | Upsert caller's personal `CourseSetting` preferences                   |
| GET /api/courses/{id}/ops-summary | Read status counts and flags for the Course Management menu            |

## UI surfaces

- **teacher, teacher-owner, admin:** Create a course via `CreateCourseButton`, mounted on `/teach/courses` (`TeachCoursesPage`) and `StarterChecklist`.
  Evidence:
  - code: src/app/teach/components/CreateCourseButton.tsx#CreateCourseButton
  - code: src/app/teach/courses/page.tsx#TeachCoursesPage
  - code: src/app/teach/components/today/StarterChecklist.tsx#StarterChecklist
- **teacher-owner, co-teacher, admin:** Edit course metadata, category, appearance, visibility (owner/admin only), and view `ops-summary` in `CourseActionMenu` inside `CourseEditor`, mounted by `CourseEditorPage` (`/teach/courses/[id]`); `TeachCourseCard` on `/teach/courses` shows the delete button when client `isOwner` is true (`admin`, `!course.ownerId`, or `course.ownerId === user.id`, matching `CourseEditor`'s `isOwner` check).
  Evidence:
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage
  - code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu
  - code: src/app/teach/components/TeachCourseCard.tsx#TeachCourseCard
- **student, teacher-owner, co-teacher, admin:** Adjust personal reading settings (`fontScale`, `contentWidth`, `focusMode`, `hideWidgets`) via `CourseSettingsDialog`, mounted inside `PlayerShell` on the course player.
  Evidence:
  - code: src/app/courses/components/CourseSettingsDialog.tsx#CourseSettingsDialog
  - code: src/app/courses/components/PlayerShell.tsx#PlayerShell

## Data

- `Course`
- `CourseSetting`
- `Category`

## Open questions

None.
