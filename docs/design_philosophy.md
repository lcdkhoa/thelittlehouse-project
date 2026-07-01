# 🌅 Lumen Design System

> **"Learning as illumination."** — Một hệ thiết kế **tươi sáng, premium** cho nền tảng học tập song ngữ (vi/en).

Tài liệu này là nguồn chân lý cho ngôn ngữ thị giác của sản phẩm. Token được implement tại:

| Lớp           | File                                       | Vai trò                                                                 |
| ------------- | ------------------------------------------ | ----------------------------------------------------------------------- |
| Color tokens  | `src/styles/color.ts`                      | Ramp màu + palette light/dark + scales (`tokens`)                       |
| Theme         | `src/styles/theme.ts`                      | Map token → MUI theme: typography, shadows, radius, component overrides |
| Fonts         | `src/app/layout.tsx`                       | Nạp 3 font qua `next/font/google`, expose CSS variables                 |
| Editor chrome | `src/components/MdxEditor/editorTokens.ts` | Token riêng cho MDX editor, đồng bộ với palette chính                   |

> Quy tắc: **không hardcode màu/size rời rạc** trong component. Lấy từ `theme.palette.*`, `theme.typography.*`, hoặc import `tokens` từ `@/styles/color`.

---

## 1. Triết lý

Sản phẩm là một nền tảng **giáo dục (EdTech)**, nội dung là các bài học song ngữ Việt/Anh. Ba định hướng cốt lõi:

| Nguyên tắc                 | Diễn giải                                                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Light-first**            | Nền sáng, thoáng, ít nhiễu — "ban ngày" tạo cảm giác tỉnh táo, dễ tập trung học. Dark mode là "học đêm", nền indigo-navy gắn với thương hiệu chứ không phải đen phẳng. |
| **Reading is the product** | Bài học là trải nghiệm cốt lõi → typography và line-height được tối ưu cho đọc lâu, không mỏi.                                                                         |
| **Premium qua kỷ luật**    | Sang trọng đến từ sự tiết chế: bảng màu kiểm soát, neutral có sắc tinh tế, bóng đổ mềm — không phải từ việc nhồi hiệu ứng.                                             |
| **Bản sắc Việt**           | Là nền tảng học tập của người Việt → chọn typeface gốc Việt làm "giọng nói" thay vì font SaaS chung chung.                                                             |

**Một "risk" có chủ đích:** font body là **Lexend** — typeface được thiết kế trên cơ sở nghiên cứu để _cải thiện khả năng đọc_ (reading proficiency). Với một sản phẩm giáo dục, chọn font phục vụ chính việc đọc là quyết định bám sát chủ đề, không phải trang trí.

---

## 2. Typography

Ba vai trò, ba typeface — tất cả đều phủ **subset `vietnamese`** (trừ mono, vì code là latin/ASCII).

| Vai trò                              | Typeface           | Vì sao                                                                                        | CSS var          |
| ------------------------------------ | ------------------ | --------------------------------------------------------------------------------------------- | ---------------- |
| **Display** (tiêu đề, hero)          | **Be Vietnam Pro** | Geometric sans **gốc Việt**, premium, dấu tiếng Việt chuẩn xác — "giọng nói" của thương hiệu. | `--font-display` |
| **Body / UI** (toàn bộ chữ đọc)      | **Lexend**         | Tối ưu khả năng đọc, hình chữ mở rộng, giảm mỏi mắt khi đọc dài.                              | `--font-body`    |
| **Mono** (code, ID, eyebrow số liệu) | **JetBrains Mono** | Code trong bài học, nhãn dữ liệu, mã version.                                                 | `--font-mono`    |

Sự tương phản thứ bậc đến từ **độ đậm** (Be Vietnam Pro 800 cho tiêu đề vs Lexend 400 cho body) chứ không phải trộn nhiều họ chữ rối rắm.

### Type scale

Anchor 16px, tỉ lệ ~1.2 (minor third) — êm, dễ đọc cho giáo dục.

