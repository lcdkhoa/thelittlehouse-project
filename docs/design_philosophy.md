# 🏡 Nhà Nhỏ Design System (v2)

> **Rà 2026-11-16 (D-455) — đọc trước khi tin phần dưới:**
>
> - **App chỉ có light mode (D-157).** Mọi cột "Dark", mọi câu về dark mode / `data-color-scheme` trong file này là lịch sử; không dựng gì cho dark.
> - **Ramp và semantic của brand nằm ở `src/brands/nha-nho.ts` (D-154)**, sáu skin ở `src/themes/skins/` (D-181), theme MUI dựng ở `src/styles/theme.ts`. `src/styles/brand.config.ts` không còn là "file duy nhất".
> - **`FieldLabel` đã xoá (D-384).** Nhãn trường dùng `ModernField` hoặc `labelPlacement` của `ModernTextField`.
> - **Luật dùng component và token cho agent nằm ở skill `component-reuse`**; file này là bản thiết kế đứng sau nó.
> - **Component sống xem ở Storybook (D-480):** `npm run storybook` (cổng 6006), đổi skin/locale trên thanh công cụ; mỗi `src/components/Modern*` có `<Name>.stories.tsx`. Font khai báo ở `src/app/fonts.ts` (không còn ở `layout.tsx`).

> **"Ngôi trường trong ngôi nhà nhỏ."** — Hệ thiết kế **ấm áp, premium** cho nền tảng học tập song ngữ (vi/en), thay thế Lumen v1 (Decision Log D-125/D-126).

Bản sắc: **xanh thông** của mái ấm làm màu hành động, **giấy linen** ấm làm nền, **đỏ son** truyền thống làm điểm nhấn hiếm, **rơm vàng** dành riêng cho tier Ultra. Display là **Bricolage Grotesque** (D-433, thay Baloo 2 — font tiêu đề gọn, hiện đại và chuẩn mực; Hộp màu vẫn giữ Baloo 2). Body là **Be Vietnam Pro** (font sinh ra cho tiếng Việt).

Token được implement tại (trạng thái đích — Phase 1 của D-125 sẽ dựng các file này):

| Lớp                  | File                         | Vai trò                                                                                                  |
| -------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Tầng 1** Primitive | `src/styles/brand.config.ts` | Ramp màu 50→950 + font + scale. **File duy nhất owner sửa khi đổi thương hiệu.**                         |
| **Tầng 2** Semantic  | `src/styles/semantic.ts`     | surface/text/action/border/feedback (light+dark) → CSS variables qua MUI 9 `cssVariables`/`colorSchemes` |
| Theme                | `src/styles/theme.ts`        | Map semantic → MUI theme: typography, shadows, radius, component overrides                               |
| Fonts                | `src/app/layout.tsx`         | Nạp 3 font qua `next/font/google` (subset `vietnamese`), expose CSS variables                            |

> **Quy tắc số 0:** component chỉ được đọc **tầng semantic** (`theme.palette.*` / `theme.vars.*` / token export) — không hex rời, không gọi thẳng ramp primitive. Dark mode = tráo giá trị tầng 2 (attribute `data-color-scheme`), không re-render.

---

## 1. Triết lý

| Nguyên tắc                 | Diễn giải                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ấm trước, sáng sau**     | Nền linen ấm thay cho trắng-xanh SaaS; dark mode là "đêm rừng" ám xanh-nâu gắn thương hiệu, không phải đen phẳng.                           |
| **Reading is the product** | Bài học là trải nghiệm cốt lõi → body 17px/1.75, cột đọc 720px giữ nguyên từ v1 (quyết định đã được kiểm chứng).                            |
| **Premium qua thủ công**   | Sang trọng đến từ serif display + neutral có sắc + son/rơm dùng cực tiết chế — không nhồi hiệu ứng.                                         |
| **Bản sắc Việt**           | Đỏ son, rơm vàng, và cái tên "nhà nhỏ" — chất liệu Việt trong hệ màu; typeface phủ dấu tiếng Việt chuẩn.                                    |
| **Theming là kiến trúc**   | Đổi thương hiệu = sửa `brand.config.ts`; giáo viên premium tùy biến khoá học qua whitelist biến CSS (mục 12) — không bao giờ sửa component. |

