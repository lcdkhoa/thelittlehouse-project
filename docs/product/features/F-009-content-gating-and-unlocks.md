# F-009 Content Gating & Unlocks

Domain: Learner progress
Status: as-is (verified 2026-12-11)

## Summary

Content gating is server-enforced across three independent tiers — `Module`, `Section`, and `Lesson` — using availability windows (`availableFrom`, `availableUntil`) and passwords (`passwordHash`), evaluated outermost-first by `computeAccessLock` inside `getLessonGate`. `computeModuleLock` takes no class kind (schedule locks apply to all learners equally, whether in `OPEN` or `MANAGED` classes), while per-class schedule/password overrides for `MANAGED` classes are loaded via F-004 (`loadViewerOverrides` / `loadViewerTargetOverride`). Learners unlock password-protected tiers via `POST /api/modules/{id}/unlock`, `POST /api/sections/{id}/unlock`, and `POST /api/lessons/{id}/unlock` (creating per-user `ModuleUnlock`, `SectionUnlock`, or `LessonUnlock` rows), whereas teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, `admin`) bypass all locks unless previewing with `?simulate=1` (which records unlocks only in an httpOnly session cookie).

## Roles

| Role          | Access                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| student       | see S-009-1, S-009-2, S-009-3, S-009-4, S-009-8                                                                                            |
| teacher-owner | see S-009-5, S-009-6, S-009-7                                                                                                              |
| co-teacher    | see S-009-5, S-009-6, S-009-7                                                                                                              |
| admin         | see S-009-1, S-009-5, S-009-6 (without `?simulate=1`, DB unlock row has no effect in normal mode, but counts if later using `?simulate=1`) |
| teacher       | see S-009-7 (non-team teacher is denied both normal and `?simulate=1`)                                                                     |
| anonymous     | see S-009-9 (401 on unlock endpoints, even with `?share=` token)                                                                           |

## Rules

- **BR-009-1:** `computeModuleLock` evaluates `availableFrom`, `availableUntil`, and `passwordHash` + `isUnlocked` without reading `Class.kind`, so schedule locks apply to all learners (including `OPEN` self-study); `isOwnerOrAdmin` bypasses all locks.
  Evidence:
  - decision: D-17
  - decision: D-307
  - code: src/lib/module-gating.ts#computeModuleLock
  - test: src/lib/module-gating.test.ts › computeModuleLock › owners and admins bypass all gating
  - test: src/lib/module-gating.test.ts › computeModuleLock › accumulates multiple lock reasons
- **BR-009-2:** `computeAccessLock` evaluates `lessonLockTiers` in outer-to-inner order (`module` → `section` → `lesson`) and returns the first locked tier (`scope`, `targetId`); unlocking a parent tier never unlocks a child tier (`ModuleUnlock`, `SectionUnlock`, and `LessonUnlock` are separate), and a password unlock never bypasses a schedule lock.
  Evidence:
  - decision: D-410
  - code: src/lib/module-gating.ts#computeAccessLock
  - code: src/lib/module-gating.ts#lessonLockTiers
  - test: src/lib/module-gating.test.ts › computeAccessLock (D-410) › tầng chặn là tầng NGOÀI CÙNG (BR-3)
  - test: src/lib/module-gating.test.ts › computeAccessLock (D-410) › mở chương KHÔNG mở nhóm (BR-4)
  - test: src/lib/module-gating.test.ts › computeAccessLock (D-410) › đã mở mật khẩu vẫn bị khoá lịch của cùng tầng
- **BR-009-3:** `getLessonGate` applies `NO_OVERRIDES` for `isOwnerOrAdmin` (even when `simulate` is true), applies `collectOverrides` for learners (per F-004), reads the `lh-sim-unlock-{courseId}` cookie only when `opts.simulate && isOwnerOrAdmin` (preventing student cookie spoofing), and bypasses locks only when `isOwnerOrAdmin && !opts.simulate`.
  Evidence:
  - decision: D-413
  - code: src/lib/course-access.ts#getLessonGate
  - code: src/lib/course-access.ts#loadUnlockedIds