| Variant     | Font     | Size                 | Weight | Line-height | Tracking | Dùng cho               |
| ----------- | -------- | -------------------- | ------ | ----------- | -------- | ---------------------- |
| `h1`        | Display  | 48px (3rem)          | 800    | 1.1         | -0.02em  | Hero title             |
| `h2`        | Display  | 36px (2.25rem)       | 800    | 1.15        | -0.02em  | Tiêu đề trang          |
| `h3`        | Display  | 28px (1.75rem)       | 700    | 1.2         | -0.01em  | Section                |
| `h4`        | Display  | 22px (1.375rem)      | 700    | 1.3         | -0.01em  | Tiêu đề bài/card       |
| `h5`        | Display  | 18px (1.125rem)      | 700    | 1.4         | —        | Sub-section            |
| `h6`        | Body     | 16px (1rem)          | 700    | 1.5         | —        | Nhãn mạnh              |
| `subtitle1` | Body     | 17px (1.0625rem)     | 500    | 1.6         | —        | Lead / mô tả           |
| **`body1`** | Body     | **17px** (1.0625rem) | 400    | **1.75**    | 0        | **Nội dung bài học**   |
| `body2`     | Body     | 15px (0.9375rem)     | 400    | 1.7         | 0        | Văn bản phụ            |
| `body3`     | Body     | 13px (0.8125rem)     | 400    | 1.6         | —        | Meta nhỏ               |
| `button`    | Body     | 15px                 | 600    | 1.4         | 0.01em   | Nút (không UPPERCASE)  |
| `caption`   | Body     | 13px                 | 500    | 1.4         | —        | Chú thích              |
| `caption1`  | Body     | 13px                 | 600    | 1.4         | 0.02em   | Nhãn nhấn              |
| `caption2`  | Body     | 11px                 | 500    | 1.4         | 0.04em   | Nhãn nhỏ               |
| `caption3`  | **Mono** | 10px                 | 500    | 1.4         | 0.06em   | Eyebrow / ID / số liệu |

> **body1 ở 17px + line-height 1.75** là quyết định có chủ đích cho việc đọc lâu — lớn hơn mức 16px thường thấy để giảm tải thị giác.

---

## 3. Color Palette

### Concept màu

| Token   | Tên                     | Hex       | Ý nghĩa                                                         |
| ------- | ----------------------- | --------- | --------------------------------------------------------------- |
| Primary | **Focus** (Indigo)      | `#4F46E5` | Chiều sâu tư duy, sự tập trung, "hành động".                    |
| Accent  | **Spark** (Amber-coral) | `#FB8C3C` | Khoảnh khắc "hiểu ra", năng lượng, khích lệ. Dùng **tiết chế**. |
| Support | **Growth** (Mint)       | `#10A37A` | Tiến bộ, hoàn thành, đúng.                                      |
| Ground  | Daylight                | `#F7F8FC` | Nền sáng phớt indigo.                                           |
| Ink     | —                       | `#1B1D33` | Chữ chính: indigo-charcoal sâu (không phải đen thuần).          |

### Ramps (50 → 900)

**Indigo — "Focus" (primary)**
`50 #EEF0FF` · `100 #E0E3FF` · `200 #C7CBFF` · `300 #A5A8FB` · `400 #7C7CF6` · `500 #5B5BF6` · **`600 #4F46E5` (primary.main)** · `700 #3F37C2` · `800 #312B94` · `900 #23215C`

**Amber — "Spark" (secondary)**
`50 #FFF5EC` · `100 #FFE7D2` · `200 #FFCEA6` · `300 #FFB179` · `400 #FD9A53` · **`500 #FB8C3C`** · `600 #E0701F` · `700 #B85716` · `800 #8A4214` · `900 #5C2D10`