---

## 2. Typography

Ba vai trò — tất cả phủ **subset `vietnamese`** trên Google Fonts.

| Vai trò                                | Typeface                | Vì sao                                                                                         | CSS var          |
| -------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------- | ---------------- |
| **Display** (h1–h4, hero)              | **Bricolage Grotesque** | Tiêu đề hiện đại, gọn gàng, dấu tiếng Việt đẹp (D-433, thay Baloo 2; Hộp màu vẫn giữ Baloo 2). | `--font-display` |
| **Body / UI** (toàn bộ chữ đọc, h5–h6) | **Be Vietnam Pro**      | Humanist sinh ra cho tiếng Việt; dễ đọc, thân thiện; gánh toàn bộ chữ đọc và nhãn.             | `--font-body`    |
| **Mono** (code, ID)                    | **IBM Plex Mono**       | Giữ cho code/ID; vai trò eyebrow đã chuyển sang Be Vietnam Pro (600, in hoa, giãn chữ).        | `--font-mono`    |

**Kỷ luật display:** Bricolage Grotesque **chỉ dùng h1–h4** (≥22px). Từ h5 trở xuống là Be Vietnam Pro đậm — display ở size nhỏ mất nét và rối. Tương phản thứ bậc = đổi _họ chữ + độ đậm_ giữa display/body, không trộn thêm font.

### Type scale

Anchor 16px, tỉ lệ ~1.2. Giữ **tên variant y hệt v1** để migration là drop-in.

| Variant     | Font     | Size             | Weight | Line-height | Tracking | Dùng cho              |
| ----------- | -------- | ---------------- | ------ | ----------- | -------- | --------------------- |
| `h1`        | Display  | 44px (2.75rem)   | 700    | 1.15        | -0.015em | Hero title            |
| `h2`        | Display  | 34px (2.125rem)  | 600    | 1.2         | -0.01em  | Tiêu đề trang         |
| `h3`        | Display  | 27px (1.6875rem) | 600    | 1.25        | -0.005em | Section               |
| `h4`        | Display  | 22px (1.375rem)  | 600    | 1.3         | 0        | Tiêu đề bài/card      |
| `h5`        | Body     | 18px (1.125rem)  | 700    | 1.4         | —        | Sub-section           |
| `h6`        | Body     | 16px (1rem)      | 700    | 1.5         | —        | Nhãn mạnh             |
| `subtitle1` | Body     | 17px (1.0625rem) | 600    | 1.6         | —        | Lead / mô tả          |
| **`body1`** | Body     | **17px**         | 400    | **1.75**    | 0        | **Nội dung bài học**  |
| `body2`     | Body     | 15px             | 400    | 1.7         | 0        | Văn bản phụ           |
| `body3`     | Body     | 13px             | 400    | 1.6         | —        | Meta nhỏ              |
| `button`    | Body     | 15px             | 700    | 1.4         | 0.01em   | Nút (không UPPERCASE) |
| `caption`   | Body     | 13px             | 600    | 1.4         | —        | Chú thích             |
| `caption1`  | Body     | 13px             | 700    | 1.4         | 0.02em   | Nhãn nhấn             |
| `caption2`  | Body     | 11px             | 600    | 1.4         | 0.04em   | Nhãn nhỏ              |
| `caption3`  | **Mono** | 10px             | 500    | 1.4         | 0.06em   | ID / số liệu (code)   |

> Bricolage Grotesque (Nhà Nhỏ, D-433; Hộp màu giữ Baloo 2) vốn có sức nặng và nét rõ → tiêu đề dùng 600 (hero 700) là đủ chắc; nhãn/nút Be Vietnam Pro dùng 600–700 (D-162 giảm 1 nấc so với 800 cũ) cho nhẹ mà vẫn rõ.

---

## 3. Color

### Concept

