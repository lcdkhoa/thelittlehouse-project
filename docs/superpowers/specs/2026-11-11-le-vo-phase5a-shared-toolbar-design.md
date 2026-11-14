# Lề vở — Đợt 5a: Thanh công cụ dùng chung (tìm, lọc, phân trang)

- **Ngày:** 2026-11-11
- **Trạng thái:** chờ owner duyệt.
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` (mục 6, đợt 5).
- **Mockup đã chốt (owner duyệt 2026-11-11):** `docs/superpowers/specs/assets/2026-11-11-le-vo-phase5/admin-filter-popup.html`
  (thanh công cụ, bảng lọc đang mở, phân trang, hai trạng thái đóng). HTML tĩnh, màu viết thẳng chỉ để minh hoạ.
- **Tham chiếu thiết kế:** `D:\local_repo\360f-design-system\packages\ui\src\filter-popup\` và `search-bar\` (repo ngoài, chỉ đọc).
- **Nhánh:** chồng tiếp trên `feat/le-vo-phase2-teacher-desk`. Chỉ merge khi xong cả epic.
- **Đợt 5 chia ba phần (owner đồng ý chia):** 5a (spec này) → 5b khu tài khoản và thanh toán → 5c khu quản trị. 5b và 5c
  dùng component của 5a.

## 1. Vì sao làm

- Owner thấy giao diện còn đơn điệu và muốn sang hơn.
- Ô tìm trong thanh công cụ hiện kéo dài hết hàng. Nút lọc chỉ là một nút ghost không nổi bật.
- Ba component này dùng chung trên nhiều màn. Làm lại một lần thì mọi màn đổi theo.

## 2. Quyết định owner đã chốt

| #   | Chủ đề       | Quyết định                                                                                                                                       |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Bộ lọc       | Một nút "Bộ lọc" có icon phễu và số đếm, mở một bảng. Bảng theo `FilterPopup` của 360f: nhóm chip, vạch ngăn, khoảng ngày Từ/Đến, Đặt lại + Áp dụng. |
| 2   | API bộ lọc   | Giữ **một prop `config`** gọn như `ModernFilter` hiện nay. Bên trong chia mảnh theo 360f.                                                        |
| 3   | Phạm vi      | Component dùng chung ⇒ **mọi nơi đang dùng** tìm, lọc, phân trang của thanh công cụ đổi theo.                                                    |
| 4   | Icon         | Mọi chữ hành động kèm icon (rule mới, `docs/design_philosophy.md` §8.2). Áp cho Đặt lại, Áp dụng, Trước, Sau.                                     |
| 5   | Ô tìm        | Rộng 240px, giãn 320px khi đang focus hoặc có chữ, gợi ý phím `/`, nút xoá khi có chữ.                                                          |
| 6   | Phân trang   | Trái: "Hiển thị 1–25 trên 146" + chọn số dòng. Phải: Trước / số trang có "…" / Sau, kèm mũi tên.                                                |
| 7   | Ô tìm mới    | Tạo component mới `ModernSearchBar`, không mở rộng `ModernTextField`.                                                                            |
| 8   | Khoảng ngày  | Hai ô Từ/Đến luôn hiện, mỗi ô là `ModernDateTimePicker` có sẵn; mốc nhanh nằm trong rail "Chọn nhanh" của lịch — mở rộng component đang có.        |

## 3. Không làm

- Không thêm nhóm lọc mới cho bất kỳ màn nào. Ví dụ "Ngày tạo" trong mockup chỉ để minh hoạ; trang Người dùng của
  admin giữ đúng các nhóm hiện có (`role`, `status`, `tier`, `filter`).
- Không đổi ô tìm toàn cục trên header (`HeaderSearchBar`), ô tìm thư viện khoá học (`CoursesIndexClient`), ô tìm
  trang Hướng dẫn (`HelpSearch`), ô tìm học sinh trong lớp (`StudentSearch`). Chúng có thiết kế riêng.
- Không đổi cách lưu trạng thái của từng màn (URL / state + fetch / lọc mảng đã tải). Không đổi API server.
- Không thêm chế độ tối. Không màu, cỡ chữ, bo góc viết thẳng (cổng `test:style-literals`).
- **Thất bại dù chạy được:** một màn mất bộ lọc, mất ô tìm hay mất phân trang đang có; link đã đánh dấu (URL có
  `?q=`, filter, `page`) mở ra kết quả khác trước; bộ lọc đẩy `[]` xuống truy vấn (Prisma `{ in: [] }` ⇒ bảng trắng).

## 4. Bộ lọc — `ModernFilter`

### 4.1 API công khai (giữ nguyên chữ ký)

`<ModernFilter config value onApply label? />`, `FilterGroup` (`multiselect` + `searchable?` + `closedSet?`, `single`,
`dateRange` + `presets?`), `FilterValues`. Mười nơi đang dùng **không phải sửa props**. Được thêm prop tuỳ chọn khi
cần (ví dụ `align`), không bỏ prop nào.

### 4.2 Cấu trúc bên trong

Chia theo các mảnh của 360f (`Root`, `Trigger`, `Badge`, `Content`, `Section`, `SectionTitle`, `ChipGroup`, `Chip`,
`Divider`, `DateRange`, `Actions`, `Reset`, `Apply`). Dựng trên MUI (`Popover`), không thêm Radix. `config` sinh ra
các mảnh. Các mảnh nằm trong `src/components/ModernFilter/`; người lập plan quyết định có export hay không.

### 4.3 Giao diện (theo mockup, màu từ theme)

- **Trigger:** cao 34px, viền mảnh, icon `FilterIcon`, chữ "Bộ lọc" đậm. Có lọc đang áp dụng ⇒ huy hiệu tròn màu chính
  ghi số. Bảng đang mở ⇒ viền màu chính, nền nhạt.
- **Bảng:** rộng 400px trên `sm` trở lên (điện thoại giữ `calc(100vw - 32px)` như hiện tại), padding 20px, bo theo
  token radius lớn của theme, bóng lớn.
- **Nhóm:** tiêu đề đậm 14px. Chip cao 32px, nền nhạt, viền mảnh. Chip đang chọn: viền màu chính, chữ màu chính đậm,
  có `CheckIcon` nhỏ phía trước.
- **Khoảng ngày (owner chốt 2026-11-11):** vạch ngăn phía trên, hai ô **Từ ngày / Đến ngày luôn hiện** cạnh nhau, nhãn
  nhỏ phía trên mỗi ô. Mỗi ô là `ModernDateTimePicker` `mode="date"` có sẵn (D-161: ô có icon lịch, lịch tháng, rail
  "Chọn nhanh", chân "Xoá trắng / Hôm nay / Hoàn tất"). **Bỏ hàng chip mốc nhanh hiện nay**; mốc nhanh chuyển vào rail
  "Chọn nhanh" của lịch, xem §4.5.
- **Nhóm `searchable`:** giữ ô tìm trong nhóm.
- **Nhóm `single`:** chip chọn một. Chọn chip khác thì bỏ chip cũ.
- **Hành động:** trái "Đặt lại" (`RestoreIcon` hoặc glyph đặt lại có sẵn, màu chữ phụ, mờ khi không có lọc nào);
  phải "Áp dụng" (`CheckIcon`, nút chính).

### 4.4 Hành vi giữ nguyên (đã có test, không được đổi)

- Chọn trong bảng là **nháp**. Chỉ "Áp dụng" đẩy ra ngoài. Đóng bảng ⇒ bỏ nháp.
- "Đặt lại" áp dụng ngay `{}` và đóng bảng.
- Số trên trigger đếm theo giá trị **đã áp dụng**, không đếm nháp.
- Nhóm rỗng bị xoá khoá, không bao giờ đẩy `[]`. `pruneInactiveFilters` trước khi `onApply`.
- `closedSet` và `parseFilters` không đổi.

### 4.5 Khoảng ngày: mốc nhanh trong lịch (mở rộng `ModernDateTimePicker`)

Owner chốt: dùng component lịch đang có, **thêm tuỳ chỉnh mới** cho nó, không dựng lịch riêng.

- **Hiện trạng:** `ModernDateTimePicker` có `presets?: DateTimePreset[] | false`, mỗi mốc trả **một** ngày, mặc định
  là mốc tương lai ("3 ngày nữa", "1 tuần nữa", "Ngày cuối cùng của tháng") cho việc lên lịch. Bộ lọc thì cần mốc
  **quá khứ** và mỗi mốc đặt **cả hai đầu** khoảng.
- **Mở rộng (tương thích ngược):** thêm khả năng truyền mốc khoảng — một mốc có thể trả `[from, to]` thay vì một
  ngày — và một callback để nơi gọi nhận khoảng đó (người lập plan đặt tên prop; mọi nơi dùng `presets` hiện tại
  không phải sửa). Thêm i18n vi + en cho nhãn mốc mới.
- **Mốc của bộ lọc:** Hôm nay, Hôm qua, 7 ngày qua, 30 ngày qua — đúng bốn mốc bộ lọc đang có (`today`,
  `yesterday`, `7days`, `30days`). Rail "Chọn nhanh" ở **cả hai ô** liệt kê cùng bốn mốc; chọn một mốc ở ô nào cũng
  điền cả Từ lẫn Đến.
- **Giá trị lưu (giữ dạng hiện có, không đổi API, không gãy link cũ):**
  - Chọn mốc nhanh ⇒ lưu token như cũ (`["7days"]`) — mốc **trượt** theo ngày hiện tại. Hai ô hiện ngày đã tính ra
    từ token, kèm nhãn mốc để người dùng biết đây là khoảng trượt.
  - Tự chọn hoặc sửa một ô ⇒ chuyển sang `["custom", from, to]`. Một đầu trống được phép như hiện nay.
  - "Xoá trắng" cả hai ô ⇒ bỏ khoá nhóm (không đẩy `[]`).
  - URL cũ `?x=7days` hay `?x=custom&…` mở ra đúng như trước (`parseFilters` không đổi).
- Từ ngày không được sau Đến ngày: chặn bằng `minDateTime` / `maxDateTime` của từng ô.

## 5. Ô tìm — component mới `ModernSearchBar`

- Ô tìm trên thanh công cụ có hành vi khác ô nhập trong form (giãn rộng, phím tắt, không có nhãn nổi). Vì vậy tách
  thành component riêng theo `SearchBar` của 360f, thay vì thêm prop vào `ModernTextField`. **Owner duyệt tạo mới
  2026-11-11** (ngoại lệ có chủ đích của luật "không fork component gần giống").
- Props: `value`, `onChange(value)`, `onClear?`, `placeholder`, `aria-label` (bắt buộc), `id`, `shortcut?: boolean`
  (mặc định true), `width?` / `expandedWidth?` (mặc định 240 / 320).
- Giao diện: cao 34px, icon kính lúp trái (đổi màu chính khi focus), viền mảnh; focus ⇒ viền màu chính + vòng focus.
  Rộng 240px; focus hoặc có chữ ⇒ 320px, có chuyển động (tắt khi `prefers-reduced-motion`). Điện thoại: rộng 100%.
- Phím `/`: focus ô tìm khi người dùng **không** đang gõ trong ô nhập, textarea, `contenteditable` hay trình soạn
  Tiptap. Mỗi trang chỉ một ô có phím tắt. Hiện gợi ý `/` khi ô rỗng và không focus.
- Có chữ ⇒ nút xoá (`XIcon`, có `aria-label`). `Esc` khi đang focus ⇒ xoá chữ.
- **Nơi đổi sang `ModernSearchBar`** (đang dùng `ModernTextField kind="search"` trên thanh công cụ):
  `admin/audits/page.tsx`, `admin/courses/CoursesToolbar.tsx`, `admin/orders/page.tsx`, `admin/users/UsersToolbar.tsx`,
  `pricing/PricingTable.tsx`, `teach/classroom/[courseId]/students/RosterTable.tsx`, `teach/components/BankManager.tsx`,
  `teach/courses/TeachCoursesToolbar.tsx`, `teach/multimedia/MediaManager.tsx`. Ô tìm **trong** bảng lọc
  (`FilterChipGroup`) giữ `ModernTextField kind="search"`. Người lập plan grep lại trước khi chốt danh sách.
- **Hai dialog cũng đổi (quyết định của người viết spec):** `teach/components/BankPickerDialog.tsx` (~162) và
  `components/Media/MediaLibraryPicker.tsx` (~176) có ô tìm đi cùng `ModernFilter` nhưng không dùng `kind="search"`.
  Đổi sang `ModernSearchBar` với `shortcut={false}` (dialog mở trên trang có trình soạn). Trong dialog: `Esc` khi ô có
  chữ ⇒ chỉ xoá chữ, chặn lan ra dialog; ô rỗng ⇒ `Esc` đóng dialog như cũ. Test cả hai nhánh.
- `ModernSearchBar` nhận thêm `onKeyDown` để màn nào đang submit bằng Enter (ví dụ `UsersToolbar`) giữ hành vi.
- **Không thêm dòng "N kết quả"** vào thanh công cụ (mockup vẽ để minh hoạ; quyết định của người viết spec): các
  trang đã hiện tổng số ở đầu panel (`count={total}`), thêm nữa là hiện hai lần và mọi toolbar phải nhận thêm `total`.
- Hành vi tìm của từng màn (debounce, đẩy `?q=` lên URL, lọc client) không đổi.

## 6. Phân trang — `ModernPagination`

- Hai chế độ:
  - **URL** (như hiện tại): `basePath` + `params`, mỗi nút là `<Link>`, props tuần tự hoá được, dùng được từ Server
    Component.
  - **Client** (mới): `onPageChange(page)` + `onPageSizeChange?(size)`, không đụng URL. Thay `Pagination` của MUI
    đang dùng trực tiếp ở `BankManager.tsx`, `BankPickerDialog.tsx`, `MediaManager.tsx`.
- Giao diện: trái "Hiển thị **1–25** trên **146**" + ô chọn số dòng ("25 dòng", chỉ khi có `pageSizeOptions`). Phải:
  nút "Trước" (`ChevronIcon` trái + chữ), số trang, nút "Sau" (chữ + `ChevronIcon` phải). Trang hiện tại nền màu
  chính. Nhiều trang: luôn có trang 1 và trang cuối, hai trang kề trang hiện tại, chỗ hở là "…". Trang đầu ⇒ "Trước"
  mờ và không bấm được; trang cuối ⇒ "Sau" như vậy.
- Điện thoại: dòng "Hiển thị…" xuống dưới, chỉ còn Trước / "Trang 5 / 9" / Sau.
- Giữ nguyên: `total === 0` ⇒ không render; trang 1 bỏ tham số `page`; `defaultPageSize` bỏ khỏi URL; `scroll`.
- `ModernTable` dùng `ModernPagination` ⇒ 16 bảng đổi theo.

## 7. Ràng buộc

- Không file chịu lực nào trong danh sách `scripts/check-layout-guard.ts` dự kiến bị đụng. Nếu plan phải đụng ⇒
  `npm run test:layout`.
- i18n vi + en cho mọi chữ mới. Mọi ô nhập có `id` + nhãn (cổng `test:input-labels`).
- Thi hành theo D-435/D-440: agy hoặc OrcaRouter implement; controller kiểm cổng, đột biến, trình duyệt; reviewer Opus
  4 vai.

## 8. Test

- **ModernFilter:** test hiện có giữ xanh. Thêm: chip đã chọn có `aria-pressed="true"`; số đếm trên trigger theo giá
  trị đã áp dụng; Đặt lại mờ khi không có lọc; nhóm `single` bỏ chip cũ khi chọn chip mới; Áp dụng không đẩy `[]`.
- **Khoảng ngày + `ModernDateTimePicker`:** mọi test hiện có của picker giữ xanh (mốc một ngày không đổi); mốc khoảng
  điền cả hai ô; chọn "7 ngày qua" ⇒ lưu `["7days"]`; sửa tay một ô ⇒ `["custom", …]`; URL cũ `7days` hiện đúng
  ngày; Xoá trắng cả hai ⇒ không còn khoá nhóm; Từ không sau Đến.
- **ModernSearchBar:** `/` focus ô khi đang ở body; `/` khi đang gõ trong ô nhập khác ⇒ không cướp focus và ký tự `/`
  vẫn vào ô đó; nút xoá gọi `onClear` và trả focus về ô; `Esc` xoá chữ; `aria-label` có mặt.
- **ModernPagination:** chế độ URL giữ test cũ; chế độ client gọi `onPageChange`; dãy trang có "…" đúng (trang 1,
  giữa, cuối); Trước mờ ở trang đầu, Sau mờ ở trang cuối.
- **Từng màn đổi:** test hiện có giữ xanh (sửa selector nếu chỉ đổi cấu trúc DOM, không sửa kỳ vọng hành vi).

## 9. Kiểm trên trình duyệt (controller)

- 1440px và 390px: `/admin/users`, `/admin/courses`, `/admin/orders`, `/admin/audits`, `/teach/courses`,
  `/teach/multimedia`, ngân hàng câu hỏi, roster lớp, `/pricing`. Không tràn ngang, 0 request ≥ 400.
- Mở bảng lọc, chọn, Áp dụng ⇒ URL / danh sách đổi như trước; Đặt lại ⇒ về đầy đủ.
- Bấm `/` ⇒ ô tìm focus; gõ `/` trong ô tìm khác ⇒ không nhảy.

## 10. Để lại cho người lập plan

- Tên file và cách chia các mảnh bên trong `ModernFilter`.
- Glyph cụ thể cho "Đặt lại" (chọn trong `src/components/icons/`, theo skill `icon-design`).
- Thứ tự đổi các màn.