**Mint — "Growth" (success)**
`50 #E7FAF3` · `100 #C8F3E4` · `200 #92E6CA` · `300 #5BD4AC` · `400 #27BC8F` · **`500 #10A37A`** · `600 #0B7C5C` · `700 #0A6149` · `800 #0A4A39` · `900 #08332A`

**Neutral** (sắc indigo/lavender rất nhẹ — UI không bao giờ "xám phẳng")
`0 #FFFFFF` · `50 #F7F8FC` · `100 #EEF0F8` · `200 #E2E5F1` · `300 #CBD0E3` · `400 #A6ADC8` · `500 #7E86A6` · `600 #5A6184` · `700 #3F4566` · `800 #282C46` · `900 #181A2E` · `950 #0F1020`

### Semantic mapping (MUI palette)

| MUI role            | Light     | Dark      | Ghi chú                                                                                                     |
| ------------------- | --------- | --------- | ----------------------------------------------------------------------------------------------------------- |
| `primary`           | `#4F46E5` | `#8B8FF7` | Text trắng đạt AA.                                                                                          |
| `secondary` (Spark) | `#FB8C3C` | `#FFA968` | **contrastText tối** (`#2A1400`) — amber cần chữ tối. Dùng cho badge/nhấn nhỏ, không cho nút lớn full-fill. |
| `success`           | `#10A37A` | `#3FD9B0` | Tiến độ, trạng thái đúng.                                                                                   |
| `warning`           | `#F5A524` | `#FFC65C` | Gold, tách biệt với Spark.                                                                                  |
| `error`             | `#E5484D` | `#FF8A8F` | Rose.                                                                                                       |
| `info`              | `#3E8BFF` | `#6FA8FF` | Sky, tách khỏi indigo của primary.                                                                          |

### Surfaces

|                             | Light     | Dark      |
| --------------------------- | --------- | --------- |
| `background.default` (page) | `#F7F8FC` | `#0F1020` |
| `background.paper` (card)   | `#FFFFFF` | `#181A2E` |
| `background.body` (raised)  | `#EEF0F8` | `#21243C` |
| `divider`                   | `#E2E5F1` | `#2C3052` |
| `text.primary`              | `#1B1D33` | `#ECEEF8` |
| `text.secondary`            | `#5A6184` | `#9AA0C2` |

### Quy tắc dùng màu

- **Indigo (primary)** dẫn dắt mọi hành động chính, link, focus ring, trạng thái active.
- **Spark (amber)** chỉ cho điểm nhấn nhỏ: highlight "đã hiểu", badge nổi bật, progress spark. **Tối đa một điểm Spark "ở cường độ cao" mỗi màn hình** — đó là nơi tiêu xài sự táo bạo.
- **Mint** dành cho tiến bộ/đúng; đừng dùng như màu trang trí chung.
- Nền lớn luôn là neutral/surface; màu thương hiệu xuất hiện trên chi tiết, không phủ kín.

---

## 4. Spacing Scale

Cơ sở **4px**. (Lưu ý kỹ thuật: MUI `spacing(1)` giữ mặc định **8px** để không rescale các `sx` đang có — scale dưới đây là tham chiếu thiết kế, expose qua `tokens.space`.)

`0` · `px=1` · `2` · `4` · `6` · `8` · `12` · `16` · `20` · `24` · `32` · `40` · `48` · `64` · `80` · `96` · `128`

Nhịp khuyến nghị: trong component dùng 4–8–12–16; giữa các block dùng 24–48; section lớn 64–96.

---

## 5. Border Radius

Mềm, thân thiện, premium. (`tokens.radius`; MUI `shape.borderRadius` = **14px**.)

| Token  | px   | Dùng cho                 |
| ------ | ---- | ------------------------ |
| `xs`   | 6    | chip, tag, control nhỏ   |
| `sm`   | 10   | button, input            |
| `md`   | 14   | **card (default theme)** |
| `lg`   | 20   | modal, panel lớn         |
| `xl`   | 28   | hero, feature block      |
| `pill` | 9999 | pill, avatar, toggle     |

