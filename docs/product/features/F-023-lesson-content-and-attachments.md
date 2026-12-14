# F-023 Lesson Content & Attachments

Domain: Catalog & content
Status: as-is (verified 2026-12-14)

## Summary

Reading-lesson bodies are stored as ProseMirror/Tiptap `doc` JSON in Cloudflare R2 (`courses/<courseId>/lessons/<lessonId>.json`) and read/written through `GET` and `PUT /api/lessons/{id}/content`. `GET` enforces `requireAuth`, `getLessonGate` (supporting `?simulate=1` per D-349), and returns `{ content, trashedMedia }` without mutating the document; `PUT` enforces `requirePermission("update", "lesson", { courseId })`, blocks non-allowlisted embed URLs (`EMBED_SOURCE_NOT_ALLOWED`, even for `admin`, while keeping `external_embed` tier ungated on save), writes R2, indexes `BODY` `MediaBodyRef` entries, stamps `Lesson.bodyIndexedAt`, and logs `LESSON_BODY` `UPDATE` to `CourseEditLog`. Course- and lesson-level downloadable files (`LessonAttachment`) use direct client-to-R2 presigned uploads (`POST /api/courses/{id}/attachments/upload-url` → `POST /api/courses/{id}/attachments`), enforcing `lesson_attachment_max_mb` and `storage_max_mb` on the course owner's tier (admin bypasses), while `GET /api/courses/{id}/attachments` (lock-filtered for learners), `PATCH`/`DELETE /api/attachments/{id}`, `POST /api/attachments/bulk` (move/delete up to 200 items), and `GET /api/attachments/{id}/download` (302 presigned redirect with `Cache-Control: no-store, must-revalidate`) manage listing, organization, and access-gated downloads.

## Roles

| Role          | Access                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------- |
| student       | see S-023-1, S-023-2, S-023-6, S-023-7 (reads unlocked bodies & attachments; denied writes)        |
| teacher-owner | see S-023-1, S-023-3, S-023-4, S-023-5, S-023-6, S-023-7, S-023-8, S-023-9, S-023-10               |
| co-teacher    | see S-023-1, S-023-3, S-023-4, S-023-5, S-023-6, S-023-7, S-023-8, S-023-9, S-023-10 (owner quota) |
| admin         | see S-023-1, S-023-3, S-023-4, S-023-5, S-023-6, S-023-7, S-023-8, S-023-9, S-023-10 (no caps)     |
| teacher       | see S-023-1, S-023-2, S-023-6, S-023-7 (non-team `teacher` denied writes; reads follow course)     |
| anonymous     | see S-023-2, S-023-7 (401 via `requireAuth` on reads/downloads and `requirePermission` on writes)  |

## Rules

- **BR-023-1:** `GET /api/lessons/{id}/content` requires `requireAuth(req)`, evaluates `getLessonGate(id, user, { simulate })` (404 when missing or `!gate.canView`; 403 `"This module is locked"` when `gate.lock.locked`), reads the ProseMirror JSON from R2 via `readLessonContent`, and returns `{ content, trashedMedia }` (identifying trashed images via `findTrashedImageUrls` without altering the stored document).
  Evidence:
  - decision: D-349
  - code: src/app/api/lessons/[id]/content/route.ts#GET
  - test: src/app/api/lessons/[id]/content/route.test.ts › GET /api/lessons/[id]/content › returns the R2 block JSON when viewable + unlocked
  - test: src/app/api/lessons/[id]/content/route.test.ts › GET /api/lessons/[id]/content › sidecar trashedMedia › nạp doc có ảnh ĐANG Ở THÙNG RÁC ⇒ PUT lại y nguyên ⇒ R2 vẫn còn URL gốc