- **BR-009-4:** `handleUnlock` (backing `POST /api/modules/{id}/unlock`, `POST /api/sections/{id}/unlock`, and `POST /api/lessons/{id}/unlock`) enforces authentication (401), `assertLearner` (which exempts `admin` and blocks `teacher`; when `?simulate=1` is passed, `assertLearner` is deferred until after rate limit, target lookup, and `canViewContent`, so a non-team `teacher` targeting an unviewable course receives 404 before 403), rate limit (10 requests per 300s per `userId:targetId`), `canViewContent` (404 if hidden; `Enrollment` is not required for `PUBLIC` courses), password presence (400 if unprotected), and password verification (403 `UNLOCK_PASSWORD_INCORRECT` with `field: "password"`).
  Evidence:
  - code: src/lib/access-unlock.ts#handleUnlock
  - code: src/lib/auth.ts#assertLearner
  - test: src/lib/access-unlock.test.ts › đúng mật khẩu ⇒ ghi unlock của ĐÚNG bảng
  - test: src/lib/access-unlock.test.ts › sai mật khẩu ⇒ 403, không ghi
  - test: src/lib/access-unlock.test.ts › đích không có mật khẩu ⇒ 400
  - test: src/lib/access-unlock.test.ts › rate limit theo người + đích, tên riêng theo tầng
- **BR-009-5:** For learners in a `MANAGED` class with a `ClassScheduleOverride` password (F-004), `handleUnlock` checks the class password instead of the course password; when staff use `?simulate=1`, `handleUnlock` checks the course password and writes only to the httpOnly session cookie without writing DB unlock rows.
  Evidence:
  - code: src/lib/access-unlock.ts#handleUnlock
  - test: src/lib/access-unlock.test.ts › handleUnlock — mật khẩu của lớp (P3-5) › lớp đặt mật khẩu riêng ⇒ mật khẩu LỚP mở được
  - test: src/lib/access-unlock.test.ts › handleUnlock — mật khẩu của lớp (P3-5) › lớp đặt mật khẩu riêng ⇒ mật khẩu KHOÁ không còn mở được
  - test: src/lib/access-unlock.test.ts › handleUnlock — mật khẩu của lớp (P3-5) › CHỦ KHOÁ mô phỏng ⇒ dùng mật khẩu KHOÁ, không đọc ghi đè
- **BR-009-6:** `resolveLockWrite` gates setting a new password or transitioning a schedule date from `null` to non-null on `FEATURES.MODULE_ACCESS_LOCK` via `requireFeatureForTier(ownerTier, ..., { isAdmin })`: the owner and an `ACCEPTED` co-teacher resolve on the owner's tier, while an `admin` bypasses the gate (D-487; every caller passes `isAdmin` from the route's `requirePermission` user, and the `/teach` pages build the owner snapshot with `buildOwnerSnapshot`, so `AccessLockFields` shows the inputs unlocked to an admin). It rejects inverted single-bound schedule edits with 400 `teach.module.scheduleWindowInvalid` (`field: "availableUntil"`), and never gates clearing locks or modifying existing non-null dates.
  Evidence:
  - decision: D-410
  - decision: D-414
  - code: src/lib/access-lock-write.ts#resolveLockWrite
  - code: src/lib/entitlements.ts#requireFeatureForTier
  - decision: D-487
  - test: src/lib/access-lock-write.test.ts › resolveLockWrite (BR-8) › đặt mật khẩu ⇒ gác trên tier CHỦ KHOÁ với isAdmin và băm mật khẩu
  - test: src/lib/access-lock-write.test.ts › resolveLockWrite (BR-8) › chuyển tiếp isAdmin: true tới requireFeatureForTier
  - test: src/app/api/lessons/[id]/route.test.ts › khoá truy cập của bài (D-410) › PATCH đặt khoá trên khoá chủ free: admin ⇒ 200 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED
  - test: src/app/api/sections/[id]/route.test.ts › PATCH /api/sections/[id] — khoá truy cập (D-410) › chủ khoá free: admin đặt khoá ⇒ 200 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED
  - test: src/app/api/modules/[id]/sections/route.test.ts › POST /api/modules/[id]/sections — khoá truy cập (D-410) › chủ khoá free: admin tạo nhóm có khoá ⇒ 201 + ghi; owner / co-teacher ⇒ 403 FEATURE_LOCKED
  - test: src/app/api/courses/[id]/modules/route.test.ts › POST /api/courses/[id]/modules › on a free-tier owner: admin bypasses module_access_lock (201 + write); owner/co-teacher get 403 FEATURE_LOCKED
  - code: src/lib/entitlements-core.ts#buildOwnerSnapshot
  - test: src/lib/entitlements-core.test.ts › buildOwnerSnapshot › admin viewer on a free owner gets true for premium features; teacher and null get false
  - test: src/lib/access-lock-write.test.ts › resolveLockWrite (BR-8) › form gửi lại mốc đã có + gỡ mốc kia ⇒ KHÔNG gác (chủ đã hạ gói vẫn gỡ được)
  - test: src/lib/access-lock-write.test.ts › resolveLockWrite (BR-8) › cửa sổ hiệu lực khi chỉ gửi MỘT mốc (zod chỉ thấy body) › until mới < from đã lưu ⇒ 400 gắn field availableUntil