| Token   | Tên                  | Light main | Ý nghĩa                                                                         |
| ------- | -------------------- | ---------- | ------------------------------------------------------------------------------- |
| Primary | **Thông** (pine)     | `#1F5C43`  | Mái ấm, sự bền bỉ, hành động chính.                                             |
| Accent  | **Son** (vermillion) | `#B93E22`  | Điểm nhấn truyền thống — huy hiệu, khoảnh khắc đặc biệt. Dùng **cực tiết chế**. |
| Tier    | **Rơm** (straw)      | `#C99339`  | **Dành riêng nhận diện Ultra/premium** (badge gói, khoá premium).               |
| Ground  | **Linen**            | `#FAF7F2`  | Nền giấy ấm.                                                                    |
| Ink     | **Gỗ mun**           | `#24211B`  | Chữ chính: nâu-đen ấm (không phải đen thuần).                                   |

### Ramps (tầng 1 — `brand.config.ts`)

**Pine — "Thông" (primary)**
`50 #EEF5F0` · `100 #D9EAE0` · `200 #B5D6C4` · `300 #8ABBA1` · `400 #5C9C7C` · `500 #38795B` · **`600 #1F5C43` (main)** · `700 #174935` · `800 #113828` · `900 #0C2A1E` · `950 #071D14`

**Son — accent (secondary)**
`50 #FBEEE9` · `100 #F7D9CE` · `200 #EFB4A0` · `300 #E68D6F` · `400 #DD6A47` · `500 #D34A2F` · **`600 #B93E22` (main)** · `700 #96311B` · `800 #732715` · `900 #521D10`

**Straw — "Rơm" (Ultra/premium)**
`50 #FBF4E4` · `100 #F6E7C6` · `200 #EDD298` · `300 #E1B966` · `400 #D5A44A` · **`500 #C99339` (main)** · `600 #A67526` · `700 #82591D` · `800 #604214` · `900 #422D0E`

**Linen — neutral** (ấm, phớt xanh-be — UI không bao giờ "xám lạnh")
`0 #FFFFFF` · `50 #FAF7F2` · `100 #F2EEE6` · `200 #E7E1D6` · `300 #D3CCBD` · `400 #B0A997` · `500 #8A8371` · `600 #6B6557` · `700 #4E4A3F` · `800 #33302A` · `900 #211F1B` · `950 #141813`

**Feedback** (tách bạch khỏi màu thương hiệu — success ≠ pine, error ≠ son):

- **Leaf (success):** `50 #E9F6EE` · `100 #CDEBD9` · `300 #6FBE8F` · **`500 #23814B`** · `700 #1A5E38` — xanh lá tươi, sáng-bão-hoà hơn hẳn pine trầm.
- **Crimson (error):** `50 #FAEBEE` · `100 #F4CFD6` · `300 #DE7387` · **`500 #BE2E44`** · `700 #8F2334` — đỏ lạnh, tách khỏi son cam-đỏ.
- **Straw = warning** (dùng chung ramp Rơm; contrastText nâu sẫm `#2E2410`).
- **Lake (info):** `50 #EAF2F8` · `100 #CFE2EF` · `300 #78A9C8` · **`500 #2E6D95`** · `700 #22526F`.

### Semantic mapping (tầng 2 → MUI palette)

| Vai trò                     | Light                        | Dark                            | Contrast (đã kiểm) |
| --------------------------- | ---------------------------- | ------------------------------- | ------------------ |
| `primary.main`              | `#1F5C43` (chữ trắng)        | `#8CC3A4` (chữ `#101510`)       | 7.9:1 / 8.4:1 ✓    |
| `secondary.main` (Son)      | `#B93E22` (chữ trắng)        | `#E68D6F` (chữ `#2A130B`)       | 5.6:1 ✓            |
| `success.main`              | `#23814B`                    | `#6FCE96` (chữ tối)             | 4.9:1 ✓            |
| `warning.main` (Rơm)        | `#C99339` (chữ `#2E2410`)    | `#E1B966` (chữ tối)             | 5.5:1 ✓            |
| `error.main`                | `#BE2E44`                    | `#F08A97` (chữ tối)             | 5.7:1 ✓            |
| `info.main`                 | `#2E6D95`                    | `#7FB3D6` (chữ tối)             | 5.6:1 ✓            |
| `background.default` (page) | `#FAF7F2` linen              | `#141813` đêm rừng              |                    |
| `background.paper` (card)   | `#FFFFFF`                    | `#1F241E`                       |                    |
| `background.body` (raised)  | `#F2EEE6`                    | `#262C25`                       |                    |
| `divider` / border.subtle   | `#E7E1D6`                    | `#2A302A`                       |                    |
| `text.primary`              | `#24211B`                    | `#EAEDE6`                       | ~14:1 ✓            |
| `text.secondary`            | `#6B6557`                    | `#969B8E`                       | 5.8:1 ✓            |
| `text.disabled`             | `#B0A997`                    | `#6E7367`                       |                    |
| action.hover/selected/focus | `rgba(31,92,67,.06/.10/.18)` | `rgba(140,195,164,.10/.16/.24)` |                    |
| Ultra badge (`plan.ultra`)  | bg `#F6E7C6` / chữ `#82591D` | bg `#38301D` / chữ `#E4C87E`    |                    |

