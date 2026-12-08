# Ngày "sửa lần cuối" + nhật ký chỉnh sửa khoá học — thiết kế

- Ngày: 2026-12-08 · Trạng thái: **owner đã duyệt 2026-12-08** · Decision Log dự kiến: D-476
- Owner chốt yêu cầu trong phiên 2026-12-08 (memory `course-content-audit-decisions.md`).
- Skill đã nạp khi viết: `database`, `rbac`, `legal-compliance`. Implementer phải nạp thêm
  `component-reuse`, `auth` (đụng `AuthUser`), `learning-platform`.

## 1. Vấn đề

**1a. Ngày trên thẻ khoá sai.** `/teach/courses` hiện `Course.updatedAt`
(`src/app/teach/courses/page.tsx:67,150` → `src/app/teach/components/TeachCourseCard.tsx:147`).
Cột này là `@updatedAt`: nó chỉ đổi khi dòng `courses` bị ghi. Chỉ `saveMeta` →
`PATCH /api/courses/[id]` (`src/app/api/courses/[id]/route.ts:157`) ghi dòng đó. Lưu thân bài
(R2 + `lesson.bodyIndexedAt`, `src/app/api/lessons/[id]/content/route.ts`), quiz, bài tập, chương,
nhóm, bài học đều chỉ ghi bảng của chúng. Danh sách cũng `orderBy updatedAt`, nên khoá vừa sửa bài
không lên đầu.

Đo 2026-12-08, DB `.env.local`, chỉ đọc:

| Khoá                       | `Course.updatedAt` | max `lessons.updatedAt` | max `quizzes.updatedAt` |
| -------------------------- | ------------------ | ----------------------- | ----------------------- |
| Ôn tập thi APTIS - Reading | 2026-08-10         | 2026-12-07              | 2026-12-07              |
| APTIS LISTENING            | 2026-08-20         | 2026-12-07              | 2026-12-07              |

**1b. Không biết ai sửa.** `Course`, `Module`, `Section`, `Lesson`, `Quiz`, `Assignment` không có
cột người sửa. `AdminAuditLog` chỉ ghi thao tác admin. ⇒ Lịch sử trước khi ship **không khôi phục
được**; nhật ký bắt đầu từ ngày deploy.

## 2. Quyết định của owner (2026-12-08)

| #   | Câu hỏi                 | Chốt                                                                                  |
| --- | ----------------------- | ------------------------------------------------------------------------------------- |
| O1  | Nghĩa ngày trên thẻ     | Lần sửa **nội dung** cuối, cột riêng; `Course.updatedAt` giữ nghĩa kỹ thuật           |
| O2  | Mức audit               | Người sửa cuối (khoá + bài học) **và** nhật ký append-only; **không** lưu nội dung cũ |
| O3  | Ai xem nhật ký đầy đủ   | Chỉ **chủ khoá + admin**                                                              |
| O4  | Dòng "bởi X" trên thẻ   | Trợ giảng **cũng** thấy (ngày + tên)                                                  |
| O5  | Phạm vi ghi             | Nội dung bài học · Bài kiểm tra/Bài tập · Cấu trúc khoá · Thông tin & cài đặt khoá    |
| O6  | Lưu bao lâu             | **12 tháng**, cron dọn                                                                |
| O7  | Nội dung dài có rủi ro? | Không: nhật ký chỉ ghi metadata. Chặn 3 rủi ro còn lại ở §4.3                         |

## 3. Mô hình dữ liệu

### 3.1 Cột mới (additive, nullable)

```prisma
model Course {
  // Lần sửa NỘI DUNG cuối (D-476): mọi sự kiện ở bảng §5 đều đẩy cột này.
  // KHÁC updatedAt (đổi khi dòng courses bị ghi vì bất kỳ lý do gì).
  contentUpdatedAt   DateTime?
  contentUpdatedById String?
  // SetNull: xoá tài khoản người sửa thì khoá vẫn còn, chỉ mất tên.
  contentUpdatedBy   User?     @relation("CourseContentUpdatedBy", fields: [contentUpdatedById], references: [id], onDelete: SetNull)
  @@index([contentUpdatedById])
  @@index([contentUpdatedAt]) // /teach/courses sắp theo cột này
}

model Lesson {
  lastEditedAt   DateTime?
  lastEditedById String?
  lastEditedBy   User?     @relation("LessonLastEditedBy", fields: [lastEditedById], references: [id], onDelete: SetNull)
  @@index([lastEditedById])
}
```

