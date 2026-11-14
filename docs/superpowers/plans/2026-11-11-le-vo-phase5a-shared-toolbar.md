# Đợt 5a "Lề vở": Thanh công cụ dùng chung — Implementation Plan

> **Implementer:** OrcaRouter khi gọi được (file nhỏ), agy cho file lớn hoặc nhiều file (D-440). Controller (Claude Opus
> effort high) kiểm diff, chạy cổng, đột biến, trình duyệt, review, ghi ledger. Owner đã cho thực hiện ngay sau khi viết plan.

**Goal:** bộ lọc dạng bảng theo 360f, ô tìm mới `ModernSearchBar`, phân trang mới (URL + client), áp cho mọi nơi đang dùng.

**Architecture:** Giữ API công khai của `ModernFilter` (`config`/`value`/`onApply`) và của `ModernPagination` (chế độ URL); chỉ
đổi bên trong và giao diện. Thêm hai thứ mới: component `ModernSearchBar` và khả năng "mốc khoảng" cho `ModernDateTimePicker`.
Logic thuần (giá trị khoảng ngày, dãy số trang) tách ra file `.ts` riêng để test không cần DOM.

**Tech Stack:** Next.js 16, React 19, MUI 9, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-11-le-vo-phase5a-shared-toolbar-design.md` (owner duyệt, commit `cf7705ba`). Mockup:
`docs/superpowers/specs/assets/2026-11-11-le-vo-phase5/admin-filter-popup.html`.

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge, push, tag. Không schema, migration, lệnh ghi DB.
- Không đổi chữ ký props hiện có của `ModernFilter`, `ModernPagination`, `ModernDateTimePicker` (chỉ thêm prop tuỳ chọn).
- Không thêm nhóm lọc mới cho màn nào. Không đổi API server, không đổi cách mỗi màn lưu trạng thái.
- Không bao giờ đẩy `[]` vào `FilterValues` (Prisma `{ in: [] }` ⇒ bảng trắng). `pruneInactiveFilters` trước `onApply`.
- Chữ hành động kèm icon từ `src/components/icons/` (`docs/design_philosophy.md` §8.2). Icon `aria-hidden`.
- Không màu, cỡ chữ, bo góc viết thẳng (`npm run test:style-literals` không tăng). Màu từ `theme.palette`, bo từ `var(--lh-radius-*)`.
- i18n vi + en cho mọi chữ mới. Mọi ô nhập có `id` + tên truy cập.
- Không đổi `HeaderSearchBar`, `CoursesIndexClient`, `HelpSearch`, `StudentSearch`.
- agy/OrcaRouter: không `.env*`, không `.claude/settings.json`, không `git checkout/restore/stash/reset` toàn repo, không
  `git add -A`, không `npm test` toàn bộ, không `next dev/start/build`, không Playwright.
- Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`. Prettier chỉ file đã sửa.

## Review Focus

1. Phím `/` khi người dùng đang gõ trong ô nhập, textarea, `contenteditable` (Tiptap) hay ô trong dialog ⇒ ký tự `/` vào đúng
   ô đó, ô tìm không cướp focus. Task 4.
2. Link đã đánh dấu có `?x=7days`, `?x=custom&…` với một đầu trống ⇒ mở ra đúng khoảng như trước và hai ô hiện đúng. Task 3.
3. `Esc` trong ô tìm ở dialog: có chữ ⇒ chỉ xoá chữ, dialog vẫn mở; ô rỗng ⇒ dialog đóng. Task 4 (component) + Task 6 (dialog).
4. Phân trang ở biên: `page` vượt `pageCount` (URL `?page=999`), chỉ 1 trang, `total === 0` ⇒ không vỡ, không nút bấm được
   tới trang không có. Task 5.
5. Lịch bật ra **bên trong** bảng lọc: chọn ngày hoặc mốc trong lịch ⇒ bảng lọc **không** đóng và không mất nháp. Task 3.

---

### Task 0: [Controller] Commit plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/le-vo-phase5a/progress.md`; thử OrcaRouter, `agy-doctor`.

### Task 1: Mốc khoảng cho `ModernDateTimePicker` (agy — file 1080 dòng)

**Files:** Modify `src/components/ModernDateTimePicker/index.tsx`, `index.test.tsx`, `src/i18n/messages/vi.ts`, `en.ts`.

**Produces:**

```ts
export interface DateRangePreset {
  /** key dưới `datetimePicker.rangePreset.*` */
  labelKey: string;
  /** Mốc khoảng, tính lúc bấm. `to` có thể null (khoảng mở đến hôm nay). */
  getRange: () => [Date, Date | null];
}
// thêm vào ModernDateTimePickerProps:
rangePresets?: DateRangePreset[];
onRangePreset?: (range: [Date, Date | null], preset: DateRangePreset) => void;
```