### Quy tắc dùng màu

- **Pine (primary)** dẫn dắt mọi hành động chính, link, focus ring, trạng thái active, progress.
- **Son** chỉ cho điểm nhấn hiếm: huy hiệu thành tích, dấu hoàn thành đặc biệt, khoảnh khắc "chúc mừng". **Tối đa một điểm Son cường độ cao mỗi màn hình.** Son KHÔNG phải màu lỗi — lỗi dùng Crimson.
- **Rơm** là **màu định danh tier premium/Ultra** (badge gói, lock icon, pricing highlight) — không dùng trang trí chung; ngoài ngữ cảnh tier thì Rơm = warning.
- **Leaf** chỉ cho tiến bộ/đúng; **Crimson** chỉ cho lỗi/nguy hiểm.
- Nền lớn luôn là linen/surface; màu thương hiệu xuất hiện trên chi tiết, không phủ kín.
- **Chữ trên nền nhạt (ramp 50, 100):** dùng `.dark`, không dùng `.main` (D-433) — đảm bảo tỉ lệ tương phản đạt chuẩn WCAG AA (≥ 4.5:1) trên cả sáu skin.

---

## 4. Spacing — cơ sở 4px (giữ nguyên v1)

`0 · px=1 · 2 · 4 · 6 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 80 · 96 · 128`
(MUI `spacing(1)` giữ mặc định **8px** — không rescale `sx` hiện có.) Nhịp: trong component 4–8–12–16; giữa block 24–48; section lớn 64–96.

## 5. Border radius (giữ nguyên v1)

`xs 8` (chip) · `sm 12` (button, input) · `md 18` (card — theme default) · `lg 24` (modal) · `xl 34` (hero) · `pill 9999`. (D-162 tăng nhẹ để hợp nét tròn.)

Skin giờ có cấu hình hình khối `shape` (`radius`, `text`, `shadowStrength`), với giá trị mặc định không đổi (D-379 vẫn giữ nguyên mọi bo góc của Nhà Nhỏ).

## 6. Elevation

Bóng **mềm, ám nâu-xanh rừng** `rgba(28,36,28,…)` (light) thay bóng indigo của v1; dark dùng đen sâu. Sinh 25 cấp trong `theme.ts` (`buildShadows`). Elevation 1–3 card/chip · 6–8 popover · 12+ modal/drawer.

---

## 7. Layout (giữ nguyên v1 — các quyết định D-83/D-84/D-87 vẫn hiệu lực)

| Token     | px   | Dùng cho                         |
| --------- | ---- | -------------------------------- |
| `reading` | 720  | Cột đọc bài học (~70 ký tự/dòng) |
| `content` | 1080 | Cột nội dung chuẩn               |
| `wide`    | 1280 | Khung shell tối đa               |
| `gutter`  | 24   | Khoảng cách lưới                 |

- Breakpoints mặc định MUI. Bài học giới hạn `reading`; ảnh/quote có thể tràn rộng hơn.
- Header là **overlay trong suốt** (fixed, không nền/viền riêng); logo trái, `UtilityControls` phải; shell chừa `padding-top = 64px`. Ẩn ở `/` và `/courses/<slug>` (player tự dựng chrome).

### 7.1 Page-shell chuẩn — bắt buộc cho mọi page quản lý

Áp dụng `/admin`, `/teach`, `/account` và mọi khu quản lý sau này (D-83/D-84):