Dùng cột riêng, **không** dựa vào `Lesson.updatedAt`: cột đó cũng đổi khi sắp xếp (`sortOrder`) và
khi script/backfill ghi dòng.

### 3.2 Bảng nhật ký

```prisma
enum CourseEditTarget { COURSE MODULE SECTION LESSON LESSON_BODY QUIZ ASSIGNMENT ATTACHMENT
  @@schema("littlehouse") }
enum CourseEditAction { CREATE UPDATE DELETE REORDER IMPORT RESTORE
  @@schema("littlehouse") }

/// Nhật ký chỉnh sửa nội dung khoá (D-476). Append-only + gộp 10 phút (§4.2).
/// KHÔNG lưu giá trị/nội dung — chỉ ai · gì · mục nào · lúc nào · tên trường.
model CourseEditLog {
  id             String           @id @default(cuid())
  // Cascade: dòng nhật ký không có nghĩa khi khoá đã xoá.
  courseId       String
  course         Course           @relation(fields: [courseId], references: [id], onDelete: Cascade)
  // SetNull: xoá tài khoản ⇒ dòng còn, mất danh tính (Luật 91 Đ.14).
  actorId        String?
  actor          User?            @relation("CourseEditActor", fields: [actorId], references: [id], onDelete: SetNull)
  // Admin mạo danh (session.impersonatedBy). null = tự thao tác.
  impersonatorId String?
  impersonator   User?            @relation("CourseEditImpersonator", fields: [impersonatorId], references: [id], onDelete: SetNull)
  targetType     CourseEditTarget
  // Không FK: mục có thể đã bị xoá, dòng nhật ký vẫn phải đọc được.
  targetId       String?
  // Tên mục lúc ghi (resolveLocale về chuỗi vi), cắt 200 ký tự.
  targetLabel    String
  action         CourseEditAction
  // TÊN trường đã đổi (vd "title", "availableFrom"), không giá trị. Tối đa 30, mỗi tên ≤ 64.
  fields         String[]         @default([])
  // Số lần lưu đã gộp vào dòng này.
  count          Int              @default(1)
  firstAt        DateTime         @default(now())
  lastAt         DateTime         @default(now())
  createdAt      DateTime         @default(now())
  updatedAt      DateTime         @updatedAt

  @@index([courseId, lastAt]) // danh sách trong drawer + tra gộp
  @@index([actorId])
  @@index([impersonatorId])
  @@index([lastAt]) // cron dọn 12 tháng
  @@map("course_edit_logs")
  @@schema("littlehouse")
}
```

`User` thêm 4 back-relation tương ứng.

### 3.3 Migration + backfill (một file SQL)

`prisma/migrations/<ts>_course_content_edit_log/migration.sql`: CreateEnum ×2, AlterTable ×2,
CreateTable, CreateIndex, AddForeignKey. Backfill cùng file để thẻ hiện đúng ngay sau deploy:

- `courses.contentUpdatedAt = GREATEST(c."updatedAt", max modules, max sections (qua modules), max lessons, max quizzes, max assignments, max lesson_attachments theo courseId)`.
  `GREATEST` bỏ qua NULL trong Postgres. `contentUpdatedById` để NULL (không biết ai).
- `lessons.lastEditedAt = GREATEST(l."updatedAt", quiz.updatedAt, assignment.updatedAt)`; người sửa NULL.

Áp bằng `npm run db:migrate:deploy` — **chỉ controller, sau khi owner đồng ý** (skill `database`).

### 3.4 Backup

