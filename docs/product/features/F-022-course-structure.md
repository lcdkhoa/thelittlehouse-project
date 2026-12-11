# F-022 Course Structure (Modules, Sections, Lessons)

Domain: Catalog & content
Status: as-is (verified 2026-12-11)

## Summary

Courses organize content into ordered `Module`s, optional `Section` sub-modules, and typed `Lesson`s (`READING`, `VIDEO`, `AUDIO`, `QUIZ`, `DISCUSSION`, `ASSIGNMENT`). Teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`) create, update, reorder (`sortOrder`), and delete modules, sections, and lessons via `POST /api/courses/{id}/modules`, `/api/modules/{id}`, `/api/modules/{id}/sections`, `/api/sections/{id}`, `/api/modules/{id}/lessons`, and `/api/lessons/{id}`. Access locks (password or `availableFrom`/`availableUntil` window) can be set on all three levels via `resolveLockWrite` (gated on `module_access_lock` against the course owner's tier, with admin bypass, D-410, D-487); clearing locks is always ungated. Deleting a `Section` ungroups its lessons (`sectionId: null`), deleting a `Module` cascades in Postgres and cleans up R2 lesson bodies best-effort (without cleaning Bunny videos), and deleting a `Lesson` cascades in Postgres and cleans up its R2 body and any unreferenced Bunny video best-effort. Signed-in learners read module/lesson trees via `GET /api/modules/{id}` and `GET /api/lessons/{id}`, which withhold media (`videoUrl`, `bunnyVideoId`, `audioUrl`, `audioTranscript`) when locked.

## Roles

| Role          | Access                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| student       | see S-022-1, S-022-2, S-022-7 (reads viewable unlocked modules/lessons; denied structure writes)            |
| teacher-owner | see S-022-1, S-022-3, S-022-4, S-022-5, S-022-6, S-022-8, S-022-9, S-022-10, S-022-11 (owner-tier gates)    |
| co-teacher    | see S-022-1, S-022-3, S-022-4, S-022-5, S-022-6, S-022-8, S-022-9, S-022-10, S-022-11 (`requirePermission`) |
| admin         | see S-022-1, S-022-3, S-022-4, S-022-5, S-022-6, S-022-8, S-022-9, S-022-10, S-022-11 (bypasses gates)      |
| teacher       | see S-022-1, S-022-2, S-022-7 (non-team `teacher` denied writes with 403)                                   |
| anonymous     | see S-022-7 (401 via `requireAuth` on `GET`, or 401 via `requirePermission` on writes)                      |

## Rules

- **BR-022-1:** `POST /api/courses/{id}/modules`, `PATCH /api/modules/{id}`, `POST /api/modules/{id}/sections`, `PATCH /api/sections/{id}`, and `PATCH /api/lessons/{id}` authorize via `requirePermission(..., { courseId })` (admitting `teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`) and gate any non-empty `password` (including re-sending or changing a password) or a schedule bound (`availableFrom`/`availableUntil`) transitioning from `null` to non-null on the course owner's effective tier (`FEATURES.MODULE_ACCESS_LOCK`) via `requireFeatureForTier` / `resolveLockWrite`, with `{ isAdmin }` opt-in bypass for `admin` (D-487); moving an already-set schedule bound, clearing a password or date bound (`null`), and edits omitting lock fields are never gated. Inverted windows (`availableFrom > availableUntil`, including against a stored bound) are rejected with 400.
  Evidence:
  - decision: D-203
  - decision: D-410
  - decision: D-487
  - code: src/lib/access-lock-write.ts#resolveLockWrite
  - code: src/app/api/courses/[id]/modules/route.ts#POST
  - test: src/app/api/courses/[id]/modules/route.test.ts › POST /api/courses/[id]/modules › on a free-tier owner: admin bypasses module_access_lock (201 + write); owner/co-teacher get 403 FEATURE_LOCKED
  - test: src/app/api/modules/[id]/route.test.ts › PATCH /api/modules/[id] › on a free-tier owner: admin bypasses module_access_lock (200 + write); owner/co-teacher get 403 FEATURE_LOCKED
  - test: src/app/api/sections/[id]/route.test.ts › PATCH /api/sections/[id] — khoá truy cập (D-410) › gỡ mật khẩu (chủ đã hạ gói) ⇒ được, không gác
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH cửa sổ lịch đảo ngược ⇒ 400, không ghi
- **BR-022-2:** `POST /api/modules/{id}/lessons` parses `lessonCreateSchema` (which omits lock fields, so locks can only be added via `PATCH`), verifies `sectionId` belongs to the target `moduleId` via `assertSectionInModule` (400 otherwise), stamps `bodyIndexedAt: new Date()`, enforces `MAX_ASSIGNMENTS_PER_COURSE` on `type === "ASSIGNMENT"` (`requireWithinForTier(ctx.ownerTier, ..., { isAdmin })`), and upserts a default `Assignment` row when `type === "ASSIGNMENT"` (D-255).
  Evidence:
  - decision: D-135
  - decision: D-255
  - code: src/app/api/modules/[id]/lessons/route.ts#POST
  - code: src/lib/validation.ts#lessonCreateSchema
  - test: src/app/api/modules/[id]/lessons/route.test.ts › POST /api/modules/[id]/lessons › bài học mới được đóng dấu bodyIndexedAt NGAY — thân rỗng thì chắc chắn 0 ref
  - test: src/app/api/modules/[id]/lessons/route.test.ts › POST /api/modules/[id]/lessons — không lộ hash (D-410) › bỏ qua trường khoá do client gửi lên khi TẠO (form tạo bài không có ô này)
  - test: src/app/api/modules/[id]/lessons/route.test.ts › POST /api/modules/[id]/lessons — section phải thuộc chính module đó (H6.1) › rejects a sectionId from another module with 400 field sectionId and creates nothing
- **BR-022-3:** `PATCH /api/lessons/{id}` uses `lessonUpdateSchema` (partial without create defaults so omitted `type`/`optional` stay intact), checks `assertSectionInModule` when `sectionId` is sent, enforces `MAX_ASSIGNMENTS_PER_COURSE` when switching a non-`ASSIGNMENT` lesson to `"ASSIGNMENT"` (with `{ isAdmin }` bypass), upserts `Assignment` whenever `updated.type === "ASSIGNMENT"`, refuses `completionEnforced: false` (400) while a `Quiz` has `required: true` (D-143), validates `discussionFields` (only on `DISCUSSION` lessons, 400 otherwise; 409 if removing a field that already has answers), and best-effort deletes a replaced `bunnyVideoId` only when no other lesson references it and the lesson is not leaving `VIDEO` (D-193, D-199).
  Evidence:
  - decision: D-143
  - decision: D-193
  - decision: D-199
  - code: src/app/api/lessons/[id]/route.ts#PATCH
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] › writes only the fields the caller sent, leaving type and optional untouched
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] › does not delete the replaced Bunny video when another lesson still references it
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — trường tuỳ biến bài thảo luận (§7) › xoá ô đã có câu trả lời ⇒ 409, không gọi update
  - test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — assignment cap (#51) › owner, READING -> ASSIGNMENT at the cap => 403 FEATURE_LOCKED, lesson not updated, no Assignment row
- **BR-022-4:** `PATCH /api/modules/{id}`, `PATCH /api/sections/{id}`, and `PATCH /api/lessons/{id}` log `REORDER` with `targetType: "COURSE"` when `isReorderOnly` is true (`sortOrder` is the only defined key), and otherwise log `UPDATE` with changed fields only (using `"password"` as the field name when a password is changed); `POST` and `DELETE` on modules, sections, and lessons log `CREATE` and `DELETE` to `CourseEditLog` best-effort.
  Evidence:
  - decision: D-476
  - code: src/lib/course-edit-log.ts#isReorderOnly
  - test: src/app/api/modules/[id]/route.test.ts › course edit log on /api/modules/[id] › PATCH { sortOrder } records REORDER on the course
  - test: src/app/api/sections/[id]/route.test.ts › PATCH /api/sections/[id] — khoá truy cập (D-410) › PATCH { sortOrder } records REORDER on the course
  - test: src/app/api/lessons/[id]/route.test.ts › course edit log on /api/lessons/[id] › lessons/[id] PATCH { sortOrder: 3 } logs REORDER on the course, not the lesson
- **BR-022-5:** `DELETE /api/sections/{id}` deletes only the `Section` row (lessons stay in the module with `sectionId: null` via `SetNull`); `DELETE /api/modules/{id}` cascades lessons and sections in Postgres and best-effort deletes R2 bodies for all deleted lessons (`{ id, filesDeleted }`) without cleaning Bunny videos; `DELETE /api/lessons/{id}` deletes the lesson, best-effort deletes its R2 body (`{ id, fileDeleted }`), and best-effort deletes its `bunnyVideoId` if no other lesson references it. Neither module nor lesson delete calls `deleteAttachmentObject`: `LessonAttachment` rows cascade in Postgres while their R2 objects remain (accepted on purpose by D-329).
  Evidence:
  - decision: D-193
  - decision: D-329
  - code: src/app/api/sections/[id]/route.ts#DELETE
  - code: src/app/api/modules/[id]/route.ts#DELETE
  - code: src/app/api/lessons/[id]/route.ts#DELETE
  - test: src/app/api/modules/[id]/route.test.ts › DELETE /api/modules/[id] › reports filesDeleted:false when an R2 delete throws
- **BR-022-6:** `GET /api/modules/{id}` and `GET /api/lessons/{id}` require `requireAuth(req)`, check `canViewContent` / `getLessonGate` (404 if missing or `!canView`), never expose `passwordHash` or `unlocks` (emitting `hasPassword` via `serializeLockable`/`serializeModule`), apply class schedule overrides (`loadViewerOverrides`), and withhold `videoUrl`, `bunnyVideoId`, `audioUrl`, and `audioTranscript` whenever the 3-tier access lock (`module` → `section` → `lesson`) is locked for a non-staff viewer (D-251, D-410).
  Evidence:
  - decision: D-251
  - decision: D-410
  - code: src/app/api/modules/[id]/route.ts#GET
  - code: src/app/api/lessons/[id]/route.ts#GET
  - test: src/app/api/modules/[id]/route.test.ts › GET /api/modules/[id] — khoá nhóm/bài (D-410) › học sinh: bài trong nhóm khoá và bài có lịch riêng bị giữ lại đủ 4 trường; bài đã mở thì không
  - test: src/app/api/lessons/[id]/route.test.ts › GET /api/lessons/[id] › withholds bunnyVideoId too when the lesson is locked (BR-10)

## Scenarios

### S-022-1 Signed-in viewer reads module or lesson metadata with lock-aware media

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user who passes `canViewContent` / `getLessonGate`
When they call `GET /api/modules/{id}` or `GET /api/lessons/{id}`
Then `passwordHash` and `unlocks` are never returned, staff (`isOwnerOrAdmin` — `admin`, `teacher-owner`, or `ACCEPTED` `co-teacher` when active `viewer.role === "teacher"`) receive all media fields, and learners receive media fields only for unlocked lessons (with `videoUrl`, `bunnyVideoId`, `audioUrl`, and `audioTranscript` nulled when locked)
Evidence:

- code: src/lib/course-access.ts#getCourseViewAccess
- test: src/app/api/modules/[id]/route.test.ts › GET /api/modules/[id] — khoá nhóm/bài (D-410) › nhân sự (owner / co-teacher / admin — isOwnerOrAdmin) thấy đủ nội dung
- test: src/app/api/modules/[id]/route.test.ts › GET /api/modules/[id] — khoá nhóm/bài (D-410) › học sinh: bài trong nhóm khoá và bài có lịch riêng bị giữ lại đủ 4 trường; bài đã mở thì không
- test: src/app/api/lessons/[id]/route.test.ts › GET /api/lessons/[id] › returns lesson metadata with videoUrl when the module is unlocked
- test: src/app/api/lessons/[id]/route.test.ts › GET /api/lessons/[id] › withholds videoUrl when the module is locked

### S-022-2 Non-viewable module or lesson returns 404

Role: student, teacher
Given a `student` or non-team `teacher` without `canViewContent` / `canView` (e.g. a `DRAFT` course or un-enrolled `PRIVATE` course)
When they call `GET /api/modules/{id}` or `GET /api/lessons/{id}`
Then the server responds with 404
Evidence:

- test: src/app/api/modules/[id]/route.test.ts › GET /api/modules/[id] › returns 404 when the viewer cannot view the course
- test: src/app/api/lessons/[id]/route.test.ts › GET /api/lessons/[id] › returns 404 when the viewer cannot see the lesson

### S-022-3 Teaching team creates, updates, and reorders modules and sections

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `POST /api/courses/{id}/modules`, `PATCH /api/modules/{id}`, `POST /api/modules/{id}/sections`, or `PATCH /api/sections/{id}`
Then `requirePermission` admits the caller, `resolveLockWrite` / `module_access_lock` enforces owner-tier gating on newly set locks (admin bypasses), `CourseEditLog` records `CREATE`, `UPDATE`, or `REORDER` (for `sortOrder`-only saves), and the serialized module or section is returned
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/lib/auth.test.ts › allows an accepted co-teacher
- test: src/app/api/courses/[id]/modules/route.test.ts › POST /api/courses/[id]/modules › creates a module (no lock) and returns 201
- test: src/app/api/modules/[id]/route.test.ts › PATCH /api/modules/[id] › updates plain fields without invoking the module_access_lock gate
- test: src/app/api/sections/[id]/route.test.ts › PATCH /api/sections/[id] › updates a section and returns 200

### S-022-4 Teaching team creates and updates lessons

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `POST /api/modules/{id}/lessons` or `PATCH /api/lessons/{id}`
Then section membership (`assertSectionInModule`), `MAX_ASSIGNMENTS_PER_COURSE` (owner tier, admin bypasses), `module_access_lock` on `PATCH` (owner tier, admin bypasses), `discussionFields`, and `completionEnforced` constraints are enforced, `Assignment` is auto-upserted for `ASSIGNMENT` lessons, and `CourseEditLog` records `CREATE`, `UPDATE`, or `REORDER`
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/modules/[id]/lessons/route.test.ts › POST /api/modules/[id]/lessons › creates a READING lesson and returns 201 (no assignment quota gate)
- test: src/app/api/modules/[id]/lessons/route.test.ts › POST /api/modules/[id]/lessons › on a free-tier owner at the cap: admin bypasses max_assignments_per_course (201 + write); owner and co-teacher get 403 FEATURE_LOCKED
- test: src/app/api/lessons/[id]/route.test.ts › PATCH đặt khoá trên khoá chủ free: admin ⇒ 200 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED
- test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — assignment cap (#51) › admin on a free-tier owner at the cap => 200 and Assignment upserted

### S-022-5 Free-tier owner and co-teacher are blocked from enabling access locks

Role: teacher-owner, co-teacher
Given a course whose owner's tier lacks `module_access_lock`
When `teacher-owner` or `ACCEPTED` `co-teacher` sends a password or newly sets `availableFrom`/`availableUntil` on `POST /api/courses/{id}/modules`, `PATCH /api/modules/{id}`, `POST /api/modules/{id}/sections`, `PATCH /api/sections/{id}`, or `PATCH /api/lessons/{id}`
Then the route rejects with 403 `FEATURE_LOCKED` without writing (while `admin` succeeds with 200/201)
Evidence:

- test: src/app/api/courses/[id]/modules/route.test.ts › POST /api/courses/[id]/modules › on a free-tier owner: admin bypasses module_access_lock (201 + write); owner/co-teacher get 403 FEATURE_LOCKED
- test: src/app/api/modules/[id]/route.test.ts › PATCH /api/modules/[id] › on a free-tier owner: admin bypasses module_access_lock (200 + write); owner/co-teacher get 403 FEATURE_LOCKED
- test: src/app/api/modules/[id]/sections/route.test.ts › chủ khoá free: admin tạo nhóm có khoá ⇒ 201 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED
- test: src/app/api/sections/[id]/route.test.ts › PATCH /api/sections/[id] — khoá truy cập (D-410) › chủ khoá free: admin đặt khoá ⇒ 200 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED
- test: src/app/api/lessons/[id]/route.test.ts › PATCH đặt khoá trên khoá chủ free: admin ⇒ 200 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED

### S-022-6 Teaching team deletes modules, sections, and lessons

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `DELETE /api/sections/{id}`, `DELETE /api/modules/{id}`, or `DELETE /api/lessons/{id}`
Then the row is deleted (sections ungroup lessons; modules cascade and clean up R2 bodies without touching Bunny videos; lessons cascade and clean up R2 bodies and unreferenced Bunny videos best-effort; `LessonAttachment` rows cascade while R2 attachment objects remain per D-329), `CourseEditLog` records `DELETE`, and 200 is returned
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/modules/[id]/route.test.ts › DELETE /api/modules/[id] › deletes the module and its lesson bodies, returning filesDeleted:true
- test: src/app/api/sections/[id]/route.test.ts › DELETE /api/sections/[id] › deletes a section and returns its id
- test: src/app/api/lessons/[id]/route.test.ts › course edit log on /api/lessons/[id] › DELETE records DELETE LESSON without lessonId and with title read before delete

### S-022-7 Unauthorized callers are denied structure reads and writes

Role: student, teacher, anonymous
Given an unauthenticated caller, a `student`, or a non-team `teacher`
When they call `GET /api/modules/{id}` or `GET /api/lessons/{id}` while unauthenticated, or call any structure `POST`/`PATCH`/`DELETE` endpoint
Then `requireAuth` returns 401 for unauthenticated `GET`s and `requirePermission` returns 401/403 for writes
Evidence:

- test: src/app/api/modules/[id]/route.test.ts › GET /api/modules/[id] › không phiên ⇒ 401
- test: src/app/api/lessons/[id]/route.test.ts › GET /api/lessons/[id] › không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài
- test: src/app/api/courses/[id]/modules/route.test.ts › POST /api/courses/[id]/modules › maps an AuthError from requirePermission to 403
- test: src/app/api/modules/[id]/lessons/route.test.ts › POST /api/modules/[id]/lessons › maps an AuthError from requirePermission to 403
- test: src/app/api/sections/[id]/route.test.ts › DELETE /api/sections/[id] › maps an AuthError from requirePermission to 403

### S-022-8 Lesson creation and update reject foreign sections with 400

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller
When they send a `sectionId` belonging to a different module to `POST /api/modules/{id}/lessons` or `PATCH /api/lessons/{id}`
Then `assertSectionInModule` rejects with 400 (`field: "sectionId"`) without creating or updating the lesson
Evidence:

- test: src/app/api/modules/[id]/lessons/route.test.ts › POST /api/modules/[id]/lessons — section phải thuộc chính module đó (H6.1) › rejects a sectionId from another module with 400 field sectionId and creates nothing
- test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — section phải thuộc chính module đó (H6.1) › PATCH rejects a sectionId of a foreign course with 400 and does not update

### S-022-9 Lesson PATCH refuses to un-enforce completion while quiz is required

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller on a lesson whose `Quiz` has `required: true`
When they call `PATCH /api/lessons/{id}` with `completionEnforced: false`
Then the route returns 400 without updating the lesson (D-143)
Evidence:

- decision: D-143
- test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] › refuses to un-enforce completion while the quiz is required (400)

### S-022-10 Lesson PATCH validates discussionFields by lesson type and existing answers

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller sending `discussionFields` on `PATCH /api/lessons/{id}`
When the effective lesson type is not `DISCUSSION`, or when removing a field id that already has student answers in `DiscussionMessage`
Then the route rejects with 400 (`errors.discussionFields.wrongType`) or 409 (`errors.discussionFields.answered`) without updating the lesson
Evidence:

- test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — trường tuỳ biến bài thảo luận (§7) › bài VIDEO ⇒ 400 field discussionFields
- test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — trường tuỳ biến bài thảo luận (§7) › xoá ô đã có câu trả lời ⇒ 409, không gọi update

### S-022-11 Lesson type switch preserves Bunny video on leaving VIDEO and caps entering ASSIGNMENT

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller calling `PATCH /api/lessons/{id}` to change `type`
When switching away from `VIDEO` or switching a non-`ASSIGNMENT` lesson to `ASSIGNMENT`
Then leaving `VIDEO` keeps the existing `bunnyVideoId` on Bunny (D-199), while entering `ASSIGNMENT` at `MAX_ASSIGNMENTS_PER_COURSE` returns 403 `FEATURE_LOCKED` for owner and `co-teacher` and 200 with `Assignment` upserted for `admin`
Evidence:

- decision: D-199
- code: src/app/api/lessons/[id]/route.ts#PATCH
- test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] › does not delete the Bunny video when the lesson type switches away from VIDEO
- test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — assignment cap (#51) › owner, READING -> ASSIGNMENT at the cap => 403 FEATURE_LOCKED, lesson not updated, no Assignment row
- test: src/app/api/lessons/[id]/route.test.ts › PATCH /api/lessons/[id] — assignment cap (#51) › admin on a free-tier owner at the cap => 200 and Assignment upserted

## Endpoints

| Method & Path                   | Purpose                                                 |
| ------------------------------- | ------------------------------------------------------- |
| POST /api/courses/{id}/modules  | Create a module under a course                          |
| GET /api/modules/{id}           | Read a module and its ordered, lock-filtered lessons    |
| PATCH /api/modules/{id}         | Update, reorder, or lock/unlock a module                |
| DELETE /api/modules/{id}        | Delete a module and best-effort delete R2 lesson bodies |
| POST /api/modules/{id}/sections | Create a sub-module section under a module              |
| PATCH /api/sections/{id}        | Update, reorder, or lock/unlock a section               |
| DELETE /api/sections/{id}       | Delete a section (ungroups its lessons)                 |
| POST /api/modules/{id}/lessons  | Create a lesson under a module                          |
| GET /api/lessons/{id}           | Read lesson metadata (lock-filtered media)              |
| PATCH /api/lessons/{id}         | Update, reorder, or lock/unlock a lesson                |
| DELETE /api/lessons/{id}        | Delete a lesson and best-effort clean R2/Bunny media    |

## UI surfaces

- **teacher-owner, co-teacher, admin:** Manage the course outline (create, rename, reorder, lock/unlock, and delete modules, sections, and lessons) in `CourseEditor` mounted by `CourseEditorPage` (`/teach/courses/[id]`), and edit lesson metadata/locks/discussion fields in `LessonEditor` mounted by `LessonEditorPage` (`/teach/lessons/[id]`).
  Evidence:
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage
  - code: src/app/teach/components/LessonEditor.tsx#LessonEditor
  - code: src/app/teach/lessons/[id]/page.tsx#LessonEditorPage

## Data

- `Module`
- `Section`
- `Lesson`

## Open questions

None.
