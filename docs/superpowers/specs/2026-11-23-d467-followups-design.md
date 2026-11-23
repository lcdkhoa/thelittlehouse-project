# D-467 — việc nối tiếp (owner chốt 2026-11-23 tối) — thiết kế

> Ngày: 2026-11-23 · Trạng thái: owner đã chốt 4 câu hỏi · Nối tiếp D-467 · Hạn prod: trước 02/12/2026

## 1. Bốn quyết định của owner

| #   | Câu hỏi                                                               | Owner chốt                                                          |
| --- | --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Q1  | Mục 5.2 của Bài 6 là BÀI TẬP chữ tự do, không vào sheet thảo luận     | **Script xuất một lần**, không sửa app. Tách tự động + giữ bản gốc. |
| Q2  | "Đặt lại tiến độ" có xoá `VideoWatch` / `CheckpointFirstAnswer` không | **Xoá cùng tiến độ.**                                               |
| Q3  | Backup/restore khoá chưa mang `discussionFields`                      | Để sau 02/12 ⇒ issue #13. **Không làm ở đây.**                      |
| Q4  | Cổng layout đỏ giả vì `/learn` không có `?lesson=`                    | **Ghim `?lesson=`** vào `DEFAULT_PLAYER_PATH`.                      |

> ⚖️ **Cảnh báo pháp lý — script xuất Mục 5.2 + đặt lại tiến độ**
>
> - Script xuất bài làm của học sinh (Excel) → Luật 91/2025 tối thiểu hoá (§3.1) [TT] — chỉ cột cần
>   cho mẫu luận văn, **không email**; file ra nằm NGOÀI repo; chạy bởi controller theo yêu cầu của
>   giáo viên chủ khoá (Ultra). Ghi vào register §2.2 dòng "Lớp học".
> - Đặt lại tiến độ xoá thêm `VideoWatch` + `CheckpointFirstAnswer` → Luật 91 Đ.14 (§3.1) [TT] — chỉ
>   Postgres, không có bản sao R2/Cloudinary/Bunny (R-07 không mở rộng).
> - Cần owner / luật sư quyết: không có câu mới (R-05 đã mở rộng ở D-467).

## 2. Q2 — "Đặt lại tiến độ" xoá dữ liệu xem video

**Phạm vi:** `resetLearnerProgress` (`src/lib/class-lifecycle.ts`), đường giáo viên
`POST /api/classes/[id]/reset-progress`.

- Trong cùng `prisma.$transaction`, xoá thêm:
  - `videoWatch.deleteMany({ where: { userId, lesson: { module: { courseId } } } })`
  - `checkpointFirstAnswer.deleteMany({ where: { userId, lesson: { module: { courseId } } } })`
- Kết quả trả thêm `videoWatches: number` (tổng hai bảng). Route giữ nguyên hợp đồng, chỉ thêm trường;
  audit log `detail` mang luôn số này (route đã chuyển `result` vào detail — kiểm khi implement).
- JSDoc danh sách ✅/❌ thêm dòng ✅ `VideoWatch` / `CheckpointFirstAnswer` (lượt xem + câu chèn — D-468).
- `ResetProgressDialog` thêm một `<li>` "Sẽ xoá": khoá i18n mới `teach.class.resetDeleteVideoWatches`
  — vi: "Dữ liệu xem video (mốc đã xem, số lần xem lại) và lần trả lời đầu ở câu chèn"; en: "Video
  viewing data (furthest point, rewatch count) and first answers to in-video questions".
- **Không đổi** đường admin `POST /api/admin/courses/[id]/reset-progress` (nó chỉ xoá
  `LessonProgress`, có phạm vi theo bài — thiết kế khác, owner không hỏi tới).

**Hệ quả nghiên cứu (ghi vào Decision Log; sửa theo review v1):**

- Sheet `Xem-video` của em bị đặt lại trống cho tới lượt xem mới. Điền bù ước tính (§8.1 D-467)
  KHÔNG chạy cho em đó, vì `LessonProgress` của em cũng bị xoá.
- Mốc "bài bắt đầu ghi nhận" = `min(VideoWatch.createdAt)` của **mọi** học sinh xem bài đó
  (`classroom-excel-research.ts`, `groupBy lessonId`). Em bị đặt lại là người xem sớm nhất ⇒ mốc dịch
  về sau (người xem duy nhất ⇒ mốc `null`). Học sinh khác đã hoàn thành sau mốc thật nhưng không có
  dòng `VideoWatch` khi đó đổi từ "Không" sang "Có (ước tính)". Lưu mốc ở cấp bài để tránh ca này là
  việc ngoài phạm vi — chờ owner xác nhận.

## 3. Q4 — ghim bài đo cho cổng layout

`e2e/layout/measure.ts`: `DEFAULT_PLAYER_PATH = "/courses/qa-layout/learn?lesson=cmsvy3rc70003d8kdudgljno7"`
("Bài đo — nội dung dài", module 0, sortOrder 0 — đọc DB 2026-11-23; seed idempotent giữ id).
Comment nêu lý do: không có `?lesson=` thì player mở `Enrollment.lastLessonId`, kiểm tay một bài video
ngắn làm 4 test player đỏ giả (2026-11-23). `LAYOUT_PLAYER_URL` vẫn ghi đè được.