`course-backup-export.ts` / `-restore.ts` **không** mang `contentUpdatedAt`, `lastEdited*` hay
nhật ký. Đây là metadata của bản đang chạy, không phải nội dung. Restore tự ghi một sự kiện
`RESTORE` (§5), sự kiện này đẩy các cột lên. Thêm một test chốt rằng export không chứa các khoá này.

## 4. Ghi nhận — một helper duy nhất

### 4.1 API

`src/lib/course-edit-log.ts` (`import "server-only"`):

```ts
recordCourseEdit(input: {
  courseId: string;
  actor: { id: string; impersonatedBy?: string | null };
  targetType: CourseEditTarget;
  targetId: string | null;
  targetLabel: string | LocalizedString;
  action: CourseEditAction;
  fields?: string[];
  lessonId?: string; // có ⇒ đẩy Lesson.lastEdited*
}): Promise<void>
```

- Gọi **sau** khi lệnh ghi chính thành công (sau commit). Không gọi trong `$transaction` của route.
- **Best-effort:** helper tự bắt mọi lỗi → `reportError(..., "recordCourseEdit")` và **không ném**.
  Lưu bài của giáo viên không bao giờ thất bại vì nhật ký. Hệ quả chấp nhận: nhật ký có thể hở
  một dòng khi DB lỗi giữa chừng.
- Bên trong là một `prisma.$transaction`:
  1. `course.update({ contentUpdatedAt: now, contentUpdatedById: actor.id })`
  2. nếu `lessonId`: `lesson.update({ lastEditedAt: now, lastEditedById: actor.id })`
  3. gộp hoặc tạo dòng nhật ký (§4.2).
- Mỗi lệnh course.update cũng đẩy `Course.updatedAt` (`@updatedAt`). Hệ quả: `/courses` (sắp
  `updatedAt`), `sitemap.ts` `lastModified`, `/admin/courses` giờ phản ánh cả sửa nội dung. Như vậy
  đúng hơn, nên được chấp nhận. Ghi điều này vào Decision Log.
- `AuthUser` thêm `impersonatedBy?: string | null`. `getAuthContext` và `getCurrentUser`
  (`src/lib/auth.ts:132,307`) đã đọc `impBy`, chỉ cần gán vào object. Nạp skill `auth`.

### 4.2 Gộp (chặn ngập do autosave/drag)

Khoá gộp = (`courseId`, `actorId`, `impersonatorId`, `targetType`, `targetId`, `action`). Hệ thống
tìm dòng mới nhất có cùng khoá và có `lastAt >= now − 10 phút`:

- Có ⇒ `update { lastAt: now, count: { increment: 1 }, fields: union(cũ, mới) cắt 30 }`.
- Không ⇒ `create`.
- Hai lần lưu đồng thời có thể tạo 2 dòng thay vì 1. Chấp nhận: vô hại, không cần advisory lock.

### 4.3 Rủi ro "nội dung dài" (O7) — chặn ở đâu

| Rủi ro                            | Chặn                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------- |
| Số dòng phình do autosave/kéo thả | Gộp 10 phút (§4.2); `REORDER` gom về target COURSE nên N PATCH `sortOrder` = 1 dòng |
| Một dòng phình do giá trị dài     | Không lưu giá trị; `fields` ≤ 30 tên × 64 ký tự; `targetLabel` cắt 200              |
| Bảng lớn dần theo thời gian       | Cron dọn > 12 tháng (§7)                                                            |

## 5. Bảng ánh xạ route → sự kiện

`fields` = các khoá **có giá trị khác** bản ghi cũ (route đã có `existing` thì so luôn, chưa có thì
`select` đúng các khoá trong body). Không trường nào khác ⇒ **không ghi, không đẩy ngày**. Lý do:
`saveMeta` gửi lại mọi trường mỗi lần lưu, nên một lần lưu không đổi gì không được tính là "sửa".
PATCH chỉ có `sortOrder` ⇒ `REORDER`, target = `COURSE`/courseId.

