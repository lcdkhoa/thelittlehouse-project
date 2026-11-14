# Khung làm việc v2: rail thu gọn, khung trang chung, Hôm nay giáo viên, soạn khoá, Bàn soạn bài

- **Ngày:** 2026-11-14
- **Trạng thái:** **owner duyệt 2026-11-14** (đã qua builder check; câu §17 đã chốt).
- **Nhánh:** `feat/workspace-v2` (tạo từ `master` sau khi Lề vở lên `prod-v1.11.0-2026`). Chỉ merge khi xong cả epic.
- **Mockup chuẩn (owner đã xem 2026-11-14):** HTML tĩnh trong `docs/superpowers/specs/assets/2026-11-14-workspace-v2/`.
  - `khung-lam-viec.html`: token, nút đăng nhập, rail mở/thu gọn, Hôm nay giáo viên, tiêu đề soạn khoá, trang Người dùng
    của admin, biểu đồ bề rộng, bảng 73 route.
  - `ban-soan-bai.html`: Bàn soạn bài đủ 6 loại bài, hộp thoại cấu hình, ba mốc màn hình.
  - Bản trực tuyến (riêng tư): `https://claude.ai/artifact/5csFd8S8sDmr6sGtNDXGDd` và
    `https://claude.ai/artifact/CsAjAzEXVgcZk5FdmmvqiN`. Mở file trong repo bằng trình duyệt là đủ; màu trong mockup viết
    thẳng chỉ để minh hoạ, code phải đọc token.
- **Mẫu tham khảo của owner ("PC"):** repo `D:\local_repo\360f-port-control`, sidebar ở `src/components/layout/Sidebar/`,
  khung trang ở `src/components/layout/Container/Page/index.tsx`. Chỉ tham khảo cách làm, không chép số đo (§5.1).

## 1. Vì sao làm

Owner góp 7 nhận xét sau khi Lề vở lên production. Mỗi nhận xét có nguyên nhân đo được trong code:

| #   | Nhận xét của owner                  | Nguyên nhân trong code                                                                                                                                                                                                                                                                                           |
| --- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Nút Đăng nhập thấp hơn các nút khác | `HeaderAuth.tsx:86` dùng `Button size="small"` (≈31px, chữ đậm 700, padding 18px, bo 12px). Ô bên cạnh là 36×36, bo 10px (`UtilityControls.tsx:52`).                                                                                                                                                             |
| 2   | Sidebar không thu gọn được          | `TeachShell.tsx:18` rộng cứng 240px. `AdminShell.tsx:22` là một bản rail riêng. `LearnShell.tsx` không có rail mà dùng tab ngang trên đầu.                                                                                                                                                                       |
| 3   | Hôm nay giáo viên "gớm"             | `TeacherToday.tsx` xếp 4 mục dọc ngăn bằng `Divider`; số 0 trông như số thật; tên khoá in hoa vì dữ liệu nhập hoa.                                                                                                                                                                                               |
| 4–5 | Bề rộng trang thòi thụt             | Toàn app có 8 bề rộng: MUI `sm` 600, 70ch, 720, 1080, 1280, 1400 (`GradingDesk.tsx:650`), 1600 (catalog), không giới hạn (`AdminOverviewView.tsx:336`, `HealthView.tsx:158`, `ErrorDetailView.tsx:191`). Soạn khoá và soạn bài tự viết `<main maxWidth 1280>` (`CourseEditor.tsx:648`, `LessonEditor.tsx:1869`). |
| 6   | Tiêu đề soạn khoá "như bùi nhùi"    | `CourseAuthorBar.tsx` + dòng slug + thanh hành động (`CourseEditor.tsx:696-773`) + dải thống kê (`CourseEditor.tsx:784-840`): 4 tầng, 7 nút; "Cài đặt khoá" và "Cài đặt chung" trùng nghĩa.                                                                                                                      |
| 7   | Trang soạn bài rối và hẹp           | `LessonEditor.tsx:1871` giới hạn 1280px; lưới `300px minmax(0,1fr)` (`:1912`); mục lục có gutter 72px (`CourseOutlineRail.tsx:12`) nên tên bài chỉ còn ≈196px. Ô soạn ≈820px ở màn 1440. Thanh công cụ 28 nút, gãy 2 hàng.                                                                                       |

## 2. Quyết định owner đã chốt (2026-11-14)

| #   | Chủ đề                    | Quyết định                                                                                           |
| --- | ------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | Phạm vi rail mới          | Áp cho **cả ba vai**: giáo viên (`/teach`), quản trị (`/admin`), học sinh (`/my-learning`).          |
| 2   | Nút đăng nhập             | **Bản A**: viền, cao 36px, bo 10px, hoà vào hàng ô điều khiển.                                       |
| 3   | Nút "Công khai khoá"      | **Bỏ khỏi trang soạn bài.** Công khai làm ở trang soạn khoá.                                         |
| 4   | Nhãn nhóm rail Quản trị   | Đổi từ chữ hoa mono sang **chữ thường** như rail giáo viên.                                          |
| 5   | Cấu hình bài học          | **Hộp thoại** (không còn ngăn kéo, không ngăn dính).                                                 |
| 6   | Bố cục hộp thoại cấu hình | **Giữ cột trái** chọn mục.                                                                           |
| 7   | Bài trước / Bài sau       | **Thêm** lối "Bài trước / Bài sau" ở cuối giấy soạn bài.                                             |
| 8   | Mức bám mockup            | Bám sát mockup (luật chung, memory `ui-must-match-mockup`): bố cục, khoảng cách, cỡ chữ, vị trí nút. |

## 3. Không làm

- Không bảng DB mới, không migration, không API ghi mới, không đổi quyền. Mọi route vẫn qua `AuthGuard` và
  `requirePermission`/`requireAdmin` như hiện tại.
- Không đổi trang ngoài ba khu có rail: landing, catalog `/courses*`, trang khoá học, trình học `/courses/[slug]/learn`,
  `/account*`, thanh toán, xác thực, `/help`, pháp lý, `/verify*` giữ nguyên bề rộng và khung. Riêng nút Đăng nhập trên
  header chung có đổi (§8).
- Không đổi trình soạn câu hỏi (`QuizEditor`), bảng cấu hình bài tập (`AssignmentConfigPanel`), các hộp thoại chọn
  video/audio/ngân hàng/nhập JSON, `AttachmentManager`. Chỉ đổi khung bao quanh.
- Không đếm số bài chờ chấm lên rail giáo viên (mockup vẽ số "92" cạnh "Hôm nay"). Việc đó cần thêm một truy vấn ở mỗi
  lần tải trang `/teach/*`; để epic sau. Rail admin giữ badge đang có (`getAdminBadges`).