- **BR-023-2:** `PUT /api/lessons/{id}/content` authorizes via `getLessonContext` (404) and `requirePermission(req, "update", "lesson", { courseId })`, validates `lessonContentSchema` (`content.type === "doc"`, D-455), rejects any embed URL outside the allowlist with 400 `EMBED_SOURCE_NOT_ALLOWED` (for all roles including `admin`, while intentionally not gating `external_embed` tier server-side), writes R2 via `writeLessonContent`, syncs `BODY` refs via `syncBodyMediaRefs`, stamps `Lesson.bodyIndexedAt` on every save, and records `UPDATE` `LESSON_BODY` in `CourseEditLog`.
  Evidence:
  - decision: D-455
  - code: src/app/api/lessons/[id]/content/route.ts#PUT
  - test: src/app/api/lessons/[id]/content/route.test.ts › PUT /api/lessons/[id]/content › external embed › URL ngoài allowlist ⇒ 400 và KHÔNG ghi vào R2
  - test: src/app/api/lessons/[id]/content/route.test.ts › PUT /api/lessons/[id]/content › external embed › chủ khoá FREE vẫn lưu được node embed hợp lệ (server không gate tier)
  - test: src/app/api/lessons/[id]/content/route.test.ts › PUT /api/lessons/[id]/content › index tham chiếu media › đóng dấu cầu chì KỂ CẢ khi tập khoá không đổi (no-op guard không được nuốt mất dấu)
- **BR-023-3:** `POST /api/courses/{id}/attachments/upload-url` and `POST /api/courses/{id}/attachments` require `requirePermission(req, "create", "lesson", { courseId })`, validate MIME/extension via `isAllowedAttachment` (`pdf`, `doc`/`docx`, `xls`/`xlsx`, `ppt`/`pptx`, `txt`, `csv`, `zip`, `jpg`/`jpeg`, `png`, `webp`; `text/html` and `image/svg+xml` are excluded), verify any `lessonId` belongs to `courseId`, and enforce `lesson_attachment_max_mb` (default `10` MB, 413) and `storage_max_mb` (default `500` MB, `assertStorageWithin`) on the course **owner's** effective tier (D-219, D-329; skipped for `admin`). `POST /api/courses/{id}/attachments` additionally verifies `key` starts with `courses/<courseId>/attachments/` (no `..`), reads the actual object size from R2 via `attachmentObjectSize` (400 if absent; discarding the orphan R2 object on quota/size rejection), stamps `ownerId: course.ownerId` and `uploadedById: user.id`, and omits `r2Key` from all DTOs.
  Evidence:
  - decision: D-219
  - decision: D-329
  - code: src/app/api/courses/[id]/attachments/upload-url/route.ts#POST
  - code: src/app/api/courses/[id]/attachments/route.ts#POST
  - code: src/lib/attachment-mime.ts#ATTACHMENT_MIME
  - test: src/app/api/courses/[id]/attachments/upload-url/route.test.ts › POST /api/courses/[id]/attachments/upload-url › co-teacher ACCEPTED presign được, và dùng hạn mức của OWNER chứ không của mình
  - test: src/app/api/courses/[id]/attachments/route.test.ts › POST — kích cỡ lấy từ R2, không tin client (H3) › 413 khi tệp THẬT vượt hạn mức mỗi tệp dù client khai nhỏ — và xoá object mồ côi
  - test: src/app/api/courses/[id]/attachments/route.test.ts › POST /api/courses/[id]/attachments › ownerId luôn là chủ khoá, không phải co-teacher đang upload
- **BR-023-4:** `GET /api/courses/{id}/attachments` requires `requireAuth(req)`, checks `getCourseViewAccess` (404 if missing, 403 if `!access.canViewContent`), filters by `?lessonId=` (`"course"` → `lessonId: null`), hides attachments belonging to locked lessons for non-staff viewers (`!access.isOwnerOrAdmin`) across the 3-tier lock (D-410), never returns `r2Key`, and includes `storage: { usedMb, limitMb }` computed on the course owner's tier (or `null` when `ownerId` is null) only when `?withStorage=1 && access.isOwnerOrAdmin` (owner, `ACCEPTED` co-teacher with `teacher` role, or `admin`); other callers (including students) receive no `storage` key and do not compute quota (`D-498`, `#64`).
  Evidence:
  - decision: D-331
  - decision: D-410
  - code: src/app/api/courses/[id]/attachments/route.ts#GET
  - test: src/app/api/courses/[id]/attachments/route.test.ts › GET /api/courses/[id]/attachments › KHÔNG bao giờ trả r2Key ra client
  - test: src/app/api/courses/[id]/attachments/route.test.ts › GET /api/courses/[id]/attachments › học sinh KHÔNG thấy tệp của bài trong module đang KHOÁ (M4)
  - test: src/app/api/courses/[id]/attachments/route.test.ts › GET ?withStorage=1 (D-331) › student with canViewContent and ?withStorage=1 gets attachments without storage key and does not compute quota
  - test: src/app/api/courses/[id]/attachments/route.test.ts › GET ?withStorage=1 (D-331) › có cờ thì trả dung lượng tính trên CHỦ KHOÁ cho $label