- `mode="date"` có `rangePresets` (không rỗng) ⇒ rail "Chọn nhanh" hiện **các mốc khoảng thay cho** `presets`; bấm một mốc ⇒
  gọi `onRangePreset(range, preset)` rồi đóng lịch, **không** gọi `onChange`.
- Không truyền `rangePresets` ⇒ hành vi cũ y nguyên (mốc một ngày, lọc `now/todayEnd/tomorrow9` ở `mode="date"`).
- i18n `datetimePicker.rangePreset.today|yesterday|last7|last30`: vi "Hôm nay", "Hôm qua", "7 ngày qua", "30 ngày qua"; en
  "Today", "Yesterday", "Last 7 days", "Last 30 days".
- Lịch nằm trong `Popover` khác (bảng lọc): bấm trong lịch không được lan click ra ngoài làm Popover cha đóng (đọc cách MUI
  Popover đóng — `onClose` theo backdrop click — rồi chứng minh bằng test ở Task 3).

**Test (thêm vào `index.test.tsx`, test cũ giữ xanh):** `range presets replace single presets in the quick-pick rail`;
`clicking a range preset calls onRangePreset with both ends and closes, without onChange`; `without rangePresets the rail is
unchanged` (assert nhãn mốc một ngày cũ vẫn có).

### Task 2: Giao diện `ModernFilter` theo 360f (OrcaRouter)

**Files:** Modify `src/components/ModernFilter/index.tsx`, `FilterChipGroup.tsx` (+ test hiện có), Create
`src/components/ModernFilter/parts.tsx` (+ `parts.test.tsx`), i18n nếu thêm chữ.

**Produces (`parts.tsx`, nội bộ của ModernFilter):** `FilterTrigger({ count, open, label, onClick })`,
`FilterSection({ title, children })`, `FilterChip({ selected, onClick, children })` (render `<button aria-pressed>`),
`FilterActions({ onReset, onApply, resetDisabled })`.

- Trigger: cao 34px, viền `divider`, `FilterIcon` 18px, chữ đậm 13px; `count > 0` ⇒ huy hiệu tròn `primary.main` ghi số (thay
  `Badge` hiện tại); `open` ⇒ viền `primary.main`, nền `action.hover`.
- Bảng: `width: { xs: "calc(100vw - 32px)", sm: 400 }`, padding 20px (`p: 2.5`), bóng lớn theo theme. Giữ comment hiện có về
  `borderRadius` và `100vw`.
- Chip: cao 32px, nền `action.hover`, viền `divider`, bo `var(--lh-radius-sm)`; `selected` ⇒ viền + chữ `primary.main`, đậm,
  `CheckIcon` 13px phía trước.
- Actions: trái "Đặt lại" — `RestoreIcon` (đọc skill `icon-design`, glyph có sẵn), chữ `text.secondary`, `disabled` khi không có
  lọc; phải "Áp dụng" — `CheckIcon`, `ModernButton buttonVariant="primary"`.
- Hành vi §4.4 spec giữ nguyên.

**Test:** test hiện có của `index.test.tsx`, `FilterChipGroup.test.tsx` giữ xanh (sửa selector nếu chỉ DOM đổi, không sửa kỳ
vọng hành vi); thêm `selected chip has aria-pressed=true and a check icon`; `trigger shows the applied count, not the draft
count`; `reset is disabled when nothing is applied`; `single group: choosing a chip unselects the previous one`; `apply never
emits an empty array` (đột biến bỏ `pruneInactiveFilters` ⇒ đỏ).

### Task 3: Khoảng ngày hai ô (OrcaRouter, sau Task 1)

**Files:** Create `src/components/ModernFilter/date-group-value.ts` (+ `.test.ts`); Modify `FilterDateGroup.tsx` (+ test).

**Produces (`date-group-value.ts`, thuần):**

```ts
export type DateGroupPresetToken = "today" | "yesterday" | "7days" | "30days";
export interface DateGroupDisplay { preset: DateGroupPresetToken | null; from: Date | null; to: Date | null }
export function readDateGroup(value: string[] | undefined, now: Date): DateGroupDisplay;
export function presetValue(token: DateGroupPresetToken): string[];          // ["7days"]
export function customValue(from: Date | null, to: Date | null): string[];   // ["custom","YYYY-MM-DD","YYYY-MM-DD"] | [] khi cả hai null
export const DATE_GROUP_RANGE_PRESETS: { token: DateGroupPresetToken; labelKey: string; getRange(now: Date): [Date, Date] }[];
```

- `readDateGroup`: token ⇒ `from`/`to` tính bằng `computeDateRange` (`src/lib/date-range.ts`); `7days`/`30days` có `to` = hôm nay
  để hiển thị. `custom` ⇒ hai ngày (đầu trống ⇒ null). Rỗng/không hợp lệ ⇒ tất cả null.