- Không gán phím tắt thu gọn rail (Ctrl+B trùng phím in đậm của trình soạn).
- Không đổi dữ liệu người dùng nhập: tên khoá/chương in hoa vẫn hiện in hoa; không `text-transform`.
- **Thất bại dù chạy được:** một hành động hiện có biến mất hoặc đổi hành vi (lưu nội dung, tự động lưu, cảnh báo rời trang
  khi chưa lưu, xoá bài, đổi chương, khoá truy cập, quy tắc hoàn thành, chọn/đổi video và audio, câu hỏi trong video, tệp
  đính kèm, sáu hộp thoại của soạn khoá, xem như học sinh); link cũ mở ra trang khác trước; rail nháy từ mở sang thu gọn khi
  tải trang; một trang trong ba khu còn bề rộng khác 1440px (trừ biến thể đã định ở §7); trang đúng chức năng nhưng lệch
  mockup.

## 4. Token bố cục mới

Thêm vào khối CSS toàn cục trong `src/styles/theme.ts` (cạnh `--lh-pattern-band`), kèm hằng số TypeScript tương ứng để code
TS đọc chung một nguồn (vị trí hằng số do builder chọn, ví dụ mở rộng `layout` trong `src/styles/brand.config.ts`).

| Token                   | Giá trị                       | Dùng cho                                  |
| ----------------------- | ----------------------------- | ----------------------------------------- |
| `--lh-rail-w`           | 248px                         | Rail mở (đang 240px)                      |
| `--lh-rail-w-collapsed` | 72px                          | Rail thu gọn                              |
| `--lh-topbar-h`         | 64px                          | Thanh trên của shell (giữ số đo hiện tại) |
| `--lh-control-h`        | 36px                          | Mọi nút, ô tìm, toggle trên thanh trên    |
| `--lh-nav-row`          | 40px                          | Một dòng trong rail                       |
| `--lh-page-max`         | 1440px                        | Bề rộng tối đa của mọi trang có rail      |
| `--lh-page-pad`         | 32px ≥1200 · 24px ≥900 · 16px | Padding ngang của trang                   |

- `--lh-row` hiện chỉ có giá trị cho `data-mode="teach"` và `"learn"` (`theme.ts:283,288`); rail admin đang đọc nó mà không
  có giá trị. Rail mới dùng `--lh-nav-row`, không dùng `--lh-row`.
- Dải hoa văn nền: `--lh-pattern-band` đổi thành `calc(var(--lh-page-max) + 2 * var(--lh-page-pad))`; `--lh-pattern-shift`
  bằng nửa bề rộng rail đang hiện (124px khi mở, 36px khi thu gọn, 0 khi rail ẩn dưới 900px) cho **cả ba** khu, không chỉ
  `teach` như `theme.ts:277-280` hiện nay. Đo lại bằng mắt ở 1440 và 1920 rằng tâm dải hoa văn trùng tâm cột nội dung.

## 5. Rail chung

### 5.1 Một component cho ba shell

- Tạo một rail dùng chung (ví dụ `src/components/AppShell/AppRail.tsx`). `TeachShell`, `AdminShell`, `LearnShell` cùng dùng
  nó, chỉ truyền danh sách nhóm/mục khác nhau. Bỏ phần rail tự viết trong `TeachShell` và `AdminShell`; bỏ tab ngang trên
  đầu của `LearnShell` ở màn ≥900px.
- Số đo theo mockup, không theo Port Control: Port Control dùng 290/88px, chuyển 400ms và giấu nút thu gọn ở mép rail, chỉ
  hiện khi rê chuột. App này ít mục hơn và có người dùng màn cảm ứng, nên chọn 248/72px, 200ms, nút luôn hiện.

### 5.2 Giải phẫu

- **Đầu rail:** cao 64px (bằng thanh trên), logo 34px + tên brand (Bricolage 600, 15px). Thu gọn: chỉ logo, căn giữa.
- **Nhóm:** nhãn chữ thường, 12px, đậm 600, màu `text.secondary`; khoảng 14px trên, 6px dưới. Nhóm đầu không có khoảng trên.
  Thu gọn: nhãn thành vạch ngang 20px × 1px (màu ramp neutral 300 qua theme, đậm hơn `divider` một bậc), căn giữa; nhóm
  đầu không có vạch.
- **Mục:** cao 40px, padding ngang 12px, khoảng cách icon–chữ 12px, icon 18px, chữ 14px đậm 500. **Bo góc lấy cùng nguồn
  với ô điều khiển trên thanh trên**: `utilityControlBoxSx.borderRadius` (`UtilityControls.tsx:52-59`, hiện viết cứng
  `"10px"`). Đưa giá trị đó thành một hằng dùng chung, để rail, nút Đăng nhập và ô điều khiển luôn cùng một bo góc. Không
  thêm token `--lh-radius-*` mới (không có `--lh-radius-ctl`). Hover: `action.hover`. Đang chọn: nền `action.selected`, chữ `primary.dark` đậm 600, vạch 3px màu
  `primary.main` dính mép trái rail (bo hai góc phải 3px, cách trên/dưới 9px).
- **Badge (chỉ admin):** pill son ở cuối dòng khi mở; chấm son 8px viền giấy ở góc trên phải icon khi thu gọn.
- **Đáy rail:** viền trên 1px; các mục phụ (giáo viên: "Thư viện khoá học" `/courses`, "Bảng giá" `/pricing` theo điều kiện
  hiện có ở `TeachShell.tsx:276-365`; học sinh: "Thư viện khoá học"; admin: không có mục phụ) màu chữ phụ; cuối cùng là nút
  **"Thu gọn" / "Mở rộng"** với icon hai mũi tên, xoay 180° khi thu gọn.
- **Thu gọn:** chỉ còn icon. Tooltip bên phải hiện khi rê chuột **và** khi focus bàn phím, nội dung là nhãn mục.
- **Chuyển:** bề rộng 200ms `cubic-bezier(0.2, 0.8, 0.2, 1)` (`motion.base` + `motion.ease`); tắt khi
  `prefers-reduced-motion`.

### 5.3 Nhóm và mục từng vai

- **Giáo viên:** "Dạy học" (Hôm nay `/teach`, Khoá học `/teach/courses`, Lớp học `/teach/classroom`) · "Học liệu" (Ngân hàng
  câu hỏi `/teach/questions`, Thư viện media `/teach/multimedia`) · "Gói của tôi" (Mức sử dụng `/teach/usage`). Giữ quy tắc
  sáng mục hiện tại (`TeachShell.tsx:32-46`: `/teach` khớp chính xác; "Khoá học" sáng cả ở `/teach/lessons/*`).