---

## 6. Elevation (Shadows)

Bóng **mềm, ám indigo** (`rgba(35,33,92,…)`) thay cho bóng xám mặc định của MUI → cảm giác "ánh sáng ban ngày" và premium. Sinh tự động 25 cấp trong `theme.ts` (`buildShadows`). Dark mode dùng bóng đen sâu hơn.

Dùng `elevation` thấp (1–3) cho card/chip, 6–8 cho popover/menu, 12+ cho modal/drawer.

---

## 7. Layout

| Token     | px   | Dùng cho                                              |
| --------- | ---- | ----------------------------------------------------- |
| `reading` | 720  | **Cột đọc bài học** (~70 ký tự/dòng — measure tối ưu) |
| `content` | 1080 | Cột nội dung chuẩn (list, grid)                       |
| `wide`    | 1280 | Khung shell tối đa                                    |
| `gutter`  | 24   | Khoảng cách lưới                                      |

- Breakpoints giữ mặc định MUI: `xs 0 · sm 600 · md 900 · lg 1200 · xl 1536`.
- Bài học giới hạn ở `reading` (720px) để giữ độ dài dòng dễ đọc; ảnh/quote có thể "tràn" rộng hơn để tạo nhịp.
- Header là **overlay trong suốt** (`position: fixed`, không nền/viền/blur riêng) nổi trên nội dung — page background liền mạch edge-to-edge, không tạo "vùng surface" thứ hai. Logo bên trái, cụm control (`UtilityControls`: weather/clock · ngôn ngữ · theme · noti · account) bên phải. Shell chừa `padding-top = HEADER_HEIGHT (64px)` để nội dung bắt đầu dưới header và cuộn xuyên qua. Cụm control là **một component dùng chung** — Landing & course player compose lại (bật/tắt từng item) thay vì code lại. Ẩn ở `/` (Landing) và `/courses/<slug>` (player tự dựng chrome riêng).

### 7.1 Page-shell chuẩn — **bắt buộc cho mọi page quản lý**

> Áp dụng cho `/admin`, `/teach`, `/account` và **mọi khu quản lý thêm về sau**. Không tự dựng `maxWidth`/`Container`/header rời rạc — dùng đúng 3 component dùng chung dưới đây. (Quyết định: Decision Log D-83/D-84 ở north star.)

**Cấu trúc một khu quản lý (xếp từ trên xuống):**

1. **Global Header** (overlay trong suốt, đã có — §7).
2. **Area SectionNav** — `src/components/SectionNav` đặt trong `layout.tsx` của khu, **không phải breadcrumb**. Một wrapper mỏng bind nhãn i18n (mẫu: `AdminNav` / `TeachNav` / `AccountNav`). Thanh full-bleed trong suốt + divider dưới, inner căn `wide`; mục active = pill indigo (contained); active theo **longest-prefix** của URL. Mỗi mục là **một route thật** (vd `/account/payment`), không phải tab-state. Scope = tên khu (mono, in hoa).
3. **`PageContainer tier`** — `src/components/PageContainer`. Ba tier đọc thẳng từ `tokens.layout`: `reading 720` (form/đọc một cột) · `content 1080` (detail/editor) · `wide 1280` (list/bảng/dashboard). Gutter cố định `px {16,24}` + `py 40`. **Mặc định khu quản lý dùng `wide`** để cả 3 khu đồng bộ chiều rộng.
4. **`PageHeader`** — `src/components/PageHeader`. Anatomy: (eyebrow mono tuỳ chọn) → hàng **title (luôn `h3`) bên trái · action chính bên phải** → **subtitle** ngay dưới. **Subtitle render dạng `ModernAlert severity="info"`** (banner info full-width, không phải `Typography` xám nữa) để mọi trang có cùng một kiểu mô tả. **Mỗi trang chính nên truyền `subtitle`** mô tả ngắn mục đích trang. **Không dùng breadcrumb cho khu quản lý** (SectionNav lo điều hướng); breadcrumb chỉ còn cho trang detail sâu nếu thật sự cần.
5. **Content** — stack dọc, `gap 24`.

