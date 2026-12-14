# F-004 Class Schedule & Overrides

Domain: Classes & rosters
Status: as-is (verified 2026-12-11)

## Summary

Teaching staff (`teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`) can view a class's schedule tree (`GET /api/classes/{id}/schedule`), set or clear per-class overrides for a module, section, or lesson (`PUT /api/classes/{id}/schedule/{scope}/{targetId}`), and shift all dated course items by N days (`POST /api/classes/{id}/schedule/shift`). Overrides cover availability windows (`windowSet`), assignment due dates (`dueSet`, lesson-only), and access passwords (`passwordSet`). Setting a new date or password is gated by `module_access_lock` on the course owner's tier, whereas clearing or inheriting from the course is never gated. Students do not call management endpoints; they experience their enrolled class's overrides transparently when reading the course (`loadViewerOverrides`).

## Roles

| Role          | Access                                          |
| ------------- | ----------------------------------------------- |
| student       | see S-004-4, S-004-5                            |
| teacher-owner | see S-004-1, S-004-2, S-004-3, S-004-6, S-004-7 |
| co-teacher    | see S-004-1, S-004-2, S-004-3                   |
| admin         | see S-004-1, S-004-2, S-004-3                   |

## Rules

- **BR-004-1:** `GET /api/classes/{id}/schedule` returns the course schedule tree with this class's overrides and never exposes `passwordHash`.
  Evidence:
  - test: src/lib/class-schedule-write.test.ts › không bao giờ trả hash; xếp chương → bài không nhóm → nhóm → bài trong nhóm
- **BR-004-2:** Overrides apply only to `ACTIVE` `MANAGED` classes: `OPEN` classes return 403 and `ENDED` classes return 409 without writing.
  Evidence:
  - test: src/lib/class-schedule-write.test.ts › lớp OPEN ⇒ 403; lớp ENDED ⇒ 409; không ghi gì
  - test: src/lib/class-schedule-write.test.ts › shiftClassSchedule › lớp ENDED ⇒ 409
