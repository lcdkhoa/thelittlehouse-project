# Đợt 2b "Lề vở": màn Chấm bài

- **Ngày:** 2026-11-03
- **Trạng thái:** owner chốt route mới, nhắc nộp bài trong 2b, lời phê mẫu lưu bảng theo giáo viên. Spec chờ owner duyệt.
- **Thiết kế:** canvas board `Grading`.
- **Nhánh:** `feat/le-vo-phase2-teacher-desk` (tiếp sau 2a; owner: cả epic xong mới merge).
- **Có migration:** một bảng mới. Owner chạy `npm run db:migrate:deploy` trên DB dùng chung; agent không chạy.

## 1. Mục tiêu

Giáo viên chấm cả lượt bài của một Bài tập trên một màn: chọn học sinh, đọc bài, chấm rubric, viết lời phê, trả bài rồi sang
em tiếp theo. Học sinh đã quá hạn mà chưa nộp thì nhắc được ngay tại đó.

## 2. Hiện trạng đã đo

- Danh sách bài nộp theo bài: `/teach/classroom/[courseId]/lessons/[lessonId]` (`page.tsx`, 67 dòng) render `SubmissionsManager`
  (652 dòng). Bấm một bài mở `ModernFormDrawer` có rubric, chấm theo câu (D-256), lời phê, nút bài trước / bài sau,
  "Trả lại để sửa". Query `?submission=` và `?student=` mở sẵn một bài.
- API: `GET /api/lessons/[id]/submissions` (danh sách), `GET /api/submissions/[id]` (chi tiết), `PATCH /api/submissions/[id]`
  (điểm, `rubricScores`, `feedback`, `status` GRADED | RETURNED; kiểm `requirePermission("update","submission")`, kiểm tổng
  rubric, gửi thông báo cho học sinh).
- Link tới trang chấm hiện có ở: `teach/components/today/TeacherToday.tsx`, `classroom/components/QueueItemRow.tsx`,
  `AttentionItemRow.tsx`, `classroom/[courseId]/components/ClassWorkPanel.tsx`, `classroom/[courseId]/lessons/LessonStatsTable.tsx`,
  `classroom/[courseId]/students/[userId]/StudentItemsTable.tsx`, `teach/components/AssignmentConfigPanel.tsx`, và `ctaUrl` thông báo
  "có bài nộp" (`api/lessons/[id]/submissions/route.ts:271`). Thông báo cũ đã lưu trong DB với `ctaUrl` cũ.
- Thông báo cho một người: `createTransactionalNotification` (`src/lib/notifications.ts:233`), cột `data` là JSON.
- Hạn nộp theo lớp: `resolveDueAt(base, override)` (`src/lib/class-schedule-core.ts:78`, D-432); quá hạn chưa nộp đã được tính ở
  `getAttentionItems` (`src/lib/teacher-hub.ts`, chỉ thành viên lớp MANAGED — luật Đ9).
- Bảng theo chủ sở hữu có sẵn khuôn: `BankQuestion` (`ownerId`) + `requirePermission(…, "bank_question", { ownerId })`.

## 3. Quyết định