**Quy ước URL:** mỗi mục nav = một route con. Nếu refactor từ tab-state sang route, **giữ link cũ sống** bằng redirect (vd `/account?tab=certificates` → `/account/certificates`).

**Ngoại lệ có chủ đích:** Landing (`/`) full-bleed tự dựng chrome; course player (`/courses/<slug>`) tự dựng chrome riêng.

### 7.2 Tìm kiếm & phân trang — **luôn server-side, URL-driven**

> Bắt buộc cho **mọi page có danh sách/bảng**. **Không** `.filter()`/`.slice()` toàn bộ dataset ở client. Reference: `/admin/users` + `/teach/students`. (Quyết định: Decision Log D-87.)

Một list page chuẩn gồm 3 mảnh:

1. **Server page** đọc `searchParams` (`q`, các filter, `page`), dựng Prisma `where`, query với **`skip`/`take` + một `count`**, rồi truyền **dữ liệu đã serialize** + `page`/`total`/`pageSize` xuống view. Page hit DB giữ `runtime = "nodejs"` + `dynamic = "force-dynamic"`.
2. **Client toolbar** (vd `UsersToolbar`/`StudentsToolbar`) chứa ô tìm kiếm + select filter; mọi thay đổi **đẩy URL** bằng `router.push("/path?…")`. Đổi search/filter thì **bỏ `page`** (tự về trang 1). Search text thường commit khi Enter / clear.
3. **`<ModernPagination>`** (`src/components/ModernPagination`) — pager dùng chung, **href-driven**: mỗi trang là một `<Link>` (props serializable, render được thẳng từ Server Component), tự **giữ lại các query param khác** (search, filter); trang 1 bỏ param cho URL gọn. Caption "x–y / z" qua `common.pageInfo`. Mặc định page size do page quyết định (vd roster giáo viên = 5).

**Vì sao:** scale với dataset lớn (DB lo lọc/cắt trang, không ship cả bảng xuống client), URL chia sẻ/bookmark được, SSR đúng, và đồng nhất một pattern cho mọi khu.

**Ngoại lệ:** danh sách **nhỏ, có trần tự nhiên** và không phân trang (vd lưới category ở `/courses`) có thể lọc bằng form GET server-side mà không cần `ModernPagination` — nhưng vẫn **không lọc ở client**.

---

## 8. Motion

Nhẹ, có chủ đích — chuyển động để hỗ trợ hiểu, không để "cho đẹp" (`tokens.motion`).

| Token  | Giá trị                                                               |
| ------ | --------------------------------------------------------------------- |
| `fast` | 120ms (hover, nhấn)                                                   |
| `base` | 200ms (chuyển trạng thái, fade)                                       |
| `slow` | 320ms (panel, drawer)                                                 |
| `ease` | `cubic-bezier(0.2, 0.8, 0.2, 1)` — overshoot nhẹ, cảm giác thân thiện |

Luôn tôn trọng `prefers-reduced-motion`. Ưu tiên **một** chuyển động được dàn dựng tốt hơn nhiều hiệu ứng rải rác.

---

## 9. Component conventions (đã set trong theme)

- **Button**: `textTransform: none` (không UPPERCASE), radius 10px, weight 600, `disableElevation`.
- **Chip**: radius 6px, weight 500.
- **Paper/Card**: radius 14px.
- **Focus ring**: viền 2px màu primary + offset 2px trên mọi `:focus-visible` (a11y).
- **Selection**: nền indigo nhạt.
- Bo `WebkitFontSmoothing: antialiased` cho webfont mượt.

---

## 10. Shared primitives & patterns (reuse-first)