- **Quản trị:** giữ nhóm và mục của `admin-nav-items.ts:30-110`, chỉ đổi kiểu nhãn nhóm (§2 #4).
- **Học sinh:** "Học tập" (Hôm nay `/my-learning`, Lịch `/my-learning/schedule`, Ghi chú `/my-learning/notes`, Chứng chỉ
  `/my-learning/certificates`); đáy rail "Thư viện khoá học" `/courses`. Nhãn dùng khoá i18n đang có `myLearning.tabs.*`.
- Nhãn nhóm mới cần khoá i18n ở cả `vi.ts` và `en.ts`.

### 5.4 Nhớ trạng thái

- Lưu lựa chọn mở/thu gọn trong **cookie** (tên do builder chọn, `path=/`, 1 năm, `SameSite=Lax`), không dùng localStorage.
  Layout server (`teach/layout.tsx`, `admin/layout.tsx`, `my-learning/layout.tsx`) đọc cookie và truyền trạng thái ban đầu
  vào shell, để HTML server vẽ đúng ngay. **Rail không được nháy** từ mở sang thu gọn khi tải trang.
- Một cookie chung cho ba khu (một người có thể vừa là giáo viên vừa vào `/my-learning`).
- **Trang soạn bài tự thu gọn** rail khi pathname khớp `/teach/lessons/[id]` và không ghi đè cookie. Ở trang đó nút "Mở
  rộng" vẫn bấm được và mở rail tạm thời cho tới khi rời trang. (Mockup khoá nút ở trang soạn bài; quyết định của người viết
  spec: cho mở tạm, vì khoá nút mà không giải thích là cụt đường.)

### 5.5 Màn hẹp

- **≥900px (`md`):** rail hiện, mở hoặc thu gọn theo cookie.
- **<900px:** rail ẩn. Giáo viên và admin: nút menu ở đầu thanh trên mở rail dạng `Drawer` tạm thời (bản mở 248px, có nhãn),
  như `AdminShell.tsx:182,318` đang làm. Bỏ hàng tab cuộn ngang của `TeachShell` ở xs.
- **Học sinh <900px: giữ nguyên điều hướng di động hiện có** của `LearnShell`: tab ngang trên đầu ở 600–899px, hàng chip
  `learn-mobile-chips` (`LearnShell.tsx:203-264`) và thanh tab đáy `data-tabbar` (`:269-320`) ở <600px. Không thêm drawer cho
  học sinh. Rail học sinh chỉ có từ 900px.
- `Drawer` dùng `slotProps.paper` (MUI 9).

### 5.6 File chịu lực

`TeachShell.tsx`, `LearnShell.tsx`, `AdminShell.tsx`, `styles/theme.ts` đã có trong `scripts/check-layout-guard.ts`
(`LOAD_BEARING`). Thêm file rail mới và file `AppPage` vào danh sách đó. Bắt buộc `npm run test:layout` và dán số đo vào Decision Log (§12).

## 6. Thanh trên của shell

- Cao 64px, padding ngang bằng `--lh-page-pad`, nền như hiện tại.
- Trái: **đường dẫn** (breadcrumb) của trang hiện tại, chữ 13.5px; mục cuối đậm 600 màu chữ chính, cắt "…" khi dài; các mục
  trước là link. Trang không khai đường dẫn thì hiện nhãn mục rail đang sáng.
- Phải, cách nhau 12px: ô tìm 240px (thu từ vị trí trái hiện tại), trợ giúp, VI/EN, chuông, avatar. Mọi ô cao 36px.
- Đường dẫn chuyển khỏi thân trang lên đây để **tiêu đề mọi trang đứng cùng một độ cao**, có hay không có trang cha.
  `PageHeader` hiện nhận prop `breadcrumbs` (`src/components/PageHeader/index.tsx:22`); trang tiếp tục khai đường dẫn qua
  khung trang (§7), khung trang đưa nó lên thanh trên.
- **Ràng buộc 1:** đường dẫn phải có trong HTML server (không nháy, không nhảy bố cục). Context React đặt giá trị trong
  `useEffect` **không** đạt ràng buộc này.
- **Ràng buộc 2 — giữ cảnh báo rời trang:** hôm nay đường dẫn của soạn khoá và soạn bài đi qua `requestLeave`
  (`CourseEditor.tsx:669`, `LessonEditor.tsx:1884-1897`). Trên thanh trên, bấm link đường dẫn khi trang đang có thay đổi chưa
  lưu vẫn phải mở hộp thoại rời trang hiện có. Vì vậy trang phải đăng ký được một hàm chặn rời trang (client) cho shell, nên
  parallel route thuần server một mình không đủ. **Link trong rail** cũng đi qua cùng hàm chặn đó khi trang đã đăng ký (hôm
  nay link rail bỏ qua cảnh báo, `TeachShell.tsx:238`, nên bấm rail lúc đang soạn là mất nội dung chưa lưu).
- Cơ chế cụ thể do builder chọn và nêu trong plan, kèm cách kiểm hai ràng buộc.

## 7. Khung trang chung `AppPage`

- Component mới (ví dụ `src/components/AppPage/`) cho **mọi trang trong ba shell**. Dựng trên `PageHeader` hiện có thay vì
  viết header mới (luật dùng lại component). Nếu `PageHeader` thiếu thứ cần, **mở rộng nó** (owner duyệt spec này = duyệt mở
  rộng `PageHeader`). `AdminPageHeader.tsx` (136 dòng) gộp vào `PageHeader`/`AppPage`, không giữ hai header.
- **`AppPage` vẽ `<main>`; shell không vẽ.** (Sửa khi viết plan đợt 1: `TeachShell` và `LearnShell` hôm nay cố ý không bọc
  `<main>`, có test F1 chốt; trang tự vẽ qua `PageContainer`/`<Box component="main">`. Giữ quy ước đó.) Chỉ `AdminShell`
  phải bỏ `<Box component="main">` ở `AdminShell.tsx:397-406`, vì nó cùng `PageContainer` tạo hai `<main>` lồng nhau.
- `PageContainer` giữ nguyên cho các trang ngoài shell.

### 7.1 Biến thể

| Biến thể    | Bề rộng                                                              | Đầu trang                  | Cuộn                 | Dùng cho                                                                                                             |
| ----------- | -------------------------------------------------------------------- | -------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `list`      | tối đa 1440px, canh giữa trong cột nội dung, padding `--lh-page-pad` | có                         | cả trang             | mặc định: Hôm nay, danh sách, lớp học, ngân hàng, media, mức sử dụng, mọi trang admin, mọi trang học sinh, soạn khoá |
| `form`      | khung 1440px như `list`; **thân** tối đa 720px, canh **trái**        | có, đúng vị trí của `list` | cả trang             | `/teach/transfers/[id]`, nhánh `InviteAcceptanceView` của `/teach/courses/[id]`                                      |
| `workbench` | tràn hết bề ngang cột nội dung, cao = màn hình trừ thanh trên        | không có đầu trang chung   | từng vùng cuộn riêng | `/teach/lessons/[id]`, `/teach/grading/[lessonId]`                                                                   |