1. **Global Header** (overlay).
2. **Area ModernSectionNav** (`src/components/ModernSectionNav`) trong `layout.tsx` của khu — không phải breadcrumb; **tab kiểu gạch chân (D-189):** mục active = chữ pine + gạch chân 2px pine nằm trên đường divider đáy bar (không phải pill), active theo longest-prefix; mỗi mục là một route thật. **KHÔNG sticky** — bar sticky nền đặc sẽ cuộn đè che mất tiêu đề trang. (`/help` là ngoại lệ: rail dọc riêng, D-185.)
3. **`ModernPageContainer tier`** — `reading 720` / `content 1080` / `wide 1280`; khu quản lý mặc định `wide`.
4. **`ModernPageHeader`** — (eyebrow mono) → title `h3` trái · action chính phải. **`subtitle` = một dòng chữ xám mờ (`text.secondary`, ≤68ch) ngay dưới title — KHÔNG phải hộp `ModernAlert` (D-189).** `ModernAlert` chỉ dành cho trạng thái cần hành động (§8.5). _Lưu ý:_ Nếu trang có nhiều nút hành động (như Settings, Classroom, Gradebook, Preview, Published...), để tránh tiêu đề bị ép nhỏ hoặc chồng lấp ở màn hình nhỡ, hãy xếp chồng dọc (`direction="column"`, `alignItems="stretch"`, `gap={2}`) và đặt hàng nút hành động bên dưới tiêu đề, cho phép tự động xuống hàng (`flexWrap="wrap"`, `useFlexGap`).
5. **Content** — stack dọc, gap 24; mỗi khối lớn gói trong **`ModernPanel`** (§8.5) để nội dung luôn có khung, không phải thẻ trơ nổi trên nền linen (D-189).

URL: mỗi mục nav = route con; refactor từ tab-state giữ link cũ bằng redirect. Ngoại lệ: Landing `/` và player `/courses/<slug>` tự dựng chrome.

### 7.2 Tìm kiếm & phân trang — luôn server-side, URL-driven (D-87)

Bắt buộc cho mọi page danh sách/bảng — không `.filter()`/`.slice()` cả dataset ở client. 3 mảnh: **server page** đọc `searchParams` → Prisma `where` + `skip/take` + `count`; **client toolbar** đẩy URL bằng `router.push` (đổi filter thì bỏ `page`); **`<ModernPagination>`** href-driven, giữ query param khác. Ngoại lệ: danh sách nhỏ có trần tự nhiên có thể lọc bằng form GET server-side, vẫn không lọc client.

---

## 8. Motion (giữ nguyên v1)

`fast 120ms` (hover) · `base 200ms` (fade) · `slow 320ms` (panel) · ease `cubic-bezier(0.2, 0.8, 0.2, 1)`. Luôn tôn trọng `prefers-reduced-motion`; ưu tiên một chuyển động dàn dựng tốt.

### 8.1 Icon system (Foundation B, D-162)

Bộ line-icon riêng ở `src/components/icons/` — 24×24, `stroke-width` 2, bo tròn cap/join (hợp nét tròn Baloo 2 / Be Vietnam Pro). Mỗi icon là **một React component riêng** (`<FlameIcon />`, `<CheckIcon />`, …) dựng trên primitive chung `IconBase`; import từ `@/components/icons`.

- **Màu** đến từ `currentColor` — set trên consumer qua `sx={{ color: "primary.main" }}` (hoặc token palette bất kỳ). **Không hardcode màu** trong icon.
- **Kích thước** qua prop `size` (px, mặc định 24).
- **Accessibility:** mặc định trang trí (`aria-hidden`); truyền `title` để thành đồ hoạ có nhãn (`role="img"` + `<title>`).
- **Motion:** `animate="flicker"` (ngọn lửa) hoặc `animate="draw"` (nét tự vẽ, nhắm path `[data-draw]`). Mọi animation **tự tắt** khi `prefers-reduced-motion: reduce`. `PlayIcon` phơi hook `[data-pulse]` để parent pulse khi hover.
- **Luật coexistence:** icon riêng chạy **song song** `@mui/icons-material` trong quá trình rollout theo từng surface. Component mới/được restyle **bắt buộc** dùng icon riêng; MUI icon chỉ còn ở surface chưa chuyển, và bị gỡ khi surface đó được làm lại. (Chưa bật ESLint ban — vì sẽ vỡ ~99 file còn dùng MUI icon.)