- **BR-023-5:** `PATCH /api/attachments/{id}` and `DELETE /api/attachments/{id}` look up `courseId` first, then call `requirePermission(req, ..., "lesson", { courseId })`. `PATCH` requires at least one of `name`, `sortOrder`, or `lessonId` (rejecting empty bodies with 400), verifies any string `lessonId` belongs to the same course, and logs `REORDER` on `COURSE` when `sortOrder`-only or `UPDATE` on `ATTACHMENT` otherwise. `DELETE` removes the R2 object best-effort before deleting the DB row so R2 failures never leave un-deletable quota-consuming rows (whereas cascading deletes from deleting a course, module, or lesson drop `LessonAttachment` rows in Postgres without calling `deleteAttachmentObject`, leaving R2 objects intact per D-329).
  Evidence:
  - decision: D-331
  - code: src/app/api/attachments/[id]/route.ts#PATCH
  - code: src/app/api/attachments/[id]/route.ts#DELETE
  - test: src/app/api/attachments/[id]/route.test.ts › PATCH đổi phạm vi (D-331) › TỪ CHỐI chuyển sang bài của khoá khác
  - test: src/app/api/attachments/[id]/route.test.ts › DELETE /api/attachments/[id] › vẫn xoá row khi R2 báo lỗi — không để row treo vĩnh viễn
- **BR-023-6:** `POST /api/attachments/bulk` accepts 1–200 `ids` and `action: "delete" | "move"`, verifies all `ids` exist (404 if any missing) and belong to a single `courseId` (400 if mixed), checks `requirePermission(req, action === "delete" ? "delete" : "update", "lesson", { courseId })`, and either moves all items (validating target `lessonId` belongs to `courseId` and logging `UPDATE` only for rows whose `lessonId` changed) or deletes R2 objects best-effort + deletes all rows + logs `DELETE` per row.
  Evidence:
  - decision: D-331
  - code: src/app/api/attachments/bulk/route.ts#POST
  - test: src/app/api/attachments/bulk/route.test.ts › POST /api/attachments/bulk › TỪ CHỐI khi các tệp không thuộc cùng một khoá
  - test: src/app/api/attachments/bulk/route.test.ts › POST /api/attachments/bulk › move: chỉ ghi nhật ký cho tệp thật sự đổi bài (3 tệp, 1 đã ở bài đích ⇒ gọi 2 lần)
- **BR-023-7:** `GET /api/attachments/{id}/download` looks up the attachment (404 if missing), requires `requireAuth(req)`, checks `canDownloadAttachment(attachment, user)` (403 if denied), and responds with a `302` redirect to a short-lived presigned R2 URL (`presignAttachmentGet`) with `Cache-Control: no-store, must-revalidate`.
  Evidence:
  - decision: D-329
  - code: src/app/api/attachments/[id]/download/route.ts#GET
  - test: src/app/api/attachments/[id]/download/route.test.ts › GET /api/attachments/[id]/download › 302 sang presigned URL khi được phép
  - test: src/app/api/attachments/[id]/download/route.test.ts › GET /api/attachments/[id]/download › KHÔNG cho cache — URL 302 là phiếu ngắn hạn

## Scenarios

### S-023-1 Viewers read unlocked lesson body and attachment list

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user with `canView` / `canViewContent` access and an unlocked lesson (or `isOwnerOrAdmin` — `admin`, `teacher-owner`, or `ACCEPTED` `co-teacher` when active `viewer.role === "teacher"` — without `?simulate=1`)
When they call `GET /api/lessons/{id}/content` or `GET /api/courses/{id}/attachments`
Then `GET /content` returns `{ content, trashedMedia }` from R2 without mutating the doc, and `GET /attachments` returns DTOs without `r2Key` (filtering out locked-lesson attachments for non-staff, and returning `storage` on `?withStorage=1` only when `access.isOwnerOrAdmin`; `D-498`, `#64`)
Evidence:

- code: src/lib/course-access.ts#getCourseViewAccess
- test: src/app/api/lessons/[id]/content/route.test.ts › GET /api/lessons/[id]/content › returns the R2 block JSON when viewable + unlocked
- test: src/app/api/courses/[id]/attachments/route.test.ts › GET /api/courses/[id]/attachments › học sinh có quyền xem nội dung thì lấy được danh sách
- test: src/app/api/courses/[id]/attachments/route.test.ts › GET /api/courses/[id]/attachments › chủ khoá/admin/co-teacher (isOwnerOrAdmin) thấy MỌI tệp, không lọc theo khoá — và không truy vấn lock
- test: src/app/api/courses/[id]/attachments/route.test.ts › GET ?withStorage=1 (D-331) › student with canViewContent and ?withStorage=1 gets attachments without storage key and does not compute quota

### S-023-2 Locked or non-viewable lesson body and attachments are withheld

Role: student, teacher, anonymous
Given an unauthenticated caller, a caller without `canView` / `canViewContent`, or a non-staff caller (or staff with `?simulate=1`) on a locked module/section/lesson
When they call `GET /api/lessons/{id}/content` or `GET /api/courses/{id}/attachments`
Then `GET /content` returns 401 (unauthenticated), 404 (not viewable), or 403 (`"This module is locked"`), and `GET /attachments` returns 401, 403 (`!canViewContent`), or omits locked-lesson attachments
Evidence:

- test: src/app/api/lessons/[id]/content/route.test.ts › GET /api/lessons/[id]/content › returns 403 when the module is locked
- test: src/app/api/lessons/[id]/content/route.test.ts › GET /api/lessons/[id]/content › giữ lại thân bài của module ĐANG KHOÁ với chủ khóa đang mô phỏng
- test: src/app/api/courses/[id]/attachments/route.test.ts › GET /api/courses/[id]/attachments › không phiên ⇒ 401
- test: src/app/api/courses/[id]/attachments/route.test.ts › GET /api/courses/[id]/attachments › học sinh KHÔNG thấy tệp của bài trong module đang KHOÁ (M4)

### S-023-3 Teaching team saves reading-lesson body and indexes media refs

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `PUT /api/lessons/{id}/content` with a valid ProseMirror `doc` whose embed URLs are in the allowlist
Then the doc is written to R2 verbatim, `BODY` `MediaBodyRef` rows are synced, `Lesson.bodyIndexedAt` is stamped, and `CourseEditLog` records `UPDATE` `LESSON_BODY` (while non-allowlisted embeds return 400 without writing R2)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/lessons/[id]/content/route.test.ts › PUT /api/lessons/[id]/content › writes the block JSON to R2 and returns ok
- test: src/app/api/lessons/[id]/content/route.test.ts › PUT /api/lessons/[id]/content › index tham chiếu media › ghi ref BODY theo doc và đóng dấu bodyIndexedAt
- test: src/app/api/lessons/[id]/content/route.test.ts › PUT /api/lessons/[id]/content › index tham chiếu media › records caller id as actor when co-teacher updates lesson content, not ownerId

### S-023-4 Teaching team presigns and registers attachments within owner quota

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `POST /api/courses/{id}/attachments/upload-url` and then `POST /api/courses/{id}/attachments` after uploading to R2
Then MIME, key prefix, R2 object existence, and real R2 size are verified, `lesson_attachment_max_mb` and `storage_max_mb` are enforced on the course owner's tier (`admin` bypasses), and `LessonAttachment` is created with `ownerId = course.ownerId` and `CourseEditLog` `CREATE`
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/attachments/upload-url/route.test.ts › POST /api/courses/[id]/attachments/upload-url › chủ khoá presign được
- test: src/app/api/courses/[id]/attachments/upload-url/route.test.ts › POST /api/courses/[id]/attachments/upload-url › admin bỏ qua hạn mức tệp và quota
- test: src/app/api/courses/[id]/attachments/route.test.ts › POST /api/courses/[id]/attachments › tạo row sau khi xác nhận object có trên R2
- test: src/app/api/courses/[id]/attachments/route.test.ts › POST — kích cỡ lấy từ R2, không tin client (H3) › ghi kích cỡ THẬT của R2 vào DB, bỏ qua con số client khai

