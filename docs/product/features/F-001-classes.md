# F-001 Classes (OPEN, MANAGED, Lifecycle, Seats)

Domain: Classes & rosters
Status: as-is (verified 2026-12-10)

## Summary

Every course automatically receives one `OPEN` self-study class (`Course.openClassId`) and can have zero or more `MANAGED` classes created by the teaching team. `MANAGED` classes have a lifecycle (`ACTIVE` → `ENDED`) and can be edited, ended (moving enrollments to `OPEN` or removing them while preserving `ClassMembership` history), or deleted if they have no membership history. Active members of `ACTIVE` `MANAGED` classes consume seats against the course owner's per-class and account-wide limits, which admins can temporarily expand via bonus seats.

## Roles

| Role          | Access                                                               |
| ------------- | -------------------------------------------------------------------- |
| student       | see S-001-5, S-001-12                                                |
| teacher-owner | see S-001-1, S-001-2, S-001-6, S-001-8, S-001-10, S-001-11, S-001-12 |
| co-teacher    | see S-001-3, S-001-7, S-001-9, S-001-12                              |
| admin         | see S-001-4, S-001-12, S-001-13                                      |
| anonymous     | see S-001-12                                                         |

## Rules

- **BR-001-1:** Each course has exactly one `OPEN` class (`Course.openClassId`), which is immutable: it cannot be renamed, ended, or deleted (returns 403 `CLASS_OPEN_IMMUTABLE`).
  Evidence:
  - decision: D-287
  - code: src/lib/class-service.ts#getOrCreateOpenClass
  - test: src/lib/class-lifecycle.test.ts › lớp OPEN ⇒ 403 CLASS_OPEN_IMMUTABLE, không sửa
- **BR-001-2:** Courses may have multiple `ACTIVE` `MANAGED` classes concurrently (no 1-class cap).
  Evidence:
  - test: src/lib/class-lifecycle.test.ts › P3-1: khoá ĐÃ có lớp MANAGED ACTIVE vẫn tạo được lớp thứ hai
  - test: src/app/api/courses/[id]/classes/route.test.ts › P3-1: tạo lớp thứ hai trên cùng khoá ⇒ 201 (không còn 409)
- **BR-001-3:** Ending a `MANAGED` class sets `status = "ENDED"`, closes `ClassMembership.leftAt` in batch, and either moves enrollments to the `OPEN` class (`mode = "review"`, default) or deletes enrollments (`mode = "remove"`). Ending an already `ENDED` class returns 409 `CLASS_ALREADY_ENDED`.
  Evidence:
  - decision: D-288
  - test: src/lib/class-lifecycle.test.ts › mode=review chuyển toàn bộ ghi danh sang lớp OPEN và đóng leftAt THEO LÔ
  - test: src/lib/class-lifecycle.test.ts › mode=remove xoá ghi danh nhưng VẪN đóng leftAt (sổ điểm phải còn)
  - test: src/lib/class-lifecycle.test.ts › lớp đã ENDED (đọc trước) ⇒ 409 sớm, không mở transaction
- **BR-001-4:** Deleting a `MANAGED` class is allowed only when it has zero `ClassMembership` rows; otherwise it returns 409 `CLASS_HAS_HISTORY`.
  Evidence:
  - test: src/lib/class-lifecycle.test.ts › lớp MANAGED chưa có lịch sử ⇒ xoá được (tạo sai tên vẫn sửa được)
  - test: src/lib/class-lifecycle.test.ts › đã có ClassMembership ⇒ 409 CLASS_HAS_HISTORY, không xoá
- **BR-001-5:** `PATCH /api/classes/{id}` rejects mixing `status` with info fields (`title`, `note`, `startsAt`, `endsAt`, `anchor`) with 400. Editing an `ENDED` `MANAGED` class's info fields is allowed.
  Evidence:
  - decision: D-290
  - test: src/app/api/classes/[id]/route.test.ts › F6: trộn status với field sửa thông tin ⇒ 400, không endClass
  - test: src/lib/class-lifecycle.test.ts › sửa được cả lớp đã ENDED (đổi tên hồ sơ kỳ cũ là hợp lệ)
- **BR-001-6:** Seats count active enrollments in `ACTIVE` `MANAGED` classes owned by the course owner (`countOwnerSeats`, `countClassSeats`). Limits always resolve on the course owner's effective tier plus non-expired `bonusSeats`, with no admin bypass on seat caps.
  Evidence:
  - decision: D-288
  - code: src/lib/class-seats.ts#countOwnerSeats
  - test: src/lib/class-seats.test.ts › S8: trần LUÔN giải trên tier CHỦ KHÓA — không có tham số nào cho admin vượt