- `customValue(null, null)` ⇒ `[]` để `setGroup` xoá khoá (không lưu `["custom","",""]`).
- `FilterDateGroup`: tiêu đề nhóm + hai `ModernDateTimePicker mode="date" size="small" labelPlacement="above"` (Từ ngày / Đến
  ngày, `id` riêng, nhãn i18n), cạnh nhau (`grid` 2 cột, `minmax(0,1fr)`). Hai ô truyền `rangePresets` từ
  `DATE_GROUP_RANGE_PRESETS` + `onRangePreset` ⇒ `onChange(presetValue(token))`. Sửa tay một ô ⇒ `onChange(customValue(…))`.
  Ô Từ `maxDateTime = to`, ô Đến `minDateTime = from`. Đang là token ⇒ dưới hai ô hiện nhãn mốc (ví dụ "7 ngày qua") màu phụ.
  **Bỏ hàng chip preset cũ.**

**Test:** `date-group-value.test.ts` — `reads a preset token into computed dates`; `7days shows today as the end`;
`reads custom with one empty side`; `customValue(null,null) is []`; `presetValue/customValue round-trip through
dateRangeFromValue`. `FilterDateGroup.test.tsx` — `range preset fills both fields and stores the token`; `editing a field
switches to custom`; `clearing both removes the group`; `old URL value ["7days"] renders both dates`. Trong
`index.test.tsx` của ModernFilter: `picking a date inside the filter popup keeps the popup open and the draft` (Review Focus 5).

### Task 4: `ModernSearchBar` (OrcaRouter)

**Files:** Create `src/components/ModernSearchBar/index.tsx` (+ `index.test.tsx`), i18n.

**Produces:**

```ts
export interface ModernSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;                    // mặc định gọi onChange("")
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  placeholder?: string;
  "aria-label": string;
  id: string;
  shortcut?: boolean;                      // mặc định true
  width?: number;                          // mặc định 240
  expandedWidth?: number;                  // mặc định 320
  autoFocus?: boolean;
}
export default function ModernSearchBar(props: ModernSearchBarProps): JSX.Element;
```

- Cao 34px, `SearchIcon` 18px (màu `text.disabled`, focus ⇒ `primary.main`), viền `divider`, bo `var(--lh-radius-sm)`. Rộng
  `width`; focus hoặc có chữ ⇒ `expandedWidth`, `transition` width (tắt khi `prefers-reduced-motion`). `xs` ⇒ 100%.
- Có chữ ⇒ nút xoá `XIcon` (`aria-label` i18n `searchBar.clear`), xoá xong trả focus về input. Không chữ, không focus,
  `shortcut` ⇒ gợi ý phím `/` (`<kbd>`, `aria-hidden`).
- Phím `/` (listener `keydown` trên `document`, gỡ khi unmount): bỏ qua khi `event.target` là `input`, `textarea`, `select`,
  `[contenteditable]` hoặc nằm trong chúng, hoặc khi có modifier; ngược lại `preventDefault` + focus input.
- `Esc` khi input focus: có chữ ⇒ xoá + `stopPropagation` (dialog không đóng); rỗng ⇒ không chặn.
- `onKeyDown` của nơi gọi chạy sau xử lý Esc.

**Test:** `slash focuses the input from the page body`; `slash typed in another input stays in that input` (Review Focus 1);
`slash inside contenteditable is ignored`; `clear button calls onClear and refocuses`; `Escape with text clears and stops
propagation` (bọc trong div có `onKeyDown` spy ⇒ không nhận); `Escape when empty propagates`; `shortcut=false ignores slash`;
`has the given id and aria-label`.

### Task 5: `ModernPagination` mới (OrcaRouter)

**Files:** Create `src/components/ModernPagination/page-items.ts` (+ `.test.ts`); Modify `ModernPagination/index.tsx`,
`index.test.tsx`, `scroll.test.tsx` (chỉ sửa selector nếu cần), i18n.

**Produces:**

```ts
// page-items.ts
export type PageItem = number | "gap";
export function pageItems(page: number, pageCount: number): PageItem[];
// luôn có 1 và pageCount; page-1, page, page+1; khoảng hở ≥2 ⇒ "gap"; hở đúng 1 trang ⇒ ghi số trang đó.
// index.tsx — props thêm (tuỳ chọn), chế độ client khi có onPageChange:
onPageChange?: (page: number) => void;
onPageSizeChange?: (size: number) => void;
```

- `basePath` thành tuỳ chọn trong type; phải có `basePath` **hoặc** `onPageChange` (kiểu union hoặc kiểm runtime, plan để
  implementer chọn, test cả hai).