- **BR-004-3:** Setting a new date window or password via `setClassOverride` or `shiftClassSchedule` checks `module_access_lock` on the **course owner's** tier by calling `requireFeatureForTier`, so the owner and an `ACCEPTED` co-teacher of a free-tier owner's class receive 403 `FEATURE_LOCKED`; an `admin` bypasses this gate (`isAdmin` from the route's `ctx.user.role`, D-487), and the schedule page builds its owner snapshot with `buildOwnerSnapshot`, so `ClassOverrideDialog` shows the controls unlocked to an admin; clearing (`none`) or reverting to course (`inherit`) is never tier-gated.
  Evidence:
  - decision: D-410
  - code: src/lib/access-lock-write.ts#resolveLockWrite
  - code: src/lib/class-schedule-write.ts#setClassOverride
  - code: src/lib/class-schedule-write.ts#shiftClassSchedule
  - code: src/lib/entitlements.ts#requireFeatureForTier
  - test: src/lib/class-schedule-write.test.ts › đặt ngày mới (lớp đang không có ngày) ⇒ gác module_access_lock trên tier CHỦ KHOÁ rồi tạo hàng
  - test: src/lib/class-schedule-write.test.ts › chủ khoá hết gói ⇒ đặt ngày mới bị chặn, KHÔNG ghi
  - decision: D-487
  - test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › requireFeatureForTier opts into admin bypass only when { isAdmin: true }
  - test: src/lib/class-schedule-write.test.ts › setClassOverride › chuyển tiếp isAdmin: true tới requireFeatureForTier khi đặt khoá
  - test: src/lib/class-schedule-write.test.ts › shiftClassSchedule › shiftClassSchedule chuyển tiếp isAdmin tới requireFeatureForTier khi bật khoá
  - code: src/lib/entitlements-core.ts#buildOwnerSnapshot
  - test: src/lib/entitlements-core.test.ts › buildOwnerSnapshot › admin viewer on a free owner gets true for premium features; teacher and null get false
  - test: src/lib/class-schedule-write.test.ts › 'Bỏ' và 'Theo khoá' KHÔNG bao giờ bị gác gói
- **BR-004-4:** Due-date overrides (`dueSet`) are valid only on lessons that have an `Assignment`; setting a due date on a non-assignment item returns 400.
  Evidence:
  - test: src/lib/class-schedule-write.test.ts › đặt hạn nộp cho bài KHÔNG có bài tập ⇒ 400
- **BR-004-5:** Class override passwords are hashed before storage, never stored in plaintext. When all override groups (`windowSet`, `dueSet`, `passwordSet`) revert to inherit, the `ClassScheduleOverride` row is deleted.
  Evidence:
  - test: src/lib/class-schedule-write.test.ts › mật khẩu lớp được BĂM, không lưu bản rõ
  - test: src/lib/class-schedule-write.test.ts › mọi nhóm về 'Theo khoá' ⇒ xoá hàng ghi đè
- **BR-004-6:** `POST /api/classes/{id}/schedule/shift` shifts every dated item by `days` relative to the course schedule (ignoring undated items) and rejects `days: 0` with 400.
  Evidence:
  - test: src/lib/class-schedule-write.test.ts › ghi ngày khoá + N cho mọi mục có ngày; bỏ qua mục không ngày
  - test: src/app/api/classes/[id]/schedule/shift/route.test.ts › { days: 0 } ⇒ 400
- **BR-004-7:** For learners, `loadViewerOverrides` loads overrides only from the `MANAGED` class the student is currently enrolled in for that course.
  Evidence:
  - code: src/lib/class-schedule.ts#loadViewerOverrides
  - test: src/lib/class-schedule.test.ts › HỌC SINH: đọc ghi đè của lớp MANAGED em đang ghi danh trong đúng khoá

## Scenarios

### S-004-1 Teaching staff read class schedule tree

Role: teacher-owner, co-teacher, admin
Given a class in a course
When the `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` calls `GET /api/classes/{id}/schedule`
Then `resolveClassCourse` resolves `courseId` from `classId` and 200 is returned with the schedule tree and overrides
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/classes/[id]/schedule/route.test.ts › GET /api/classes/[id]/schedule — 4 vai (D-213) › %s ⇒ 200

### S-004-2 Teaching staff set or clear a schedule override

Role: teacher-owner, co-teacher, admin
Given an `ACTIVE` `MANAGED` class and a valid `scope` (`module`, `section`, or `lesson`) belonging to the same course
When the `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` sends `PUT /api/classes/{id}/schedule/{scope}/{targetId}`
Then `setClassOverride` updates or removes the `ClassScheduleOverride` row and returns 200 (or 403 `FEATURE_LOCKED` for the owner or a co-teacher, not for `admin`, if enabling a lock on a free-tier owner's class)
Evidence:

- code: src/lib/auth.ts#requirePermission
- code: src/lib/entitlements.ts#requireFeatureForTier
- test: src/app/api/classes/[id]/schedule/[scope]/[targetId]/route.test.ts › PUT /api/classes/[id]/schedule/[scope]/[targetId] — 4 vai (D-213) › %s ⇒ 200
- test: src/app/api/classes/[id]/schedule/[scope]/[targetId]/route.test.ts › body hợp lệ ⇒ setClassOverride nhận đúng tham số

### S-004-3 Teaching staff shift class schedule dates by N days

Role: teacher-owner, co-teacher, admin
Given an `ACTIVE` `MANAGED` class
When the `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` sends `POST /api/classes/{id}/schedule/shift` with `{ days: 30 }`
Then dated items are shifted by 30 days and `{ updated }` is returned with 200 (or 403 `FEATURE_LOCKED` for the owner or a co-teacher, not for `admin`, if shifting enables a lock on a free-tier owner's class)
Evidence:

- code: src/lib/auth.ts#requirePermission
- code: src/lib/class-schedule-write.ts#shiftClassSchedule
- code: src/lib/entitlements.ts#requireFeatureForTier
- test: src/app/api/classes/[id]/schedule/shift/route.test.ts › POST /api/classes/[id]/schedule/shift — 4 vai (D-213) › %s ⇒ 200
- test: src/app/api/classes/[id]/schedule/shift/route.test.ts › { days: 30 } ⇒ 200 data.updated

### S-004-4 Student is denied schedule management endpoints

Role: student
Given an authenticated student
When the student calls `GET /api/classes/{id}/schedule`, `PUT /api/classes/{id}/schedule/{scope}/{targetId}`, or `POST /api/classes/{id}/schedule/shift`
Then the server responds with 403
Evidence:

- test: src/app/api/classes/[id]/schedule/route.test.ts › HỌC SINH ⇒ 403
- test: src/app/api/classes/[id]/schedule/[scope]/[targetId]/route.test.ts › HỌC SINH ⇒ 403
- test: src/app/api/classes/[id]/schedule/shift/route.test.ts › HỌC SINH ⇒ 403

### S-004-5 Enrolled student receives their MANAGED class's overrides

Role: student
Given a student enrolled in a `MANAGED` class with schedule overrides
When course access loads overrides via `loadViewerOverrides`
Then only the overrides of that student's `MANAGED` class in that course are applied
Evidence:

- test: src/lib/class-schedule.test.ts › HỌC SINH: đọc ghi đè của lớp MANAGED em đang ghi danh trong đúng khoá

### S-004-6 Invalid scope or cross-course target returns 404

Role: teacher-owner
Given an unknown `scope`, missing `classId`, or a `targetId` belonging to a different course
When staff call `PUT /api/classes/{id}/schedule/{scope}/{targetId}`
Then the server responds with 404 without writing
Evidence:

- test: src/app/api/classes/[id]/schedule/[scope]/[targetId]/route.test.ts › scope lạ ⇒ 404, không ghi
- test: src/app/api/classes/[id]/schedule/[scope]/[targetId]/route.test.ts › S4: lớp không thuộc khoá ⇒ 404
- test: src/lib/class-schedule-write.test.ts › S4: mục thuộc khoá KHÁC ⇒ 404

### S-004-7 Window override without dates returns 400

Role: teacher-owner
Given a `PUT /api/classes/{id}/schedule/{scope}/{targetId}` body with `windowMode: "set"` and no dates
When validation runs
Then 400 is returned with field error details
Evidence:

- test: src/app/api/classes/[id]/schedule/[scope]/[targetId]/route.test.ts › window set không ngày ⇒ 400 + field key

## Endpoints

| Method & Path                                     | Purpose                                                        |
| ------------------------------------------------- | -------------------------------------------------------------- |
| GET /api/classes/{id}/schedule                    | Get course schedule tree and class overrides                   |
| PUT /api/classes/{id}/schedule/{scope}/{targetId} | Set or clear a class override for a module, section, or lesson |
| POST /api/classes/{id}/schedule/shift             | Shift all dated course items by N days for a class             |

## UI surfaces

- **teacher-owner, co-teacher, admin:** View/edit per-class overrides and shift dates in `ClassScheduleView` under `/teach/classroom/[courseId]/schedule`. In the course player, staff (`isStaff: true`) receive `NO_OVERRIDES` from `loadViewerOverrides`.
  Evidence:
  - code: src/app/teach/classroom/[courseId]/schedule/ClassScheduleView.tsx#ClassScheduleView
  - code: src/lib/class-schedule.ts#loadViewerOverrides
- **student:** Experiences their enrolled `MANAGED` class's schedule and password overrides transparently in the course player via `loadViewerOverrides`.
  Evidence:
  - code: src/lib/class-schedule.ts#loadViewerOverrides

## Data

- `ClassScheduleOverride`
- `Class`
- `Module`
- `Section`
- `Lesson`
- `Assignment`

## Open questions

None.

