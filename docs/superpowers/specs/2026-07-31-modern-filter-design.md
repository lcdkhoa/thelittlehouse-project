# ModernFilter — bộ lọc dùng chung dạng popup

**Ngày:** 2026-07-31
**Trạng thái:** ĐÓNG (Pha 1–3 + rà PM + trả hết nợ) — 2026-08-01. Decision Log: **D-300** (pha 1) · **D-301** (QA pha 1) · **D-302** (pha 2) · **D-303** (rà PM pha 2) · **D-308** (pha 3) · **D-310** (rà PM pha 3, vá picker ảnh) · **D-311** (đóng sạch nợ).
**Sửa so với spec sau khi QA (D-301):** §6.6 chặt hơn — badge đếm theo `isGroupActive`, nên nhóm `dateRange` dạng `["custom","",""]` (bấm Tuỳ chỉnh mà chưa chọn ngày) **không** tính là đang lọc; §6.8 dùng `calc(100vw - 32px)` chứ **không** phải `100vw` (MUI kẹp vị trí bằng `if/else-if` nên paper rộng đúng viewport bị đẩy ra ngoài rồi không kẹp lại).
**Owner quyết định:** multi-select (chấp nhận sửa backend) · có nút Apply + Reset · loại `/courses` khỏi scope · mở rộng `ModernChip` thêm prop `selected`

---

## 1. Vấn đề

Toolbar lọc hiện tại là một hàng dropdown MUI đặt cạnh ô tìm kiếm. Nó hỏng theo ba hướng:

1. **Không co giãn.** Mỗi filter mới chiếm thêm ~160px chiều ngang. `/admin/orders` đã có 4 control trên một hàng; thêm cái thứ năm là tràn hoặc xuống dòng xấu.
2. **Không dùng lại được.** Toolbar được viết inline trong từng trang. `/admin/orders` (`page.tsx:356-434`) và `/admin/audits` (`page.tsx:159-226`) chứa hai bản sao gần như y hệt, trong đó `computeDateRange` bị copy nguyên 43 dòng (`orders/page.tsx:40-82` ↔ `audits/page.tsx:19-61`) — comment trong `audits` còn tự thú _"matching the pattern used on /admin/orders"_.
3. **Single-select cứng.** Không xem được "đơn PENDING **hoặc** FAILED" trong một lần.

**Codebase chưa có component filter dùng chung.** `src/components/SearchAndFilter/SearchFilterBar.tsx` có tồn tại nhưng là **code chết** — grep toàn `src/` chỉ có `SearchFilterBar.test.tsx` của chính nó import, không trang nào dùng. Nó cũng khác bản chất (search + tabs + chip inline căn giữa, di sản trang Tools/Blogs đã gỡ).

---

## 2. Phạm vi

### 2.1 Trong scope — 10 surface

| Pha | Surface              | File                                                          |
| --- | -------------------- | ------------------------------------------------------------- |
| 1   | `/admin/orders`      | `src/app/admin/orders/page.tsx`                               |
| 1   | `/admin/audits`      | `src/app/admin/audits/page.tsx`                               |
| 1   | `/admin/users`       | `src/app/admin/users/UsersToolbar.tsx`                        |
| 2   | `/admin/courses`     | `src/app/admin/courses/CoursesToolbar.tsx`                    |
| 2   | `/teach`             | `src/app/teach/page.tsx`                                      |
| 2   | `/teach/multimedia`  | `src/app/teach/multimedia/MediaManager.tsx`                   |
| 2   | Ngân hàng câu hỏi    | `src/app/teach/components/BankManager.tsx`                    |
| 3   | Roster lớp học       | `src/app/teach/classroom/[courseId]/students/RosterTable.tsx` |
| 3   | Chọn câu hỏi từ bank | `src/app/teach/components/BankPickerDialog.tsx`               |
| 3   | Chọn media           | `src/components/Media/MediaLibraryPicker.tsx`                 |

### 2.2 Ngoài scope — có lý do