## Scenarios

### S-009-1 Student or admin unlocks a password-protected module, section, or lesson

Role: student, admin
Given a `student` with `canViewContent` (or an `admin` calling without `?simulate=1`, exempt from `assertLearner`) for a course whose module, section, or lesson is password-locked
When the user submits the matching password to `POST /api/modules/{id}/unlock`, `POST /api/sections/{id}/unlock`, or `POST /api/lessons/{id}/unlock`
Then the corresponding `ModuleUnlock`, `SectionUnlock`, or `LessonUnlock` row is upserted and `{ unlocked: true }` is returned with 200 (for `admin`, the row has no effect in normal mode, where `admin` bypasses every lock, but it still counts as unlocked when that admin later previews with `?simulate=1`, because DB unlock rows are merged with the simulation cookie)
Evidence:

- code: src/lib/access-unlock.ts#handleUnlock
- code: src/lib/auth.ts#assertLearner
- code: src/lib/course-access.ts#loadUnlockedIds
- test: src/lib/access-unlock.test.ts › đúng mật khẩu ⇒ ghi unlock của ĐÚNG bảng
- test: src/lib/access-unlock.test.ts › ?simulate=1 (D-349) › HỌC SINH gửi kèm simulate=1 vẫn đi đường thật

### S-009-2 Student enters an incorrect password or targets an unprotected tier

Role: student
Given a `student` with `canViewContent`
When the student submits a wrong password or calls unlock on a target with no `passwordHash`
Then the server responds with 403 `UNLOCK_PASSWORD_INCORRECT` (`field: "password"`) or 400 without writing an unlock row
Evidence:

- test: src/lib/access-unlock.test.ts › sai mật khẩu ⇒ 403, không ghi
- test: src/lib/access-unlock.test.ts › đích không có mật khẩu ⇒ 400
- test: src/lib/access-unlock.test.ts › thiếu trường password ⇒ 400 (zod), không ghi

### S-009-3 Student sees outermost locked tier when multiple tiers are locked

Role: student
Given a lesson whose enclosing module, section, and/or lesson are locked
When `computeAccessLock` evaluates the lesson inside `getLessonGate`
Then `lock.scope` and `lock.targetId` identify the outermost locked tier (`module` before `section` before `lesson`)
Evidence:

- test: src/lib/module-gating.test.ts › computeAccessLock (D-410) › tầng chặn là tầng NGOÀI CÙNG (BR-3)
- test: src/lib/module-gating.test.ts › computeAccessLock (D-410) › khoá bằng mật khẩu ở tầng NHÓM thì báo scope section
- test: src/lib/module-gating.test.ts › computeAccessLock (D-410) › khoá lịch ở tầng BÀI thì báo scope lesson

### S-009-4 Student without content access or missing target receives 404

Role: student
Given a non-existent target ID or a `PRIVATE`/`DRAFT` course where `canViewContent` is false
When the student calls `POST /api/modules/{id}/unlock`, `POST /api/sections/{id}/unlock`, or `POST /api/lessons/{id}/unlock`
Then the server responds with 404
Evidence:

- test: src/lib/access-unlock.test.ts › không xem được nội dung ⇒ 404
- test: src/lib/access-unlock.test.ts › đích không tồn tại ⇒ 404

### S-009-5 Teaching staff bypass all gating in normal mode

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` viewing a locked lesson without `?simulate=1`
When `getLessonGate` evaluates the lesson
Then `lock.locked` is `false` and content is accessible regardless of schedule windows or passwords
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/lib/module-gating.test.ts › computeAccessLock (D-410) › nhân sự (owner/co-teacher/admin) bỏ qua mọi tầng

### S-009-6 Teaching staff simulate student unlock with ?simulate=1

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` passing `?simulate=1` to an unlock endpoint
When the staff member submits the course password
Then an httpOnly `lh-sim-unlock-{courseId}` session cookie is updated and `{ unlocked: true, simulated: true }` is returned without writing to DB unlock tables (or 403 without setting a cookie if wrong)
Evidence:

- code: src/lib/access-unlock.ts#handleUnlock
- code: src/lib/course-access.ts#getCourseViewAccess
- code: src/lib/course-access.ts#getLessonGate
- test: src/lib/access-unlock.test.ts › ?simulate=1 (D-349) › nhân sự + đúng mật khẩu ⇒ cookie phiên, KHÔNG ghi DB
- test: src/lib/access-unlock.test.ts › ?simulate=1 (D-349) › nhân sự + sai mật khẩu ⇒ 403, không cookie
- test: src/lib/access-unlock.test.ts › ?simulate=1 (D-349) › nối thêm vào cookie đang có, không ghi đè

