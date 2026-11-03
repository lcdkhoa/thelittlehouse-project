# Revamp UI "Lề vở": thiết kế tổng và đợt 0

- **Ngày:** 2026-11-03
- **Trạng thái:** owner đã chốt hướng (D-433, D-434). Spec này chờ owner duyệt trước khi viết plan.
- **Thiết kế trực quan:** canvas riêng tư của owner, 16 board:
  https://claude.ai/artifact/KNz3hZC6v9bLZFtvGdeQzF
- **Phạm vi chi tiết:** spec này nêu cả sáu đợt ở mức định hướng, và chỉ mô tả đủ để code cho
  **đợt 0**. Mỗi đợt sau có spec riêng.

## 1. Vì sao làm

Hệ màu và skin hiện tại đã tốt. Vấn đề là mọi vai dùng chung một lối vào và một khuôn trang:

- Mọi vai về `/courses` sau đăng nhập (`DEFAULT_ROUTE`). Giáo viên trả tiền gặp trang của học sinh.
- `/teach` ghi "Bảng điều khiển" nhưng là danh sách khoá. Hàng đợi chấm bài nằm dưới bảng lớp ở
  `/teach/classroom`.
- Landing mời khách vào thư viện, nhưng thư viện đẩy khách về `/login`.
- Skin chỉ đổi được màu và font. `ThemeSkin` chưa có trường hình khối, dù comment đầu
  `src/themes/types.ts` ghi "color + font + shadow + shape".

Mục tiêu: giao diện premium, thân thiện cho cả giáo viên và học sinh, chạy trên một bộ token chung,
tuỳ biến theo skin và theo brand white label, khác nhau theo vai, đủ tiếng Việt và tiếng Anh.

## 2. Quyết định đã chốt

| #   | Chủ đề    | Quyết định                                                                                        |
| --- | --------- | ------------------------------------------------------------------------------------------------- |
| 1   | Thư viện  | `/courses`, trang môn và trang cấp học mở cho khách. Khách chỉ đăng nhập khi ghi danh.            |
| 2   | Trang đầu | Học sinh `/my-learning`, giáo viên `/teach`, admin `/admin`. Link chia sẻ và `next` được ưu tiên. |
| 3   | Landing   | Giữ `/` và công tắc hai làn. Thêm `/teaching` cho giáo viên và `/learning` cho học sinh.          |
| 4   | Route     | Tiếng Anh, không dấu, chữ thường, nối gạch ngang (D-434, xem mục 3).                              |
| 5   | Font      | Tiêu đề mặc định đổi sang Bricolage Grotesque. Baloo 2 ở lại skin Hộp màu.                        |
| 6   | Chữ tay   | Playpen Sans chỉ dùng cho điểm và lời giáo viên viết cho học sinh.                                |
| 7   | Thuật ngữ | Giáo viên phụ, học sinh, khoá, chương, Bài tập, Bài kiểm tra, lớp.                                |
| 8   | Hoa văn   | Giữ lựa chọn của người dùng. Hoa văn chỉ vẽ ở vùng trống, không chạy sau chữ.                     |
| 9   | Tích điểm | Chuỗi ngày, XP, huy hiệu hạ xuống ô nhỏ ở cột phụ.                                                |

Quyết định 9 giả định nhóm tuổi chính không phải tiểu học. Owner không nêu nhóm tuổi.

Khái niệm "Lề vở": một đường lề đỏ trên mọi màn hình. Bên trái ghi giờ, điểm, số đếm. Bên phải là
nội dung. Mỗi màn có đúng một nút chính. Chỉ thứ cầm lên được mới có khung.

Năm lớp token, từ rộng tới hẹp: thương hiệu, skin, vai (`data-mode`: learn, teach, admin), khoá học
(skin của chủ khoá), ngôn ngữ.

## 3. Quy tắc route và bản đồ route

**Quy tắc.** Mọi đoạn tĩnh trong `src/app/**`, khoá query và hash viết bằng tiếng Anh, chữ thường,
nối gạch ngang. Tiếng Việt chỉ nằm ở nhãn hiển thị qua i18n.

**Ngoại lệ.** Slug do người dùng đặt là dữ liệu. `src/lib/validation.ts:106` đã ép slug về ASCII.
Tên riêng như `vietqr` được giữ.

**Hiện trạng.** Mọi đoạn tĩnh hiện có đều đạt quy tắc. Không route cũ nào phải đổi tên.

