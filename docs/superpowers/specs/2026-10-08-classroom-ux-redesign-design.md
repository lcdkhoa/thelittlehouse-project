# Thiết kế lại UX khu Quản lý lớp học (`/teach/classroom`)

- Ngày: 2026-10-08 · Trạng thái: **chờ owner duyệt spec** (chưa có plan, chưa sửa code)
- Mockup bấm được: `docs/ux/classroom-redesign-proposal.html` (xem **§9 — mockup lệch spec ở đâu**)
- Mô hình sản phẩm: lớp học kiểu Moodle, giáo viên là chủ (CLAUDE.md, D-306/307). Spec này **chỉ đổi bố cục và
  điều hướng**; không đổi dữ liệu, API, RBAC hay gate tier.

## 1. Mục tiêu và tiêu chí chấp nhận

Giáo viên mở `/teach/classroom` mỗi sáng. Họ cần: (a) vào đúng khóa trong 1 click, (b) thấy mọi việc phải làm ở
một chỗ, (c) quản lý học sinh mà không cuộn qua form.

| # | Tiêu chí (đo được)                                                                                       |
| - | --------------------------------------------------------------------------------------------------------- |
| 1 | Trang tổng: danh sách khóa nằm **trước** mọi khối khác; không cần cuộn để thấy ≥ 4 khóa ở màn 1080p.      |
| 2 | Trang tổng chỉ có **một** danh sách việc (gộp chấm bài + cần chú ý). Không còn `StatStrip` 4 ô tô màu.    |
| 3 | Màu đỏ chỉ dùng cho cảnh báo liêm chính. "Cần chấm" không đỏ.                                             |
| 4 | Tab Học sinh: bảng học sinh là khối đầu tiên. Ba khối thêm người nằm trong một dialog "Thêm học sinh".    |
| 5 | Bộ chọn lớp nằm ngay dưới tiêu đề khóa, **một hàng cao**, thay panel "Chọn lớp". Sửa/Kết thúc/Xóa ở menu `⋯`. |
| 6 | Mỗi con số tóm tắt có đường dẫn tới danh sách đã lọc (§6).                                                |

## 2. Phạm vi

**Trong phạm vi:** `classroom/page.tsx`, `[courseId]/layout.tsx`, `[courseId]/page.tsx` (Tổng quan),
`students/page.tsx`, `ClassBar`, ba panel thêm học sinh, tham số lọc URL.

**Ngoài phạm vi (cố ý không làm):**
- Trang chi tiết bài `lessons/[lessonId]`, sổ điểm `gradebook`, hành trình học sinh `students/[userId]`.
- Thêm slot vào `PageHeader` (component dùng chung — cần hỏi owner trước, CLAUDE.md). Spec chọn cách **không
  sửa** nó (§4.2).
- Trang "xem tất cả việc" đầy đủ cho hộp thư (hiện chưa có; hộp thư vẫn hiện N dòng đầu + tổng).
- Đổi tên tab, đổi thứ tự 4 tab, sửa `ClassroomTabs`.

## 3. Trang tổng `/teach/classroom`

Thứ tự mới: **Header (tiêu đề + ô tìm học sinh)** → **bảng khóa** → **hộp thư "Việc cần làm"**.
Kết quả tìm học sinh (`StudentResults`) vẫn chèn lên đầu khi có `?q=` — giữ nguyên hành vi.

### 3.1 Bảng khóa (`CourseTable`, thay `CourseGrid`)
- Một dòng/khóa: tên, số học sinh (không có cột "số lớp", xem §9), thanh tiến độ TB, chip trạng thái, mũi tên.
- Chip trạng thái dùng đúng dữ liệu cũ của `CourseCardRow` (`pending`, `alerts`, `isOwner`): "N chờ chấm"
  (tone xanh thương hiệu/`info`, **không** `error`), "N cảnh báo" (`error`), "Ổn" (`success`), "Co-teacher" (`neutral`).
- Cả dòng là link tới `/teach/classroom/{id}` (giữ `focus-visible`). Bấm chip "chờ chấm" đi tới
  `/teach/classroom/{id}/lessons?filter=need-grading` (§6).
- Rỗng: giữ `ModernEmptyState` của `CourseGrid`.
- **Bỏ `CourseFilter` và tham số `?course=`** khỏi UI: chọn khóa = bấm dòng khóa. `page.tsx` **giữ nguyên** xử lý
  `?course=` phía server (redirect `/teach/students?course=…` ở `src/app/teach/students/page.tsx` vẫn sinh ra URL này),
  và khi đang lọc thì hiện dòng "Đang lọc theo: <khóa> · Xem tất cả lớp" (`HubScopeNotice`) để bộ lọc không bị ẩn.
  `StudentSearch` vẫn mang `courseId` như cũ. *(Sửa khi lập plan, 2026-10-08.)*