- **Đầu trang (`list`, `form`):** padding trên 28px, dưới 48px. Đầu trang cao tối thiểu 64px: trái là tiêu đề (Bricolage
  600, dùng biến thể `h3` của theme — 27px, mockup vẽ 26px; không viết cỡ chữ cứng — `text-wrap: balance`; **không eyebrow**,
  vì dòng eyebrow có/không làm tiêu đề lệch độ cao giữa các trang) và mô tả (14px, `text.secondary`, tối đa 72ch); phải là nhóm nút hành động căn đỉnh.
  Hàng công cụ (tìm, lọc, tab) nếu có thì cách đầu trang 20px.
- Thứ tự route và biến thể đầy đủ ở bảng route trong `khung-lam-viec.html` (mục "73 route"). Bốn route chuyển hướng không
  đổi. Trong `classroom/[courseId]/layout.tsx`, khung trang đặt **một lần** ở layout.
- `GradingDesk` đổi sang `workbench` nhưng giữ bố cục bên trong; chỉ bỏ `maxWidth 1400` và padding riêng.

## 8. Nút Đăng nhập (header chung)

`HeaderAuth.tsx:86-95`: cao `--lh-control-h` (36px), padding ngang 12px, khoảng icon–chữ 6px, bo góc cùng hằng với ô điều khiển
(§5.2), viền 1px như ô bên cạnh, chữ `--lh-text-md` (14px) đậm 600, icon `LogInIcon` 16px giữ nguyên (luật chữ hành động kèm icon). Biến thể viền, nền
giấy. Đo ở 1440 và 390 rằng đỉnh/đáy nút trùng đỉnh/đáy ô VI/EN.

## 9. Hôm nay giáo viên (`/teach`)

Theo màn "Hôm nay" trong `khung-lam-viec.html`. Dữ liệu chỉ lấy từ `getTeacherToday` hiện có; không thêm truy vấn.

- **Đầu trang (`AppPage`):** tiêu đề "Hôm nay"; mô tả "Thứ Bảy, 14 tháng 11. Có N bài chờ chấm." (N =
  `toGrade.total`; không nêu số bài học vì hàng chờ chỉ lấy 5 dòng, `teacher-today.ts:88`); nút chính **"Chấm bài chờ lâu nhất"** (icon bút) trỏ `toGrade.firstTarget`.
  `getSubmittedLessonsQueue` đã sắp theo bài nộp sớm nhất (`teacher-hub.ts:290-292`) nên `firstTarget` đúng là bài chờ lâu
  nhất. Không có bài chờ thì không hiện nút.
- **Dải 4 ô đếm** (một khối viền, 4 ô ngăn bởi đường kẻ dọc, không phải 4 thẻ): Chờ chấm (`toGrade.total`), Đã trả chờ sửa
  (`returned`), Quá hạn chưa nộp (`overdue`), Cảnh báo liêm chính (`integrity`). Mỗi ô là link tới `/teach/classroom?inbox=`
  `toGrade|returned|overdue|integrity` (các link hiện có ở `TeacherToday.tsx:165,309,341,386`). Số 0 màu `text.disabled` và
  dòng phụ "Không có …"; Chờ chấm > 0 màu `primary.dark`; Đã trả > 0 màu `warning.dark`.
- **Hai cột** (1.75fr / 1fr, khoảng 20px; dưới 900px xếp một cột):
  - Trái, thẻ **"Hàng chờ chấm"**: mỗi dòng dùng `MarginRow` (lề đỏ): lề trái là số bài (Bricolage 600, 22px) + chữ "bài";
    giữa là tên bài (đậm 600) và dòng phụ "Chờ X ngày/giờ, <tên khoá>" (X tính từ `oldestSubmittedAt` so với `now`, chữ
    `warning.dark` khi ≥ 2 ngày); phải là nút nhỏ "Chấm" trỏ `/teach/grading/<lessonId>`. Đầu thẻ có link "Xem tất cả" tới
    `?inbox=toGrade`.
  - Phải, thẻ **"Buổi học trực tiếp"**: danh sách `live` như hiện tại; rỗng thì hiện "Chưa có buổi nào sắp tới. Lên lịch trong
    trang lớp học." + nút "Mở Lớp học" `/teach/classroom`. Dưới đó thẻ **"Cần xem lại"**: ba dòng returned/overdue/integrity
    với số ở phải.
- `StarterChecklist` và nhánh "chưa có khoá" giữ nguyên như hiện tại, nằm trên dải ô đếm.

## 10. Tiêu đề soạn khoá (`/teach/courses/[id]`)

Theo màn "Soạn khoá" trong `khung-lam-viec.html`. Chỉ đổi phần trên builder; builder chương trình và rail phải 296px giữ
nguyên.

- Đường dẫn trên thanh trên: "Khoá học / <tên khoá>". Bỏ nút ghost "Khoá học" của `CourseAuthorBar`.
- **Đầu trang:** tiêu đề = tên khoá (26px, tối đa 2 dòng rồi "…"), ngay sau là chip trạng thái ("Bản nháp" nền rơm nhạt /
  trạng thái khác theo nhãn hiện có). **Một dòng meta** dưới tiêu đề: slug `/courses/<slug>` dạng mã có nút sao chép (cắt
  "…" khi dài), số chương, số bài học, tổng thời lượng, thanh độ hoàn thiện 72px + "x/y bài có nội dung", số lớp đang mở nếu
  `CourseAuthorBar` đang hiện số đó.
- **Ba nút bên phải:** "Cài đặt ▾" (menu), "Xem như học sinh" (secondary, `target=_blank` như hiện tại), "Công khai khoá"
  (primary, khi `isOwner` và khoá đang nháp — giữ điều kiện hiện có; `isOwner` gồm chủ khoá **và admin**,
  `CourseEditor.tsx:427`).
- **Menu "Cài đặt"** gom 6 hộp thoại đang có, giữ nguyên hộp thoại, chỉ đổi lối mở: Thông tin chung (`setInfoOpen`), Tệp của
  khoá học kèm số tệp (`setFilesOpen`) | Lớp học (`setClassroomOpen`), Chứng chỉ (`setCertOpen`), Giám sát thi
  (`setProctorOpen`) | Sao lưu và khôi phục (`setBackupOpen`). Các mục trong `CourseActionMenu` hiện có mà không thuộc 6 mục
  trên thì giữ trong menu này, sau một đường kẻ. Khoá theo gói trong menu (nếu có) dùng `useOwnerFeature` (D-219).