| Route                            | Trạng thái | Việc                                                                     | Đợt |
| -------------------------------- | ---------- | ------------------------------------------------------------------------ | --- |
| `/`                              | Có         | Người đã đăng nhập về trang đầu theo vai.                                | 1   |
| `/my-learning`                   | Có         | Thành trang Hôm nay.                                                     | 3   |
| `/my-learning/schedule`          | Mới        | Lịch của học sinh, gom hạn nộp và buổi học.                              | 3   |
| `/my-learning/completed`         | Có         | Gộp vào danh sách khoá, giữ chuyển hướng.                                | 3   |
| `/teach`                         | Có         | Thành trang Hôm nay của giáo viên.                                       | 2   |
| `/teach/courses`                 | Mới        | Nhận danh sách khoá từ `/teach`. Thư mục đã có nhưng chưa có `page.tsx`. | 2   |
| `/teach/grading`                 | Mới        | Hàng đợi chấm bài.                                                       | 2   |
| `/courses` và trang môn, cấp học | Có         | Mở cho khách.                                                            | 3   |
| `/teaching`                      | Mới        | Landing giáo viên, công khai.                                            | 4   |
| `/learning`                      | Mới        | Landing học sinh, công khai.                                             | 4   |

Hai tên `/my-learning/schedule` và `/teach/grading` là quyết định của người viết spec. Spec của đợt
tương ứng được quyền đổi, miễn đúng quy tắc.

## 4. Không làm và điều không được xảy ra

- Không đổi mô hình sản phẩm. Moodle thắng khi mâu thuẫn với Coursera (CLAUDE.md).
- Không thêm tính năng ngoài danh sách ở canvas. Các ý ở mục "Có thể cân nhắc thêm" của board
  **Đã chốt** chưa được duyệt.
- Không thêm chế độ tối (D-157).
- Không cho khách white label tự tải màu hoặc tài sản lên. Brand vẫn do code quản lý (D-154).
- Không viết nội dung tiếng Việt vào đường dẫn.
- Thất bại dù kỹ thuật chạy được: giáo viên mất đường tới một việc đang làm được hôm nay; link cũ
  đã chia sẻ bị gãy; trang học bài mất chiều cao như D-392.

## 5. Ràng buộc từ repo

- **D-379 còn hiệu lực với skin mặc định.** Owner đã chốt giữ nguyên mọi bo góc của Nhà Nhỏ. Skin
  được thêm khả năng đổi hình khối, nhưng giá trị của Nhà Nhỏ không đổi.
- **Hai hệ đơn vị bo góc.** Trong `sx`, MUI nhân số với `shape.borderRadius`, nên `borderRadius: 1`
  là 18px. Trong `style` và `styleOverrides`, số là px thẳng.
- **File chịu lực.** Đụng file trong `scripts/check-layout-guard.ts` thì phải chạy
  `npm run test:layout` và dán số đo vào Decision Log. `app/layout.tsx`,
  `Header/visibility.ts`, `Footer/visibility.ts` đều trong danh sách.
- **Font khai tĩnh.** `next/font` đòi khai ở cấp module trong `app/layout.tsx`. Vì vậy font đi ở
  đợt 1, không đi ở đợt 0.
- **`User.themePreset` lưu id skin dưới dạng chuỗi.** Không đổi id skin nào, kể cả `hoc-vui`.
- **Thi hành (D-435):** agy implement. Controller và reviewer 4 vai đều là Claude Opus effort high.
- **Giới hạn của agy:** agy không chạy app thật. Controller chạy việc 7.7 và `npm run test:layout`.

## 6. Sáu đợt

Mỗi đợt merge và deploy được độc lập. Giáo viên đi trước vì giáo viên là người trả tiền.

| Đợt | Tên                             | Nội dung                                                                                                       | Cổng thêm             |
| --- | ------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------- |
| 0   | Nền token                       | Mục 7.                                                                                                         | So ảnh không đổi hình |
| 1   | Khung, font, lối vào theo vai   | `homeFor(role)`, `data-mode`, font mới, hoa văn vùng trống, AppShell cho teach và learn, thanh tab điện thoại. | `test:layout`         |
| 2   | Bàn giáo viên                   | Hôm nay, Chấm bài, Sổ điểm, `/teach/courses`, Soạn khoá.                                                       | Đủ bốn vai            |
| 3   | Phòng học                       | Hôm nay, Lịch, trình học có lề, thư viện mở cho khách, trang khoá học.                                         | `test:layout`         |
| 4   | Cửa vào và white label          | `/teaching`, `/learning`, onboarding theo vai, dọn tên thương hiệu viết cứng.                                  | `test:layout`         |
| 5   | Tài khoản, thanh toán, quản trị | Áp khung và bảng chuẩn lên các route còn lại.                                                                  | Tuỳ route             |