### 3.2 Hộp thư "Việc cần làm" (`WorkInbox`, gộp `GradingQueue` + `AttentionPanel`)
- Một panel. Hàng chip lọc: **Chờ chấm · Trả lại · Quá hạn · Gian lận** (mỗi chip kèm số). Chip mặc định chọn theo
  **độ gấp**: Chờ chấm → Gian lận → Trả lại → Quá hạn (cái đầu tiên có số > 0); không có gì thì trạng thái rỗng.
  Thứ tự **hiển thị** chip vẫn là Chờ chấm · Trả lại · Quá hạn · Gian lận. *(Làm rõ khi lập plan.)*
- Mỗi dòng giữ nguyên nội dung và đường dẫn của `GradingQueue`/`AttentionPanel` hiện tại (`HubRow`, nút Chấm/Xem/
  Xem thiếu). Không đổi URL đích.
- **Quy tắc đếm (không được vi phạm):** `AttentionPanel` ghi rõ mục *quá hạn chưa nộp* **không bao giờ tự biến mất**.
  Vì vậy con số "việc bắt buộc" ở tiêu đề trang = `submitted` + `INTEGRITY`. **Không** cộng `returned` và `OVERDUE`.
  Chip "Quá hạn" mang nhãn "không bắt buộc" như panel cũ. Nếu trộn vào số tổng, số đó không bao giờ về 0 và giáo viên
  thôi tin nó.
- Màu: chip/dòng "Gian lận" tone `error`; "Quá hạn" `warning`; "Chờ chấm"/"Trả lại" `info`/`warning` như cũ.
- Dữ liệu: server vẫn gọi `getGradingQueue`, `getGradingQueueCounts`, `getAttentionItems` như cũ. Số dòng hiện sẵn
  mỗi chip = 5 (`QUEUE_PREVIEW`). Chip "Trả lại" lọc theo `status` của các dòng đã lấy; **plan phải đọc
  `getGradingQueue` để biết nó có tham số lọc `status` không** — nếu có thì chip "Trả lại" gọi riêng, nếu không thì
  tăng `take` rồi lọc phía client và chấp nhận chip hiện "N" lấy từ `getGradingQueueCounts().returned`.

## 4. Trang một khóa `/teach/classroom/[courseId]`

### 4.1 Tổng quan (`[courseId]/page.tsx`)
- Bỏ `StatStrip` 4 ô tô màu. Thay bằng panel **"Hôm nay ở lớp này"**: tối đa 3 dòng, mỗi dòng một nút hành động:
  1. N bài chờ chấm → `…/lessons?filter=need-grading` (chỉ hiện khi N > 0).
  2. N học sinh dưới `BEHIND_PERCENT` (40%) → `…/students?filter=behind`.
  3. Nếu cả hai bằng 0: một dòng xác nhận "Không có việc tồn đọng".
- `avgProgress`/`avgScore` chuyển thành panel nhỏ "Chỉ số lớp" (chữ trung tính, không icon màu).
- `ModuleProgressPanel`, `GradingQueue` (mục "Bài của lớp") và `FallingBehindPanel` giữ nguyên chức năng; panel "Hôm
  nay" không lặp lại thông tin của chúng ngoài các con số + nút (không thêm truy vấn mới: dữ liệu đã có trong trang).

### 4.2 Khung chung (`[courseId]/layout.tsx` + `ClassBar`)
- `PageHeader` giữ nguyên props (breadcrumb, tiêu đề, subtitle, nút Soạn nội dung). **Không sửa `PageHeader`.**
- `ClassBar` đổi từ `ModernPanel` cao thành **một hàng mỏng** đặt ngay dưới `PageHeader`: `Lớp: [Select ▾]` + chip
  số học sinh của lớp đang chọn + nút `⋯`.
- Menu `⋯` (MUI `Menu`) chứa **Sửa lớp / Kết thúc lớp / Xóa lớp trống**. Điều kiện hiện giữ y nguyên code cũ:
  `canManage && isManagedActive`; "Xóa" chỉ khi `canDeleteEmpty`. Nút **"Tạo lớp"** (`canManage && !hasManagedActive`)
  vẫn là nút thấy ngay trên hàng, không giấu vào menu.