- Bỏ: dòng slug riêng, thanh hành động `Paper`, dải `StatStrip` riêng, nút "Cài đặt khoá" trùng nghĩa.

## 11. Bàn soạn bài (`/teach/lessons/[id]`)

Theo `ban-soan-bai.html`. Biến thể `workbench`; rail app tự thu gọn (§5.4).

### 11.1 Lưới

`mục lục 280px | cột soạn (còn lại)`. Không có cột thứ ba. Mục lục ẩn được (cột soạn chiếm hết). Ở 1440px với rail 72px:
cột soạn ≈1088px, giấy 960px.

### 11.2 Mục lục khoá

Thay `CourseOutlineRail.tsx`, vẫn đọc `outline` từ `buildCourseOutline` (`teach/lessons/[id]/page.tsx:97`).

- Cuộn riêng; phần đầu và nút "Thêm chương" ở đáy dính.
- **Đầu:** link "Về trang khoá học" (icon mũi tên trái), tên khoá tối đa 2 dòng, thanh "x/y có nội dung" (lấy từ `readiness`
  đang có).
- **Chương:** nút gập/mở (mũi tên xoay −90° khi gập); dòng nhỏ "Chương N · K bài" (11.5px, đậm 600, chữ phụ) trên tên chương
  (13px, đậm 600). Chương chứa bài đang mở luôn mở khi vào trang.
- **Nhóm (Section, D-410):** `buildCourseOutline` trả chương → nhóm → bài (`outline.ts`), và rail hiện tại có in tên nhóm
  (`CourseOutlineRail.tsx:105-111`). **Giữ tên nhóm**: một dòng chữ phụ 12px đậm 600, thụt 28px, phía trên các bài của nhóm.
  Nhóm không tên (`title: null`) không có dòng này. (Mockup không vẽ nhóm vì khoá mẫu không có nhóm.)
- **Bài:** một dòng, thụt 28px: ô icon loại bài 22px (màu từ `--lh-lesson-*`), tên bài cắt "…", chấm rơm 7px nếu chưa có nội
  dung (thay chip cảnh báo hiện tại). Bài đang mở: nền `action.selected`, chữ đậm 600. Bỏ gutter 72px và chip loại bài.
- **Ổ khoá:** icon ổ khoá 14px màu chữ mờ đặt **ở đúng cấp đặt khoá** (D-410): trên dòng chương nếu module bị khoá, trên dòng
  nhóm nếu nhóm bị khoá, trên dòng bài nếu chính bài bị khoá. Không lặp ổ khoá xuống cấp con. `OutlineLesson` hiện không có
  trường khoá (`outline.ts:5-11`): thêm trường "có khoá" (boolean) cho chương, nhóm, bài vào `buildCourseOutline`, suy từ dữ
  liệu khoá trang đã tải. Không thêm truy vấn mới nếu dữ liệu đó đã có trong `course.modules`; nếu chưa có, plan nêu trường
  cần thêm vào select.
- Mỗi chương có "Thêm bài"; đáy có "Thêm chương". Hành vi hai nút giữ nguyên.
- Bấm bài khác khi đang có thay đổi chưa lưu ⇒ hộp thoại rời trang hiện có (`confirmLeave`).
- Nhớ trạng thái ẩn/hiện mục lục và gập chương theo giáo viên (localStorage, đây là tiện ích từng máy).

### 11.3 Đầu bài (cao tối thiểu 64px, nền giấy, viền dưới)

Trái → phải: nút ẩn/hiện mục lục (icon, `aria-pressed`) · ô icon loại bài 34px · tên bài (Bricolage 600, 20px, một dòng
"…") trên dòng "Loại bài · Chương N · Tên chương" · trạng thái lưu (§11.6) · nút "Lưu" · vạch ngăn · "Xem như học sinh"
(giữ đích `ExternalLinkIcon` hiện tại) · "Cấu hình" (mở hộp thoại §11.7, `aria-haspopup="dialog"`).

**Bỏ khỏi trang này:** `CourseAuthorBar` (tiêu đề khoá, "Cài đặt khoá", "Xem như học sinh" của khoá, **"Công khai khoá"**),
tiêu đề h5 "Nội dung bài học", dải `StatStrip`.

### 11.4 Thanh định dạng (`src/components/BlockEditor/Toolbar.tsx`)

Một hàng, dính đầu cột soạn với bài đọc và thảo luận; với các loại khác, thanh nhỏ nằm trong từng ô soạn "Hướng dẫn" như
hiện nay. Từ 28 nút còn 17 chỗ bấm, thứ tự:

Hoàn tác, Làm lại | **"Đoạn văn ▾"** (Đoạn văn, H1, H2, H3) | In đậm, In nghiêng, Gạch ngang, Mã trong dòng, Màu chữ, Tô nền
(hai nút `ColorMenu` như hiện tại, `Toolbar.tsx:195` — **không** gộp, để khỏi sửa component dùng chung), Công thức
(`MathButton`, giữ nguyên gate hiện có) | Danh sách chấm, Danh sách số, Trích dẫn, **Căn lề ▾** (trái/giữa/phải) | Ảnh,
**"Chèn ▾"** (Video, Bảng, Khung ghi chú, Khối mã, Đường kẻ ngang, — , Nhúng nội dung ngoài có ổ khoá theo gói như hiện tại) |
khoảng trống | **"⋯"** (Chỉ số dưới, Chỉ số trên).

- **Không thêm lệnh mới.** Mockup có mục "Công thức riêng dòng" trong "Chèn"; bỏ mục đó vì toolbar hiện không có lệnh chèn
  `mathBlock` (`MathButton.tsx:33` chỉ chèn `mathInline`).
- Mọi lệnh hiện có phải còn bấm được. Phím tắt Tiptap giữ nguyên.
- Nút có trạng thái bật (B đang bật…) dùng nền `action.selected`.
- Dưới 900px thanh cuộn ngang trong chính nó, không làm trang cuộn ngang.

### 11.5 Giấy

- Nền cột soạn `background.body` (lanh đậm hơn), padding 24/28px. Giấy trắng tối đa 960px, bo 12px, bóng nhẹ, padding 40/56px
  (16px dưới 600px, không bo).