### 8.2 Ngôn ngữ component — hành động & điều hướng (Foundation C, Batch 1, D-162)

- **`ModernButton`** (`src/components/ModernButton`) — button chuẩn. 5 variant qua `buttonVariant`: `primary` (pine đặc), `secondary` (viền pine), `ghost`, `son` (accent ăn mừng / hành động mạnh — hiếm, ≤1/màn), `straw` (chỉ Ultra). radius 12 / weight 700 / `textTransform:none` lấy từ theme; variant chỉ set màu. Delight: nhấc 1px khi hover + (với `withArrow`) icon mũi tên trượt — đều tắt khi `prefers-reduced-motion`. Thay `ActionButton` cũ (migrate theo từng surface).
- **Chữ hành động luôn kèm icon (owner chốt 2026-11-11).** Mọi hành động dạng chữ — link cuối hàng ("Sửa", "Đổi", "Đổi vai", "Xem"), nút `ghost`/text, mục menu hành động — có icon đứng **trước** chữ, lấy từ `src/components/icons/` (glyph đúng nghĩa: bút cho Sửa, phong bì cho đổi email…). Không để chữ trần ở mép phải: chữ trần đọc như nhãn, không như chỗ bấm. Icon là trang trí (`aria-hidden`); tên truy cập vẫn là chữ. Áp cho mọi màn mới và mọi màn được làm lại; review/brief phải soát mục này.
- **`ModernChip`** (`src/components/ModernChip`) — chip trạng thái chuẩn. `tone`: neutral / success / warning / error / info / `son` / `ultra`. `ultra` = straw + `SparkleIcon`; tone feedback dùng leaf/crimson (≠ brand pine/son).
- **`ModernTabs`** — pill nav; active = primary contained. Giữ nguyên hành vi, radius theo token (`radius.sm`/`radius.xs`).

### 8.3 Ngôn ngữ component — object identity (Foundation C, Batch 2, D-162)

- **Course card** — giữ **nguyên layout + thông tin** (yêu cầu owner), chỉ restyle: radius `radius.md`, chip → `ModernChip` (category = tone `brand`), meta icon → bộ icon riêng (`StackIcon`/`BookIcon`/`ClockIcon`/`CheckCircleIcon`), cover fallback = `BookOpenIcon`.
- **`ModernLessonTypeIcon`** (`src/components/ModernLessonTypeIcon`) — bản sắc "phòng" của loại bài học, **một nguồn** dùng chung editor + player rail (thay các bản `LESSON_TYPE_META` trùng lặp). `tile` (mặc định) = ô vuông bo góc nền nhạt, icon nghiêng/scale khi hover (tắt khi reduced-motion); `tile={false}` = chỉ icon (rail). READING=primary·VIDEO=error·QUIZ=secondary·DISCUSSION=success·ASSIGNMENT=info, mỗi loại một icon riêng.
- **Quiz option** — option SINGLE/MULTIPLE là **thẻ bấm được** (cả thẻ là target, bọc `<label>` giữ Radio/Checkbox cho a11y): chọn/chấm tô viền + nền nhạt (pine chọn, leaf đúng, crimson sai); dấu tick reveal **tự vẽ** (`CheckCircleIcon animate="draw"`), sai = `XIcon`. TRUE_FALSE giữ dropdown, chỉ đổi icon reveal.

### 8.4 Ngôn ngữ component — forms & overlays (Foundation C, Batch 3, D-162)

