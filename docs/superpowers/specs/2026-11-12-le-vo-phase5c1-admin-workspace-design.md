# Lề vở — Đợt 5c-1: Khu quản trị "công cụ làm việc" (rail trái, trang Hôm nay, khuôn chung 8 trang)

- **Ngày:** 2026-11-12
- **Trạng thái:** owner duyệt 2026-11-12 (đã qua builder check; ba câu owner trả lời 2026-11-12 ở §12).
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` (mục 6, đợt 5).
- **Dùng lại:** 5a (`ModernSearchBar`, `ModernFilter`, `ModernPagination`, D-445), 5b (`MarginRow`, `StubCard` không dùng ở đây; D-446).
- **Mockup đã chốt (owner duyệt 2026-11-12)** trong `docs/superpowers/specs/assets/2026-11-11-le-vo-phase5/`. HTML tĩnh, màu viết thẳng chỉ để minh hoạ:
  - `admin-overview.html` — rail trái + trang **Hôm nay** của admin.
  - `admin-templates.html` — **bốn khuôn** cho 8 trang: A danh sách, B chi tiết, C hàng chờ duyệt, D soạn + lịch sử.
- **Nhánh:** chồng tiếp trên `feat/le-vo-phase2-teacher-desk`. Chỉ merge khi xong cả epic.
- **Đợt 5c chia hai (owner đồng ý 2026-11-12):** **5c-1** (spec này) = khung + trang Hôm nay + khuôn chung, chỉ đọc dữ liệu đang có, **không bảng
  DB mới**. **5c-2** (spec riêng, brainstorm sau) = ghi lỗi hệ thống trong app qua một cửa chung + trang "Sức khoẻ hệ thống", sẵn đường chuyển
  Sentry.

## 1. Vì sao làm

- Owner vào quản trị chủ yếu để **xem gần đây ai đăng ký** và **hệ thống có lỗi hay dấu hiệu bất thường không**. Hiện `/admin` chuyển thẳng sang
  bảng Người dùng; không có chỗ nào trả lời hai câu đó.
- Tám trang quản trị mỗi trang một kiểu (thanh tab ngang, bảng, panel, dialog khác nhau). Owner muốn **làm lại hết để đồng nhất**.
- **Owner nhấn mạnh (2026-11-12): "khi code phải bám sát mock — mock đẹp nhưng UI chưa chuẩn lắm".** Độ khớp với mockup là tiêu chí chấp nhận,
  không phải trang trí (§8).

## 2. Quyết định owner đã chốt

| #   | Chủ đề           | Quyết định                                                                                                          |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | Hướng            | B "công cụ làm việc": rail trái nhóm theo việc, bảng chuẩn.                                                         |
| 2   | Trang đầu        | Admin có **dashboard riêng** ở `/admin` (trang Hôm nay), theo `admin-overview.html`.                                |
| 3   | Nội dung Hôm nay | Đăng ký gần đây kèm vai trò, xác minh email, đã tạo khoá / mua gói chưa; dấu hiệu bất thường đọc từ dữ liệu sẵn có. |
| 4   | Lỗi hệ thống     | App tự ghi lỗi (không đọc log host); làm ở **5c-2**. 5c-1 chỉ chừa khung chỗ.                                       |
| 5   | Sentry           | Dùng sau này; thiết kế 5c-2 phải đổi được bằng một chỗ.                                                             |
| 6   | Phạm vi trang    | **Làm lại UI cả 8 trang** cho đồng nhất theo bốn khuôn.                                                             |
| 7   | Độ khớp          | Bám sát mockup.                                                                                                     |

## 3. Không làm

- Không bảng DB mới, không migration, không API ghi mới. Không đổi quyền: mọi trang vẫn `AuthGuard roles={["admin"]}` và mọi API vẫn qua
  `requireAdmin`/`requirePermission`.
- Không thêm chức năng quản trị mới vào 8 trang (không xuất CSV, không tỉ lệ đã đọc thông báo, không hành động hàng loạt). Chỉ đổi khung, bố
  cục, cách trình bày; mọi hành động hiện có giữ nguyên hành vi.
- Không ghi lỗi hệ thống, không trang "Sức khoẻ hệ thống" (5c-2). Mục rail đó chưa xuất hiện ở 5c-1.
- Không đổi khu giáo viên (`TeachShell`), khu học sinh, header chung ngoài phần ẩn header cho `/admin` (§4.1).
- Không đổi hành vi `ModernTable` ở các bảng ngoài khu quản trị (9 chỗ dùng ngoài admin, 7 chỗ trong admin).
- **Thất bại dù chạy được:** một hành động quản trị hiện có biến mất hoặc đổi hành vi (khoá/mở khoá, xoá, đổi vai, đổi gói, đăng nhập thay, gửi
  đặt lại mật khẩu, thu hồi phiên, kích hoạt/huỷ đơn, duyệt/từ chối thu hồi chứng chỉ, tạo/sửa/xoá gói, mã giảm giá, gửi thông báo, reset tiến
  độ); link cũ `/admin/<trang>?…` mở ra khác trước; trang Hôm nay chậm vì đếm toàn bảng mỗi lần mở; trang nhìn "đúng chức năng"
  nhưng lệch mockup.

## 4. Khung chung

### 4.1 `AdminShell` (mới) — rail trái

- Cấu trúc như `TeachShell` (lưới `rail | header + main`, rail cố định bên trái trên `md+`, có logo và nhóm tiện ích ở rail). `/admin` vào danh
  sách `DEDICATED_SHELL_ROUTES` (`Header/visibility.ts`) để ẩn header chung như `/teach`; footer theo đúng quy tắc của `/teach` (thêm `/admin` vào `TEACH_SHELL_ROUTES` hoặc mảng tương đương ở `Footer/visibility.ts:31`). Tạo
  `AdminShell` mới thay vì sửa `TeachShell` (quyết định của người viết spec: hai rail khác mục, khác quyền; đụng `TeachShell` là đụng file chịu lực
  của khu giáo viên). `AdminShell.tsx`, `Header/visibility.ts` và `Footer/visibility.ts` thuộc danh sách file chịu lực ⇒ **bắt buộc `npm run test:layout`** và thêm
  `AdminShell.tsx` vào `scripts/check-layout-guard.ts`.
- `src/app/admin/layout.tsx`: `AuthGuard roles={["admin"]}` bọc `AdminShell`. Bỏ `AdminNav` (thanh tab ngang); test của nó chuyển sang rail.
- **Bề rộng rail 240px** = `TEACH_RAIL_WIDTH` (mock vẽ 232px; người viết spec chọn bằng rail giáo viên cho hai khu cùng nhịp).
- **Nhóm và thứ tự mục (đúng mockup):**

| Nhóm (nhãn mono viết hoa) | Mục                               | Route                                                     |
| ------------------------- | --------------------------------- | --------------------------------------------------------- |
| Tổng quan                 | Hôm nay                           | `/admin` (chỉ sáng khi pathname === `/admin`)             |
| Người dùng & nội dung     | Người dùng · Khoá học · Chứng chỉ | `/admin/users` · `/admin/courses` · `/admin/certificates` |
| Doanh thu                 | Đơn hàng · Gói · Mã giảm giá      | `/admin/orders` · `/admin/plans` · `/admin/discounts`     |
| Truyền thông              | Thông báo hệ thống                | `/admin/notifications`                                    |
| Hệ thống                  | Nhật ký quản trị                  | `/admin/audits`                                           |

Mục đang mở: nền xanh nhạt + chữ xanh đậm (đúng mock). Mục có việc chờ hiện huy hiệu số màu cam (Chứng chỉ khi có yêu cầu thu hồi chờ; Đơn
hàng khi có đơn chuyển khoản chờ quá 24 giờ) — số lấy từ cùng truy vấn với trang Hôm nay, không thêm request riêng mỗi trang (người lập plan
chọn cách cấp số cho rail, ví dụ server layout).

- Điện thoại (`xs`, `sm`): rail thu thành nút menu mở `Drawer` (như `TeachShell` trên điện thoại).

### 4.2 Đầu trang chuẩn (`AdminPageHeader`, mới hoặc mở rộng `PageHeader` — người lập plan grep và hỏi owner nếu mở rộng component chung)

- Dòng breadcrumb nhỏ (chỉ ở trang chi tiết), tiêu đề Bricolage đậm 24px, **số đếm** xám nhỏ cạnh tiêu đề (danh sách: tổng sau lọc; hàng chờ: số
  đang chờ), một câu mô tả 13px, **nút chính bên phải có icon** (tối đa hai nút; nút thứ hai là viền).

## 5. Trang Hôm nay — `/admin`

Theo `admin-overview.html`. Thay `redirect("/admin/users")` hiện có.

- **Đầu trang:** "Hôm nay", ngày + "cập nhật lúc HH:mm", nút "Làm mới" (icon) — `router.refresh()`.
- **Giờ hiển thị:** container production chạy UTC; mọi giờ ("cập nhật lúc", lề thời điểm qua `formatLastActive`) tính ở client sau mount (giờ máy người xem), không render giờ ở server.
- **Tài khoản demo** (`isDemo = true`, tạo theo lô D-343) **không tính** vào "Đăng ký gần đây", dải số đăng ký 7/30 ngày và phễu giáo viên (quyết định của người viết spec: một lô demo sẽ che hết người đăng ký thật). Dải số ghi thêm dòng phụ "+N tài khoản demo" khi N > 0.
- **Dải số liệu** (4 ô): Đăng ký 7 ngày (kèm tách học sinh / giáo viên), Đăng ký 30 ngày (kèm tách), Đơn đã thanh toán 30 ngày (kèm số đơn huỷ và
  đang chờ), Tổng người dùng (kèm tổng khoá học).
- **Đăng ký gần đây** (cột trái): 8 người mới nhất. Mỗi dòng: lề đỏ ghi thời điểm (Hôm nay / Hôm qua / `dd/MM`, HH:mm — dùng lại
  `formatLastActive` của 5b), tên + email, chip vai trò, chip xác minh email (xanh "✓ email" / cam "Chưa xác minh · N ngày"), chip "Chưa chọn vai
  trò" khi `roleChosenAt` null; **giáo viên** thêm chip "Đã tạo N khoá" / "Chưa có khoá" và "Đã mua gói" / "Chưa mua gói". Dòng bấm được ⇒
  `/admin/users/[id]`. Nút "Xem tất cả" (icon) ⇒ `/admin/users` sắp mới nhất.
  - **Email:** admin thấy đầy đủ (quyền admin); mockup che `k***@` chỉ vì là ảnh minh hoạ. Người viết spec chọn hiện đầy đủ như bảng Người dùng
    hiện tại.
- **Giáo viên mới 30 ngày — đi tới đâu:** ba ô đăng ký → đã tạo khoá → đã mua gói (đơn `PAID`).
- **Hoạt động quản trị gần đây:** 5 dòng mới nhất của `AdminAuditLog` (lề thời điểm, mô tả hành động bằng nhãn i18n có sẵn của trang Nhật ký,
  đối tượng), nút "Nhật ký" ⇒ `/admin/audits`.
- **Cần xử lý** (cột phải, thẻ): chỉ liệt kê việc **đang chờ admin**: đơn chuyển khoản `PENDING` quá 24 giờ (⇒ `/admin/orders`), yêu cầu thu hồi chứng chỉ `pending` (⇒ `/admin/certificates`). Chuyển quyền khoá KHÔNG thuộc đây: nó chờ người nhận chấp nhận, admin không có trang. Mỗi việc một dòng có số + nút đi tới trang tương ứng (có icon). Không có ⇒ "Không có việc nào đang chờ" (xanh).
- **Dấu hiệu bất thường** (thẻ): mỗi dòng một kiểm, chấm màu (xanh = 0 / bình thường, cam = cần xem, xanh dương = thông tin), nhãn, dòng giải
  thích phụ khi cần, con số bên phải:
  1. Gói trả phí đã quá hạn hơn 1 ngày mà chưa bị hạ (dấu hiệu cron `subscriptions` không chạy).
  2. Đơn chuyển khoản chờ quá 24 giờ.
  3. Media `UPLOADING` quá 1 giờ.
  4. Phụ đề tự động `FAILED` trong 30 ngày; `RUNNING` quá 30 phút.
  5. "Đăng nhập thay" trong 24 giờ — đếm `AdminAuditLog` `action = "impersonate.start"` (owner chốt: phiên nằm ở Redis, không đọc được từ DB).
  6. Chưa xác minh email quá 3 ngày (cam khi > 0).
  7. Chưa chọn vai trò (`roleChosenAt` null) (cam khi > 0).
  8. Tài khoản đang bị khoá (`banned`) — xanh dương (thông tin; phần lớn là demo hết hạn).
     Ngưỡng là hằng số trong code (một file), không phải cấu hình người dùng. Kiểm "tài khoản đăng nhập từ ≥ 3 IP / 24 giờ" **dời sang 5c-2** (owner chốt), khi app tự ghi sự kiện đăng nhập.
- **Lỗi hệ thống** (khung viền gạch, nền vàng nhạt, đúng mock): câu "chưa có dữ liệu — làm ở đợt sau". 5c-2 thay khung này.
- **Dữ liệu:** một hàm server `getAdminOverview(now)` trong `src/lib/admin-overview.ts` (`server-only`), chạy các `count`/`groupBy` song song
  (`Promise.all`). Không `findMany` toàn bảng (chỉ `count`/`groupBy`/`take`). **Không thêm index ở 5c-1** (không migration): bảng `User` ~210 dòng nên `count` theo `createdAt`/`roleChosenAt`/`emailVerified`/`banned` chấp nhận được; ghi nợ "thêm index khi bảng lớn" (gộp vào migration của 5c-2 nếu cần). Hàm thuần (ngưỡng, phân loại màu,
  định dạng) tách file riêng có test. Không cache (dữ liệu nhỏ; mở trang là thấy mới nhất).
- Bố cục: hai cột `1.35fr | 1fr` trên `lg+`; điện thoại xếp dọc theo thứ tự **Cần xử lý → Dấu hiệu bất thường → Đăng ký gần đây → còn lại**.

## 6. Bốn khuôn cho 8 trang

Mỗi trang giữ **nguyên dữ liệu, cột, bộ lọc, hành động và hành vi** hiện có; chỉ khoác khuôn.

### 6.1 Khuôn A — danh sách: Người dùng, Khoá học, Đơn hàng, Nhật ký, Mã giảm giá (+ bảng gói ở trang Gói)

- Đầu trang chuẩn (§4.2) với số đếm = tổng sau lọc; nút chính của trang (vd "Tạo tài khoản demo", "Tạo mã giảm giá") lên phải đầu trang.
- Thanh công cụ của 5a (ô tìm, Bộ lọc) + **chip bộ lọc đang áp dụng** cạnh nút Bộ lọc, mỗi chip có ✕ để gỡ riêng (mới — chỉ trình bày giá trị đã áp
  dụng, gỡ chip = `onApply` không có nhóm đó; người lập plan quyết đặt ở `ModernFilter` hay ở khuôn, hỏi owner nếu đổi `ModernFilter`).
- Bảng: đầu cột nền xám nhạt chữ 11.5px đậm; **cột đầu là thời điểm** trên lề đỏ, căn phải, và là đúng cột trang đang sắp theo — **giữ nguyên thứ tự sắp hiện có của từng trang** (quyết định của người viết spec): Khoá học sắp `updatedAt` ⇒ cột "Cập nhật"; Gói sắp theo `rank` ⇒ **không** có cột thời điểm; Chứng chỉ là hàng chờ cũ nhất trước; cột tên có dòng phụ xám (email / mã / mô tả); trạng thái là chip màu; cuối dòng: nút **xem** (icon mắt, có
  `aria-label`) + **menu ⋯** gom mọi hành động của dòng (Người dùng: Đổi gói, Gửi đặt lại mật khẩu, Khoá/Mở khoá — **owner chốt đưa ra menu**, dùng lại hộp xác nhận / form và API đang có ở `UserActionsPanel`, không viết logic mới; trang không có hành động trên dòng thì menu chỉ có "Xem chi tiết" hoặc bỏ menu), mỗi mục có icon, hành động nguy hiểm tách cuối màu đỏ; **bấm cả dòng mở chi tiết** (trang
  có chi tiết). Hover dòng nền xanh rất nhạt.
- Rỗng: một câu + nút "Gỡ bộ lọc" (icon) khi đang lọc.
- Phân trang của 5a.
- Cách làm: một bộ mảnh khuôn dùng chung trong `src/app/admin/components/` (hoặc mở rộng `ModernTable` bằng prop tuỳ chọn — người lập plan grep
  các nơi dùng `ModernTable` và hỏi owner nếu mở rộng). Không đổi hành vi `ModernTable` ở nơi khác.

### 6.2 Khuôn B — chi tiết: `/admin/users/[id]`, `/admin/courses/[id]`

- Breadcrumb + tiêu đề = tên. **Dải nhận diện** một hàng: avatar/ảnh, email hoặc chủ khoá, các chip (vai trò, xác minh, gói, trạng thái), tối đa hai
  nút chính có icon bên phải (người dùng: "Đăng nhập thay", "Đổi gói" — "Đổi gói" chuyển sang tab "Gói & ghế" và focus form đổi gói đang có).
- **Tab theo nhóm việc.** Người dùng: Hồ sơ · Gói & ghế · Thiết bị (N) · Nhật ký (N). **Khoá học (owner chốt): dải nhận diện chỉ-đọc (tiêu đề, ảnh bìa, chủ khoá, trạng thái hiển thị — đọc thêm từ `Course`) + khối Tiến độ hiện có (`CourseProgressPanel`), không tab.** Các tab khác của mock để đợt sau.
- Thông tin là dòng trên lề đỏ (lề = nhãn). Tab Hồ sơ của người dùng giữ **một form** (tên + email) như hiện có, trình bày ô trên lề đỏ với một nút "Lưu" có icon (quyết định của người viết spec: không làm sửa từng dòng ở admin); bỏ dòng "Mật khẩu: Đăng nhập bằng email" của mock (trang không đọc phương thức đăng nhập).
- **Vùng nguy hiểm** cuối trang, viền đỏ nhạt: khoá/mở khoá, xoá (người dùng); hành động phá huỷ tương ứng của khoá học nếu có. Giữ nguyên hộp xác
  nhận hiện có.
- Tab giữ trên URL (`?tab=`) để link tới thẳng tab và F5 không mất.

### 6.3 Khuôn C — hàng chờ duyệt: Chứng chỉ

- **Chỉ danh sách đang chờ** (không làm tab "Đã xử lý" — là danh sách mới; quyết định của người viết spec). Mỗi yêu cầu một thẻ: lề thời điểm, tên chứng chỉ + học viên, người yêu cầu (đọc thêm tên/email từ `User` theo `requestedById` bằng một truy vấn gom), **lý do** trong khối nền xám, hai nút
  "Từ chối" (viền, icon ✕) và "Duyệt thu hồi" (chính, icon ✓). Hết ⇒ trạng thái rỗng "✓ Không còn yêu cầu nào".

### 6.4 Khuôn D — soạn + lịch sử: Thông báo hệ thống

- Hai cột: thẻ **Soạn thông báo** | bảng **đã gửi** khuôn A. Form giữ **đúng trường hiện có** của `BroadcastForm`: **Loại** (MARKETING / SYSTEM) trình bày dạng nút chọn đoạn thay cho select, tiêu đề, nội dung, CTA URL; nút "Gửi thông báo" có icon. Đối tượng luôn là `ALL` như hiện tại (mock vẽ "Tất cả / Giáo viên / Học sinh" là sai dữ liệu — quyết định của người viết spec: không thêm API). Bảng đã gửi: thời điểm, tiêu đề, cột **Loại** (thay cột "Tới" của mock).

### 6.5 Trang Gói

- Giữ cấu trúc (bảng gói + ma trận quyền lợi + dialog). Bảng gói khoác khuôn A; ma trận giữ dạng lưới, đổi đầu cột/ô theo màu và chữ của khuôn
  A; nút "Tạo gói" lên đầu trang.

## 7. Ràng buộc

- File chịu lực: `Header/visibility.ts`, `Footer/visibility.ts` (sửa), `AdminShell.tsx` (mới, thêm vào danh sách) ⇒ `npm run test:layout` + dán số đo vào Decision Log.
- i18n vi + en cho mọi chữ mới. Mọi chữ hành động kèm icon (§8.2 design philosophy). Mọi ô nhập có `id` + nhãn.
- Không màu, cỡ chữ, bo góc viết thẳng. Màu lề `error.light`; chip theo palette (`success`, `warning`, `error`, `info`, `primary`).
- Thi hành theo D-435/D-440 (agy hoặc OrcaRouter implement; controller kiểm, đột biến, trình duyệt; reviewer Opus 4 vai). **Brief cho implementer
  phải đính kèm đường dẫn mockup và yêu cầu dựng theo đúng mockup.**

## 8. Tiêu chí chấp nhận về độ khớp mockup (owner yêu cầu)

- Controller chụp mỗi trang thật ở **1440** và **390**, mở cạnh ảnh mockup tương ứng, rà theo checklist dưới đây; lệch ⇒ gửi lại implementer, không
  tự sửa:
  - Rail: bề rộng, nhãn nhóm mono viết hoa, thứ tự mục, trạng thái đang mở, huy hiệu số.
  - Đầu trang: vị trí tiêu đề, số đếm, câu mô tả, nút chính bên phải có icon.
  - Thanh công cụ: ô tìm 240px, nút Bộ lọc có số, chip bộ lọc.
  - Bảng: cột thời điểm trên lề đỏ, dòng phụ xám, chip trạng thái, nút xem + ⋯ cuối dòng, hover.
  - Trang Hôm nay: dải 4 số, hai cột đúng tỉ lệ, thứ tự khối, màu chấm, khung lỗi hệ thống.
  - Chi tiết: dải nhận diện một hàng, tab, dòng trên lề, vùng nguy hiểm cuối trang.
- Ghi kết quả rà vào ledger kèm đường dẫn ảnh chụp.

## 9. Test

- **`getAdminOverview`:** mỗi số đếm đúng điều kiện (mock prisma; assert `where` đúng mốc thời gian/trạng thái, có `isDemo: false` ở các số đăng ký); đếm "đăng nhập thay" từ `adminAuditLog` 24 giờ; hàm phân loại màu: 0 ⇒ xanh,
  > 0 ⇒ cam, khoá ⇒ xanh dương.
- **Trang Hôm nay:** "Cần xử lý" rỗng ⇒ câu xanh; có việc ⇒ dòng + link đúng; giáo viên có chip khoá/gói, học sinh không; chưa xác minh hiện số
  ngày; dòng bấm ⇒ `/admin/users/[id]`.
- **AdminShell / rail:** đủ 5 nhóm, đúng thứ tự và href; `Hôm nay` chỉ sáng ở `/admin`; mục con sáng theo tiền tố; huy hiệu khi có số; điện thoại
  có nút menu.
- **Quyền:** không phải admin vào `/admin` ⇒ bị chặn như cũ (test hiện có giữ xanh).
- **Mỗi trang đổi khuôn:** test hiện có giữ xanh (chỉ sửa selector khi DOM đổi, không sửa kỳ vọng hành vi); mỗi hành động trong menu ⋯ gọi đúng
  handler cũ (một test cho mỗi trang có menu); chip bộ lọc gỡ đúng nhóm; trạng thái rỗng có nút gỡ lọc; tab chi tiết giữ `?tab=`.
- Đột biến controller cho mọi test mới.

## 10. Kiểm trên trình duyệt (controller)

- Tài khoản admin, 1440 + 390: `/admin` và 8 trang + hai trang chi tiết; 0 tràn ngang, 0 request ≥ 400; rà độ khớp mockup (§8).
- `npm run test:layout` (file chịu lực).
- Tài khoản teacher mở `/admin` ⇒ bị chặn như cũ.

## 11. Để lại cho người lập plan

- Cách cấp số cho huy hiệu rail (server layout hay context).
- Đặt khuôn A ở đâu (mảnh trong `src/app/admin/components/` hay mở rộng `ModernTable`) — hỏi owner nếu mở rộng component chung.
- Danh sách panel thật của `/admin/courses/[id]` và cách gom tab.
- Thứ tự task. Gợi ý: AdminShell + rail + `test:layout` → `getAdminOverview` + trang Hôm nay → khuôn A (Người dùng trước, rồi 4 trang còn lại) →
  khuôn B (người dùng, khoá học) → C → D → Gói → rà mockup toàn bộ.

## 12. Câu owner đã trả lời (2026-11-12, sau builder check)

1. Hai dấu hiệu về phiên: **đổi một, dời một** — "đăng nhập thay" đếm từ Nhật ký quản trị (24 giờ); "≥ 3 IP / 24 giờ" dời sang 5c-2.
2. Menu ⋯ bảng Người dùng: **đưa ba hành động ra menu** (Đổi gói, Gửi đặt lại mật khẩu, Khoá/Mở khoá), dùng lại logic có sẵn.
3. Chi tiết khoá học: **dải nhận diện + Tiến độ**, không tab.

Quyết định của người viết spec sau builder check (owner kiểm khi đọc): loại tài khoản demo khỏi số đăng ký; giữ thứ tự sắp hiện có của từng trang; không thêm index (ghi nợ); Thông báo dùng trường Loại thay đối tượng; Chứng chỉ chỉ danh sách đang chờ; tab Hồ sơ người dùng giữ một form; giờ tính ở client; chuyển quyền khoá không vào Cần xử lý.