| #   | Quyết định                                                                                                                                                                                                                                                                | Ai chốt                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 1   | Màn chấm ở route mới `/teach/grading/[lessonId]`. Route cũ `/teach/classroom/[courseId]/lessons/[lessonId]` chuyển hướng sang đó, giữ `?submission=` và `?student=`. Mọi link trong mã đổi thẳng sang route mới; link cũ (gồm `ctaUrl` đã lưu) vẫn chạy nhờ chuyển hướng. | Owner (route), người viết spec (chuyển hướng) |
| 2   | Nhắc nộp bài làm trong 2b.                                                                                                                                                                                                                                                | Owner                                         |
| 3   | Lời phê mẫu lưu bảng mới theo giáo viên, dùng chung mọi khoá.                                                                                                                                                                                                             | Owner                                         |
| 4   | Người được nhắc: thành viên lớp MANAGED đang ACTIVE của khoá, đã qua hạn nộp của **lớp mình** (`resolveDueAt`), chưa có bài nộp. Học viên tự học (lớp OPEN) không bị nhắc. Cùng định nghĩa với "quá hạn" của hub.                                                         | Người viết spec                               |
| 5   | Chống nhắc lặp: mỗi học sinh nhận tối đa một lời nhắc cho một bài trong 24 giờ, kiểm bằng thông báo đã gửi (`data.kind = "submission_reminder"`, `data.lessonId`), không thêm bảng.                                                                                       | Người viết spec                               |
| 6   | Chữ tay Playpen Sans dùng cho điểm và lời phê **ở nơi học sinh đọc** (khối kết quả Bài tập của trình học) và ở khung xem trước lời phê trên màn chấm. Ô nhập vẫn là chữ thường.                                                                                           | Spec tổng (D-433), người viết spec (phạm vi)  |
| 7   | Phím tắt: J sang em tiếp theo, K về em trước; không kích hoạt khi con trỏ đang ở ô nhập.                                                                                                                                                                                  | Spec tổng                                     |

## 4. Không làm

- Không đổi định nghĩa điểm, rubric, chấm theo câu, trạng thái bài nộp, hay luật gửi thông báo khi trả bài.
- Không nhắc bằng email (chỉ thông báo trong app).
- Không làm "bài nộp lại" (cần thêm cột, xem D-438).
- Không đổi Sổ điểm, Soạn khoá: đợt 2c.

## 5. Màn Chấm bài (`/teach/grading/[lessonId]`)

Ba cột theo canvas `Grading` (desktop); màn hẹp hơn 900px xếp dọc, danh sách học sinh thành một hàng chọn.

- **Đầu trang:** tên Bài tập, tên khoá, hạn nộp (theo giờ VN), tiến độ "x/y đã chấm", link "Về Hôm nay" (`/teach`).
- **Cột trái — học sinh:** mọi bài nộp (SUBMITTED, RETURNED, GRADED) và, tách riêng ở dưới, học sinh quá hạn chưa nộp (định nghĩa mục 3.4).
  Mỗi dòng: tên, trạng thái, điểm nếu đã chấm. Em đang chọn được tô. Thứ tự: chờ chấm trước (nộp sớm trước), rồi đã trả, rồi đã chấm.
- **Cột giữa — bài làm:** nội dung như ngăn kéo hiện tại (bài viết, câu hỏi D-256, tệp đính kèm). Khi chọn một học sinh chưa nộp:
  câu "Em này chưa nộp bài. Hạn nộp đã qua." và nút "Nhắc nộp bài".
- **Cột phải — chấm:** rubric hoặc điểm theo câu (giữ luật hiện có), ô lời phê, danh sách lời phê mẫu, khung xem trước lời phê bằng
  chữ tay. Nút chính "Trả bài, sang em tiếp theo" (lưu GRADED, chọn em chờ chấm kế tiếp; hết em thì ở lại và báo đã chấm xong). Nút phụ
  "Trả lại để sửa" (RETURNED, như hiện tại).
- **Phím tắt:** J / K; dòng gợi ý "Phím J và K để chuyển bài" dưới danh sách.
- **Nhắc cả lượt:** khi có ≥ 1 học sinh quá hạn, đầu nhóm "Chưa nộp" có nút "Nhắc tất cả (N)".
- Lỗi theo luật báo lỗi 3 tầng (CLAUDE.md): lỗi điểm thuộc ô ⇒ dưới ô; lỗi nghiệp vụ ⇒ banner; mạng ⇒ toast.

## 6. Lời phê mẫu

- **Bảng `CommentTemplate`** (schema `littlehouse`): `id`, `ownerId` (User, xoá theo), `text` (≤ 500 ký tự), `createdAt`, `updatedAt`,
  chỉ mục `ownerId`. Mỗi giáo viên tối đa 50 mẫu.