- Nội dung trên giấy theo loại bài (bảng ở `ban-soan-bai.html` mục "Sáu loại bài"):
  - **Bài đọc:** `BlockEditor` nội dung bài.
  - **Video:** ô Hướng dẫn · Video (trình xem 16:9 **tràn giấy**, bỏ `maxWidth: 640` ở `LessonEditor.tsx:1676`; hàng nguồn:
    chip nguồn, URL dạng mã, "Sao chép", "Đổi video") · Câu hỏi trong video: **`QuizEditor videoMode` giữ nguyên**
    (`LessonEditor.tsx:1709`), chỉ đặt vào giấy dưới tiêu đề mục. Không làm trục thời gian trong mockup (§17). Các nút gọi đúng hàm
    hiện có.
  - **Audio:** ô Hướng dẫn · Tệp âm thanh (bỏ `maxWidth: 640` ở `:1723`) · Lời thoại · Câu hỏi khi nghe.
  - **Bài kiểm tra:** `QuizEditor` giữ nguyên bên trong giấy.
  - **Thảo luận:** `BlockEditor` đề thảo luận + dòng giải thích hiện có (`teach.lesson.discussionInfo`).
  - **Bài tập:** ô Hướng dẫn làm bài · `AssignmentConfigPanel` · danh sách câu hỏi, giữ nguyên bên trong.
- **Cuối giấy, mọi loại bài:** "Tệp đính kèm" (`AttachmentManager`), rồi **lối "Bài trước / Bài sau"** (§11.8).
- Cảnh báo bài đọc dài (`teach.lesson.longWarning`) chuyển xuống thanh trạng thái, không còn `ModernAlert` trên giấy.

### 11.6 Lưu

- Trạng thái lưu và nút Lưu chuyển từ đáy `BlockEditor` (`SaveStatus` + nút ở `BlockEditor.tsx` quanh `:269-311`) lên đầu
  bài. Bốn trạng thái: **Đã lưu lúc HH:mm** (chữ `success.main`, icon dấu tích) · **Đang lưu…** (spinner nhỏ) · **Có thay đổi
  chưa lưu** (chữ `warning.dark`; nút Lưu thành nút chính) · **Lỗi**: "Không lưu được. Kiểm tra kết nối rồi bấm Thử lại."
  (chữ `error.main`; nút đổi chữ "Thử lại").
- Lưu tay **không còn che ô soạn**: bỏ `LoadingOverlay` ở `BlockEditor.tsx:202`; chỉ đổi trạng thái chữ. Tự động lưu đã chạy
  ngầm (`save(silent)`, `BlockEditor.tsx:118-125`), giữ nguyên.
- Ctrl+S đã có trong `BlockEditor`; giữ nguyên.
- Với loại bài có nhiều ô soạn (video, audio, bài tập), trạng thái ở đầu bài là trạng thái gộp của mọi phần **nằm trên
  giấy** (`dirty` gộp ở `LessonEditor.tsx:644` đã có). Nút Lưu ở đầu bài lưu mọi phần trên giấy đang bẩn, mỗi phần qua đúng
  hàm và API nó dùng hôm nay. Nếu hiện tại từng ô có nút lưu riêng, builder nêu trong plan cách gộp; không được làm mất khả
  năng lưu riêng một ô khi ô khác lỗi.
- **Trường trên giấy mà hôm nay `saveMeta` lưu:** lời thoại audio (`audioTranscript`, sửa ở `LessonEditor.tsx:1749`, lưu ở
  `:721`, tính vào `metaDirty` ở `:602`), `audioUrl`, `videoUrl`/`bunnyVideoId` (`:716`). Chúng thuộc **nút Lưu ở đầu bài**,
  không thuộc hộp thoại cấu hình: nút Lưu gọi lưu meta khi các trường này bẩn. Hai PATCH media hiện có (đổi video/audio) giữ
  nguyên.

### 11.7 Hộp thoại "Cấu hình bài học"

Thay `ModernFormDrawer` (`LessonEditor.tsx:1057-1569`) bằng `ModernDialog` (`src/components/ModernDialog/index.tsx`).

- **Kích thước:** rộng 780px (tối đa 100% − 48px), cao cố định 640px (tối đa 100% − 48px), để cột trái không nhảy khi đổi
  mục. Dưới 600px: toàn màn hình, cột trái thành hàng tab cuộn ngang trên đầu thân.
  `ModernDialog` hiện chỉ nhận `maxWidth: Breakpoint` (mặc định `xs`) và tự đặt `maxHeight: calc(100% - 64px)`; không đặt được
  bề rộng/cao cố định hay toàn màn hình theo mốc. **Mở rộng `ModernDialog`** bằng prop tuỳ chọn (tên do builder chọn) cho
  bề rộng, chiều cao và toàn màn hình dưới `sm`; giá trị mặc định giữ hành vi cũ cho mọi chỗ đang dùng. Owner duyệt spec này
  = duyệt mở rộng đó.
- **Đầu:** tiêu đề "Cấu hình bài học"; dòng phụ = ô icon loại bài + "Tên bài · Loại bài"; nút ×.
- **Cột trái 196px**, nền `background.default`: 5 mục như các `DrawerSection` hiện có, đúng thứ tự: Cơ bản
  (`sectionBasic`), Chế độ thi (`teach.quiz.exam.title`, **chỉ bài kiểm tra**), Hoàn thành (`completion.title`), Truy cập
  (`teach.module.accessSection`), Tự động lưu (`autosave.title`). Mỗi mục có icon. Mục đang xem: nền giấy, viền 1px, chữ
  `primary.dark` đậm 600.
- **Thân:** một cột cuộn chứa cả 5 mục nối nhau (giữ nguyên mọi trường, gợi ý và tooltip đang có trong từng
  `DrawerSection`). Bấm mục ở cột trái ⇒ cuộn tới mục đó; cuộn tay ⇒ mục ở cột trái sáng theo; cuộn tới đáy ⇒ mục cuối sáng.
- **Ai lưu trường nào — giữ đúng như hôm nay, không đổi API:**

  | Trường trong hộp thoại                                           | Lưu bởi                                                        | Hành vi trong hộp thoại                                                                                                               |
  | ---------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
  | Cơ bản, quy tắc hoàn thành, ngưỡng, bắt buộc, Truy cập (khoá)    | `saveMeta` ("Lưu cấu hình")                                    | Tính vào "có thay đổi"; "Bỏ thay đổi" khôi phục                                                                                       |
  | Chế độ thi (`timeLimitMin`, pool, trộn), điểm đạt, `maxAttempts` | `QuizEditor` khi lưu bài kiểm tra (`LessonEditor.tsx:228-256`) | Giữ dòng ghi chú hiện có "lưu cùng bài kiểm tra"; **không** tính vào "có thay đổi" của hộp thoại; giá trị giữ trong state như hôm nay |
  | Tự động lưu (bật/tắt, chu kỳ)                                    | ghi localStorage ngay (`:332-338`)                             | Áp ngay; không tính vào "có thay đổi"; không có gì để "Bỏ"                                                                            |

  "Có thay đổi" và chấm rơm chỉ xét hàng đầu. Mở hộp thoại thì chụp lại giá trị hàng đầu; "Bỏ thay đổi" trả về đúng bản chụp
  đó, không đụng tới trường trên giấy (§11.6).