- 4 dialog (create/edit/end/delete) và toàn bộ handler giữ nguyên — chỉ đổi phần trigger.
- Subtitle "N học sinh · M chương · K bài" vẫn là số **toàn khóa** (layout không đọc được `searchParams`); chip trên
  hàng lớp là số **theo lớp**. Nhãn hai chỗ phải khác nhau rõ ràng ("toàn khóa" ở subtitle).

## 5. Tab Học sinh

- Thứ tự mới: hàng công cụ (nút **+ Thêm học sinh**) → `RosterTable`.
- **`AddStudentsDialog`** (client, dùng `ModernDialog`): 3 phân đoạn bằng `ModernTabs` (bộ chọn dạng segmented):
  **Từ học tự do** (`OpenLearnersPanel`), **Mời bằng email** (`AdmitByEmailField`), **Lời mời đang chờ**
  (`PendingInvitesList`). Dòng đầu dialog hiện "Còn N chỗ" (`seatsRemaining` đã tính ở `students/page.tsx`).
- Ba component cũ nhận prop `embedded` (mặc định `false`): khi `true` bỏ vỏ `ModernPanel` và `sx={{mb:3}}`, giữ
  nguyên toàn bộ logic. Đây là component cục bộ của tab, không phải component dùng chung ⇒ không cần hỏi.
- Nút "+ Thêm học sinh" chỉ hiện khi `managedActive` (đúng điều kiện ba panel cũ tự `return null` khi `classId == null`).
  Lớp OPEN hoặc ENDED: không có nút, bảng học sinh hiển thị như cũ.
- Hết chỗ (`seatsRemaining === 0`): nút vẫn mở dialog; việc chặn do các gate cũ trong `OpenLearnersPanel`
  (`FEATURE_LOCKED` → `openUpgrade(FEATURES.MAX_ACTIVE_STUDENTS)`). Không thêm gate mới.
- `RosterTable` đã có ô tìm, `ModernFilter`, menu `⋯` hàng và click-vào-hàng; **giữ nguyên**. Thêm duy nhất:
  - đọc `?filter=` ban đầu: `behind` → bucket mới `behind` (`percent < BEHIND_PERCENT`), `missing` → `hasMissing`;
  - bucket `behind` nằm trong `PROGRESS_PREDICATES` và trong `filterConfig`.
- `BEHIND_PERCENT = 40` hiện được khai báo riêng trong `[courseId]/page.tsx`. Chuyển sang một hằng dùng chung
  (vd. `src/lib/course-progress.ts`) để Tổng quan và Học sinh dùng **cùng một ngưỡng**.

## 6. Bản đồ liên kết

| Nguồn (số/nút)                          | Đích                                                    | Cần làm                              |
| --------------------------------------- | ------------------------------------------------------- | ------------------------------------ |
| Chip "N chờ chấm" trên dòng khóa        | `…/{id}/lessons?filter=need-grading`                    | `LessonStatsTable` đọc `filter`      |
| Dòng hộp thư (Chấm/Xem)                 | URL cũ của `GradingQueue`/`AttentionPanel`              | giữ nguyên                           |
| Tổng quan › "N chờ chấm"                | `…/lessons?filter=need-grading` (giữ `?class=`)         | như trên                             |
| Tổng quan › "N học sinh tụt lại"        | `…/students?filter=behind` (giữ `?class=`)              | `RosterTable` đọc `filter`           |
| Tên học sinh trong bảng / hàng          | `…/students/{userId}`                                   | đã có                                |
| Tên bài trong `LessonStatsTable`        | `…/lessons/{lessonId}`                                  | đã có (plan xác nhận bằng đọc file)  |

Mọi link nội bộ giữ `?class=` (như `ClassroomTabs` hiện tại). `filter` là gợi ý hiển thị: giá trị lạ thì bỏ qua,
không lỗi.

## 7. Quyền và vai trò (không đổi, phải có test)

Không đổi quyền. `requireClassroomAccess` vẫn chặn ở layout và từng page. Bốn nhánh cần test hành vi:

| Vai                         | Phải thấy / không thấy                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| teacher (owner)             | Mọi thứ trong spec; menu `⋯` đủ mục khi lớp MANAGED ACTIVE.                                                      |
| co-teacher (ACCEPTED)       | Thấy các khóa được chia sẻ có chip "Co-teacher"; **gate số chỗ vẫn resolve theo tier của owner** (`getSeatStatus(course.ownerId)`, đã đúng). Dialog Thêm học sinh không được dùng tier của actor. |
| admin                       | Thấy mọi khóa (bypass scoping) — không có UI riêng.                                                              |
| student                     | Không vào được `/teach/*` — test route guard cũ không được đỏ.                                                   |