### S-023-5 Teaching team updates, deletes, and bulk-manages attachments

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin`
When they call `PATCH /api/attachments/{id}`, `DELETE /api/attachments/{id}`, or `POST /api/attachments/bulk`
Then target `lessonId`s are verified to belong to the same course, R2 objects are deleted best-effort before DB deletion, `CourseEditLog` records `UPDATE`, `REORDER`, or `DELETE`, and the affected attachment or count is returned
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/attachments/[id]/route.test.ts › PATCH /api/attachments/[id] › đổi tên hiển thị được
- test: src/app/api/attachments/[id]/route.test.ts › DELETE /api/attachments/[id] › xoá bits trên R2 rồi mới xoá row
- test: src/app/api/attachments/bulk/route.test.ts › POST /api/attachments/bulk › xoá nhiều tệp: gỡ bits trên R2 rồi xoá row
- test: src/app/api/attachments/bulk/route.test.ts › POST /api/attachments/bulk › đổi phạm vi lên cấp khoá

### S-023-6 Permitted callers download attachments via 302 presigned redirect

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user for whom `canDownloadAttachment` returns true (`isOwnerOrAdmin` admits `ACCEPTED` `co-teacher` only when active `viewer.role === "teacher"`)
When they call `GET /api/attachments/{id}/download`
Then the server responds with `302` to the presigned R2 URL (`Cache-Control: no-store, must-revalidate`), or 403 without presigning when denied
Evidence:

- code: src/lib/course-access.ts#getCourseViewAccess
- test: src/app/api/attachments/[id]/download/route.test.ts › GET /api/attachments/[id]/download › 302 sang presigned URL khi được phép
- test: src/app/api/attachments/[id]/download/route.test.ts › GET /api/attachments/[id]/download › 403 khi không được phép, và KHÔNG presign gì cả

### S-023-7 Unauthorized callers are denied content and attachment writes/downloads

Role: student, teacher, anonymous
Given an unauthenticated caller, a `student`, or a non-team `teacher`
When they call any `PUT`/`POST`/`PATCH`/`DELETE` content or attachment endpoint, or call `GET /api/attachments/{id}/download` while unauthenticated
Then `requirePermission` or `requireAuth` rejects with 401 or 403, except `PATCH`/`DELETE /api/attachments/{id}` and `GET /api/attachments/{id}/download` look up the attachment before auth and therefore return 404 to an anonymous caller when the attachment id does not exist
Evidence:

- test: src/app/api/lessons/[id]/content/route.test.ts › PUT /api/lessons/[id]/content › maps an AuthError from requirePermission to 403
- test: src/app/api/attachments/[id]/download/route.test.ts › GET /api/attachments/[id]/download › không phiên ⇒ 401

### S-023-8 Attachment upload rejects disallowed MIME/extension (400) and size/quota overages (413/403)

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller calling `POST /api/courses/{id}/attachments/upload-url` or `POST /api/courses/{id}/attachments`
When the file's MIME or extension is outside the allowlist (`pdf`, `doc`/`docx`, `xls`/`xlsx`, `ppt`/`pptx`, `txt`, `csv`, `zip`, `jpg`/`jpeg`, `png`, `webp`; `text/html` and `image/svg+xml` excluded) or (for non-`admin`) exceeds `lesson_attachment_max_mb` (default `10` MB) or `storage_max_mb` (default `500` MB)
Then disallowed MIME/extension returns 400 (`errors.field.attachmentTypeNotAllowed`), over-size returns 413 (`errors.field.attachmentTooLarge`), and over-storage returns 403 `FEATURE_LOCKED` (discarding any uploaded R2 object on `POST /attachments`)
Evidence:

- code: src/app/api/courses/[id]/attachments/upload-url/route.ts#POST
- code: src/app/api/courses/[id]/attachments/route.ts#POST
- test: src/app/api/courses/[id]/attachments/upload-url/route.test.ts › POST /api/courses/[id]/attachments/upload-url › từ chối 400 khi MIME không được phép
- test: src/app/api/courses/[id]/attachments/upload-url/route.test.ts › POST /api/courses/[id]/attachments/upload-url › từ chối 400 khi đuôi file không khớp MIME
- test: src/app/api/courses/[id]/attachments/upload-url/route.test.ts › POST /api/courses/[id]/attachments/upload-url › từ chối 413 khi vượt hạn mức mỗi tệp
- test: src/app/api/courses/[id]/attachments/route.test.ts › POST — kích cỡ lấy từ R2, không tin client (H3) › hạn mức mỗi tệp OK nhưng vượt QUOTA TỔNG ⇒ 4xx và xoá object mồ côi

### S-023-9 Bulk attachment operations reject missing ids (404) and mixed courses (400)

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller calling `POST /api/attachments/bulk`
When any requested attachment `id` does not exist, or the `ids` span multiple courses
Then the route returns 404 (`Attachment not found`) or 400 (`errors.validation`) before modifying any row or R2 object
Evidence:

- test: src/app/api/attachments/bulk/route.test.ts › POST /api/attachments/bulk › id không tồn tại thì 404, không âm thầm xoá phần còn lại
- test: src/app/api/attachments/bulk/route.test.ts › POST /api/attachments/bulk › TỪ CHỐI khi các tệp không thuộc cùng một khoá

### S-023-10 Attachment PATCH rejects an empty body with 400

Role: teacher-owner, co-teacher, admin
Given an authorized staff caller on an existing attachment
When they call `PATCH /api/attachments/{id}` with `{}` (none of `name`, `sortOrder`, `lessonId`)
Then the route returns 400 (`errors.validation`, `details.field: "name"`) without updating the row
Evidence:

- test: src/app/api/attachments/[id]/route.test.ts › PATCH đổi phạm vi (D-331) › body rỗng không ghi gì và báo 400 — tránh update rỗng vô nghĩa

## Endpoints

| Method & Path                                 | Purpose                                                       |
| --------------------------------------------- | ------------------------------------------------------------- |
| GET /api/lessons/{id}/content                 | Read ProseMirror `doc` JSON from R2 and `trashedMedia` list   |
| PUT /api/lessons/{id}/content                 | Save ProseMirror `doc` JSON to R2 and index `BODY` media refs |
| GET /api/courses/{id}/attachments             | List course/lesson attachments (lock-filtered for learners)   |
| POST /api/courses/{id}/attachments/upload-url | Presign direct R2 upload URL within owner limits              |
| POST /api/courses/{id}/attachments            | Register uploaded attachment after verifying R2 object & size |
| PATCH /api/attachments/{id}                   | Rename, reorder, or move an attachment within the course      |
| DELETE /api/attachments/{id}                  | Best-effort delete R2 object and delete attachment row        |
| POST /api/attachments/bulk                    | Bulk move or delete up to 200 single-course attachments       |
| GET /api/attachments/{id}/download            | Issue 302 presigned download redirect (`no-store`)            |

## UI surfaces

- **teacher-owner, co-teacher, admin:** Author reading-lesson bodies via `BlockEditor` and manage lesson attachments via `AttachmentManager` inside `LessonEditor` (`LessonEditorPage`, `/teach/lessons/[id]`); manage all course and lesson attachments and view storage quota (`?withStorage=1`) in `CourseFileHub` inside `CourseEditor` (`CourseEditorPage`, `/teach/courses/[id]`).
  Evidence:
  - code: src/components/BlockEditor/BlockEditor.tsx#BlockEditor
  - code: src/app/teach/components/LessonEditor.tsx#LessonEditor
  - code: src/app/teach/components/AttachmentManager.tsx#AttachmentManager
  - code: src/app/teach/components/CourseFileHub.tsx#CourseFileHub
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
- **student, teacher-owner, co-teacher, admin:** View rendered reading bodies (`renderDoc`) in `LessonPane` and download lesson/course attachments (`/api/attachments/{id}/download`) via `AttachmentList` mounted in `LessonSideRail` on the course player.
  Evidence:
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/AttachmentList.tsx#AttachmentList
  - code: src/app/courses/components/LessonSideRail.tsx#LessonSideRail

## Data

- `Lesson`
- `LessonAttachment`

## Open questions

None.