| Route                                                | targetType  | action     | lessonId | Ghi chú                                                                                                        |
| ---------------------------------------------------- | ----------- | ---------- | -------- | -------------------------------------------------------------------------------------------------------------- |
| `POST /api/courses`                                  | COURSE      | CREATE     | —        | đặt contentUpdated\* = người tạo                                                                               |
| `PATCH /api/courses/[id]`                            | COURSE      | UPDATE     | —        | fields so với `existing`                                                                                       |
| `POST/DELETE /api/courses/[id]/share`                | COURSE      | UPDATE     | —        | fields `["shareToken"]`                                                                                        |
| `PUT /api/courses/[id]/certificate`                  | COURSE      | UPDATE     | —        | fields `["certificate"]`                                                                                       |
| `PUT /api/courses/[id]/proctor`                      | COURSE      | UPDATE     | —        | fields `["proctor"]`                                                                                           |
| `POST /api/courses/[id]/backup/restore`              | COURSE      | RESTORE    | —        |                                                                                                                |
| `POST /api/courses/[id]/modules`                     | MODULE      | CREATE     | —        |                                                                                                                |
| `PATCH/DELETE /api/modules/[id]`                     | MODULE      | UPDATE/DEL | —        | gồm mật khẩu/lịch mở ⇒ field tên, không giá trị                                                                |
| `POST /api/modules/[id]/sections`                    | SECTION     | CREATE     | —        |                                                                                                                |
| `PATCH/DELETE /api/sections/[id]`                    | SECTION     | UPDATE/DEL | —        |                                                                                                                |
| `POST /api/modules/[id]/lessons`                     | LESSON      | CREATE     | ✅       |                                                                                                                |
| `PATCH /api/lessons/[id]`                            | LESSON      | UPDATE     | ✅       |                                                                                                                |
| `DELETE /api/lessons/[id]`                           | LESSON      | DELETE     | —        | bài đã mất, không đẩy lastEdited                                                                               |
| `PUT /api/lessons/[id]/content`                      | LESSON_BODY | UPDATE     | ✅       | không diff thân bài (đọc R2 tốn)                                                                               |
| `PUT/DELETE /api/lessons/[id]/quiz`                  | QUIZ        | UPDATE/DEL | ✅       |                                                                                                                |
| ~~`POST /api/lessons/[id]/quiz/import-{docx,json}`~~ | —           | —          | —        | **Không ghi** (owner 2026-12-08, review vòng 1): route chỉ dựng bản nháp, không lưu; PUT quiz ghi khi lưu thật |
| `PUT/DELETE /api/lessons/[id]/assignment`            | ASSIGNMENT  | UPDATE/DEL | ✅       | gồm gợi ý (hints) nếu ghi qua route này                                                                        |
| `POST /api/courses/[id]/attachments`                 | ATTACHMENT  | CREATE     | nếu có   | `upload-url` KHÔNG ghi (chưa có tệp)                                                                           |
| `PATCH/DELETE /api/attachments/[id]`                 | ATTACHMENT  | UPDATE/DEL | nếu có   |                                                                                                                |
| `POST /api/attachments/bulk` (chuyển / xoá nhiều)    | ATTACHMENT  | UPDATE/DEL | nếu có   | **một dòng mỗi tệp** (owner 2026-12-08); chuyển ⇒ `fields: ["lessonId"]`                                       |

Implementer phải mở từng route trước khi sửa: đúng method nào tồn tại, và xác nhận nhãn mục.
Route ghi nội dung **có trong cây khoá nhưng không có ở bảng trên** ⇒ dừng lại hỏi controller.

**Ngoài phạm vi (cố ý):** lớp học & lịch lớp, thành viên/mời, mã học sinh, thông báo, buổi học trực
tiếp, trợ giảng, chuyển chủ, chấm bài/bài nộp, ngân hàng câu hỏi (thuộc giáo viên, không thuộc
khoá), cài đặt hiển thị của học sinh (`courses/[id]/settings`). Đây là vận hành lớp, không phải nội
dung khoá.

## 6. Giao diện