### S-009-7 Teachers are denied unlock without ?simulate=1; non-team teachers are denied even with ?simulate=1

Role: teacher-owner, co-teacher, teacher
Given a `teacher`-role user calling an unlock endpoint without `?simulate=1`, or a non-team `teacher` passing `?simulate=1`
When `handleUnlock` runs
Then `assertLearner` rejects the request with 403
Evidence:

- test: src/lib/access-unlock.test.ts › giáo viên (không mô phỏng) bị assertLearner chặn TRƯỚC mọi truy vấn
- test: src/lib/access-unlock.test.ts › ?simulate=1 (D-349) › giáo viên NGOÀI đội ngũ không dùng được nhánh mô phỏng (403)

### S-009-8 Rate-limited student receives 429 on unlock

Role: student
Given a `student` exceeding 10 unlock attempts in 300 seconds for a target
When the student calls `POST /api/modules/{id}/unlock`, `POST /api/sections/{id}/unlock`, or `POST /api/lessons/{id}/unlock`
Then `enforceRateLimit` rejects the request with 429
Evidence:

- code: src/lib/access-unlock.ts#handleUnlock
- test: src/lib/access-unlock.test.ts › rate limit theo người + đích, tên riêng theo tầng

### S-009-9 Anonymous visitors receive 401 on unlock even with a share token

Role: anonymous
Given an unauthenticated visitor (with or without a valid `?share=` token)
When the visitor calls `POST /api/modules/{id}/unlock`, `POST /api/sections/{id}/unlock`, or `POST /api/lessons/{id}/unlock`
Then the server responds with 401 without setting cookies or writing unlock rows
Evidence:

- test: src/lib/access-unlock.test.ts › chưa đăng nhập ⇒ 401
- test: src/lib/access-unlock.test.ts › handleUnlock — người không phiên (kể cả có share token) › không phiên (kể cả có share token hợp lệ) ⇒ 401, không đặt cookie, không ghi DB

## Endpoints

| Method & Path                  | Purpose                                                            |
| ------------------------------ | ------------------------------------------------------------------ |
| POST /api/modules/{id}/unlock  | Verify module password and record `ModuleUnlock` (or sim cookie)   |
| POST /api/sections/{id}/unlock | Verify section password and record `SectionUnlock` (or sim cookie) |
| POST /api/lessons/{id}/unlock  | Verify lesson password and record `LessonUnlock` (or sim cookie)   |

## UI surfaces

- **student:** In the course player (`LessonPane`), when `lesson.lock.locked` is true, `LockedView` hides `LessonBody` and renders either `UnlockForm` (for `password` locks, posting to `POST /api/modules/{id}/unlock`, `POST /api/sections/{id}/unlock`, or `POST /api/lessons/{id}/unlock`) or schedule open/closed timestamps (`availableFrom` / `availableUntil`). The server page (`learn/page.tsx`) also skips fetching R2 body content when `current.lesson.lock.locked` is true.
  Evidence:
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/UnlockForm.tsx#UnlockForm
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
- **teacher-owner, co-teacher, admin:** In `CourseEditor` (module and section dialogs) and `LessonEditor`, staff configure passwords and availability windows via `AccessLockFields` (padlocked to the course owner's `module_access_lock` feature via `useOwnerFeature`). In `/courses/[slug]/learn`, staff bypass locks both with and without `?preview=1`; when previewing with `?simulate=1`, `LessonPane` passes `simulate={true}` to `UnlockForm` so `?simulate=1` is sent on submit.
  Evidence:
  - code: src/app/teach/components/AccessLockFields.tsx#AccessLockFields
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/components/LessonEditor.tsx#LessonEditor
  - code: src/app/courses/components/UnlockForm.tsx#UnlockForm
- **teacher:** On viewable password-locked lessons in `/courses/[slug]/learn`, a non-team `teacher` sees `LockedView` → `UnlockForm` without `?simulate=1`; submitting a password fails with 403 from `assertLearner`.
  Evidence:
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/UnlockForm.tsx#UnlockForm
  - code: src/lib/access-unlock.ts#handleUnlock

## Data

- `ModuleUnlock`
- `SectionUnlock`
- `LessonUnlock`
- `Module`
- `Section`
- `Lesson`
- `ClassScheduleOverride`

## Open questions

- **OQ-009-2:** `docs/learning-platform-redesign.md` §5 ("Password gate") describes showing locked module content blurred behind an unlock prompt, whereas the code replaces `LessonBody` with `LockedView` and skips the R2 body fetch when locked (presentation-only difference). Tracked in #40.
  Evidence:
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