Điểm đã biết để spec đợt sau không bỏ sót:

- **Đợt 1:** `DEFAULT_ROUTE` đang được dùng ở `app/page.tsx`, `signup/page.tsx`,
  `verify-email/page.tsx`, `onboarding/role/page.tsx`, `teach/questions/page.tsx`.
  `LoginForm.tsx:34` và `RoleSwitchModal.tsx:115` cũng tự chọn đích. Mọi nơi phải đi qua
  `homeFor(role)`.
- **Đợt 2:** `/teach?q=...` đã có thể nằm trong dấu trang. Route cũ phải chuyển tham số lọc sang
  `/teach/courses`. Nhiều breadcrumb và nút `router.push("/teach")` đang hiểu `/teach` là danh sách
  khoá, nên phải rà từng chỗ.
- **Đợt 3:** `src/proxy.ts` phải mở `/courses` trong `PUBLIC_PATHS`. Regex
  `^/courses/[^/]+$` chỉ phủ một đoạn. Cần kiểm tra thêm `AuthGuard` trên từng trang.
- **Đợt 4:** `/teaching` và `/learning` có thanh trên riêng, nên phải thêm vào `isHeaderHidden` và
  `isFooterHidden`, và thêm vào `PUBLIC_PATHS`. Người đã đăng nhập mở hai trang này vẫn xem được
  trang, không bị chuyển hướng, vì đây là địa chỉ để chia sẻ. CTA đổi theo vai.

## 7. Đợt 0: nền token, không đổi hình

**Tiêu chí chính:** skin Nhà Nhỏ không đổi một pixel nào, trừ chữ đã đổi ở việc 7.5.

### 7.1 Skin có hình khối

- Thêm trường bắt buộc `shape` vào `BrandConfig`, và thêm `shape` vào `ThemeSkin`. Bắt buộc theo
  đúng lý do của `background.pattern`: quên khai thì TypeScript báo lỗi.
- `shape.radius` có các khoá `xs`, `sm`, `md`, `lg`, `xl`, `pill`. Cả sáu skin khai đúng giá trị
  hiện tại của `radius` trong `src/styles/brand.config.ts`.
- `src/styles/theme.ts` đọc từ skin ở sáu chỗ đang dùng `radius.*`, gồm `shape.borderRadius`.
- `semanticCssVars` phát thêm `--lh-radius-xs` tới `--lh-radius-pill`.

`SkinThemeProvider` bọc cây con bằng một `ThemeProvider` lồng từ `createThemeSkin(skinId)`. Vì vậy
các số trong `sx` trên trang khoá học theo skin của chủ khoá, không cần cơ chế thêm.

### 7.2 Chữ viết thẳng về token

- Chuyển `borderRadius`, `fontSize`, `boxShadow` viết thẳng về token **chỉ khi giá trị khớp đúng**
  một bậc của thang.
- **Cấm làm tròn sang bậc gần nhất.** Giá trị lệch thang giữ nguyên, và đi cùng đợt thiết kế lại bề
  mặt đó.
- Số trong `sx` của `borderRadius` đã theo `shape.borderRadius`, nên không cần đổi.
- 147 chỗ `` `${tokens.radius.sm}px` `` và dạng tương tự đọc thang tĩnh nên chưa theo skin. Các chỗ
  này khớp thang, nên chuyển sang `var(--lh-radius-*)`.
- **Chỉ chuyển trong giao diện DOM** (`src/app`, `src/components`, trừ `src/app/api`). Không chuyển
  `src/lib`, `src/utils`: chứng chỉ, Excel và email không đọc được biến CSS.
- Số đo cũ của audit (282, 217, 31) và kiểm kê D-379 (421 lần dùng) đếm khác định nghĩa. Dùng số
  của cổng ở 7.3 làm mốc.

### 7.3 Cổng chữ viết thẳng