Nạp `component-reuse`. Mọi chữ qua i18n vi + en. Ngày dùng `formatDate(value, locale, …)`
(`src/utils/format.ts`, giờ VN). **Không dùng** `format(new Date(...))` của date-fns: container
production chạy UTC nên SSR và client lệch ngày.

### 6.1 Thẻ khoá `/teach/courses` (chủ khoá, trợ giảng, admin)

- Query: `select contentUpdatedAt, contentUpdatedBy: { select: { id, name } }`; bỏ `updatedAt`.
  `orderBy: [{ contentUpdatedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }]`.
- Hiển thị: `Sửa lần cuối {date} · bởi {name}`. Người sửa là người đang xem ⇒ `bởi bạn`. Không có
  người sửa (dữ liệu backfill / tài khoản đã xoá) ⇒ chỉ `Sửa lần cuối {date}`.
  `contentUpdatedAt` null (không thể có sau backfill) ⇒ dùng `updatedAt`.
- Không lộ email, chỉ `name`.

### 6.2 Trình soạn bài học `/teach/lessons/[id]`

Một dòng phụ ở header: `Sửa lần cuối {date giờ} · bởi {name|bạn}`. Chủ khoá, trợ giảng và admin đều
thấy (O4: cấp "người sửa cuối" thì trợ giảng thấy). Sau khi lưu xong, dòng này cập nhật ngay về
"bởi bạn" và không cần tải lại trang.

### 6.3 Drawer "Lịch sử chỉnh sửa" (chỉ chủ khoá + admin — O3)

- Nút có **icon + chữ** (memory `action-text-needs-icon`) ở hàng hành động của `CourseEditor`.
  Nút chỉ render khi `isOwner || role === "admin"`. Trợ giảng không thấy nút.
- Mở `ModernFormDrawer` có `ModernTable` + `ModernPagination`. Dữ liệu phân trang trên server, 20
  dòng mỗi trang.
- Cột: **Thời gian** (`lastAt`; `count > 1` ⇒ "{n} lần · {firstAt}–{lastAt}") · **Người sửa**
  (tên; null ⇒ "Tài khoản đã xoá"; có `impersonatorId` ⇒ thêm "(quản trị viên thao tác thay)", và
  chỉ admin thấy tên quản trị viên) · **Thao tác** (i18n theo `action` + `targetType`) · **Mục**
  (`targetLabel`) · **Trường đã đổi** (i18n `teach.editLog.fields.<name>`; thiếu key ⇒ dùng tên
  thô).
- Rỗng ⇒ empty state: "Chưa có lịch sử. Nhật ký bắt đầu từ khi tính năng này được bật." (không cứng hoá ngày deploy).

### 6.4 API đọc

`GET /api/courses/[id]/edit-log?page=N`:

| Vai                             | Kết quả                                |
| ------------------------------- | -------------------------------------- |
| Chưa đăng nhập                  | 401                                    |
| Học sinh / giáo viên ngoài khoá | 404                                    |
| Trợ giảng ACCEPTED              | 403                                    |
| Chủ khoá / admin                | 200 `{ items, total, page, pageSize }` |

Guard: `requirePermission(req, "update", "course", { courseId, requireOwner: true })` hoặc tương
đương đã có. **Không** dùng `"read"` (skill `rbac` luật 3). Trước khi trả 403/200, route phân biệt
404 (người ngoài khoá) với 403 (trợ giảng). `select` chỉ các cột của §6.3; `actor`/`impersonator`
chỉ `{ id, name }`; `impersonator` = null với người không phải admin. `page` đọc bằng
`getAll("page").at(-1)` và kẹp vào khoảng ≥ 1.

## 7. Dọn 12 tháng (O6)

- `GET /api/cron/course-edit-log-purge`: dùng `isCronAuthorized` + `withCronRun`, theo khuôn
  `notifications-cleanup`. Route xoá `lastAt < now − 365 ngày`, theo lô 5000, và trả `{ deleted }`.
- `deploy/crontab.oracle`: thêm `15 5 * * * … run-cron.sh course-edit-log-purge`, kèm comment D-476.
- **Việc của owner sau deploy:** chạy lại `crontab deploy/crontab.oracle` trên server.