- **Chấm thay đổi:** mục có trường (hàng đầu bảng trên) đã sửa mà chưa lưu hiện chấm rơm 7px ở cột trái.
- **Chân:** trái "Xoá bài học" (nút chữ đỏ, mở hộp thoại xác nhận xoá **đang có** chồng lên trên); phải "Huỷ" và "Lưu cấu
  hình" (gọi đúng hàm lưu meta hiện có, `teach.lesson.saveMeta`). Nút lưu **không bao giờ bị khoá**; lỗi hiện dưới ô sai
  (tầng 1) hoặc banner đầu thân (tầng 2) theo luật báo lỗi 3 tầng, và hộp thoại cuộn tới + focus ô sai đầu tiên.
- **Đóng:** ×, Huỷ, Esc, bấm nền mờ. Còn thay đổi chưa lưu ⇒ không đóng; chân hộp thoại đổi thành dải rơm "Có thay đổi chưa
  lưu." + "Tiếp tục sửa" + "Bỏ thay đổi" (không mở hộp thoại thứ hai). "Bỏ thay đổi" khôi phục giá trị đã lưu rồi đóng.
- **Focus:** mở ⇒ focus ô đầu tiên (Tên bài học); Tab đi vòng trong hộp thoại; đóng ⇒ focus về nút "Cấu hình". Khi hộp thoại
  xác nhận xoá đóng, focus về nút "Xoá bài học".
- Khoá theo gói trong hộp thoại (tự động lưu `autosave.lockedHint`, …) giữ nguyên nguồn: gói của **chủ khoá** qua
  `useOwnerFeature`/`useOwnerLimit` (D-219).

### 11.8 Bài trước / Bài sau

- Hai thẻ cuối giấy: trái "‹ Bài trước" + tên bài; phải "Bài sau ›" + tên bài, căn phải. Mỗi thẻ tối đa 48% bề ngang, tên
  cắt "…".
- Thứ tự = thứ tự phẳng của `outline` (chương theo thứ tự, bài trong chương theo thứ tự), **vượt qua ranh giới chương**. Bài
  đầu khoá: thẻ trái là "Về trang khoá học". Bài cuối khoá: thẻ phải là "Về trang khoá học".
- Link tới `/teach/lessons/<id>`; đi qua cùng cơ chế cảnh báo rời trang khi chưa lưu như mục lục.
- Không cần dữ liệu mới: `outline` đã có trong props của trang.

### 11.9 Thanh trạng thái (cao 32px, đáy cột soạn)

Trái: số liệu theo loại bài, giữ đúng các số `StatStrip` đang tính (`LessonEditor.tsx:970-1050`): bài đọc = số từ, thời gian
đọc, số ảnh; video = thời lượng, nguồn, số câu hỏi trong video; bài kiểm tra = số câu, điểm đạt, giới hạn thời gian; các loại
khác theo số đang có. Sau đó là cảnh báo (bài đọc dài, chưa có câu hỏi) chữ `warning.dark`. Phải: "Tự động lưu mỗi N giây" hoặc
"Tự động lưu đang tắt".

### 11.10 Theo bề rộng

- **≥1280px:** mục lục dính bên trái.
- **900–1279px:** mục lục ẩn mặc định, mở bằng nút trên đầu bài thành ngăn trượt phủ lên cột soạn; chọn bài thì ngăn tự đóng.
- **<900px:** rail thành drawer (§5.5); đầu bài chỉ còn icon cho "Xem như học sinh" và "Cấu hình" (có `aria-label` +
  tooltip); thanh định dạng cuộn ngang; hộp thoại toàn màn hình. Trang không được cuộn ngang ở 390px.

## 12. Test và tiêu chí chấp nhận

- Ngưỡng ~70% coverage code mới (D-234). Test theo **hành vi**, đủ vai (D-213):
  - **Rail:** giáo viên, admin, học sinh thấy đúng nhóm/mục; mục sáng đúng route (gồm `/teach/lessons/*` sáng "Khoá học");
    "Bảng giá" ẩn với học sinh và khi `brand.flags.billing` tắt; badge admin; thu gọn ⇒ tooltip có nhãn khi focus; HTML server
    vẽ đúng trạng thái theo cookie; trang soạn bài tự thu gọn mà không đổi cookie.
  - **AppPage:** trang trong ba shell có đúng một `<main>`; biến thể `form` giữ tiêu đề cùng vị trí với `list`.
  - **Hôm nay giáo viên:** 0 bài chờ ⇒ không có nút chính; số 0 hiện "Không có"; "Chờ X ngày" tính đúng múi giờ VN (đột biến
    dưới `TZ=UTC`); link `inbox` đúng.
  - **Soạn khoá:** "Công khai khoá" chỉ hiện với chủ khoá ở trạng thái nháp, ẩn với đồng giáo viên ACCEPTED và với admin không
    phải chủ? **Không**: hôm nay `isOwner` gồm cả admin (`CourseEditor.tsx:427`, `teach/lessons/[id]/page.tsx:96`), nên admin
    không phải chủ vẫn thấy nút. Giữ nguyên hành vi đó và chốt bằng test **trước** khi đổi: chủ khoá và admin thấy, đồng giáo
    viên ACCEPTED không thấy; 6 mục menu mở đúng 6 hộp thoại.
  - **Bàn soạn bài:** không còn nút "Công khai khoá"; 4 trạng thái lưu; Lưu tay không phủ lớp che; bài trước/sau đúng thứ tự
    phẳng và đúng hai đầu khoá; hộp thoại cấu hình: mở/đóng, chặn đóng khi bẩn, "Bỏ thay đổi" khôi phục, focus trả về, mục
    Chế độ thi chỉ có ở bài kiểm tra, gate gói theo chủ khoá với đồng giáo viên khác gói.
- **Chốt hành vi cũ trước khi giao agy** (memory `pin-unchanged-values-before-delegating`): trước khi tách `LessonEditor.tsx`
  (2190 dòng) và `CourseEditor.tsx` (3152 dòng), viết test chốt các hành vi giữ nguyên ở §3 "Thất bại dù chạy được".