| Surface                                                           | Vì sao loại                                                                                                                                                                                                                               |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/courses` (catalog công khai)                                    | Chip category ở đây là **cách điều hướng chính** của học viên, không phải công cụ thu hẹp: khi không lọc thì render rail ngang theo nhóm, khi lọc mới đổ về grid phẳng (`CoursesIndexClient.tsx:183-202`). Giấu vào popup là bước lùi UX. |
| `HeaderSearchBar`, `HelpGuide/HelpSearch`                         | Không phải trang danh sách — search toàn cục và search tài liệu.                                                                                                                                                                          |
| `/admin/discounts`, `/admin/certificates`, `/admin/notifications` | **Chưa hề có ô search.** Thêm search + filter ở đây là tính năng mới, không phải migrate.                                                                                                                                                 |

### 2.3 Xoá code chết

Gỡ `src/components/SearchAndFilter/` (cả `SearchFilterBar.tsx` và test) — 0 nơi dùng, và để lại sẽ gây nhầm với `ModernFilter`.

---

## 3. Kiến trúc component

### 3.1 Nguyên tắc: thuần UI, không biết gì về server

`ModernFilter` **controlled hoàn toàn**. Nó nhận giá trị đã áp dụng và trả về giá trị mới; nó không fetch, không đụng URL, không biết Prisma là gì.

Bắt buộc như vậy vì ba surface dùng ba cơ chế lưu trạng thái khác nhau:

| Cơ chế                                  | Nơi dùng                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------- |
| URL param → server component render lại | `/admin/users`, `/admin/courses`, `/teach`                                         |
| Client state → `fetch` API              | `/admin/orders`, `/admin/audits`, `MediaManager`, `BankManager`, hai dialog picker |
| Predicate client-side trên mảng đã tải  | `RosterTable`                                                                      |

Một component tự ôm persistence sẽ vỡ ít nhất hai trong ba.

### 3.2 Cấu trúc file

```
src/components/ModernFilter/
├── index.tsx           # nút trigger + badge + Popover + draft state + Apply/Reset
├── types.ts            # FilterGroup, FilterOption, FilterValues
├── FilterChipGroup.tsx # một nhóm chip (multiselect / single)
├── FilterDateGroup.tsx # nhóm dateRange: preset + ModernDateTimePicker mode="range"
├── index.test.tsx
└── FilterChipGroup.test.tsx
```

### 3.3 Kiểu dữ liệu

```ts
export interface FilterOption {
  value: string;
  label: string;
}

export type FilterGroup =
  | {
      name: string;
      label: string;
      type: "multiselect";
      options: FilterOption[];
      /** Bật ô tìm trong nhóm khi options dài (owner, category). */
      searchable?: boolean;
    }
  | { name: string; label: string; type: "single"; options: FilterOption[] }
  | { name: string; label: string; type: "dateRange"; presets?: boolean };

/**
 * Giá trị đã áp dụng, khoá theo `FilterGroup.name`.
 * - multiselect → ["PENDING", "PAID"]
 * - single      → ["overSeats"]
 * - dateRange   → ["7days"] | ["custom", "2026-07-01", "2026-07-31"]
 * Nhóm không lọc thì KHÔNG có khoá (không phải mảng rỗng — xem §6.1).
 */
export type FilterValues = Record<string, string[] | undefined>;
```

### 3.4 Props

```ts
interface ModernFilterProps {
  config: FilterGroup[];
  /** Giá trị ĐÃ áp dụng (nguồn sự thật của caller). */
  value: FilterValues;
  /** Gọi khi bấm Apply hoặc Reset. Caller tự quyết ghi vào URL hay state. */
  onApply: (next: FilterValues) => void;
  /** aria-label cho nút; mặc định lấy từ i18n. */
  label?: string;
}
```

### 3.5 Hành vi

- Nút trigger là icon phễu; khi có filter đang áp dụng thì hiện badge **đếm số nhóm đã áp dụng**.
- Bấm nút mở `Popover`; popup khởi tạo `draft` = `value`.
- Chip trong popup chỉ đổi `draft`, chưa ảnh hưởng danh sách.
- **Apply** → `onApply(draft)` + đóng popup.
- **Reset** → `onApply({})` + đóng popup (xem §6.3 vì sao Reset apply luôn).
- Đóng popup mà không Apply → `draft` bị bỏ, `value` giữ nguyên.

### 3.6 Mở rộng `ModernChip` — đúng một prop

Thêm `selected?: boolean` vào `ModernChipProps` (`src/components/ModernChip/index.tsx`).

Khi `selected`: viền `1px solid primary.main`, nền `rgba(primary.mainChannel / 0.09)`, `fontWeight: 700`, chữ `primary.main`. Khi không: giữ nguyên `tone` hiện hành.

Không tạo chip riêng trong `ModernFilter` — đó đúng là kiểu fork near-duplicate mà rule trong `CLAUDE.md` cấm (tiền lệ `ModernTooltip`).

---

## 4. Ba module thuần logic

Tách khỏi JSX để test được và đạt coverage cao.

### 4.1 `src/lib/date-range.ts`

Rút `computeDateRange` đang bị copy hai bản. Chữ ký giữ nguyên hành vi hiện tại (mốc theo **ngày địa phương**):

```ts
export function computeDateRange(
  preset: string,
  startDate: string,
  endDate: string,
): { from?: string; to?: string };
```

Preset: `all` · `today` · `yesterday` · `7days` · `30days` · `custom`.

Sau khi rút, `orders/page.tsx:40-82` và `audits/page.tsx:19-61` **xoá hẳn**, import từ đây.

### 4.2 `src/lib/filter-params.ts`

```ts
/** FilterValues → cặp query param. Nhóm rỗng bị bỏ hẳn, không sinh `key=`. */
export function serializeFilters(values: FilterValues): Record<string, string>;