- **API:** `GET /api/comment-templates` (mẫu của chính người gọi), `POST` (tạo), `DELETE /api/comment-templates/[id]`.
  Ghi đi qua `requirePermission(…, "comment_template", { ownerId })`; thêm `"comment_template"` vào `Resource` của `src/lib/auth.ts`.
  Chỉ teacher và admin; người khác 403. Sửa/xoá mẫu của người khác ⇒ 403. Vượt 50 ⇒ lỗi nghiệp vụ có khoá i18n.
- **Trên màn chấm:** bấm một mẫu ⇒ chèn vào ô lời phê (nối vào cuối, cách một khoảng trắng). "Lưu làm mẫu" lưu nội dung ô hiện tại.
  Xoá mẫu có xác nhận.
- **Migration:** viết tay `prisma/migrations/<timestamp>_comment_templates/migration.sql` theo khuôn migration hiện có; không chạy.

## 7. Nhắc nộp bài

- **API:** `POST /api/lessons/[id]/reminders` thân `{ userIds?: string[] }` (bỏ trống = mọi học sinh quá hạn của bài). Quyền: đội dạy
  của khoá (chủ khoá, co-teacher ACCEPTED) và admin, qua `requirePermission` theo khuôn `PATCH /api/submissions/[id]`.
- Server tự tính danh sách quá hạn (mục 3.4); `userIds` gửi lên chỉ được thu hẹp danh sách đó, id ngoài danh sách bị bỏ qua.
- Mỗi người: bỏ qua nếu đã có lời nhắc của bài này trong 24 giờ; còn lại gửi `createTransactionalNotification` (tiêu đề và nội dung
  theo i18n tiếng Việt như các thông báo hiện có, `ctaUrl` tới bài trong trình học, `data: { kind: "submission_reminder", lessonId }`).
- Trả `{ sent, skipped }`; giao diện báo "Đã nhắc N em" và ghi rõ số em đã được nhắc trong 24 giờ qua.

## 8. Chữ tay Playpen Sans

- Khai `Playpen_Sans` trong `src/app/layout.tsx` (subset `latin`, `vietnamese`, biến `--font-hand`), thêm vào `ALL_FONT_CLASSES`.
- Chữ tay **không** đổi theo skin, vì nó là giọng của lời giáo viên. Không thêm `fonts.hand` vào skin; định nghĩa một biến duy nhất
  `--lh-font-hand: var(--font-hand), cursive` trong `theme.ts` và mọi nơi dùng biến đó.
- Áp ở: khối kết quả Bài tập của học sinh (điểm + lời phê, `src/app/courses/components/AssignmentSubmit.tsx` hoặc nơi đang hiện
  `feedback`), và khung xem trước lời phê trên màn chấm.

## 9. Vai

- Màn chấm và API nhắc: chủ khoá, co-teacher ACCEPTED, admin. Co-teacher PENDING và học sinh: 403 / không vào được.
- Lời phê mẫu: theo chủ sở hữu; admin chỉ thấy và sửa mẫu của chính mình (mẫu là đồ dùng cá nhân, không phải dữ liệu khoá).
- Học sinh: thấy lời nhắc trong chuông thông báo; thấy điểm và lời phê bằng chữ tay.

## 10. Kiểm chứng

- Test theo hành vi đủ vai cho: API lời phê mẫu (owner, người khác, student, giới hạn 50, quá 500 ký tự), API nhắc (chủ khoá,
  co-teacher ACCEPTED, co-teacher PENDING, admin, student; chỉ học sinh MANAGED quá hạn theo lớp; chống lặp 24 giờ; `userIds` ngoài danh
  sách bị bỏ), chuyển hướng route cũ giữ query, J/K không chạy khi đang gõ, "Trả bài, sang em tiếp theo" chọn đúng em kế tiếp.
- `test:i18n`, `test:input-labels`, `test:style-literals`, `test:new-files`.
- **File chịu lực:** `src/app/layout.tsx` (font) ⇒ `npm run test:layout` và số đo trong Decision Log.
- Controller dựng một khoá thử có bài nộp để mở màn chấm trên trình duyệt thật — **chỉ khi owner cho phép ghi DB**; nếu không,
  ghi rõ màn chấm mới được kiểm bằng test component.