- **Đột biến:** mỗi test mới phải đỏ khi bỏ dòng code nó bảo vệ.
- **Cổng layout (D-393):** `npm run test:layout` xanh; Decision Log ghi số đo: bề rộng ô soạn ở 1440, x-mép trái và y-tiêu đề
  của 3 trang bất kỳ trong mỗi khu (phải bằng nhau), rail 248/72, không cuộn ngang ở 390 cho `/teach`, `/teach/lessons/[id]`,
  `/admin/users`, `/my-learning`.
- **So mockup:** controller chụp 1440 và 390 các màn: Hôm nay GV, soạn khoá, soạn bài (bài đọc + video + hộp thoại mở), Người
  dùng admin, Hôm nay HS; đặt cạnh mockup, rà từng khối. Lệch ⇒ gửi lại implementer.
- `test:new-files`, `test:layout-guard`, lint, typecheck, i18n (vi + en) xanh.

## 13. Rủi ro đã thấy

- Ba shell và `theme.ts` là file chịu lực. Test hình dạng vỏ đỏ là lệnh đi rà mọi bề mặt dựa vào hình dạng cũ, **không** sửa
  assertion cho khớp (D-393 mục 3).
- Đổi ngăn kéo sang hộp thoại làm đỏ test hiện có của ngăn kéo (`LessonEditor.*.test.tsx`). Rà từng test: test chốt hành vi
  (trường, lưu, gate) phải giữ ý nghĩa; chỉ đổi cách mở.
- Hộp thoại xác nhận xoá chồng lên hộp thoại cấu hình: MUI đặt `aria-hidden` cho phần còn lại; kiểm focus và đọc màn hình khi
  đóng lớp trên (memory `proctoring-armed-by-attempt-not-page`: Dialog đang thoát vẫn `aria-hidden` cả app).
- Đưa đường dẫn lên thanh trên (§6) là thay đổi cơ chế cho mọi trang dùng `PageHeader breadcrumbs`; dễ nháy nếu làm bằng
  effect. Plan phải nêu cơ chế và cách kiểm không nháy.
- `PageHeader` cũng được trang `/account*` và catalog dùng (ngoài phạm vi). Mở rộng phải giữ hành vi mặc định cho các trang đó.
- Rail học sinh thay tab ngang: link "Thư viện khoá học" ở đầu `LearnShell` hiện dùng `/courses`; giữ đích này.
- Bỏ `LoadingOverlay` khi lưu tay: người dùng có thể gõ trong lúc request đang chạy. Lần lưu tiếp phải gửi nội dung mới; không
  được đánh dấu "Đã lưu" cho nội dung gõ sau khi request bắt đầu.

## 14. Chia đợt (một nhánh, merge một lần khi xong cả ba đợt)

1. **Đợt 1 — Khung:** token §4, rail chung §5 (ba shell), thanh trên + đường dẫn §6, `AppPage` §7 cho mọi trang trong ba
   shell (trừ hai trang `workbench` làm ở đợt 3 và soạn khoá làm ở đợt 2), nút Đăng nhập §8. `test:layout` bắt buộc.
2. **Đợt 2 — Hôm nay giáo viên §9 + tiêu đề soạn khoá §10.**
3. **Đợt 3 — Bàn soạn bài §11** + `GradingDesk` sang `workbench`. Bắt đầu bằng test chốt + tách file `LessonEditor.tsx`
   (không đổi giao diện), rồi mới đổi giao diện. `test:layout` bắt buộc.

Mỗi đợt một plan riêng (`docs/superpowers/plans/2026-11-14-workspace-v2-phaseN*.md`), thi hành theo D-435/D-440.

## 15. Quyết định của người viết spec (owner rà khi đọc)

- Rail 248/72px, 200ms, nút thu gọn luôn hiện ở đáy rail (khác Port Control 290/88px, 400ms, nút ẩn tới khi rê chuột).
- Nhớ rail bằng cookie (SSR không nháy); một cookie chung ba khu.
- Trang soạn bài tự thu gọn rail nhưng vẫn cho mở tạm (mockup khoá nút).
- Học sinh dưới 900px giữ nguyên điều hướng di động hiện có (tab ngang, hàng chip, thanh tab đáy); rail học sinh chỉ từ 900px.
- Link trong rail cũng đi qua cảnh báo rời trang khi trang soạn đang có thay đổi chưa lưu (hôm nay rail bỏ qua cảnh báo).
- Bo góc rail, nút Đăng nhập và ô điều khiển dùng chung một hằng (hiện 10px viết cứng ở `utilityControlBoxSx`), không theo skin.
- Mục lục giữ tên nhóm (Section); ổ khoá đặt ở đúng cấp đặt khoá; thêm trường "có khoá" vào `buildCourseOutline`.
- Thanh định dạng giữ hai nút màu riêng (không sửa `ColorMenu`); bỏ "Công thức riêng dòng" khỏi "Chèn" vì chưa có lệnh đó.
- Hôm nay giáo viên chỉ nói "Có N bài chờ chấm", không nói số bài học (hàng chờ bị cắt ở 5 dòng).
- Hộp thoại cấu hình: "có thay đổi" và "Bỏ thay đổi" chỉ áp cho trường do "Lưu cấu hình" lưu; chế độ thi, điểm đạt, số lần làm
  vẫn lưu cùng bài kiểm tra; tự động lưu áp ngay. Lời thoại audio và URL video/audio thuộc nút Lưu ở đầu bài.
- Không làm badge "chờ chấm" trên rail giáo viên ở epic này.
- Đường dẫn lên thanh trên; ô tìm thu về 240px bên phải.
- Hộp thoại cấu hình cao cố định 640px; cần mở rộng `ModernDialog`.
- Bài trước/sau vượt ranh giới chương; hai đầu khoá trỏ "Về trang khoá học".
- Trạng thái ẩn mục lục và gập chương nhớ bằng localStorage (tiện ích từng máy).
- `GradingDesk` vào biến thể `workbench` (bỏ `maxWidth 1400`) trong đợt 3.

## 16. Để builder tự quyết

Tên file/component/prop mới, tên cookie, cơ chế đường dẫn trên thanh trên (trong ràng buộc §6), cách tách `LessonEditor.tsx`,
cách gộp nút lưu nhiều ô (trong ràng buộc §11.6), icon cho nhãn mục cấu hình, vị trí hằng số TS của token bố cục.

## 17. Câu hỏi sau builder check — đã chốt

- **Trục thời gian của câu hỏi trong video: KHÔNG làm** (owner chốt 2026-11-14). Giữ `QuizEditor videoMode` nguyên như hiện
  tại. Trục thời gian trong `ban-soan-bai.html` không thuộc phạm vi; khi so mockup, bỏ qua phần đó.