- **Input** — mọi outlined input/select/textarea bo góc `radius.sm` (12) qua override `MuiOutlinedInput` trong theme (toàn cục, không sửa từng field). Label-on-top qua `FieldLabel` sẵn có; focus ring pine là `*:focus-visible` toàn cục.
- **`ModernDropzone`** (`src/components/ModernDropzone`) — vùng upload gạch đứt dùng chung: bấm để chọn **hoặc** kéo-thả (viền tô pine khi drag-over), `UploadIcon`; **không** giữ danh sách file (parent render file chip). Copy (`label`/`hint`) truyền qua prop để i18n ở phía gọi. Đang dùng ở `AssignmentSubmit`.
- **`ModernDialog`** — vỏ confirm (icon · title · body · footer); radius `radius.lg`, close = `XIcon`. Action ghost + son là `ModernButton` đặt ở footer theo từng call-site.
- **`ModernSnackbar`** (toast) — radius `radius.md`, icon severity dùng bộ icon riêng (success=`CheckCircleIcon`, error=`XIcon`, warning=`AlertIcon`, info=`HelpIcon`).

### 8.5 Ngôn ngữ component — status, data & momentum (Foundation C, Batch 4, D-162)

- **`ModernAlert`** — radius `radius.sm`, icon severity custom (như `ModernSnackbar`), close = `XIcon`. **Chỉ dùng cho trạng thái cần hành động — KHÔNG dùng làm mô tả trang** (mô tả trang là `ModernPageHeader subtitle`, D-189).
- **`ModernPanel`** (D-189) — mặt phẳng nội dung có khung duy nhất; chuẩn hoá pattern "Card có header" (§10). Paper viền `divider` radius `md`, header tuỳ chọn (`title` font display · `count` mờ · `action` phải) + slot `description`/`toolbar` + `bodyPadding`. Bảng đặt trong panel: `bodyPadding={false}` + `<ModernTable flush>` để viền panel là khung duy nhất (không viền lồng đôi). Gói khối lớn của page bằng cái này thay vì `<Paper>` trơ.
- **`ModernTable`** — header **in hoa + giãn chữ** (eyebrow sans, mono đã bỏ ở Foundation A), số dùng `tabular-nums`; row hover sẵn có. Prop **`flush`** (D-189, mặc định false) bỏ viền/radius/nền riêng để nằm gọn trong `ModernPanel`.
- **`ResumeHero`** (Continue-learning) — radius `radius.md`, eyebrow bỏ `var(--font-mono)` cũ (Be Vietnam Pro in hoa + tracking), nút = `ModernButton withArrow`.
- **Momentum shells (streak pill / XP ring / badge shelf) — DEFER** (quyết định owner 2026-07-08): là presentational thuần, chưa có dữ liệu và chưa gắn surface → dựng khi rollout student-experience (nơi chúng được đặt + có dữ liệu), tránh code chưa dùng. Xem §7 spec (gamification engine tách spec sau).

## 9. Component conventions (set trong theme)

- **Button**: `textTransform: none`, radius 12px, weight **700**, `disableElevation` (D-162).
- **Chip**: radius 8px, weight 600 (D-162).
- **Paper/Card**: radius 18px (D-162); card mặc định trắng trên nền linen + border `divider` mảnh (thay vì chỉ dựa bóng).
- **Focus ring**: 2px primary + offset 2px trên `:focus-visible`.
- **Selection**: nền pine 100 (`#D9EAE0`) / dark `rgba(140,195,164,.30)`.
- `WebkitFontSmoothing: antialiased`.

---

## 10. Shared primitives & patterns (reuse-first — giữ nguyên v1)

> Trước khi tạo component chung mới dưới `src/components/`, **tìm xem đã có chưa**; gần đúng → mở rộng (thêm prop) và hỏi user, không fork (CLAUDE.md).

Primitive ưu tiên: `ModernPanel` (khối nội dung có khung — không hand-roll `<Paper>` + hàng tiêu đề) · `ModernFormDrawer` (+`DrawerSection`, `FieldLabel`) · `ModernHelpTooltip` (tooltip duy nhất) · `ModernStatStrip`/`Stat` · `ModernSaveStatus` · `ModernDialog`/`ModernAlert`/`ModernTextField` · `ModernTable` (không hand-roll `<Table>`) · `ModernPagination` · `ModernPremiumFeature` (lock badge — dùng màu **Rơm**) · `ModernFavoriteButton` (tim yêu thích — tim đầy màu **Son**, optimistic, an toàn trong card có Link) · `ModernShareButton` (share sheet / copy link + toast, có `privateNotice` cho khoá riêng tư) · `QUESTION_TYPE_META`+`QuestionTypeIcon`.

