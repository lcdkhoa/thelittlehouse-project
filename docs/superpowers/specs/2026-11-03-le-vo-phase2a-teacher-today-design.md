# Đợt 2a "Lề vở": trang Hôm nay của giáo viên và `/teach/courses`

- **Ngày:** 2026-11-03
- **Trạng thái:** owner chốt chia đợt 2 thành 2a / 2b / 2c và các khối ở mục 3. Spec chờ owner duyệt.
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` mục 3 và 6 (đợt 2).
- **Thiết kế:** canvas board `TeacherHome` (desktop), `TeacherPhone` (điện thoại).
- **Nhánh:** `feat/le-vo-phase2-teacher-desk`, chồng trên `feat/le-vo-phase1-shell` (owner: cả epic xong mới merge).
- **Đợt 2b** (màn Chấm bài, lời phê mẫu lưu bảng mới) và **2c** (Sổ điểm, Soạn khoá) có spec riêng.

## 1. Mục tiêu

Giáo viên mở `/teach` và thấy ngay việc của hôm nay. Danh sách khoá rời sang `/teach/courses`.

## 2. Hiện trạng đã đo

- `/teach` (`src/app/teach/page.tsx`) là danh sách khoá, có tìm kiếm và lọc qua query (`q`, `visibility`, …, `page`) bằng
  `TeachCoursesToolbar` và `build-where.ts`.
- Việc cần làm của giáo viên đang ở `/teach/classroom`, lấy từ `src/lib/teacher-hub.ts`: `getGradingQueueCounts` (chờ chấm =
  `SUBMITTED`, đã trả = `RETURNED`), `getGradingQueue`, `getAttentionItems` (quá hạn `OVERDUE`, liêm chính `INTEGRITY`),
  `teacherCourseScope` (chủ khoá, co-teacher ACCEPTED; admin thấy mọi khoá).
- Buổi học trực tiếp: bảng `LiveSession` (`courseId`, `classId` có thể null, `startsAt`, `durationMinutes`, `url`, `title`).
- **Không phân biệt được bài nộp lại:** nộp lại sau khi bị trả ghi `status: SUBMITTED` và xoá `grade`, `feedback`, `gradedAt`
  (`src/app/api/lessons/[id]/submissions/route.ts:222-229`).

## 3. Quyết định

| #   | Quyết định                                                                                                                                                                                  | Ai chốt         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | `/teach` là trang Hôm nay. Danh sách khoá ở `/teach/courses`.                                                                                                                               | Owner (D-433)   |
| 2   | Hôm nay có 4 khối: hàng đợi chấm, buổi học trực tiếp, quá hạn và liêm chính, bài đã trả.                                                                                                    | Owner           |
| 3   | Khối "bài nộp lại" đổi thành **"Đã trả, chờ học sinh sửa"** (`RETURNED`), vì dữ liệu không phân biệt được bài nộp lại (mục 2). Muốn đúng nghĩa "nộp lại" phải thêm cột, để đợt sau.         | Người viết spec |
| 4   | Nút chính duy nhất: "Chấm N bài" khi có bài chờ chấm. Đích là trang chấm hiện có của bài cũ nhất: `/teach/classroom/[courseId]/lessons/[lessonId]`. Đợt 2b thay đích bằng màn Chấm bài mới. | Người viết spec |
| 5   | Ngày giờ hiển thị và "hôm nay" tính theo `Asia/Ho_Chi_Minh`, không theo giờ máy chủ (container production chạy UTC).                                                                        | Người viết spec |

## 4. Không làm

- Không làm màn Chấm bài mới, J/K, lời phê mẫu, chữ tay Playpen Sans: đợt 2b.
- Không đổi Sổ điểm, Soạn khoá: đợt 2c.
- Không thêm cột schema, không migration.
- Không bỏ hộp việc ở `/teach/classroom`: trang đó vẫn là nơi lọc chi tiết theo lớp.

## 5. Trang Hôm nay (`/teach`)

Bố cục theo canvas `TeacherHome`, dùng khuôn "Lề vở": lề trái ghi số hoặc giờ, phần phải là nội dung.

- **Đầu trang:** ngày hôm nay bằng chữ theo ngôn ngữ (vi: "Thứ Ba, 3 tháng 11"; en: "Tuesday, 3 November") và một câu tiêu
  đề theo số bài chờ chấm ("Hôm nay có N bài chờ chấm." / "Hôm nay chưa có bài nào chờ chấm."). Nút chính "Chấm N bài" khi N > 0.
- **Khối 1 — Chờ chấm:** gom bài `SUBMITTED` theo bài học, mỗi dòng: lề trái số bài, phần phải tên bài và tên khoá, link tới trang
  chấm của bài đó. Tối đa 5 dòng, sắp theo bài nộp cũ nhất trước; nhiều hơn thì có link "Xem tất cả" tới `/teach/classroom?inbox=toGrade`.
- **Khối 2 — Buổi học trực tiếp:** các `LiveSession` của khoá trong phạm vi, `startsAt` từ đầu ngày hôm nay (giờ VN) tới hết 7 ngày
  sau. Lề trái giờ bắt đầu (hôm nay) hoặc thứ (ngày khác), phần phải tiêu đề, tên khoá, nút "Vào buổi học" mở `url` ở tab mới.
  Buổi đã kết thúc (`startsAt + durationMinutes` < bây giờ) không hiện.
- **Khối 3 — Quá hạn và liêm chính:** hai dòng tổng: số học sinh quá hạn chưa nộp, số cảnh báo liêm chính; mỗi dòng link tới
  `/teach/classroom?inbox=overdue` / `?inbox=integrity`. Dòng có số 0 vẫn hiện với số 0 (giáo viên cần biết là sạch).
- **Khối 4 — Đã trả, chờ học sinh sửa:** số bài `RETURNED`, link `/teach/classroom?inbox=returned`.
- **Trạng thái rỗng:** giáo viên chưa có khoá nào ⇒ thay 4 khối bằng một câu và nút "Tạo khoá học" (tái dùng `CreateCourseButton`).
- Các khối không dùng khung thẻ, theo luật "chỉ thứ cầm lên được mới có khung" (spec tổng mục 2).

## 6. Danh sách khoá (`/teach/courses`)

- Nội dung và hành vi y hệt `/teach` hiện tại, chuyển sang `src/app/teach/courses/page.tsx` (thư mục đã có `[id]`).
- `TeachCoursesToolbar` đẩy query lên `/teach/courses`; phân trang dùng `basePath="/teach/courses"`.
- **Link cũ còn sống:** `/teach` có bất kỳ tham số lọc nào của danh sách cũ ⇒ chuyển hướng tới `/teach/courses` giữ nguyên query.
  `/teach` không tham số ⇒ trang Hôm nay.
- Những nơi đang dùng `/teach` với nghĩa "danh sách khoá" đổi sang `/teach/courses`: `CourseEditor.tsx` (sau khi xoá khoá),
  `LessonEditor.tsx` (rời trình soạn). Những nơi dùng `/teach` với nghĩa "về khu dạy học" giữ nguyên: `HeaderAuth`, `onboarding/role`,
  `InviteAcceptanceView`, `OwnerTransferAcceptView`, `my-learning/layout` (`noAccessPath`), breadcrumb gốc "Giảng dạy".

## 7. Rail giáo viên

- Thêm mục đầu "Hôm nay" (`/teach`). Mục "Khoá học" trỏ `/teach/courses`.
- Mục "Hôm nay" chỉ sáng khi đúng `/teach`; route con không nằm trong rail (ví dụ `/teach/lessons/[id]`) không làm "Hôm nay" sáng.
  `/teach/courses/[id]` làm "Khoá học" sáng.
- Cập nhật bất biến `e2e/layout/teach-shell.spec.ts` (danh sách mục rail theo thứ tự).

## 8. Vai và dữ liệu

- Phạm vi khoá luôn qua `teacherCourseScope(user)`: chủ khoá và co-teacher ACCEPTED thấy khoá của mình; admin thấy mọi khoá
  (admin bypass, như `/teach/classroom`). Hàng đợi và cảnh báo dùng lại đúng các hàm của `teacher-hub.ts`, không viết truy vấn
  song song.
- Học sinh không vào được `/teach` (AuthGuard hiện có).

## 9. Kiểm chứng

- Test theo hành vi đủ vai cho hàm gom dữ liệu Hôm nay: chủ khoá, co-teacher ACCEPTED, co-teacher PENDING (không thấy), admin.
- Test ranh giới ngày theo giờ VN: buổi học lúc 23:30 giờ VN hôm nay là "hôm nay" dù máy chủ chạy UTC; buổi đã kết thúc không hiện.
- Test chuyển hướng `/teach?q=x&page=2` ⇒ `/teach/courses?q=x&page=2`.
- Đủ chữ vi/en; `test:i18n`, `test:input-labels`, `test:style-literals` không tăng.
- **File chịu lực:** `TeachShell.tsx` (rail) ⇒ `npm run test:layout` và dán số đo vào Decision Log.
- Bộ so ảnh: `/teach` đổi có chủ đích (trang mới); xem ảnh rồi chụp mốc mới; thêm `/teach/courses` vào bộ so ảnh.