- `page` kẹp vào `[1, pageCount]` trước khi tính (URL `?page=999` ⇒ hiện trang cuối, không ra "Hiển thị 24701–…").
- Giao diện: trái `Hiển thị <b>{from}–{to}</b> trên <b>{total}</b>` (i18n có tham số) + chọn số dòng (khi có
  `pageSizeOptions`, nhãn "{n} dòng"); phải nút "Trước" (`ChevronIcon` xoay trái) + số trang + "Sau" (`ChevronIcon` phải), nút
  cao 30px, trang hiện tại nền `primary.main` chữ `primary.contrastText`, `aria-current="page"`; "Trước" ở trang 1 và "Sau" ở
  trang cuối `aria-disabled` + không phải link/không gọi callback. `xs` ⇒ chỉ Trước / "Trang {page} / {pageCount}" / Sau, dòng
  "Hiển thị" xuống dưới.
- Giữ: `total === 0` ⇒ `null`; trang 1 bỏ `page` khỏi URL; `defaultPageSize` bỏ khỏi URL; `scroll`; `hideLabel`.
- Chỉ 1 trang ⇒ vẫn hiện dòng "Hiển thị" (và chọn số dòng nếu có), ẩn cụm nút.

**Test:** `page-items.test.ts` — `(1,1)`, `(1,6)` ⇒ `[1,2,"gap",6]`, `(5,9)` ⇒ `[1,"gap",4,5,6,"gap",9]`, `(3,6)` ⇒
`[1,2,3,4,5,6]` (hở đúng một trang 5 ⇒ ghi số); `(9,9)` ⇒ `[1,"gap",8,9]`; `(1,2)` ⇒ `[1,2]`. `index.test.tsx` — test cũ giữ; `client mode calls onPageChange and renders no
links`; `previous is disabled on the first page and next on the last`; `page beyond pageCount is clamped` (Review Focus 4);
`current page has aria-current`; `single page hides the nav buttons`.

### Task 6: Đổi ô tìm sang `ModernSearchBar` (agy — 11 file)

**Files (grep lại `kind="search"` trước khi làm):** `src/app/admin/audits/page.tsx`, `admin/courses/CoursesToolbar.tsx`,
`admin/orders/page.tsx`, `admin/users/UsersToolbar.tsx`, `src/app/pricing/PricingTable.tsx`,
`teach/classroom/[courseId]/students/RosterTable.tsx`, `teach/components/BankManager.tsx`, `teach/courses/TeachCoursesToolbar.tsx`,
`teach/multimedia/MediaManager.tsx`, `teach/components/BankPickerDialog.tsx` (~162), `src/components/Media/MediaLibraryPicker.tsx`
(~176) + test cùng thư mục.

- Giữ nguyên debounce, đẩy `?q=`, submit Enter (qua `onKeyDown`), giá trị khởi tạo từ URL.
- Hai dialog: `shortcut={false}`.
- Mỗi trang chỉ một `ModernSearchBar` có `shortcut`.
- Hàng thanh công cụ: ô tìm + `ModernFilter` cạnh nhau bên trái, nút chính (nếu có) bên phải; không kéo ô tìm `flex: 1`.
- `FilterChipGroup` giữ `ModernTextField kind="search"`.

**Test:** test hiện có giữ xanh; mỗi dialog thêm `Escape in the search with text keeps the dialog open` và `Escape when the
search is empty closes the dialog` (Review Focus 3).

### Task 7: Đổi `Pagination` của MUI sang `ModernPagination` chế độ client (agy, cùng lượt Task 6)

**Files:** `teach/components/BankManager.tsx` (~520), `BankPickerDialog.tsx`, `teach/multimedia/MediaManager.tsx` (+ test).

- `ModernPagination page total pageSize onPageChange` (+ `pageSizeOptions`/`onPageSizeChange` chỉ khi màn đang có chọn số dòng).
- Bỏ import `Pagination` của MUI; grep `from "@mui/material"` còn `Pagination` ⇒ 0 ngoài `ModernPagination`.

**Test:** test hiện có giữ xanh; mỗi màn `going to page 2 shows the second page of items`.

### Task 8: [Controller] Cổng, trình duyệt, ghi nhận

- lint, typecheck, `test:i18n`, `test:new-files`, `test:style-literals`, `test:input-labels`, `test:layout-guard`, toàn bộ vitest,
  build.
- Trình duyệt 1440 và 390 (spec §9): mở bảng lọc, chọn chip + mốc ngày, Áp dụng ⇒ URL/danh sách đổi; Đặt lại; mở link
  `?created=7days` cũ; `/` focus ô tìm, `/` trong ô khác không nhảy; phân trang URL và client; không tràn ngang; 0 request ≥ 400.
- Review Opus 4 vai (tối đa 3 vòng), Decision Log D-445, memory.