Kiểm: `npm run test:layout` (controller chạy) xanh với đường mới.

## 4. Q1 — script xuất Mục 5.2 một lần

**File:** `scripts/export-muc52-once.ts` + `scripts/export-muc52-once.test.ts`. Không thêm script npm
(chạy một lần): `npx tsx --conditions=react-server scripts/export-muc52-once.ts --assignment <id>
--class <id> --out <path.xlsx>`. Theo mẫu `scripts/backfill-classes.ts` (dotenv trước, `await import`
prisma bên trong `main`).

**Chỉ đọc.** Không ghi DB, không ghi R2. `--out` bắt buộc; path nằm trong repo ⇒ thoát lỗi (file chứa
dữ liệu học sinh thật, không được lọt vào git).

**Dữ liệu:**

- `Assignment` theo `--assignment` → `lesson` (title, module title/sortOrder) → `course` (title).
- Lớp `--class` phải thuộc cùng khoá; thành viên = `ClassMembership` của lớp; Mã HS = `ClassStudentCode`
  (classId, userId); Lớp = `Class.title`.
- `Submission` của assignment, chỉ của thành viên lớp; thân bài = R2
  `courses/<courseId>/submissions/<assignmentId>/<userId>.json` (Tiptap JSON) qua `readSubmissionContent`
  → chuyển sang chữ thường (mỗi khối `paragraph`/`heading`/`listItem` một dòng, `hardBreak` = xuống dòng).
- Thân bài không có ⇒ chữ rỗng, vẫn một dòng.

**Cột** (một dòng / bài nộp, sắp theo Mã HS như sheet thảo luận — có mã trước, theo `Intl.Collator("vi",
{numeric:true})`, rồi theo tên):

`Mã HS | Họ tên | Lớp | Loại TK ("HS") | Bài (unitNumber(module, course, index) — ra 6) | Nộp lúc
(formatDateTime(submittedAt)) | Tóm tắt | Câu hỏi gửi lớp | Nhật ký | Số phút tự học | Chữ tự do (toàn
bài) | Tách ô | Tên bài`

Mọi ô chữ qua `sanitizeExcelText`; `applySheetStyling`; sheet tên `9_D_Muc52`, đóng băng dòng 1.

**Tách tự động** — hàm thuần `splitMuc52(text): { summary, question, journal, minutes, status }`:

1. Chia thân bài theo dòng bắt đầu bằng số mục `^\s*([1-5])\s*[.)]\s*` (chuẩn hoá NFC). Phần trước mục
   đầu bỏ qua. Mỗi mục lấy từ sau tiêu đề tới trước mục kế.
2. Trong mỗi mục, bỏ dòng hướng dẫn chép từ đề: dòng bắt đầu `Yêu cầu:` và dòng chỉ gồm `Gợi ý:`.
   Dòng còn lại nối bằng `\n`, `trim`.
3. `summary` = mục 1. `question` = trong mục 2, phần từ dòng chứa `Câu hỏi` (không phân biệt hoa thường)
   tới hết mục nếu có; nếu không thì cả mục 2. `journal` = mục 5.
4. `minutes` (sửa theo review v1/v2): tìm trong `journal`; **chỉ khi không có mục 5** mới tìm trong cả
   bài (đã bỏ dòng `Yêu cầu:`); có mục 5 mà không có số ⇒ ô trống. Số đứng trước `phút`; khoảng
   (`60–90 phút`) ⇒ số sát `phút`. "N tiếng/giờ (M phút)" ⇒ N×60+M, trừ giờ đồng hồ (sau
   `lúc/từ/đến/tới/vào`, trước `sáng/trưa/chiều/tối/đêm`) và "tiếng Anh/Việt". Kết quả > 300 ⇒ ô trống.
5. `status` (cột "Tách ô"): `"tự động"` khi có ít nhất mục 1 và mục 5; `"một phần"` khi chỉ có vài mục;
   `"không tách được"` khi không có mục đánh số nào (4 ô trống, chữ nằm ở "Chữ tự do").

Cột "Tách ô" để giáo viên biết dòng nào cần soát tay; ô bản gốc luôn giữ nguyên bài.

**Test** (`export-muc52-once.test.ts`, chỉ hàm thuần + hàm chuyển Tiptap → chữ + kiểm `--out`):
bài đủ 5 mục kèm dòng `Yêu cầu:`/`Gợi ý:`; bài đánh `1)`; bài một dòng không số; mục 2 có/không
`Câu hỏi`; số phút ở nhật ký / chỉ ở chỗ khác / không có / khoảng; số `1.` nằm giữa câu không bị coi
là tiêu đề (chỉ tính đầu dòng); `--out` trong repo bị từ chối.

## 5. Không làm

- Không sửa đường admin reset; không sửa backup/restore (issue #13); không thêm route/UI xuất 5.2.
- Không xoá dữ liệu khi chạy script; không commit file xlsx ra.
