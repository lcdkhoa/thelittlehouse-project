# Lề vở — Đợt 5b: Khu tài khoản và các trang thanh toán

- **Ngày:** 2026-11-11
- **Trạng thái:** owner duyệt 2026-11-11 (kèm ba câu trả lời ở §11).
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` (mục 2 "Lề vở", mục 6 đợt 5).
- **Dùng lại từ 5a:** `ModernSearchBar`, `ModernFilter`, `ModernPagination` (spec
  `2026-11-11-le-vo-phase5a-shared-toolbar-design.md`, D-445).
- **Mockup đã chốt (owner duyệt 2026-11-11)**, trong `docs/superpowers/specs/assets/2026-11-11-le-vo-phase5/`.
  HTML tĩnh, màu viết thẳng chỉ để minh hoạ:
  - `account-ticket.html`: trang Hồ sơ, hướng B "thẻ có cuống" (giáo viên Premium, giáo viên Free, điện thoại 390px).
  - `subscription-page.html`: trang Gói và thanh toán. Owner chọn **B** (dải tóm tắt + link sang `/pricing`).
  - `account-subpages.html`: Giao diện, Thông báo, Bảo mật.
  - `payment-pages.html`: `/pricing`, `/upgrade`, `/payment/result`.
  - `order-qr.html`: `/order`.
- **Nhánh:** chồng tiếp trên `feat/le-vo-phase2-teacher-desk`. Chỉ merge khi xong cả epic.

## 1. Vì sao làm

- Owner thấy khu tài khoản và thanh toán còn đơn điệu, muốn sang hơn.
- Trang `/account` đang trộn ba việc: hồ sơ, mật khẩu, thiết bị. Mật khẩu và thiết bị là việc bảo mật.
- Bốn trang thanh toán (`/pricing`, `/upgrade`, `/order`, `/payment/result`) mỗi trang một kiểu. Chúng là một luồng,
  nên cần một ngôn ngữ hình chung.

## 2. Quyết định owner đã chốt

| #   | Chủ đề           | Quyết định                                                                                                                        |
| --- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Trang Hồ sơ      | Hướng B "thẻ có cuống". Chỉ thẻ có khung; phần còn lại là các dòng trên lề đỏ.                                                    |
| 2   | Nội dung Hồ sơ   | **Chỉ thông tin tài khoản và PII.** Không hiện số khoá, số học sinh, bài chờ chấm hay bất cứ gì của hồ sơ giảng dạy.              |
| 3   | Icon             | Mọi chữ hành động kèm icon (`docs/design_philosophy.md` §8.2, ghi nhận 2026-11-11).                                               |
| 4   | Trang Gói        | Thẻ gói có cuống + quyền lợi dạng dòng trên lề + **dải tóm tắt ba gói, link sang `/pricing`** (phương án B) + lịch sử thanh toán. |
| 5   | Trang con        | Duyệt mockup Giao diện, Thông báo, Bảo mật.                                                                                       |
| 6   | Trang thanh toán | Duyệt mockup `/pricing`, `/upgrade` (biên lai có cuống), `/payment/result` (con dấu, ba trạng thái), `/order` (QR trên cuống).    |

## 3. Không làm

- Không đổi API, không đổi schema, không đổi logic thanh toán: checkout, giá, quy đổi khi đổi gói, mã giảm giá, hạ gói,
  IPN, polling. Đợt này chỉ đổi bố cục và cách trình bày.
- Không thêm tính năng tài khoản mới. Cụ thể: **không có nút "Đổi email"**; email chỉ đọc (owner chốt, §11 câu 1).
- Không bật MoMo / VNPay. Code hai phương thức đang bị comment chờ đăng ký kinh doanh (`UpgradeForm.tsx:434`). Hai ô
  chỉ hiện mờ, không chọn được (§6.2).
- Không đổi khu quản trị (đợt 5c), không đổi `/my-learning/*`, `/notification`.
- Không đổi các redirect cũ (`/account/certificates`, `/account/notes`, `/account/notifications`, `?tab=`).
- Không thêm chế độ tối. Không màu, cỡ chữ, bo góc viết thẳng (cổng `test:style-literals`).
- Không sửa nợ cũ ngoài phạm vi; chỉ ghi lại (§10).
- **Thất bại dù chạy được:**
  - Một link cũ (`/account?tab=…`, `/account/subscription`, `/account/theme`, `/account/communications`) mở ra trang khác trước.
  - Thương hiệu nhãn trắng (`flags.billing: false`) thấy bất cứ thứ gì về gói hay giá.
  - Học sinh hay admin thấy nút mua gói.
  - Tài khoản Google thuần thấy ô đổi mật khẩu.
  - Một trạng thái đơn (`PENDING`, `PAID`, `FAILED`, `EXPIRED`, `CANCELED`) mất cách hiển thị đang có.

## 4. Khung chung

### 4.1 Thanh tab của khu tài khoản

- Thứ tự: **Hồ sơ · Gói và thanh toán · Giao diện · Thông báo · Bảo mật**. Vẫn dùng `SectionNav` qua `AccountNav`.
- "Gói và thanh toán" chỉ hiện khi `flags.billing` (như hiện tại). Giao diện hiện cho mọi thương hiệu (D-356 A1).
- Nhãn mới qua i18n vi + en: "Gói và thanh toán" (thay "Gói dịch vụ"), "Thông báo" (thay "Tùy chọn thông báo"),
  "Bảo mật" (mới). Icon tab Bảo mật lấy glyph có sẵn (`LockIcon` hoặc `KeyIcon`).
- Điện thoại 390px: nhãn "Gói và thanh toán" rút thành "Gói" (mockup `account-ticket.html`, khung điện thoại).

### 4.2 Hai khối hình dùng chung (component mới)

Đã grep `src/components/`: chưa có component nào vẽ "dòng trên lề" hay "thẻ có cuống". Cột lề hiện chỉ khai báo cục bộ
trong `Landing/MarketingSections.tsx` và `Landing/WeekStrip.tsx`. Vì vậy tạo hai component trình bày mới. Người lập plan
đặt tên cuối cùng.

- **Dòng trên lề** (tạm gọi `MarginRow`): lưới hai cột. Cột trái rộng cố định, chữ phụ, căn phải, viền phải 2px màu lề
  (cùng `error.light` mà Landing đang dùng). Cột phải là nội dung. Cột thứ ba tuỳ chọn cho hành động. Có `component`
  để render thành `li` / `div`. Điện thoại: giữ hai cột, cột trái hẹp lại; hành động xuống dòng dưới nội dung.
- **Thẻ có cuống** (tạm gọi `StubCard`): một khung có bóng; thân bên trái, cuống bên phải, ngăn bằng đường đứt.
  Điện thoại: cuống lên trên thân. Cuống có ba tông:
  - `foil`: dải chuyển màu dựng từ **palette của gói**, cùng công thức với `HeaderAuth` và `ProfileSection` hiện tại
    (premium = `primary`, ultra = `warning`). Không viết mã màu thẳng.
  - `plain`: giấy trơn (gói Free, học sinh, admin, thương hiệu nhãn trắng).
  - `stamp`: dùng cho kết quả thanh toán (§6.4).

Hai component có nhánh hiển thị ⇒ có `.test.tsx`.

## 5. Khu tài khoản

### 5.1 Hồ sơ — `/account`

**Thẻ có cuống:**

- Thân: ảnh đại diện (nút "Đổi ảnh" kèm icon, mở `ImagePickerDialog` như hiện tại), họ tên, email, rồi một dòng meta:
  vai trò, "Thành viên từ <tháng, năm>", và "Đăng nhập bằng Google" khi tài khoản không có mật khẩu.
- Cuống, theo vai và gói:

| Người xem                                          | Tông    | Nội dung cuống                                                               |
| -------------------------------------------------- | ------- | ---------------------------------------------------------------------------- |
| Giáo viên Premium / Ultra                          | `foil`  | Tên gói, "ghế đang dùng / trần" (`getSeatStatus`), "Gia hạn <ngày hết hạn>". |
| Giáo viên Free                                     | `plain` | "Free", một câu về trần học sinh, nút "Xem gói" kèm icon → `/pricing`.       |
| Học sinh                                           | `plain` | "Học sinh không trả phí". Không nút gói.                                     |
| Admin                                              | `plain` | Vai trò "Quản trị viên". Không gói, không nút gói (admin bỏ qua tier).       |
| Bất kỳ vai nào, thương hiệu `flags.billing: false` | `plain` | Chỉ vai trò. Không gói, không ghế, không giá, không nút gói.                 |

- Gói đã hết hạn tính theo `effectiveTier` (như `subscription/page.tsx` hiện tại) ⇒ hiện như Free.

**Thông tin cá nhân** (dòng trên lề, ngoài thẻ):

| Dòng (lề trái) | Nội dung                                       | Hành động                                                                    |
| -------------- | ---------------------------------------------- | ---------------------------------------------------------------------------- |
| Họ tên         | `name`                                         | "Sửa" (`PencilIcon`)                                                         |
| Ngày sinh      | `dateOfBirth` hoặc "Chưa nhập"                 | "Sửa"                                                                        |
| Số điện thoại  | `phone` hoặc "Chưa nhập"                       | "Sửa"                                                                        |
| Giới tính      | nhãn giới tính hoặc "Chưa nhập"                | "Sửa"                                                                        |
| Email          | `email` + nhãn "đã xác minh" / "chưa xác minh" | Không có (email là định danh, D-313). Giữ gợi ý `emailIdentityHint`.         |
| Vai trò        | nhãn vai                                       | "Đổi vai" kèm icon, mở `RoleSwitchModal`. Giữ đúng điều kiện hiện có.        |
| Ngôn ngữ       | "Tiếng Việt" / "English"                       | "Đổi ngôn ngữ" kèm icon. Gọi cùng hàm đổi locale với `HeaderLanguageToggle`. |

- **Sửa từng dòng:** bấm "Sửa" ⇒ dòng đó thành ô nhập + "Lưu" (`CheckIcon`) + "Huỷ" (`XIcon`). Mỗi lúc chỉ một dòng
  mở. Mở dòng khác khi dòng đang mở có thay đổi chưa lưu ⇒ giữ dòng cũ và báo lỗi tầng 2; người lập plan có thể chọn
  cách đơn giản hơn (đóng dòng cũ, bỏ thay đổi) nếu nêu rõ trong plan.
- "Lưu" gửi `PATCH /api/account/profile` **chỉ với trường của dòng đó** (API đã nhận body từng phần; nút ảnh đại diện
  đang gửi mỗi `image`). Giữ nguyên quy tắc kiểm tra phía client (`name` bắt buộc, ≤ 120 ký tự; `phone` ≤ 20 ký tự)
  và báo lỗi ba tầng: lỗi của ô ⇒ viền đỏ + `helperText` dưới ô; lỗi nghiệp vụ ⇒ `ModernAlert` đầu khối; lỗi mạng ⇒
  toast. Ô nhập có `id`. `Esc` trong ô ⇒ Huỷ. Lưu xong ⇒ làm mới session như hiện tại (để header thấy tên mới).
- Ô ngày sinh dùng `ModernDateTimePicker mode="date"`. Giới tính dùng nhóm nút như hiện tại.

**Gói và thanh toán** (một dòng, chỉ giáo viên + `flags.billing`): "Kỳ thanh toán" — kỳ và số tiền của đơn `PAID` gần
nhất khớp gói hiện tại (§5.2); nút "Quản lý gói" kèm icon → `/account/subscription`. Không có đơn khớp (gói do admin
cấp) ⇒ ghi tên gói, không ghi kỳ.

- Giữ `TAB_REDIRECT` hiện có. Thêm `security` → `/account/security`.
- `ChangePasswordSection` và `DevicesSection` rời trang này sang `/account/security`.

### 5.2 Gói và thanh toán — `/account/subscription`

Giữ các nhánh hiện có: thương hiệu `flags.billing: false` ⇒ redirect `/courses`; học sinh ⇒ thẻ thông tin riêng (đổi
sang `StubCard` tông `plain`, nút "Xem khoá học" kèm icon).

**Thẻ gói có cuống** (giáo viên, admin):

- Thân, dạng dòng trên lề: "Kỳ thanh toán" (kỳ + số tiền của đơn `PAID` gần nhất có `planKey` bằng gói hiện tại;
  không có ⇒ bỏ dòng), "Bắt đầu" (`tierStartedAt`), "Ghế đang dùng" (`accountUsed / accountLimit` từ `getSeatStatus`),
  "Hết hạn" (`tierExpiresAt` + "còn N ngày"; ≤ `EXPIRING_SOON_DAYS` ⇒ tông cảnh báo, như `SubscriptionStatusCard`).
- Cuống: tên gói, giá kỳ hiện tại, và hành động:
  - Gói trả phí ⇒ "Gia hạn" (nút chính, → `/upgrade?plan=<gói>`) + "Đổi gói" (phụ, → `/pricing`).
  - Free ⇒ dòng "Cần thêm học sinh, giao diện riêng hay buổi học trực tuyến?" + "Đăng ký gói" (nút chính, → `/pricing`).
  - Admin ⇒ không nút (admin bỏ qua tier).
- Số ngày còn lại tính sau khi mount, như hiện tại, để tránh lệch hydrate.

**Quyền lợi gói của bạn:** dòng trên lề. Lề trái là giá trị (ví dụ "60"), bên phải là tên quyền lợi. Dòng "Học sinh
hoạt động" thêm "đang dùng N". Danh sách và cách lọc quyền lợi giữ như `PlanBenefits` hiện tại (đọc từ
`FEATURE_REGISTRY` + catalog); chỉ đổi cách trình bày.

**Dải tóm tắt các gói** (phương án B): một hàng ba ô Free / Premium / Ultra, mỗi ô ghi số học sinh + giá theo tháng; ô
gói hiện tại có nhãn "đang dùng". Cuối dải là link "So sánh đầy đủ ở Bảng giá" kèm `ArrowIcon` → `/pricing`. Dữ liệu
lấy từ catalog và bảng giá đang dùng cho `/pricing` (người lập plan grep hàm có sẵn, ví dụ `planSeatCap` trong
`landing-stats.ts`), không viết số cứng. Điện thoại: ba ô xếp dọc.

**Lịch sử thanh toán:** giữ `PaymentSection` (bảng 10 đơn gần nhất, `OrderStatusChip`). Chỉ chỉnh khoảng cách cho khớp
trang. Bảng chuẩn hoá ở 5c.

### 5.3 Giao diện — `/account/theme`

Giữ nguyên hành vi `ThemeGallery` (chọn skin, hoa văn nền, xem trước, lưu). Đổi trình bày:

- Thẻ skin thêm **mẫu chữ tiêu đề**: "Aa" vẽ bằng `skin.fonts.display` kèm tên phông. Tên phông lấy từ dữ liệu skin,
  không viết tay (mockup ghi sai: Tia Sáng dùng Space Grotesk, không phải Bricolage).
- **Không** vẽ mẫu "hình khối". Lý do: cả sáu skin dùng chung `DEFAULT_SHAPE` (`src/themes/skins/*.ts`,
  `src/brands/nha-nho.ts`), nên mẫu sẽ giống hệt nhau. Mockup ghi "Bo nhỏ / Vuông / Bo tròn" là dữ liệu bịa.
- **Không** gắn nhãn "Premium" lên skin. Cổng tier của giao diện đã gỡ (D-356 A1); mọi người chọn được mọi skin.
- Nút "Áp dụng giao diện" kèm `CheckIcon`.

### 5.4 Thông báo — `/account/communications`

- Khối "Email": một dòng trên lề — lề trái "Khuyến mãi", bên phải mô tả + `ModernToggle`.
- Khối "Thông báo theo khoá học": câu mô tả + "Đang bật N / M khoá"; mỗi khoá một dòng — lề trái "Khoá học", bên phải
  tên khoá + `ModernToggle`.
- Công tắc lưu ngay khi bấm, như hiện tại. Không có nút "Lưu". Giữ trạng thái rỗng hiện có (chưa ghi danh khoá nào).

### 5.5 Bảo mật — `/account/security` (route mới)

- Server page tự tính `hasPassword` (đếm `account` có `providerId = "credential"`), như `/account/page.tsx` đang làm.
- **Đổi mật khẩu:** giữ `ChangePasswordSection` (logic, kiểm tra, báo lỗi). Đổi trình bày thành các ô trên lề. Nút
  "Đổi mật khẩu" kèm `KeyIcon`. Tài khoản không có mật khẩu ⇒ chỉ một dòng "Bạn đăng nhập bằng Google nên không có mật
  khẩu để đổi." (hành vi hiện có).
- **Thiết bị đã đăng nhập:** giữ `DevicesSection` (tải phiên, đăng xuất từng phiên). Mỗi phiên một dòng trên lề:
  - Lề trái: lần hoạt động gần nhất (`updatedAt`). Hôm nay / hôm qua ghi chữ + giờ; ngày khác ghi `dd/MM, HH:mm`.
  - Bên phải: trình duyệt + hệ điều hành (`shortUa` đang có) và IP đã che hai nhóm cuối (IPv4 `14.231.x.x`; IPv6 giữ hai
    nhóm đầu). Hàm che IP là hàm thuần ⇒ có test.
  - Phiên hiện tại: nhãn "Thiết bị này", không nút. Phiên khác: "Đăng xuất" kèm `LogOutIcon`.
- Không có dữ liệu vị trí (session chỉ có `userAgent` và `ipAddress`). Không thêm.

## 6. Các trang thanh toán

Cả bốn trang giữ: cổng `flags.billing` hiện có, breadcrumb, mọi nhánh trạng thái, mọi lời gọi API.

### 6.1 `/pricing`

- Giữ cấu trúc hiện có: thẻ gói, công tắc kỳ (tháng / quý / năm), bảng so sánh có `ModernSearchBar` và "Chỉ hiện
  điểm khác nhau".
- Thẻ gói hiện tại có nhãn "Gói của bạn". Giữ logic CTA hiện có (`PricingTable.tsx` ~451–481: gia hạn / nâng / hạ);
  thêm icon cho từng CTA. Thẻ gói hiện tại ghi ngày hết hạn trong CTA "Gia hạn · hết hạn dd/mm".
- Chỉnh kiểu chữ và khoảng cách theo mockup. Không đổi dữ liệu.

### 6.2 `/upgrade` — biên lai có cuống

- Thân biên lai, dạng dòng trên lề: "Giá gói", "Quy đổi <gói cũ>" (số âm + "N ngày còn lại", chỉ khi có
  `prorationPreview` và không phải hạ gói), "Mã giảm giá" (số âm + mã, chỉ khi có mã áp dụng hoặc giảm tự động),
  "Hiệu lực <từ> → <đến>".
- Cuống: "Cần thanh toán", giá gốc gạch ngang khi có giảm, số tiền cuối. Nút chính "Thanh toán bằng VietQR" kèm icon.
- Bên dưới: khối "Mã giảm giá" (ô nhập + "Áp dụng" / "Bỏ" kèm icon, lỗi tầng 1 dưới ô như hiện tại) và khối "Phương
  thức": VietQR là ô đang chọn; MoMo và VNPay hiện **mờ, không chọn được**, ghi "Sắp hoạt động" (owner chốt, §11 câu 2).
  Hai ô mờ không đổi `provider` (vẫn cố định `VIETQR`), có `aria-disabled`, và không gửi gì lên server.
- Nhánh hạ gói giữ nội dung hiện có, trình bày trong cùng biên lai; nút "Xác nhận hạ gói" kèm icon.

### 6.3 `/order` — QR trên cuống

- Thân biên lai, dạng dòng trên lề: "Ngân hàng nhận", "Số tài khoản", "Số tiền", "Nội dung chuyển khoản", "Gói". Ba
  dòng Số tài khoản, Số tiền, Nội dung có nút "Sao chép" kèm `CopyIcon` **luôn hiện** (hiện tại chỉ hiện khi hover, nên
  điện thoại không bấm được). `ModernCopyButton` hiện chỉ là nút icon (`aria-label`, không chữ) ⇒ mở rộng bằng prop tuỳ chọn `label` (owner chốt, §11 câu 3).
- Dòng chờ: chấm trạng thái + "Đang chờ ngân hàng xác nhận… trang sẽ tự chuyển khi nhận được tiền."
- Cuống: ảnh QR (nguồn `img.vietqr.io` như hiện tại) + số tiền.
- Điện thoại: cuống (QR + số tiền) lên trên, các dòng chuyển khoản xuống dưới.
- Giữ polling 5 giây, bỏ qua khi tab ẩn, `BroadcastChannel("subscription-updated")`, làm mới session khi `PAID`.
- Khi đơn rời `PENDING`, trang hiện khối kết quả dùng chung với `/payment/result` (§6.4) thay cho hai khối riêng hiện tại.

### 6.4 `/payment/result` — con dấu

- Một component kết quả dùng chung cho `/payment/result` và trạng thái cuối của `/order`. Ba nhóm:
  - `PAID`: dấu xanh "Đã nâng lên <gói>" (hoặc "Đã gia hạn <gói>" khi cùng gói — người lập plan xác định dữ liệu
    phân biệt, không có thì dùng một câu chung). Biên lai: Mã đơn, Gói + kỳ, Phương thức, Hiệu lực đến, Đã thanh toán.
  - `PENDING` / `verifying` / `unknown`: "Đang chờ xác nhận… Trang tự cập nhật." Giữ bộ đếm polling của `verifying`.
  - `FAILED` / `EXPIRED` / `CANCELED`: "Thanh toán chưa thành công. Không có khoản nào bị trừ." + "Thử lại" kèm icon
    → `/pricing`.
- Nút sau khi `PAID`: chính "Về trang Hôm nay" kèm icon → `/teach` cho giáo viên; phụ "Xem gói của bạn" →
  `/account/subscription`. Vai khác ⇒ chỉ "Xem gói của bạn". (Hiện tại cả hai trang đưa về `/account`, tức trang Hồ
  sơ, không phải trang gói.)

## 7. Ràng buộc

- File chịu lực (`scripts/check-layout-guard.ts`): không dự kiến đụng. Plan phải đụng ⇒ `npm run test:layout`.
- i18n vi + en cho mọi chữ mới. Mọi ô nhập có `id` + nhãn (cổng `test:input-labels`).
- Không màu / cỡ chữ / bo góc viết thẳng (`test:style-literals`). Màu lề, màu foil, màu dấu lấy từ palette và token.
- `getSeatStatus` và truy vấn đơn `PAID` gần nhất chạy phía server, chỉ cho giáo viên + `flags.billing`.
- Thi hành theo D-435/D-440: OrcaRouter hoặc agy implement; controller kiểm cổng, đột biến, trình duyệt; reviewer
  Opus 4 vai.

## 8. Test

Test theo hành vi, đủ vai (D-213).

- **`MarginRow`, `StubCard`:** render đủ cột; có / không có hành động; ba tông cuống.
- **Hồ sơ:** cuống đúng theo bảng §5.1 cho giáo viên Premium, giáo viên Free, gói hết hạn, học sinh, admin, thương
  hiệu nhãn trắng (không có chữ gói / giá / nút gói). Sửa một dòng ⇒ body PATCH chỉ chứa trường đó; tên rỗng ⇒ lỗi dưới
  ô, không gửi request; lỗi server có `field` ⇒ lỗi dưới ô; Huỷ / `Esc` ⇒ trả giá trị cũ; Google thuần ⇒ có "Đăng nhập
  bằng Google". `?tab=security` ⇒ redirect `/account/security`; `?tab=` cũ giữ đích cũ.
- **Gói:** giáo viên trả phí ⇒ "Gia hạn" trỏ `/upgrade?plan=<gói>`; Free ⇒ "Đăng ký gói" trỏ `/pricing`; admin ⇒
  không nút; không có đơn `PAID` khớp ⇒ không có dòng "Kỳ thanh toán"; dải tóm tắt đánh dấu đúng gói hiện tại và có
  link `/pricing`.
- **Bảo mật:** có mật khẩu ⇒ có form; không ⇒ một dòng, không ô nhập. Phiên hiện tại không có nút Đăng xuất. Hàm che IP:
  IPv4, IPv6, rỗng, chuỗi lạ.
- **Thông báo, Giao diện:** test hiện có giữ xanh. Thẻ skin hiện đúng tên phông của skin. Không có chữ "Premium" trên
  thẻ skin.
- **`/upgrade`:** test hiện có giữ xanh (chỉ sửa selector khi đổi cấu trúc DOM, không sửa kỳ vọng hành vi).
  MoMo và VNPay hiện "Sắp hoạt động", `aria-disabled`; bấm vào ⇒ body checkout vẫn `provider: "VIETQR"`.
- **`/order` và `/payment/result`:** hiện **chưa có test**. Component kết quả dùng chung có test cho đủ ba nhóm trạng
  thái và nút theo vai. `/order` có test: nút Sao chép hiện không cần hover; polling dừng khi đơn rời `PENDING`; `PAID`
  ⇒ hiện khối kết quả.
- **Đột biến:** mỗi test mới phải đỏ được (controller đột biến, như các đợt trước).

## 9. Kiểm trên trình duyệt (controller)

- 1440px và 390px: `/account`, `/account/subscription`, `/account/theme`, `/account/communications`,
  `/account/security`, `/pricing`, `/upgrade?plan=ultra`. Không tràn ngang, 0 request ≥ 400.
- Đăng nhập lần lượt giáo viên trả phí, giáo viên Free, học sinh, admin; xem cuống thẻ Hồ sơ đúng bảng §5.1.
- Sửa một dòng Hồ sơ, lưu, tải lại ⇒ giá trị mới còn; header đổi tên.
- `/order` và `/payment/result` cần một đơn thật. **Controller không tạo đơn trên DB dùng chung.** Kiểm hai trang này
  bằng test component; nếu cần ảnh trình duyệt thì hỏi owner một mã đơn có sẵn.

## 10. Nợ ghi lại, không sửa ở đợt này

- `/account/subscription?success=1` (UpgradeForm đưa về sau khi hạ gói) không được trang đọc: người dùng không thấy
  thông báo thành công.
- `/order`: ngân hàng "Vietcombank (VCB)" và số tài khoản viết thẳng trong JSX, số tài khoản lặp ở URL ảnh QR.

## 11. Câu hỏi đã hỏi owner (trả lời 2026-11-11)

1. **"Đổi email".** Mockup Hồ sơ có nút này. App chưa có luồng đổi email; email đang là định danh (D-313). Đề xuất:
   **bỏ nút**, email chỉ đọc. Muốn đổi email thật là một tính năng riêng (xác minh email mới, Better Auth `changeEmail`).
   **Owner: không cho đổi email.**
2. **MoMo / VNPay "sắp có".** Mockup `/upgrade` hiện hai ô mờ "sắp có". Code đang comment hai phương thức này chờ đăng ký
   kinh doanh. Đề xuất: **không hiện**, chỉ VietQR, để không hứa trước với khách.
   **Owner: vẫn hiện, làm mờ, ghi "Sắp hoạt động".**
3. **Mở rộng `ModernCopyButton`.** Nút này hiện chỉ có icon. Rule mới cần chữ "Sao chép" đi kèm. Đề xuất: thêm prop
   tuỳ chọn `label`; có `label` ⇒ nút có chữ + icon, không có ⇒ giữ nút icon như mọi nơi đang dùng.
   **Owner: đồng ý.**

## 12. Để lại cho người lập plan

- Tên cuối của `MarginRow` / `StubCard`, chỗ đặt trong `src/components/`.
- Glyph cho Gia hạn, Đổi gói, Đổi vai, Đổi ngôn ngữ, Thử lại (chọn trong `src/components/icons/`, theo skill
  `icon-design`; không vẽ glyph mới nếu có glyph dùng được).
- Cách lấy kỳ + giá của đơn `PAID` gần nhất (một truy vấn; không đổi schema).
- Thứ tự task. Gợi ý: hai component chung → Bảo mật (tách route) → Hồ sơ → Gói → Giao diện, Thông báo → `/upgrade` →
  khối kết quả dùng chung → `/order`, `/payment/result` → `/pricing`.