/** Query param → FilterValues, chỉ giữ nhóm có trong config. */
export function parseFilters(
  params: URLSearchParams | Record<string, string | undefined>,
  config: FilterGroup[],
): FilterValues;

/** Đếm số nhóm đang thực sự lọc — dùng cho badge. */
export function countActiveFilters(values: FilterValues): number;
```

Định dạng chuỗi: CSV — `status=PENDING,PAID`.

### 4.3 `csvEnum` trong `src/lib/validation.ts`

```ts
/**
 * "PENDING,PAID" → ["PENDING", "PAID"].
 * Giá trị lạ bị LOẠI BỎ, không throw (xem §6.2).
 * Chuỗi rỗng / không còn giá trị hợp lệ nào → undefined (xem §6.1).
 */
export function csvEnum<T extends string>(values: readonly [T, ...T[]]): z.ZodType<T[] | undefined>;
```

Đặt cạnh `emptyToUndef` đang có, cùng phong cách.

---

## 5. Thay đổi theo từng surface

Mọi cột đã đối chiếu trực tiếp với `prisma/schema.prisma`.

### 5.1 `/admin/orders` — Pha 1

| Nhóm        | Kiểu        | Cột                          | Ghi chú                                                                                                             |
| ----------- | ----------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Trạng thái  | multiselect | `Order.status` (có index)    | **Bổ sung `EXPIRED`** — zod đã cho phép (`validation.ts:1434`) nhưng dropdown UI bỏ sót (`orders/page.tsx:375-379`) |
| Gói         | multiselect | `Order.planKey`              |                                                                                                                     |
| Phương thức | multiselect | `Order.provider`             | **Mới.** `MOMO` / `VNPAY` / `VIETQR`                                                                                |
| Thời gian   | dateRange   | `Order.createdAt` (có index) |                                                                                                                     |

Backend `src/app/api/admin/orders/route.ts:24`:

```diff
- if (status) where.status = status;
+ if (statuses?.length) where.status = { in: statuses };
- if (plan) where.planKey = { equals: plan, mode: "insensitive" };
+ if (plans?.length) where.planKey = { in: plans, mode: "insensitive" };
+ if (providers?.length) where.provider = { in: providers };
```

`adminOrdersQuerySchema` (`validation.ts:1428-1439`) đổi `status`/`plan` sang `csvEnum`, thêm `provider`.

### 5.2 `/admin/audits` — Pha 1

| Nhóm      | Kiểu        | Cột                                 | Ghi chú                                                                                                                                      |
| --------- | ----------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Hành động | multiselect | `AdminAuditLog.action` (có index)   | options từ `ADMIN_AUDIT_ACTIONS`                                                                                                             |
| Đối tượng | multiselect | `AdminAuditLog.resource` (có index) | **Mới.** Cột đã có index sẵn nhưng UI chưa lọc được. Giá trị: `user`, `plan`, `feature`, `discount`, `order`, `certificate`, `course_backup` |
| Thời gian | dateRange   | `AdminAuditLog.createdAt`           |                                                                                                                                              |

Ô tìm theo email quản trị viên (`actorEmail`) **giữ ngoài popup**, cạnh ô search.

`adminAuditLogsQuerySchema` (`validation.ts:1442-1449`): `action` → `csvEnum(ADMIN_AUDIT_ACTIONS)`, thêm `resource`.

`resource` là `String` tự do trong schema chứ không phải enum Prisma → cần một hằng `ADMIN_AUDIT_RESOURCES` trong `src/configs/admin-audit-actions.ts` (nơi đã có `ADMIN_AUDIT_ACTIONS`) để vừa dựng options vừa làm enum cho zod.

### 5.3 `/admin/users` — Pha 1

| Nhóm        | Kiểu        | Cột              | Ghi chú                                                                |
| ----------- | ----------- | ---------------- | ---------------------------------------------------------------------- |
| Vai trò     | multiselect | `User.role`      |                                                                        |
| Trạng thái  | multiselect | `User.banned`    | `active` / `banned`                                                    |
| Gói đăng ký | multiselect | `User.tier`      | **Mới.** Cột "GÓI ĐĂNG KÍ" đã hiển thị trong bảng nhưng không lọc được |
| Bộ lọc ghế  | **single**  | _không phải cột_ | `overSeats` — xem §6.4                                                 |

`UsersToolbar.tsx` vẫn đẩy URL param như hiện tại; `admin/users/page.tsx:43+` đổi sang `{ in: [...] }`.

### 5.4 `/admin/courses` — Pha 2

Hiện chỉ có ô search, **chưa filter nào**. Thêm bốn nhóm:

| Nhóm       | Kiểu                      | Cột                                                                                    |
| ---------- | ------------------------- | -------------------------------------------------------------------------------------- |
| Hiển thị   | multiselect               | `Course.visibility` — **`PRIVATE` / `PUBLIC` (KHÔNG có `DRAFT`)** — xem ghi chú dưới   |
| Cấp độ     | multiselect               | `Course.level` — `TIEU_HOC` / `THCS` / `THPT` / `DAI_HOC` / `NGUOI_DI_LAM` / `MOI_CAP` |
| Chủ đề     | multiselect, `searchable` | `Course.categoryId` (có index)                                                         |
| Chủ sở hữu | multiselect, `searchable` | `Course.ownerId` (có index) — **chỉ trang admin**                                      |

Options của Chủ đề / Chủ sở hữu do server component nạp (`prisma.category.findMany` và `prisma.user.findMany({ where: { role: { in: ["teacher","admin"] } } })`) rồi truyền xuống toolbar dưới dạng `FilterOption[]`.

> **🔴 Sửa spec 2026-07-31 (phát hiện khi bắt đầu Task 12).** Bản spec đầu liệt kê `DRAFT` trong nhóm Hiển thị — **sai, mâu thuẫn với D-42**. `/admin/courses` cố ý **chỉ quản lý khoá không phải nháp**: `page.tsx:35-36` ràng buộc cứng `visibility: { in: ["PUBLIC","PRIVATE"] }` với comment _"Drafts are intentionally excluded (see the requirement)"_, và D-42 ghi rõ đây là yêu cầu của chủ dự án ("all non-draft courses").
>
> **Quyết định:** giữ ràng buộc cứng, nhóm Hiển thị **chỉ có `PRIVATE` / `PUBLIC`**. Không chọn phương án "mặc định ẩn nháp nhưng chọn chip DRAFT thì hiện" vì nó phá bất biến §6.1 — chọn cả 3 chip sẽ cho kết quả khác với không chọn chip nào, tức ý nghĩa tập dữ liệu đổi tuỳ người dùng có chạm bộ lọc hay chưa. Việc admin có nên thấy nháp hay không là **quyết định sản phẩm riêng**, không gộp vào epic refactor bộ lọc.
>
> **Kèm theo:** `CoursesTable.tsx:43-47` map mọi giá trị khác `PUBLIC` thành nhãn "Riêng tư" trong khi `Row.visibility` đã khai cả `"DRAFT"` — mìn chờ nổ nếu sau này bỏ ràng buộc. Sửa cho đủ 3 nhãn (`teach.visibility.draft` đã có ở cả vi/en).

### 5.5 `/teach` — Pha 2

Ba nhóm: Hiển thị, Cấp độ, Chủ đề (không có Chủ sở hữu — giáo viên chỉ thấy khoá của mình).

**Lưu ý kiến trúc:** toolbar hiện tại là `<form action="/teach" method="GET">` với `<input>` thuần (`teach/page.tsx:121-140`) — submit phía server, không có client state. Phải tách thành một client component `TeachCoursesToolbar` đẩy URL param, cùng khuôn với `UsersToolbar`. Đây là thay đổi kiến trúc thật, không phải chỉnh sửa cosmetic.

### 5.6 `MediaManager` — Pha 2

| Nhóm         | Kiểu                      | Backend                                                   |
| ------------ | ------------------------- | --------------------------------------------------------- |
| Loại         | multiselect               | `MediaAsset.kind` — API đã có                             |
| Khoá học     | multiselect, `searchable` | `courseId` — API đã có; options lấy từ **facet** (§5.11)  |
| Chưa dùng    | single                    | `unusedOnly` — API đã có (`assets/route.ts:26`)           |
| Ngày tải lên | dateRange                 | `MediaAsset.createdAt` — **cần thêm** `from`/`to` vào API |

### 5.7 `BankManager` — Pha 2

| Nhóm         | Kiểu                      | Backend                                                                                                                                                                                  |
| ------------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loại câu hỏi | multiselect               | `BankQuestion.type` — API đã có                                                                                                                                                          |
| Thẻ          | multiselect, `searchable` | `tags` — **API đã hỗ trợ `tag` đơn** (`tags: { has: tag }`, `bank/questions/route.ts:31`) nhưng **UI chưa expose**. Multi → `tags: { hasSome: [...] }`; options lấy từ **facet** (§5.11) |

### 5.8 `RosterTable` — Pha 3

Không có cột DB nào để lọc: `RosterRow` là dữ liệu đã tính sẵn phía server rồi render toàn bộ (`userId/name/email/completed/total/percent/avgPercent/missing`), và search hiện lọc client-side trên mảng `rows` (`RosterTable.tsx:74-79`).

Một nhóm **filter dẫn xuất**, tính bằng predicate trên client:

| Giá trị      | Điều kiện                            |
| ------------ | ------------------------------------ |
| `notStarted` | `completed === 0`                    |
| `inProgress` | `completed > 0 && completed < total` |
| `completed`  | `total > 0 && completed === total`   |
| `hasMissing` | `missing > 0`                        |

Kiểu `multiselect`; nhiều giá trị hợp bằng **OR**. Không đụng server, không đụng URL.

Đây chính là ca chứng minh vì sao `ModernFilter` phải thuần UI: cùng một component, một nơi dịch ra query param, nơi khác dịch ra predicate.

### 5.9 `BankPickerDialog` — Pha 3

Cùng cấu hình với `BankManager` (§5.7) để hai bề mặt cùng dữ liệu hành xử giống nhau.

`Popover` lồng trong `ModernDialog`: phải kiểm tra focus-trap và z-index thực tế trên trình duyệt, không suy đoán.

### 5.10 `MediaLibraryPicker` — Pha 3

`kind` **không** phải filter ở đây: nó là prop bị caller khoá cứng (`MediaLibraryPicker.tsx:41-44` — mở từ block video thì `kind="VIDEO"`), và `status=READY` cũng bị ép cứng (`:78`). Ba nhóm mới:

| Nhóm         | Kiểu                      | Backend                                                                     |
| ------------ | ------------------------- | --------------------------------------------------------------------------- |
| Khoá học     | multiselect, `searchable` | `courseId` — **API đã có** (`assets/route.ts:23`); options từ facet (§5.11) |
| Chưa dùng    | single                    | `unusedOnly` — **API đã có**                                                |
| Ngày tải lên | dateRange                 | `createdAt` — cần thêm (dùng chung với §5.6)                                |

### 5.11 Facet — nguồn options cho nhóm động

Hai nhóm có options **không suy ra được từ hằng số**: `tags` (BankQuestion) và `courseId` (MediaAsset). Cả hai đều **chưa có nguồn** trong codebase:

- Không có endpoint nào trả danh sách tag; `/api/bank/questions` chỉ trả các câu hỏi của **trang hiện tại**. Dựng options từ trang đang tải là **sai** — tag chỉ xuất hiện ở trang 2 sẽ biến mất khỏi bộ lọc.
- `GET /api/courses` **không dùng được** làm nguồn danh sách khoá học: nó là catalog (`courseListWhere(ctx.user)` + `COURSE_CARD_SELECT`), tức những khoá người dùng **được xem**, không phải những khoá có tài nguyên của họ.

**Quyết định:** thêm **facet** vào chính response của hai endpoint đang dùng, tính trên **toàn bộ** tập dữ liệu mà người gọi được phép thấy (không phải trang hiện tại), và **áp đúng scope theo vai** như query chính:

| Endpoint                  | Facet thêm vào                         | Scope                                                               |
| ------------------------- | -------------------------------------- | ------------------------------------------------------------------- |
| `GET /api/bank/questions` | `facets: { tags: string[] }`           | `ownerId: user.id` — bank là của riêng người tạo                    |
| `GET /api/media/assets`   | `facets: { courses: { id, title }[] }` | admin: tất cả; giáo viên: `ownerId: user.id` (`assets/route.ts:29`) |

Facet tính **trước khi** áp filter của người dùng, nếu không thì chọn một tag sẽ làm các tag còn lại biến mất khỏi popup — không bỏ chọn lại được.

Cách này tránh phải tạo endpoint mới, tránh thêm một vòng request, và tránh dùng nhầm nguồn dữ liệu sai scope.

---

## 6. Rủi ro và quyết định

### 6.1 🔴 `{ in: [] }` trả về 0 dòng, không phải "không lọc"

Prisma dịch `{ in: [] }` thành `WHERE x IN ()` → khớp 0 dòng. Nếu `?status=` rỗng parse ra `[]` rồi nhét thẳng vào `where`, bảng trắng trơn. Đây là bug kinh điển số 1 khi chuyển single → multi.

**Quyết định:** mảng rỗng ⇒ **xoá hẳn khoá** khỏi `where`. Thi hành ở hai tầng: `csvEnum` trả `undefined` khi không còn giá trị hợp lệ, và mỗi route kiểm `?.length` trước khi gán. Có test đỏ-trước cho từng route.

### 6.2 🔴 Giá trị lạ trong URL

`?status=DROP` phải không được xuống tới Prisma. Nhưng **throw cũng sai**: một bookmark cũ hoặc link người khác gửi sẽ ném 400 vào mặt quản trị viên thay vì hiện danh sách.

**Quyết định:** `csvEnum` **lọc bỏ** giá trị không thuộc enum rồi tiếp tục. `?status=DROP,PAID` → `["PAID"]`. `?status=DROP` → `undefined` → không lọc.

### 6.3 🟡 Reset là footgun

Ở component tham khảo, Reset chỉ xoá draft. Người dùng bấm Reset → đóng popup → tưởng đã xoá filter nhưng danh sách không đổi.

**Quyết định:** Reset = `onApply({})` + đóng popup. Một hành động, một kết quả nhìn thấy được.

### 6.4 🟡 `overSeats` không phải cột

Nó là tập tính bằng `listOverSeatOwnerIds()` và **phải chạy trước khi phân trang** (`admin/users/page.tsx:41`, ghi chú "§13.8 luật 5"). Không multi-select được, không map ra `{ in: [] }` được.

**Quyết định:** khai báo `type: "single"`, giữ nguyên đường xử lý riêng trong server page. Config phải đỡ được ca này — đó là lý do `FilterGroup` có biến thể `single`.

### 6.5 🟡 Tương thích ngược URL

Bookmark `?status=PENDING` phải chạy tiếp. CSV parse một giá trị cho `["PENDING"]` → tự nhiên đúng. **Có test chốt** cho mỗi route đã đổi.

### 6.6 🟡 Badge phải đếm giá trị đã áp dụng

Đếm draft thì badge nói dối: người dùng chọn 3 chip, đóng popup không Apply, badge hiện "3" trong khi danh sách không lọc gì.

**Quyết định:** `countActiveFilters(value)`, không phải `draft`.

### 6.7 🟡 Không phá cơ chế reset `page=1`

Ba trang tự lo bằng `filterSig` + `prevFilterSig` (`orders/page.tsx:216-226`). Đổi filter mà không về trang 1 thì kết quả bị giấu ở trang ngoài phạm vi. Giữ nguyên cơ chế; có test.

### 6.8 🟠 Mobile

`minWidth: 400px` của component tham khảo sẽ tràn màn hình nhỏ. Popover dùng `maxWidth: "100vw"`, full-width dưới breakpoint `sm`.

### 6.9 🟠 Danh sách options dài

Chủ sở hữu và Chủ đề có thể lên hàng chục mục — chip sẽ tràn popup. Cờ `searchable` bật ô tìm trong nhóm.

### 6.10 🟠 Nợ đã biết — ĐÃ TRẢ ở D-311 (không còn nợ)

~~`Order.provider`, `Order.planKey`, `User.tier` **không có index**~~ — **đã thêm index** (migration `20260801120000_filter_indexes`, đã áp DB thật, D-311). Ghi lại lý lẽ ban đầu: Ở quy mô hiện tại (28 đơn, 23 người dùng) hoàn toàn vô hại, và `planKey` vốn đã bị lọc không index từ trước nên không phải hồi quy. Ghi nhận là nợ: khi dữ liệu lớn thì thêm index. `AdminAuditLog.resource`, `AdminAuditLog.action`, `Order.status`, `Order.createdAt`, `Course.categoryId`, `Course.ownerId` đều đã có index sẵn.

---

## 7. i18n

Mọi chuỗi mới phải có **cả `vi` và `en`** (`src/i18n/messages/`).

Khoá dùng chung cho component: `filter.button`, `filter.apply`, `filter.reset`, `filter.searchInGroup`, `filter.activeCount`.

Preset ngày chuyển về khoá chung `filter.datePresets.*` (hiện đang trùng lặp ở `admin.orders.datePresets.*` và `admin.audits.datePresets.*`).

Nhãn nhóm/giá trị mới: `provider`, `resource`, `tier`, `visibility`, `level`, `category`, `owner`, `tags`, và bốn mốc tiến độ của roster.

---

## 8. Kiểm thử

Ngưỡng: ~70% coverage trên phần code mới (D-234).

**Thuần logic** — `date-range.ts`, `filter-params.ts`, `csvEnum`: unit test đầy đủ, gồm chuỗi rỗng, giá trị lạ, một giá trị, nhiều giá trị, round-trip serialize↔parse.

**Component** — `ModernFilter`: mở popup, chọn chip, Apply gọi `onApply` đúng giá trị; đóng không Apply thì `onApply` **không** được gọi; Reset gọi `onApply({})`; badge đếm theo `value` chứ không theo draft.

**Route — theo hành vi, đủ vai (D-213):**

- `/api/admin/orders`, `/api/admin/audit-logs`: admin qua, không phải admin bị chặn.
- `/api/media/assets`: **admin thấy tất cả, giáo viên chỉ thấy của mình** (`assets/route.ts:29`), học sinh 403.
- `/api/bank/questions`: bank thuộc về người tạo — chủ sở hữu thấy của mình, người khác không thấy.
- `/admin/users`: `overSeats` phải tính trước khi phân trang, kể cả khi kết hợp với filter khác.

**Facet (§5.11):**

- Tính trên toàn bộ tập, không phải trang hiện tại — dữ liệu nhiều hơn một trang, tag/khoá học ở trang 2 vẫn phải có trong facet.
- **Không co lại khi đã lọc** — chọn một tag rồi gọi lại, facet vẫn đủ tag như cũ.
- Scope theo vai: giáo viên chỉ thấy facet từ tài nguyên của mình, admin thấy tất cả.

**Test đỏ-trước bắt buộc** (viết trước, phải thấy đỏ):

- §6.1 — mảng rỗng không được biến thành `{ in: [] }`.
- §6.2 — giá trị lạ bị lọc bỏ, không throw.
- §6.5 — URL single-value cũ vẫn cho đúng kết quả.
- §5.11 — facet không co lại sau khi áp filter.

---

## 9. Phân pha

**Pha 1 — nền tảng + ba trang admin.** `ModernFilter` + `ModernChip.selected` + ba module logic + `/admin/orders`, `/admin/audits`, `/admin/users`. Kết thúc pha này thì duplication `computeDateRange` biến mất và ba trang trong ảnh của owner đã đổi xong.

**Pha 2 — danh sách khoá học và teach.** `/admin/courses`, `/teach` (kèm chuyển GET form → client toolbar), `MediaManager`, `BankManager`. Thêm `from`/`to` cho `/api/media/assets`, và facet `tags` / `courses` (§5.11) cho hai endpoint tương ứng.

**Pha 3 — client-side và dialog.** `RosterTable` (predicate), `BankPickerDialog`, `MediaLibraryPicker`. Xoá `src/components/SearchAndFilter/`.

Mỗi pha là một checkpoint: build + lint + test xanh, owner xem trên trình duyệt thật trước khi sang pha kế.
