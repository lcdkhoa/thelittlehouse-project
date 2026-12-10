# F-003 Class Student Codes

Domain: Classes & rosters
Status: as-is (verified 2026-12-10)

## Summary

Course owners and admins can assign, edit, swap, or clear per-class student codes (`ClassStudentCode`, Moodle `idnumber`) on `MANAGED` classes via `GET` and `PUT /api/classes/{id}/student-codes`. Codes are normalized (`NFC` + trim + uppercase into `codeNorm`) and must be unique within a class, including codes held by former members (`reservedCodes`). Batch writes execute all-or-nothing inside a `Serializable` transaction with optimistic concurrency checks (`expected`), returning 409 `details.conflicts` on any mismatch or collision.

## Roles

| Role          | Access                                 |
| ------------- | -------------------------------------- |
| student       | see S-003-3                            |
| teacher-owner | see S-003-1, S-003-4, S-003-5, S-003-6 |
| co-teacher    | see S-003-2                            |
| admin         | see S-003-1, S-003-4                   |
| anonymous     | see S-003-3                            |

## Rules

- **BR-003-1:** Only the course owner and admin can access `GET` or `PUT /api/classes/{id}/student-codes` (`requireOwner: true`); `ACCEPTED` co-teachers and students receive 403 (co-teachers can only view codes on the students/gradebook UI).
  Evidence:
  - decision: D-461
  - test: src/app/api/classes/[id]/student-codes/route.test.ts › trợ giảng ACCEPTED ⇒ 403, không đọc mã
  - test: src/app/api/classes/[id]/student-codes/route.test.ts › trợ giảng ACCEPTED ⇒ 403, không ghi
- **BR-003-2:** Student codes apply only to `MANAGED` classes; `OPEN` classes return 400 `errors.studentCodes.openClass`.
  Evidence:
  - test: src/app/api/classes/[id]/student-codes/route.test.ts › lớp OPEN ⇒ 400 errors.studentCodes.openClass
  - test: src/lib/student-code-service.test.ts › lớp OPEN ⇒ DomainError 400, không ghi dòng nào
- **BR-003-3:** Codes are stored in `NFC` form and normalized into `codeNorm` (`NFC` + trim + uppercase) for uniqueness per `(classId, codeNorm)`. Codes of students who left the class remain in `reservedCodes` and cannot be reassigned.
  Evidence:
  - decision: D-461
  - test: src/lib/student-code-service.test.ts › trả mã của từng em trong lớp, mã của người đã rời lớp vào reservedCodes
  - test: src/lib/student-code-service.test.ts › lưu mã ở dạng NFC
- **BR-003-4:** `saveCodes` runs all-or-nothing in a `Serializable` transaction, deletes target rows before `createMany` so A↔B swaps succeed, retries once on `P2034`, and turns `P2002` or exhausted `P2034` into `StudentCodeConflictError` (409) with `details.conflicts`.
  Evidence:
  - test: src/lib/student-code-service.test.ts › hoán đổi A↔B trong một lô: xoá trước rồi tạo, không vấp unique (classId, codeNorm)
  - test: src/lib/student-code-service.test.ts › P2034 lần đầu, lần hai thành công ⇒ trả { saved }, chỉ thử lại một lần
  - test: src/lib/student-code-service.test.ts › P2002 ⇒ đọc lại thấy mã đã thuộc em khác ⇒ báo taken, không thử lại
- **BR-003-5:** Each assignment carries `expected` (the code the client observed); if the server's current code differs, `checkBatch` reports a `stale` conflict carrying the server's `current` value. Passing `code: null` deletes that student's code row.
  Evidence:
  - test: src/lib/student-code.test.ts › checkBatch: xung đột stale mang mã em đang giữ trên server
  - test: src/lib/student-code-service.test.ts › code null ⇒ xoá mã của em đó, không tạo dòng nào

## Scenarios

### S-003-1 Owner or admin reads class student code context

Role: teacher-owner, admin
Given a `MANAGED` class
When the course owner or an admin calls `GET /api/classes/{id}/student-codes`
Then 200 is returned with `{ members, reservedCodes }`
Evidence:

- test: src/app/api/classes/[id]/student-codes/route.test.ts › chủ khoá ⇒ 200 kèm ngữ cảnh mã
- test: src/app/api/classes/[id]/student-codes/route.test.ts › GET /api/classes/[id]/student-codes — RBAC thật (không mock requirePermission) › ADMIN ⇒ 200

### S-003-2 Co-teacher is denied student-code API endpoints

Role: co-teacher
Given an `ACCEPTED` co-teacher on the course
When the co-teacher calls `GET` or `PUT /api/classes/{id}/student-codes`
Then the server responds with 403 without reading or writing codes
Evidence:

- test: src/app/api/classes/[id]/student-codes/route.test.ts › trợ giảng ACCEPTED ⇒ 403, không đọc mã
- test: src/app/api/classes/[id]/student-codes/route.test.ts › trợ giảng ACCEPTED ⇒ 403, không ghi

### S-003-3 Student and anonymous callers are denied student-code endpoints

Role: student, anonymous
Given a student (or unauthenticated caller)
When the caller requests `GET` or `PUT /api/classes/{id}/student-codes`
Then students receive 403 and unauthenticated callers receive 401
Evidence:

- test: src/app/api/classes/[id]/student-codes/route.test.ts › HỌC SINH ⇒ 403, không đọc mã
- test: src/app/api/classes/[id]/student-codes/route.test.ts › GET /api/classes/[id]/student-codes — RBAC thật (không mock requirePermission) › chưa đăng nhập ⇒ 401

### S-003-4 Owner or admin saves a batch of student codes

Role: teacher-owner, admin
Given a `MANAGED` class and valid non-conflicting `assignments`
When the course owner or admin sends `PUT /api/classes/{id}/student-codes`
Then all assignments are saved atomically and `{ saved }` is returned with 200
Evidence:

- test: src/app/api/classes/[id]/student-codes/route.test.ts › chủ khoá ⇒ 200, ghi lô với actorId = owner
- test: src/app/api/classes/[id]/student-codes/route.test.ts › PUT /api/classes/[id]/student-codes — RBAC thật (không mock requirePermission) › ADMIN ⇒ 200

### S-003-5 Conflict in batch rejects the entire write with 409

Role: teacher-owner
Given a batch where any row is stale, not a member, or collides with another student or reserved code
When the owner sends `PUT /api/classes/{id}/student-codes`
Then 409 `errors.studentCodes.conflict` is returned with `details.conflicts` and no rows are modified
Evidence:

- test: src/app/api/classes/[id]/student-codes/route.test.ts › lô xung đột ⇒ 409 kèm details.conflicts
- test: src/lib/student-code-service.test.ts › một dòng trùng mã của em khác ⇒ cả lô bị từ chối, không ghi

### S-003-6 Invalid payload or OPEN class returns 400

Role: teacher-owner
Given an empty batch, a code exceeding 40 characters, missing `expected`, malformed JSON, or an `OPEN` class
When the owner sends `PUT /api/classes/{id}/student-codes`
Then 400 is returned and nothing is written
Evidence:

- test: src/app/api/classes/[id]/student-codes/route.test.ts › lớp OPEN ⇒ 400, không ghi
- test: src/app/api/classes/[id]/student-codes/route.test.ts › lô rỗng ⇒ 400, không ghi
- test: src/app/api/classes/[id]/student-codes/route.test.ts › mã 41 ký tự ⇒ 400, không ghi
- test: src/app/api/classes/[id]/student-codes/route.test.ts › thiếu expected ⇒ 400, không ghi
- test: src/app/api/classes/[id]/student-codes/route.test.ts › JSON hỏng ⇒ 400, không ghi

## Endpoints

| Method & Path                       | Purpose                                                        |
| ----------------------------------- | -------------------------------------------------------------- |
| GET /api/classes/{id}/student-codes | Get class members with their current codes and `reservedCodes` |
| PUT /api/classes/{id}/student-codes | Atomically save or clear a batch of student codes              |

## UI surfaces

- **teacher-owner, admin:** Manage codes via `StudentCodesDialog` (`XX-##` auto-generation and `email, code` paste import) and inline `StudentCodeCell` on `/teach/classroom/[courseId]/students`, and see missing-code warnings before `.xlsx` export on `/teach/classroom/[courseId]/gradebook`.
  Evidence:
  - code: src/app/teach/classroom/[courseId]/students/StudentCodesDialog.tsx#StudentCodesDialog
  - code: src/app/teach/classroom/[courseId]/students/StudentCodeCell.tsx#StudentCodeCell
  - code: src/app/teach/classroom/[courseId]/gradebook/page.tsx#ClassroomGradebookPage
- **co-teacher:** View student codes read-only in `RosterTable` and missing-code warnings on `/teach/classroom/[courseId]/gradebook` (no edit controls).
  Evidence:
  - code: src/app/teach/classroom/[courseId]/students/RosterTable.tsx#RosterTable
  - code: src/app/teach/classroom/[courseId]/gradebook/page.tsx#ClassroomGradebookPage
- **student:** None — staff-only identifier.

## Data

- `ClassStudentCode`
- `Class`
- `ClassMembership`
- `User`

## Open questions

None.