Pattern bắt buộc:

- **Bản sắc màu theo "loại"**: map `*_META = { palette, icon }` dùng chung; render = viền trái 4px + ô icon nền nhạt `alpha(main,.12/.24)` + nhãn in màu. Loại bài học: READING=primary · VIDEO=error · QUIZ=secondary · DISCUSSION=success. Loại câu hỏi: SINGLE=primary · MULTIPLE=info · TRUE_FALSE=secondary · FILL_BLANK=success · MATCHING=error.
- **Breakdown** = thanh phân đoạn + chú giải chấm màu, không phải dãy chip.
- **Form drawer**: `DrawerSection` theo nhóm; mọi field có `FieldLabel` phía trên; footer ghim Lưu/Đóng; luôn hiện `ModernSaveStatus`; chặn lưu khi invalid.
- **Card có header**: badge số/icon + tiêu đề màu; hành động phụ hiện khi hover; sort bằng dnd-kit.

---

## 11. Checklist khi thêm UI mới

- [ ] Tìm primitive sẵn có (mục 10) trước khi tự dựng.
- [ ] Màu lấy từ **tầng semantic** (`theme.palette.*` / `theme.vars.*`), không hex rời, không gọi ramp primitive trực tiếp.
- [ ] Lora chỉ ở h1–h4; nội dung đọc dùng `body1` (17px).
- [ ] Spacing 4/8/12/16/24/48; radius theo `tokens.radius`.
- [ ] Light-only (D-157); contrast AA cho text trên cả sáu skin.
- [ ] Tôn trọng `prefers-reduced-motion`; mọi chữ qua i18n (vi/en).
- [ ] Rơm chỉ dùng cho tier premium/Ultra hoặc warning — không trang trí.

---

## 12. Theming 2 cấp (mới trong v2 — D-125)

### Cấp 1 — Owner re-theme (một file)

Toàn bộ ramp + font khai báo trong `src/styles/brand.config.ts`. Đổi thương hiệu = sửa file này; semantic layer, MUI theme, email templates (`src/lib/email/templates.ts`) và cert generator (`src/lib/cert-generator.ts`) đều đọc từ đây — không sửa component nào.

### Cấp 2 — Giáo viên tùy biến khoá học (feature bán gói) — ĐÃ TRIỂN KHAI (D-132)

Gate bằng feature **`customize_appearance`** (premium+); màu nhấn lưu ở cột **`Course.accentKey`** (thuộc về giáo viên/khoá học — khác với `CourseSetting` là tuỳ chọn đọc per-user của học viên, vốn đã gate nền player từ D-121). Giáo viên chọn:

- **Màu nhấn khoá học** từ **whitelist 7 accent + mặc định** đã kiểm AA (không nhập hex tự do — `src/configs/course-accents.ts`): `pine` (mặc định, không ghi đè) · `son` · `straw` · `lake` · `plum` · `moss` · `rose` · `slate` (mỗi accent có cặp light/dark đầy đủ main/dark/light/contrastText).
- **Nền player** (bgType color/image — per-user, đã có từ D-121).

Kỹ thuật: `courseAccentCssVars(key, scheme)` trả về bộ ghi đè biến CSS scoped — re-point `--mui-palette-primary-*` (main/dark/light/contrastText/mainChannel), `--mui-palette-action-*`, `--lh-action-*` và `--lh-selection-bg` — áp inline lên root player (`PlayerShell`, kèm drawer portal). Zod validate `accentKey` theo whitelist; `PATCH /api/courses/[id]` `requireFeature(customize_appearance)` khi set khác null (xoá không gate). Ngoài player, accent hiện ở course card qua viền trên 3px (`--card-accent`) để khoá "có màu riêng" ngay từ catalog. UI chọn màu: `CourseAccentPicker` trong drawer cài đặt của Course Editor (lock badge + ModernUpgradeModal khi chưa đủ gói).

### Hiệu năng

Font self-host qua `next/font` (subset `vietnamese` — build fail nếu khai sai, safety net); CSS variables đổi theme không re-create Emotion theme; dark mode qua `data-color-scheme` không SSR flash; không thêm dependency ngoài font.