Lớp OPEN / ENDED: không có nút "Thêm học sinh", không có mục Sửa/Kết thúc trong menu `⋯`.

## 8. Test, i18n, rủi ro

- **Test (CLAUDE.md, ~70% code mới):** `CourseTable` (link, chip theo từng trạng thái, co-teacher), `WorkInbox`
  (chip lọc; **số tiêu đề không cộng OVERDUE/returned**; chip rỗng), `ClassBar` (menu theo `canManage` × kind ×
  status; "Tạo lớp" vẫn hiện; xóa chỉ khi rỗng), `AddStudentsDialog` (3 phân đoạn, ẩn khi không managedActive),
  `RosterTable` (`?filter=behind`/`missing`). Test bug-fix không có; đây là tính năng. Mỗi test phải được đột biến
  (đảo điều kiện) để chứng minh đỏ được.
- **i18n:** mọi chuỗi mới có đủ `vi` và `en`. Chuỗi cũ không còn dùng (vd. `teach.hub.stats.*`) xoá cùng lúc nếu
  cổng i18n báo; không để khóa mồ côi.
- **Cổng layout (D-393):** các file trong spec **không** nằm trong danh sách file chịu lực của
  `scripts/check-layout-guard.ts` (kiểm bằng `grep` khi lập plan). Nếu plan buộc phải đụng một file trong danh sách,
  chạy `npm run test:layout` và ghi số đo vào Decision Log.
- **Decision Log:** thêm `D-417` (mốc kế tiếp sau D-416) mô tả quyết định bố cục + quy tắc đếm hộp thư.
- **Rủi ro đã thấy:**
  1. Trộn OVERDUE vào số "việc bắt buộc" làm số không về 0 (đã chặn ở §3.2).
  2. `ClassBar` là client, đọc `?class=` bằng `useSearchParams`; hàng mỏng mới phải nằm trong `Suspense` như cũ.
  3. Chip lọc "Trả lại" có thể chỉ lọc 5 dòng đã lấy (chờ plan đọc `getGradingQueue`).
  4. Bỏ `?course=` khỏi UI: link/bookmark cũ vẫn chạy nhưng không còn nút đổi — chấp nhận.

## 9. Mockup lệch spec ở đâu (đọc trước khi duyệt)

Mockup viết trước khi đọc kỹ `RosterTable`/`ClassBar`. Spec này **thắng** khi hai bên lệch:

1. Mockup ghi "18/30 chỗ" cạnh tên lớp. Layout chỉ có `seatCount`, không có hạn mức (hạn mức nằm ở
   `getSeatStatus(owner)` trong trang Học sinh). Spec: hàng lớp chỉ hiện "N học sinh"; **"Còn N chỗ"** hiện trong dialog.
2. Mockup ghi "Chào cô Khoa — 6 việc" và gộp mọi loại. Spec: số tiêu đề chỉ tính việc bắt buộc (§3.2).
3. Mockup cột "2 lớp: Mở · K12-Sáng" trong bảng khóa. Spec **không** có: trang tổng chưa truy vấn danh sách lớp
   từng khóa; thêm sẽ thêm một truy vấn không cần thiết.
4. Mockup vẽ chip lọc và menu `⋯` trên tab Học sinh như thứ mới; thực tế `RosterTable` đã có ô tìm, bộ lọc và menu
   hàng. Spec chỉ thêm bucket `behind` + đọc `?filter=`.
5. Mockup "Bài học" mặc định lọc "Cần chấm". Spec **không** đổi mặc định (tránh ẩn bài); chỉ link có `?filter=` mới lọc sẵn.
6. Mockup để nút "Tạo khóa" trên bảng khóa. Spec không thêm (ngoài phạm vi, không có ở trang hiện tại).

## 10. Thứ tự làm (để plan tách task)

1. Hằng `BEHIND_PERCENT` dùng chung + bucket `behind`/đọc `?filter=` ở `RosterTable` và `LessonStatsTable`.
2. `ClassBar` hàng mỏng + menu `⋯`.
3. `AddStudentsDialog` + prop `embedded` + dọn `students/page.tsx`.
4. `CourseTable` + `WorkInbox` + dọn `classroom/page.tsx`.
5. Tổng quan: panel "Hôm nay" + "Chỉ số lớp".
6. i18n, Decision Log D-417, dọn mã chết (`CourseGrid`, `CourseFilter`, `StatStrip` ở hub nếu không còn dùng).

Thi hành bằng **Inline Execution** (CLAUDE.md), implement trên Sonnet effort medium, review bằng Opus 4 vai.
