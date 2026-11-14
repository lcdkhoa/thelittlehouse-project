# Đợt 1 "Lề vở": khung, font và lối vào theo vai

- **Ngày:** 2026-11-03
- **Trạng thái:** owner đã chốt ba quyết định ở mục 2. Spec chờ owner duyệt.
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` (mục 6, đợt 1).
- **Thiết kế:** canvas board `TeacherHome`, `StudentHome`, `StudentPhone`, `TeacherPhone`.
- **Nhánh:** `feat/le-vo-phase1-shell`, tạo từ `feat/le-vo-phase0-tokens`. Owner chốt cả epic xong mới merge, nên
  các đợt xếp chồng lên nhau thay vì nhánh từ `master`.

## 1. Mục tiêu

Mỗi vai có lối vào và khung riêng. Giáo viên làm việc trong một bàn có rail. Học sinh có thanh trên của khu học
và thanh tab trên điện thoại. Font tiêu đề mặc định đổi. Hoa văn nền không chạy sau nội dung.

Đợt này **đổi hình có chủ đích**. Bộ so ảnh của đợt 0 vì vậy sẽ đỏ ở mọi trang dùng font tiêu đề. Sau đợt này
controller chụp mốc mới.

## 2. Quyết định đã chốt

| #   | Chủ đề          | Quyết định                                                                                               | Ai chốt       |
| --- | --------------- | -------------------------------------------------------------------------------------------------------- | ------------- |
| 1   | Khung giáo viên | Rail trái cao hết màn hình thay cho header toàn app trên `/teach/**`.                                    | Owner         |
| 2   | Khung học sinh  | Thanh trên riêng thay cho header và `MyLearningNav` trên `/my-learning/**`. Điện thoại có thanh tab đáy. | Owner         |
| 3   | Hoa văn         | Hoa văn chừa cột nội dung, chỉ hiện ở hai lề. Màn hẹp gần như không còn hoa văn.                         | Owner         |
| 4   | Trang đầu       | `homeFor(role)`: student → `/my-learning`, teacher → `/teach`, admin → `/admin` (D-433).                 | Owner (D-433) |
| 5   | Font            | Display của Nhà Nhỏ đổi sang Bricolage Grotesque. Body giữ Be Vietnam Pro. Hộp màu giữ Baloo 2.          | Owner (D-433) |

## 3. Không làm

- Không làm nội dung trang "Hôm nay" của giáo viên hay học sinh: đợt 2 và đợt 3. `/teach` vẫn là danh sách khoá.
- Không thêm font chữ tay Playpen Sans: chưa có chỗ dùng, thêm ở đợt 2 cùng chỗ chấm bài.
- Không làm Ctrl K, lịch, thước ghế trong rail: chưa có dữ liệu gom sẵn.
- Không đổi khung của `/courses/**`, `/account/**`, `/admin/**`, trang khách: các đợt sau.
- Không đổi trình học (`PlayerShell` và họ hàng).

## 4. Lối vào theo vai

- Thêm `homeFor(role)` client-safe. Role không hợp lệ hoặc rỗng ⇒ `DEFAULT_ROUTE`.
- `/` (đã đăng nhập) chuyển hướng tới `homeFor(user.role)` thay vì `DEFAULT_ROUTE`.
- Mọi nơi đang đưa người dùng tới "trang mặc định" sau xác thực chuyển sang `/`, để server chọn theo vai:
  `LoginForm` (fallback khi không có `next`), `signup` và `verify-email` (`callbackURL`).
- Nơi đã biết vai thì gọi thẳng `homeFor`: `onboarding/role` (khi không có `next`), `RoleSwitchModal`,
  `teach/questions` (người không có quyền).
- Ưu tiên không đổi: `next` an toàn và link chia sẻ vẫn thắng (D-391, `safe-next.ts`). Cổng chọn vai
  (`needsRoleChoice`) vẫn chạy trước.

## 5. Khung giáo viên (`/teach/**`)

- Header toàn app và footer ẩn trên `/teach` và mọi route con (`Header/visibility.ts`, `Footer/visibility.ts`).
  So khớp tiền tố có ranh giới `/`, để `/teaching` (đợt 4) không bị ẩn theo.
- Khung `TeachShell` gồm:
  - **Rail trái** rộng cố định, cao bằng vùng cuộn, đứng yên khi cuộn nội dung. Có logo về `/`, các mục của
    `TeachNav` hiện tại (Khoá học, Lớp học, Ngân hàng câu hỏi, Thư viện media, Mức sử dụng), mục đang ở được tô,
    và ở đáy rail: link Thư viện tới `/courses` (owner chốt sau review, vì logo về `/` lại chuyển giáo viên
    về `/teach`) và link Bảng giá (ẩn khi brand `flags.billing: false`, theo luật của `HeaderPricingLink`).
  - **Thanh tiện ích** đầu vùng nội dung: ô tìm kiếm (`HeaderSearchBar`) và `UtilityControls` với
    help, language, notifications, account.
  - Đồng hồ và menu Khám phá **không** có trong khu giáo viên.
- Màn hẹp hơn 900px: rail thành một dải ngang cuộn được ở đầu trang, dưới thanh tiện ích (theo canvas
  `TeacherPhone`).
- `TeachNav` bị thay bởi rail; component dùng chung `SectionNav` giữ nguyên cho admin và account.
- Gốc khung mang `data-mode="teach"`.

## 6. Khung học sinh (`/my-learning/**`)

- Header toàn app ẩn trên `/my-learning` và route con. Footer giữ nguyên.
- Khung `LearnShell` gồm **thanh trên**: logo về `/`, các mục của `MyLearningNav` hiện tại (Đang học, Đã hoàn
  thành, Ghi chú, Chứng chỉ), link Thư viện tới `/courses`, ô tìm kiếm, và `UtilityControls` (help, language,
  notifications, account).
- Màn hẹp hơn 600px: các mục chuyển xuống **thanh tab đáy** cố định 4 mục: Đang học (`/my-learning`),
  Thư viện (`/courses`), Ghi chú (`/my-learning/notes`), Tài khoản (`/account`). Nội dung có khoảng đệm đáy
  bằng chiều cao thanh tab để không bị che, kể cả footer.
- Màn hẹp hơn 600px: đầu vùng nội dung có **dải chip ngang** 4 mục của khu học sinh, để "Đã hoàn thành" và
  "Chứng chỉ" vẫn có lối vào (owner chốt sau review).
- **Trạng thái tạm (owner chấp nhận):** bấm tab "Thư viện" hoặc "Tài khoản" sẽ rời khỏi khung học sinh, vì
  `/courses` và `/account` chưa dùng khung này. Thanh tab biến mất ở hai trang đó cho tới đợt 3 (`/courses`)
  và đợt 5 (`/account`).
- `MyLearningNav` bị thay bởi khung này.
- Gốc khung mang `data-mode="learn"`.
- Admin vào `/my-learning` (AuthGuard cho phép) thấy cùng khung học sinh.

## 7. Token theo vai

- Định nghĩa biến theo `[data-mode="teach"]` và `[data-mode="learn"]`, giá trị lấy từ canvas
  (`le-vo.css` dòng 83–85): `--lh-row` (48 / 64), `--lh-gap` (16 / 28), `--lh-gutter` (32 / 40).
- Đặt trong `MuiCssBaseline` của `theme.ts`. Đợt này chỉ hai khung mới đọc các biến này.

## 8. Font

- Khai Bricolage Grotesque trong `src/app/layout.tsx` (subset `latin`, `vietnamese`, biến `--font-bricolage`),
  thêm vào `ALL_FONT_CLASSES`.
- `nha-nho.ts` đổi `fonts.display` sang `var(--font-bricolage), 'Bricolage Grotesque', system-ui, sans-serif`.
- Baloo 2 vẫn được khai vì Hộp màu dùng nó. Sửa comment đầu file `nha-nho.ts` và `docs/design_philosophy.md` mục font.

## 9. Hoa văn chừa cột nội dung

- Lớp hoa văn hiện tại (`body::before`, D-354) thêm `mask-image` để trong suốt ở dải giữa và hiện ở hai lề.
- Dải giữa mặc định rộng `layout.wide + 2 × layout.gutter` (1328px), canh giữa viewport.
- Khung giáo viên dịch tâm dải sang phải theo bề rộng rail, để dải trùng vùng nội dung. Dùng biến CSS, không
  tính bằng JS.
- Màn hẹp hơn dải giữa: hoa văn biến mất, đúng như owner chấp nhận.
- Lựa chọn của người dùng (mẫu, độ đậm, tắt hẳn) và luật `prefers-contrast: more` giữ nguyên.

## 10. Kiểm chứng

- Test đơn vị đủ 4 vai cho `homeFor` và cho từng nơi gọi nó (student, teacher-owner, co-teacher ACCEPTED đi nhánh
  teacher, admin, và role rỗng).
- Test component cho hai khung: mục đang ở, link Bảng giá ẩn theo `flags.billing`, thanh tab chỉ có ở màn hẹp.
- `visibility.test.ts` của header và footer phủ `/teach`, `/teach/x`, `/teaching`, `/my-learning`, `/my-learningx`.
- **File chịu lực bị đụng:** `Header/visibility.ts`, `Footer/visibility.ts`, `app/layout.tsx`. Bắt buộc
  `npm run test:layout` và dán số đo vào Decision Log.
- Thêm vào `e2e/layout` một bất biến cho khung giáo viên: đăng nhập giáo viên, mở một trang `/teach` dài hơn màn
  hình, cuộn, và rail giữ nguyên `top`; vỏ app là phần tử cuộn duy nhất. Không có biến đăng nhập ⇒ test đỏ,
  không được bỏ qua.
- Bộ so ảnh: chạy để ghi lại trang nào đổi; mở ảnh xem từng trang; rồi chụp mốc mới.

## 11. Rủi ro

- Ẩn header trên `/teach` cũng ẩn chỗ đặt `HeaderMobileNav` và menu Khám phá. Giáo viên muốn duyệt thư viện đi
  qua link Thư viện ở đáy rail. Đây là chủ ý của quyết định 1.
- Job `layout-smoke` sau deploy cần secrets `LAYOUT_TEACHER_EMAIL` / `LAYOUT_TEACHER_PASSWORD` (một tài khoản
  giáo viên production có ngân hàng câu hỏi dài hơn màn hình). Thiếu secrets thì test rail đỏ, có chủ đích.
- Rail dùng `position: sticky` trong `app-scroll`. Memory ghi `sticky` chết im lặng nếu tổ tiên có `overflow`
  khác `visible`/`clip`; phải đo bằng trình duyệt.
- Font mới đổi độ rộng chữ, nên tiêu đề dài có thể xuống dòng ở chỗ trước đây vừa một dòng.