## 8. Cảnh báo pháp lý

> ⚖️ **Cảnh báo pháp lý — Nhật ký chỉnh sửa khoá học**
>
> - Ghi lại ai đã sửa gì, lúc nào, là **theo dõi hành vi của một người** → Luật 91/2025 Đ.9, Đ.11
>   [TT]. Thiết kế tối thiểu hoá: không lưu nội dung, giá trị, email, IP. Chỉ chủ khoá + admin
>   xem. Giữ 12 tháng. Phải thêm dòng ở register §2.2 và cập nhật §5 "Thời hạn lưu".
> - Xoá tài khoản → `actorId` về NULL (SetNull). Dòng còn lại không định danh được ai → Luật 91
>   Đ.14 [TT]. Thay đổi này không mở rộng R-07, vì chỉ dùng Postgres và không có tệp.
> - Không chạm P0 nào (R-01…R-06, R-08): không có bên xử lý mới, không có dữ liệu trẻ em (người sửa
>   là giáo viên), không công khai ra ngoài khoá.
> - **Owner đã quyết (2026-12-08): CHƯA sửa text chính sách bảo mật.** Câu hỏi "có cần nêu nhật
>   ký thao tác soạn nội dung, giữ 12 tháng, chủ khoá xem được?" ghi vào register §7 cho luật sư.
>   Không đổi `LEGAL_EFFECTIVE_DATE`, không bắt chấp nhận lại (R-09 không bị chạm).

## 9. Kiểm thử (D-213, ~70% code mới)

- `src/lib/course-edit-log.test.ts`:
  - tạo dòng;
  - gộp trong 10 phút / tách sau 10 phút;
  - khoá gộp khác `impersonatorId` thì không gộp;
  - `fields` union và cắt 30;
  - `targetLabel` cắt 200, `LocalizedString` → vi;
  - đẩy `contentUpdated*` và `lastEdited*` chỉ khi có `lessonId`;
  - **lỗi DB không ném** (gọi `reportError`).
- Route ghi: với mỗi dòng của §5, một test chứng minh lần lưu thật **có đổi** thì sinh đúng
  (`targetType`, `action`, `fields`). Lần lưu không đổi gì ⇒ không sinh dòng. Ca này test riêng cho
  `PATCH /api/courses/[id]` với body y hệt `existing`. `sortOrder` đơn lẻ ⇒ `REORDER`.
  Assert trên trạng thái DB giả lập/kết quả helper, không assert chỉ trên mock call.
- `GET /api/courses/[id]/edit-log`: 6 vai theo bảng §6.4. Thêm ca admin thấy tên quản trị viên
  mạo danh, chủ khoá không thấy. Thêm ca phân trang và `page` rác.
- `TeachCourseCard`: hiện "bởi bạn" / "bởi {tên}" / chỉ ngày. Ngày qua `formatDate`.
- Cron: 401 khi thiếu secret; xoá đúng ranh 365 ngày.
- Backup: export không chứa `contentUpdatedAt`/`lastEdited*`.
- Test đột biến bắt buộc với helper gộp: đổi `10` phút thành `0` ⇒ test phải đỏ.

## 10. Không làm (lần này)

- Lưu bản cũ / diff / khôi phục nội dung (O2 loại).
- Phát hiện xung đột lúc hai người cùng soạn (khoá bài, cảnh báo "X đang sửa"). Nhật ký này là
  **nền** cho việc đó sau này.
- Khôi phục lịch sử trước ngày deploy (không có dữ liệu).
- Đổi `/admin/courses` sang `contentUpdatedAt` (vẫn dùng `updatedAt`, giờ đã phản ánh sửa nội dung
  qua §4.1).

## 11. Việc của controller khi đóng

Decision Log D-476 (gồm hệ quả `Course.updatedAt` ở §4.1); register pháp lý §2.2/§5/§7/§9 + chạy
`node .claude/skills/legal-compliance/build-html.mjs`; `docs/learning-platform-redesign.md` thêm
một dòng về nhật ký chỉnh sửa; memory.