- Thêm `scripts/check-style-literals.ts`, có `.test.ts` cùng thư mục và một lệnh `test:*`.
- Script đếm giá trị viết thẳng theo file và so với một mốc đã commit. Số đếm chỉ được giảm.

### 7.4 Tương phản đủ mọi skin

- Thêm `nha-nho` vào `SKINS` của `src/themes/skins/skins.test.ts`. Hiện skin mặc định không nằm
  trong danh sách đó.
- **Đo ngày 2026-11-03 trên cả sáu skin:** chữ `dark` trên ramp 50 và 100 đạt 4.5:1 ở mọi màu. Chữ
  `main` thì không: `success` trên ramp 50 chỉ 4.38:1 ở cả Nhà Nhỏ và Hộp màu, còn `warning` chỉ
  khoảng 2.4:1 ở cả sáu skin.
- Vì vậy không đổi giá trị màu nào của skin. Quy tắc mới: chữ trên nền nhạt dùng `.dark`. Test
  khoá cặp `dark` trên ramp 50 và 100 cho cả sáu skin.
- Có 21 chỗ dùng nền ramp 50 hoặc 100. Chỗ nào đang dùng chữ `main` được sửa khi đợt tương ứng làm
  lại bề mặt đó, vì sửa ngay sẽ đổi pixel của Nhà Nhỏ.

### 7.5 Thuật ngữ

- Đổi trong `src/i18n` bản `vi`: `Trợ giảng` và `Đồng giảng` thành `giáo viên phụ`, `học viên` thành
  `học sinh`, `khóa` thành `khoá`, `module` thành `chương`, bỏ chữ `Momentum`.
- Bảng "Các lớp đang dạy" đang liệt kê khoá, nên đổi tên theo đúng thứ nó liệt kê.
- Đổi cùng lượt trong `src/app/help/content/*/*.html` phần `data-locale="vi"`, trong
  `src/components/Landing/content.ts`, và trong chuỗi thông báo viết cứng ở `src/app/api/**`.
- `{module}` và `{modules}` là biến chèn, không được đổi.
- Bản `en` giữ nguyên. Không đổi tên cột, model, biến, comment.
- **`src/components/Legal/content.ts` giữ nguyên.** "Học viên" ở đó là thuật ngữ được định nghĩa
  trong điều khoản. Đổi điều khoản là quyết định riêng của owner.
- Thêm danh sách từ cấm vào cổng i18n để từ cũ không quay lại.

Rủi ro đã biết: test đang so chuỗi tiếng Việt sẽ đỏ (D-350). Sửa theo từ mới, sau khi soát từng test
vẫn kiểm đúng hành vi.

### 7.6 Cổng tên route

- Thêm một test duyệt `src/app/**`, bỏ qua `[...]` và `(...)`, và buộc mọi đoạn khớp
  `^[a-z0-9]+(-[a-z0-9]+)*$`.
- Test này chỉ chứng minh ASCII. Việc đoạn đó có phải tiếng Anh hay không thuộc phần review.
- Kiểm tra file test khớp một project trong `vitest.config.ts`, nếu không nó sẽ không chạy.

### 7.7 Chứng minh không đổi hình

- Chụp ảnh Playwright trước và sau đợt 0 trên cùng một máy, ở 1440px và 390px.
- Danh sách: `/`, `/login`, `/pricing`, `/courses`, `/teach`, `/teach/classroom`, `/teach/questions`,
  `/my-learning`, `/account`, và trình học của khoá `qa-layout`.
- Cố định đồng hồ trình duyệt và che video.
- Sai khác cho phép bằng 0 ở skin Nhà Nhỏ, trừ chữ đã đổi ở việc 7.5.

Vì 7.5 đổi chữ, chạy so ảnh **trước** khi áp 7.5, rồi áp 7.5 như một commit riêng.

### 7.8 Tiêu chí xong

- `npm run lint`, typecheck, `test:i18n`, `test:new-files`, `test:layout-guard`, `npm test`,
  `npm run build` đều xanh.
- So ảnh 7.7 đạt.
- Cả sáu skin đạt 4.5:1 ở cặp `dark` trên ramp 50 và 100.
- `npm run test:layout` xanh, vì `PlayerRail.tsx` là file chịu lực và nằm trong việc 7.2.
- Decision Log có số đo thật. `docs/design_philosophy.md` cập nhật mục hình khối.

## 8. Plan

Đợt 0: `docs/superpowers/plans/2026-11-03-le-vo-phase0-tokens.md`.