> **Quy tắc số 1:** trước khi tạo component chung mới dưới `src/components/`, **tìm xem đã có chưa**.
> Nếu gần đúng → **mở rộng (thêm prop) và hỏi user**, không fork bản gần-trùng (xem CLAUDE.md).

**Primitive dùng chung — luôn ưu tiên:**

| Primitive                                                      | Dùng cho                                                                                                                           |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `ModernFormDrawer` (+ `DrawerSection`, `FieldLabel`)           | Drawer form bên phải (thông tin khoá học, bài học): header · body cuộn · footer                                                    |
| `FieldLabel`                                                   | Nhãn field trong drawer: tên + `*` bắt buộc + tooltip; dùng **trên** input (không dùng floating label)                             |
| `ModernHelpTooltip`                                            | **Tooltip duy nhất** (variant help/info/warning/error; `bare` cho hint cạnh nhãn; `html` cho nội dung giàu). Không tạo tooltip mới |
| `StatStrip` (+ `Stat`)                                         | Thanh thống kê/tóm tắt (course editor, lesson editor)                                                                              |
| `SaveStatus`                                                   | Chỉ báo trạng thái lưu: chấm cam "chưa lưu" / check xanh "đã đồng bộ/đã lưu"                                                       |
| `ModernDialog`, `ModernAlert`, `ModernTextField`               | Dialog / alert / input chuẩn                                                                                                       |
| `QUESTION_TYPE_META` + `QuestionTypeIcon` (`components/quiz/`) | Bản sắc màu + icon theo loại câu hỏi (dùng chung editor card & thống kê)                                                           |

**Pattern bắt buộc bám theo:**

- **Bản sắc màu theo "loại" (typed entity):** mọi thực thể có phân loại (loại bài học, loại câu hỏi) định nghĩa **một** map `*_META = { palette, icon }` dùng chung mọi nơi (card, thống kê, breakdown). Render = **viền màu trái 4px** (`&::before`) + **ô icon tô nền nhạt** (`alpha(main, .12/.24)`) + **nhãn in màu**.
  - Loại bài học: READING=primary · VIDEO=error · QUIZ=secondary · DISCUSSION=success.
  - Loại câu hỏi: SINGLE=primary · MULTIPLE=info · TRUE_FALSE=secondary · FILL_BLANK=success · MATCHING=error.
- **Thanh thống kê:** `StatStrip` chứa các `Stat` (ô icon nền nhạt + số + nhãn). Phần mở rộng (progress, phân bố) là child `flexBasis: "100%"`.
- **Breakdown = thanh phân đoạn + chú giải chấm màu**, KHÔNG phải dãy chip có khung. Dải tỉ lệ theo số lượng + legend `● nhãn số`.
- **Form drawer:** chia `DrawerSection` theo nhóm; field nào cũng có `FieldLabel` (+ tooltip) phía trên; footer ghim nút Lưu/Đóng.
- **Trạng thái lưu:** luôn hiện `SaveStatus`; **chặn lưu** khi input không hợp lệ kèm thông báo inline rõ ràng.
- **Card có header:** badge số/icon + tiêu đề màu; hành động phụ (sửa/xoá) ẩn, hiện khi hover; sắp xếp bằng kéo–thả (dnd-kit) cho danh sách.

---

## 11. Checklist khi thêm UI mới

- [ ] **Tìm primitive sẵn có** (mục 10) trước khi tự dựng; không tạo component chung trùng.
- [ ] Màu lấy từ `theme.palette.*` / `tokens`, **không** hex rời.
- [ ] Chữ dùng `variant` có sẵn; nội dung đọc dùng `body1` (17px).
- [ ] Spacing theo nhịp 4/8/12/16/24/48.
- [ ] Radius theo thang `tokens.radius`.
- [ ] Hoạt động ở cả light & dark; kiểm contrast (AA cho text).
- [ ] Tôn trọng `prefers-reduced-motion`.
- [ ] Tiếng Việt hiển thị đúng dấu (Be Vietnam Pro / Lexend đều phủ `vietnamese`).