- **BR-001-7:** When seat capacity is exceeded, `assertSeatsAvailable` throws `FeatureError` (`FEATURE_LOCKED`) for teachers and a plain 403 `DomainError("CLASS_FULL", 403)` without upsell for students.
  Evidence:
  - code: src/lib/class-seats.ts#assertSeatsAvailable
  - test: src/lib/class-seats.test.ts › GIÁO VIÊN chạm trần MỖI LỚP ⇒ FeatureError kèm limit/current
  - test: src/lib/class-seats.test.ts › HỌC VIÊN chạm trần ⇒ 403 TRƠN, KHÔNG upsell (không phải FeatureError)
- **BR-001-8:** Only admins can grant or revoke `User.bonusSeats` via `PATCH /api/admin/users/{id}/seats`, requiring `days` and `reason` and logging an `AdminAuditLog` entry.
  Evidence:
  - decision: D-289
  - decision: D-290
  - test: src/app/api/admin/users/[id]/seats/route.test.ts › admin cấp 40 ghế trong 60 ngày ⇒ gán tuyệt đối + hạn = now+60d
  - test: src/app/api/admin/users/[id]/seats/route.test.ts › ghi AdminAuditLog với action=user.seats, resource=seat_grant, có reason

## Scenarios

### S-001-1 Owner lists course classes

Role: teacher-owner
Given a course owned by the teacher
When the teacher requests `GET /api/courses/{id}/classes`
Then the sorted list of classes (`MANAGED ACTIVE` → newest `MANAGED ENDED` → `OPEN`) is returned with 200
Evidence:

- test: src/app/api/courses/[id]/classes/route.test.ts › trả danh sách lớp cho nhóm giảng dạy
- code: src/lib/class-roster.ts#listClasses

### S-001-2 Owner creates a MANAGED class

Role: teacher-owner
Given a course owned by the teacher
When the teacher sends `POST /api/courses/{id}/classes` with a non-empty `title`
Then a new `ACTIVE` `MANAGED` class is created and returned with 201
Evidence:

- test: src/app/api/courses/[id]/classes/route.test.ts › CHỦ KHÓA tạo được lớp

### S-001-3 Co-teacher creates a MANAGED class

Role: co-teacher
Given an `ACCEPTED` co-teacher on the course
When the co-teacher sends `POST /api/courses/{id}/classes` with a non-empty `title`
Then a new `ACTIVE` `MANAGED` class is created with 201 because the route authorizes via `courseId`
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/classes/route.test.ts › TRỢ GIẢNG ACCEPTED tạo được lớp (requirePermission dùng courseId, team-aware)

### S-001-4 Admin creates a MANAGED class

Role: admin
Given an authenticated admin
When the admin sends `POST /api/courses/{id}/classes` with a valid body
Then a new `MANAGED` class is created with 201
Evidence:

- test: src/app/api/courses/[id]/classes/route.test.ts › ADMIN tạo được lớp

### S-001-5 Student is denied class management endpoints

Role: student
Given an authenticated student
When the student calls `GET` or `POST /api/courses/{id}/classes`, or `PATCH` or `DELETE /api/classes/{id}`
Then the server responds with 403
Evidence:

- test: src/app/api/courses/[id]/classes/route.test.ts › POST /api/courses/[id]/classes — 4 vai (D-213) › HỌC VIÊN ⇒ 403
- test: src/app/api/courses/[id]/classes/route.test.ts › HỌC VIÊN ⇒ 403 (danh sách lớp là dữ liệu quản lý)
- test: src/app/api/classes/[id]/route.test.ts › PATCH /api/classes/[id] — 4 vai (D-213) › HỌC VIÊN ⇒ 403
- test: src/app/api/classes/[id]/route.test.ts › DELETE /api/classes/[id] — 4 vai (D-213) › HỌC VIÊN ⇒ 403

### S-001-6 Owner updates a MANAGED class

Role: teacher-owner
Given a `MANAGED` class in a course owned by the teacher
When the owner sends `PATCH /api/classes/{id}` with info fields (`title`, `note`, `startsAt`, `endsAt`, `anchor`)
Then the class metadata is updated and 200 is returned
Evidence:

- test: src/app/api/classes/[id]/route.test.ts › CHỦ KHÓA sửa được lớp

### S-001-7 Co-teacher updates a MANAGED class

Role: co-teacher
Given an `ACCEPTED` co-teacher on the course
When the co-teacher sends `PATCH /api/classes/{id}` with info fields
Then `resolveClassCourse` resolves `courseId` from `classId` and the class is updated with 200
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/classes/[id]/route.test.ts › TRỢ GIẢNG ACCEPTED sửa được (authorize theo courseId đã giải — S4)
- code: src/lib/class-route-guard.ts#resolveClassCourse

### S-001-8 Owner ends a MANAGED class

Role: teacher-owner
Given an `ACTIVE` `MANAGED` class
When the owner sends `PATCH /api/classes/{id}` with `{ status: "ENDED" }` (or `{ status: "ENDED", mode: "remove" }`)
Then the class transitions to `ENDED`, `ClassMembership.leftAt` is closed in batch, enrollments are moved to `OPEN` (`review`) or deleted (`remove`), and `{ released }` is returned with 200
Evidence:

- test: src/app/api/classes/[id]/route.test.ts › kết thúc lớp với mode mặc định review khi chỉ gửi status
- test: src/app/api/classes/[id]/route.test.ts › kết thúc lớp mode=remove

### S-001-9 Co-teacher deletes an empty MANAGED class

Role: co-teacher
Given a `MANAGED` class with zero `ClassMembership` rows and an `ACCEPTED` co-teacher
When the co-teacher sends `DELETE /api/classes/{id}`
Then the class is deleted and 200 is returned
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/classes/[id]/route.test.ts › TRỢ GIẢNG ACCEPTED xoá được

### S-001-10 Owner cannot delete a class with membership history

Role: teacher-owner
Given a `MANAGED` class that has at least one `ClassMembership` row
When the owner sends `DELETE /api/classes/{id}`
Then the server responds with 409 `CLASS_HAS_HISTORY`
Evidence:

- test: src/app/api/classes/[id]/route.test.ts › lớp có lịch sử ⇒ 409 CLASS_HAS_HISTORY

### S-001-11 Owner cannot modify or delete the OPEN class

Role: teacher-owner
Given the course's `OPEN` class
When the owner sends `PATCH /api/classes/{id}` or `DELETE /api/classes/{id}`
Then the server responds with 403 `CLASS_OPEN_IMMUTABLE`
Evidence:

- test: src/app/api/classes/[id]/route.test.ts › lớp OPEN ⇒ 403 CLASS_OPEN_IMMUTABLE
- test: src/app/api/classes/[id]/route.test.ts › DELETE /api/classes/[id] — 4 vai (D-213) › lớp OPEN ⇒ 403

### S-001-12 Missing classId returns 404 before permission check

Role: student, teacher-owner, co-teacher, admin, anonymous
Given a `classId` that does not exist
When any caller sends `PATCH /api/classes/{id}`
Then `resolveClassCourse` throws 404 `CLASS_NOT_FOUND` before `requirePermission` is called
Evidence:

- test: src/app/api/classes/[id]/route.test.ts › classId không tồn tại ⇒ 404 (S4)

### S-001-13 Admin grants or revokes bonus seats for a user

Role: admin
Given an authenticated admin and an existing target user
When the admin sends `PATCH /api/admin/users/{id}/seats` with `{ seats, days, reason }`
Then `User.bonusSeats` is set absolutely (with `seats: 0` clearing `bonusSeatsExpiresAt`) and an `AdminAuditLog` entry is recorded
Evidence:

- test: src/app/api/admin/users/[id]/seats/route.test.ts › admin cấp 40 ghế trong 60 ngày ⇒ gán tuyệt đối + hạn = now+60d
- test: src/app/api/admin/users/[id]/seats/route.test.ts › seats: 0 THU HỒI (gán tuyệt đối, không cộng dồn)

## Endpoints

| Method & Path                     | Purpose                                              |
| --------------------------------- | ---------------------------------------------------- |
| GET /api/courses/{id}/classes     | List all classes of a course for teaching staff      |
| POST /api/courses/{id}/classes    | Create a new `MANAGED` class in the course           |
| PATCH /api/classes/{id}           | Update `MANAGED` class info or end an `ACTIVE` class |
| DELETE /api/classes/{id}          | Delete a `MANAGED` class with no membership history  |
| PATCH /api/admin/users/{id}/seats | Grant or revoke temporary bonus seats for a user     |

## UI surfaces

- **teacher-owner, co-teacher, admin:** Switch classes and create/edit/end/delete `MANAGED` classes via `ClassBar` in the classroom header. On `/teach/usage`, `TeachUsagePage` calls `getUsageSummary(user.id)` so each viewer sees only their own account's seats (a co-teacher or admin does not see the course owner's seats).
  Evidence:
  - code: src/app/teach/classroom/[courseId]/components/ClassBar.tsx#ClassBar
  - code: src/app/teach/usage/page.tsx#TeachUsagePage
- **admin:** Grant or revoke temporary `bonusSeats` via `GrantSeatsDialog` mounted in `UserActionsPanel` on `/admin/users/[id]`.
  Evidence:
  - code: src/app/admin/users/GrantSeatsDialog.tsx#GrantSeatsDialog
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- **student:** View the enrolled class title or self-study caption in `SideCourses` on `/my-learning`, and view the class chip and `ENDED` chip in `CourseList` on `/my-learning/completed`.
  Evidence:
  - code: src/app/my-learning/components/today/SideCourses.tsx#SideCourses
  - code: src/app/my-learning/components/CourseList.tsx#CourseList
  - code: src/app/my-learning/completed/page.tsx#MyLearningCompletedPage

## Data

- `Class`
- `ClassKind`
- `ClassStatus`
- `ClassMembership`
- `Enrollment`
- `Course`
- `User`

## Open questions

None.
