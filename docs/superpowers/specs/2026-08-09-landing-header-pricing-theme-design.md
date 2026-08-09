# Thiết kế: Landing · Header · Bảng giá · Bộ giao diện miễn phí · Mối nối icon theo môn

> Ngày: 2026-08-09 · Trạng thái: **đã chốt thiết kế, CHƯA implement**
> Owner chốt trong phiên 2026-08-09, sau khảo sát người dùng và đối chiếu Coursera / claude.com/pricing.
>
> **Nguồn sự thật về HÌNH — ĐÃ VÀO REPO (2026-08-09):**
> [`2026-08-09-landing-header-pricing-theme-mockup.html`](./2026-08-09-landing-header-pricing-theme-mockup.html)
> — bản duyệt tương tác, **mở bằng cách nhấp đúp vào file**, không cần mạng, không cần đăng nhập.
> Bấm được, cuộn được, đổi skin được. Owner ra lệnh: **bám sát mockup này khi thiết kế UI**.
>
> Bản trong repo đã **gỡ frame-runtime của claude.ai** (~90KB JS + thẻ `<base>` làm hỏng link
> tương đối) khỏi bản tải về; **nội dung thiết kế giữ nguyên từng byte**. Link artifact gốc
> `https://claude.ai/code/artifact/e4983ea2-b697-4dfc-a73b-ce4466e6f026` chỉ còn là bản sao lưu
> **private** — đừng phụ thuộc vào nó, phiên khác không mở được.
>
> Tài liệu này là nguồn sự thật về **quyết định và ràng buộc kỹ thuật**. Khi hai bên lệch nhau:
> mockup thắng về bố cục/tỉ lệ/màu, spec này thắng về hành vi/gate/ranh giới dữ liệu.
> **§13 bên dưới trích sẵn mọi hằng số màu và hoa văn** thành chữ, để grep được mà không phải
> mở HTML.

---

## 1. Vấn đề — có chứng cứ, không suy đoán

### 1.1 Header không có đường vào

`src/components/Header/index.tsx` chỉ dựng: logo · `HeaderClockWidget` · `HeaderSearchBar` ·
`HeaderMyLearningLink` · `HeaderNotificationBell` · `HeaderLanguageToggle` · `HeaderAuth`.
**Không có menu điều hướng.** Người mới vào không có cách nào biết nền tảng dạy những môn gì,
hỏi ai khi vướng, và giá bao nhiêu — dù cả ba thứ đó **đều đã tồn tại trong hệ thống**:

| Thứ đã có                     | Ở đâu                                  | Header có lối vào? |
| ----------------------------- | -------------------------------------- | ------------------ |
| 5 nhóm / 20 môn (`Category`)  | `prisma/seed-content/categories.ts:28` | ❌                 |
| 6 cấp học (`CourseLevel`)     | `prisma/schema.prisma:439`             | ❌                 |
| Bộ lọc `?category=` `?level=` | `src/app/courses/page.tsx:31-33`       | ❌                 |
| Trung tâm trợ giúp 9 nhóm MDX | `src/app/help/content/*.mdx`           | ❌                 |
| Bảng giá 3 gói                | `src/app/pricing/PricingTable.tsx`     | ❌                 |

Tức là **bộ lọc catalog đã chạy sẵn, chỉ thiếu bề mặt dẫn người dùng tới nó.**

### 1.2 Bảng giá không so sánh được

`PricingTable.tsx` dựng `<Table>` MUI phẳng. Ma trận thật (`prisma/seed-content/plans.ts:371`
`SEED_MATRIX`) có **hơn 25 dòng tính năng**. Cuộn tới dòng 20 là mất hàng tiêu đề gói —
không còn biết cột nào là gói nào. Không có ô tìm tính năng, không có cách ẩn dòng giống nhau.

### 1.3 Theme bị khoá sau cổng trả phí, chung một cờ với trang trí khoá học

`src/configs/features.ts:137` — `customize_appearance` là **một cờ boolean duy nhất**, đang khoá
**cả hai** thứ bản chất khác hẳn nhau:

- **Skin toàn app** — `User.themePreset` (`prisma/schema.prisma:61`), giải qua
  `resolveSkinId({ themePreset, canUse, hostBrandId })` (`src/themes/registry.ts:34`).
- **Trang trí khoá học** — `Course.accentKey` (`prisma/schema.prisma:509`) và
  `Course.bgType/bgColor/bgImage` (`:513-516`).

Hệ quả: học sinh tiểu học và giáo viên gói Cơ bản **bắt buộc** nhìn skin của host. Chỉ có 2 skin
(`src/themes/registry.ts:22` — `THEME_IDS = ["nha-nho", "hoc-vui"]`), cả hai đều không nhắm vào
lứa tuổi cụ thể nào.

### 1.4 Không có chỗ cắm icon theo chủ đề — nhưng mối nối đã tồn tại

`prisma/schema.prisma:460` — `Category.icon String?`. **Đã kiểm: không câu `select` nào trong
`src/` đọc cột này.** Cột có sẵn, nullable, và trống. Không cần migration để bắt đầu.

---

## 2. Nguyên tắc chung — thứ ràng buộc mọi phần bên dưới

1. **Không hardcode màu/kích thước.** Mọi giá trị lấy qua `theme.palette.*` / `theme.typography.*`
   / `var(--lh-*)`. Tier-1 ramp (`src/brands/*.ts`) là vùng cấm với component.
2. **Ba tầng sản phẩm không suy ra lẫn nhau** (CLAUDE.md): giao dạy = Moodle, bề mặt học =
   Coursera, thương mại = SaaS. Header/landing là **bề mặt trình bày** — không được suy ra
   năng lực sản phẩm từ nó.
3. **Cổng giải trên tier của CHỦ khoá học**, không phải người đang xem (D-219). Client dùng
   `useOwnerFeature`/`useOwnerLimit` từ `OwnerEntitlementContext`, không dùng `useFeature`.
4. **Đường tắt/huỷ không bao giờ bị gate** — chủ khoá bị hạ gói vẫn tắt được thứ đã bật.
5. **i18n đủ vi + en** cho mọi chữ người dùng thấy. Không hardcode chuỗi.
6. **Dùng lại component chung** (`src/components/`), không fork bản gần giống.

---

## 3. Phần A — Header: Khám phá · Bảng giá · Trợ giúp

### 3.1 Bố cục

Giữ nguyên `HEADER_HEIGHT = 64` (`src/components/Header/visibility.ts:7`). Thêm **bên trái** ô
tìm kiếm, giữ nguyên cụm tiện ích bên phải:

```
[logo] [Khám phá ▾] [Bảng giá]  [── ô tìm kiếm ──]  [?] [🌐] [🔔] [avatar]
```

Dấu `?` vào **cụm tiện ích bên phải** (giống Coursera), không chiếm chỗ nav.

### 3.2 Mega-menu

Panel bung dưới header, dựng từ **dữ liệu thật**, không phải danh sách viết tay:

- 5 cột = 5 `Category.group`, tiêu đề = `groupName` (LocalizedString → `resolveLocale`).
- Mỗi mục = một `Category`, link `/courses?category=<slug>`.
- Hàng cuối = rãnh **cấp học** riêng, link `/courses?level=<CourseLevel>`.

**Hai trục phải tách.** `Category` (môn/lĩnh vực) và `CourseLevel` (cấp học) là hai trục trực giao
theo thiết kế (`prisma/schema.prisma:431` — _"Orthogonal to `Category` (subject)"_). Gộp chung một
danh sách là phản lại schema.

### 3.3 Nguồn dữ liệu — quyết định

Mega-menu đọc `Category` **từ DB**, không hardcode từ file seed. File seed là dữ liệu khởi tạo;
admin CRUD được hoãn (D-96) nhưng bảng vẫn là nguồn sự thật. Fetch ở **server component** của
layout, cache, truyền xuống — không gọi API từ client mỗi lần mở menu.

### 3.4 Popover trợ giúp

3 mục, mỗi mục trỏ tới thứ đã tồn tại:

| Mục                 | Đích                            |
| ------------------- | ------------------------------- |
| Trung tâm hướng dẫn | `/help`                         |
| Bắt đầu nhanh       | nhóm `getStarted` trong `/help` |
| Nhắn cho đội hỗ trợ | kênh hỗ trợ (chốt sau)          |

### 3.5 Ràng buộc hiển thị

- `isHeaderHidden(pathname)` (`src/components/Header/visibility.ts`) vẫn quyết định header có
  render hay không — **không đụng vào**.
- Brand có `flags.billing: false` (Học Vui — `src/brands/hoc-vui.ts:216`) ⇒ **ẩn "Bảng giá"**.
  Đây là vệ sinh thương hiệu, không phải ranh giới bảo mật.
- `< 900px`: "Khám phá" gộp vào nút menu, "Bảng giá" xuống drawer.

---

## 4. Phần B — Landing

Hero mở bằng **rãnh chương đang học dở** — vật đặc trưng nhất của sản phẩm — thay cho ảnh minh
hoạ tĩnh. Mascot (`src/components/Landing/MascotVideo.tsx`) **giữ lại**, đẩy xuống dải giới thiệu.

Ba con số trên hero **phải đếm được từ dữ liệu thật**, không viết cứng:

| Số          | Nguồn                                                   |
| ----------- | ------------------------------------------------------- |
| 20 môn      | `COUNT(Category)`                                       |
| 6 cấp       | số phần tử `CourseLevel`                                |
| 15 học sinh | `SEED_MATRIX.free.max_active_students` (`plans.ts:375`) |

**Bẫy bắt buộc xử lý:** dải "Học tiếp chỗ dở" **không có dữ liệu cho khách chưa đăng nhập**.
Với khách phải đổi thành "Khoá học nổi bật", nếu không ra một khối rỗng. Đây là nhánh vai trò,
phải có test.

> **Cập nhật sau khi thi hành (D-361, 2026-08-09).** Ba khác biệt so với thiết kế trên:
>
> 1. **KHÔNG dùng lại `PlayerRail`** (ghi chú 2 của mockup đề nghị thế). Nó đòi
>    `modules`/`currentLessonId`/`preview`/`simulate`/`guestShareToken`/`showNotes` và render link
>    vào `/learn` — thứ khách chưa đăng nhập **không mở được**. Bơm dữ liệu giả vào nó để làm
>    marketing chính là thứ CLAUDE.md cấm. Thay bằng `Landing/HeroChapterRail.tsx`: **thuần trình
>    bày, dữ liệu THẬT** (khoá công khai nhiều lượt ghi danh nhất, chương đầu **có bài**, tối đa 4
>    bài), dùng lại primitive chung `LessonTypeIcon`, và trỏ về `/courses/<slug>`.
> 2. **Nhánh "Học tiếp chỗ dở" không tồn tại**, không phải "đã đổi thành Nổi bật": `page.tsx:21`
>    redirect người đã đăng nhập về `/courses`, nên `/` **chỉ** khách mới thấy. Dựng một nhánh
>    không route nào tới được là mã chết; test chốt đúng hành vi quan sát được (dải là "Khoá học
>    nổi bật").
> 3. **Lời chào theo giờ + đồng hồ đã gỡ** khỏi hero (kèm `greetingFor` và copy của nó).
>    "Chào buổi sáng." không nói gì với người lần đầu vào trang. `MascotFigure`/`WeatherScene`
>    **giữ nguyên file** — `GuestGate.tsx` cũng dùng; mascot chuyển xuống dải giới thiệu.

---

## 5. Phần C — Bảng giá cột dính

Sửa tại chỗ trong `src/app/pricing/PricingTable.tsx`, **không dựng bảng thứ hai**.

### 5.1 Ba thay đổi

1. **Hàng gói dính trên** — `position: sticky; top: 0` trên `<th>` của `<thead>`.
2. **Cột tên tính năng dính trái** — `position: sticky; left: 0`.
3. **Ô tìm tính năng** + **nút "Chỉ hiện điểm khác biệt"** (ẩn dòng có 3 ô giá trị bằng nhau).

### 5.2 Ràng buộc kỹ thuật đã biết

- `border-collapse: separate` bắt buộc — `sticky` không hoạt động với `collapse`.
- **Ô góc** (giao của hàng dính và cột dính) phải có `z-index` **cao hơn cả hai**, nếu không chữ
  của ô khác chui qua. Thứ tự đã kiểm trong artifact: `thead th` = 12, `td.rowhead` = 11,
  `thead th.rowhead` = 14, tiêu đề nhóm = 10.
- **Tiêu đề nhóm phải tự ẩn** khi bộ lọc làm rỗng nhóm đó, nếu không còn lại tiêu đề mồ côi.
- `< 720px`: đổi sang chế độ **chọn 2 gói để so**, không bắt cuộn ngang 3 cột.

> **Cập nhật sau khi thi hành (D-359, 2026-08-09).** Bảng **KHÔNG có scrollport riêng** — sticky
> giải theo **khung cuộn trang** (`ClientWrapper`). Ba ràng buộc bắt buộc, đã đo trên trình duyệt
> thật, đừng suy lại:
>
> 1. **Không ancestor nào của `<th>` dính được là scroll container.** `overflow: auto|scroll|hidden`
>    ở `Paper`/`Box` sẽ cướp sticky và hàng header **thôi ghim hoàn toàn**. `Paper` dùng
>    **`overflow: clip`** — cắt góc bo mà không tạo scrollport (`hidden` thì có).
> 2. **`top: 0`, KHÔNG phải `HEADER_HEIGHT`.** `ClientWrapper` đã chừa 64px bằng `pt`, nên `0` ghim
>    khít dưới header; `HEADER_HEIGHT` ghim ở 128, hụt đúng 64px.
> 3. Vì không còn cuộn ngang, `sticky; left: 0` ở cột tên tính năng (§5.1 mục 2) và thang z-index
>    dưới đây thành **no-op đang ngủ**. Giữ nguyên có chủ đích (đúng ngay nếu có gói thứ tư) —
>    đừng xoá như mã chết.
>
> Ngưỡng 720px đã kiểm bằng số đo: container 672px → bảng 670px (vừa); 552px → tràn 88px. Bản hẹp
> cần `corner minWidth 120` + `padding ô 8px` mới vừa máy 320px.

### 5.3 Kỳ thanh toán

Giá THÁNG là thật (`plans.ts:489-490` — 179.000₫ / 529.000₫). Giá **QUÝ/NĂM có bản ghi nhưng
`isActive = false`**. ⇒ **Không bật UI "theo năm" trước khi bật dữ liệu.** Nếu bật UI trước, phải
gắn nhãn rõ ràng.

---

## 6. Phần D — 5 bộ giao diện, miễn phí (quyết định thương mại)

### 6.1 Tách `customize_appearance` làm hai

| Cờ                           | Khoá cái gì                                         | Gói              |
| ---------------------------- | --------------------------------------------------- | ---------------- |
| _(bỏ gate)_                  | `User.themePreset` — skin toàn app                  | **Mọi gói**      |
| `customize_appearance` (giữ) | `Course.accentKey`, `Course.bgType/bgColor/bgImage` | Nâng Cao trở lên |
| `subject_icon_pack` (mới)    | bộ icon theo môn cho khoá học                       | Nâng Cao trở lên |

Lý do: **theme là bản sắc của người dùng, trang trí khoá học là công cụ nghề của giáo viên.**
Khoá cái thứ nhất thì học sinh tiểu học phải nhìn giao diện người lớn.

**Cách thi hành:** trong `resolveSkinId` (`src/themes/registry.ts:34`), tham số `canUse` trở
thành hằng `true` cho skin — **không xoá tham số** (chữ ký còn dùng ở test và có thể cần lại).
Gate ở `HeaderAuth` bỏ đi.

⚠️ **Đây là thay đổi thương mại, không phải thay đổi giao diện.** Người đang trả tiền Nâng Cao
mất một lý do trả tiền. Owner đã cân nhắc và chốt — ghi lại ở đây để phiên sau không tự đảo.

### 6.2 Ba skin mới

Đặt tên theo **đồ vật của cấp học** đó — tên tự giải thích được vì sao skin hợp cấp nào.

| id          | Tên       | Vật              | primary   | accent    | Gợi ý cấp |
| ----------- | --------- | ---------------- | --------- | --------- | --------- |
| `hop-mau`   | Hộp Màu   | hộp bút sáp      | `#0C7A6F` | `#C6421F` | Tiểu học  |
| `muc-tim`   | Mực Tím   | mực tím/giấy kem | `#5C3A9E` | `#C2306B` | THCS      |
| `bang-xanh` | Bảng Xanh | bảng & phấn      | `#1B4D5C` | `#B4441C` | THPT · ĐH |

Bảng ramp đầy đủ 50→900 xem artifact §4. **Gợi ý cấp học KHÔNG phải khoá** — giáo viên chọn gì
cũng được.

**Thêm một theme = một dòng** trong `THEMES` (`src/themes/registry.ts:17`) + tên i18n vi/en +
phông vào hợp nhất ở `layout.tsx`. Ba skin mới **dùng lại phông sẵn có** (Baloo 2 / Be Vietnam Pro
/ Nunito) nên không tải thêm font nào.

⚠️ **Chưa đo tương phản bằng công cụ.** Mọi cặp `main`/`contrastText` **phải đạt AA ≥ 4.5:1 và
được đo lại** trước khi merge, đúng kỷ luật của `nha-nho.ts` (ghi tỉ lệ vào comment).

⚠️ **Rủi ro trùng hue:** Bảng Xanh `#1B4D5C` gần Nhà Nhỏ `#1F5C43`. Nếu dựng lên thấy trùng,
đổi primary sang xám phiến `#2F4858`. Owner để ngỏ.

---

## 7. Phần E — Hoa văn nền (tầng token mới)

### 7.1 Ràng buộc quyết định kiến trúc

**KHÔNG được nhét gradient/pattern vào `background.default`.** Bằng chứng: token đó đang được
dùng làm **màu** ở nhiều component — `ClassificationField.tsx:300` (khay thả),
`GroupField.tsx:64`, `GuestGate.tsx:69`, `DiscussionThread.tsx:242`. Đổi nó thành gradient thì
mọi bề mặt kia cũng bị kẻ sọc.

⇒ Hoa văn là **tầng riêng chồng lên nền phẳng**, nền phẳng giữ nguyên bên dưới.

**Không phải kiến trúc mới.** `src/styles/semantic.ts:59-66` đã có sẵn 3 token gradient suy từ
ramp: `--lh-hero-gradient`, `--lh-media-gradient`, `--lh-auth-gradient`. Hoa văn đi đúng lối đó.

### 7.2 Token mới

| Token                       | Kiểu                     | Ghi chú                              |
| --------------------------- | ------------------------ | ------------------------------------ |
| `--lh-page-pattern`         | chuỗi `background-image` | gradient CSS thuần, không ảnh        |
| `--lh-page-pattern-size`    | chuỗi `background-size`  |                                      |
| `--lh-page-pattern-opacity` | số                       | `0` (tắt) · `0.55` (nhạt) · `1` (rõ) |

Thêm một trường vào `SemanticScheme.background` (`src/brands/types.ts:51-57`). **Cả hai brand
phải khai giá trị.** Nếu để optional thì mặc định phải là **"không hoa văn"** tường minh —
không được để `undefined` chui vào chuỗi CSS.

Vẽ ở `body::before` qua `MuiCssBaseline` (`src/styles/theme.ts:240`), `position: fixed`,
`z-index: -1`, `pointer-events: none`.

> **Cập nhật sau khi thi hành (D-360, 2026-08-09).** Ba khác biệt so với thiết kế trên, đều có lý do:
>
> 1. **Trường thêm vào `SemanticScheme.background` là một KHOÁ, không phải chuỗi CSS** —
>    `pattern: PagePatternKey` (`"linen" | "clouds" | "crayon" | "ruled" | "chalk" | "none"`),
>    **bắt buộc** nên TypeScript ép cả 5 bộ khai. Chuỗi CSS dựng ở `src/styles/page-pattern.ts`
>    **từ ramp của chính bộ đó**, đúng cảnh báo §13.2: đổi ramp là hoa văn đổi theo. Nếu để chuỗi
>    thô trong `semantic` thì hex bị đóng băng và cảnh báo đó không có gì thi hành nó.
> 2. **`--lh-page-pattern-opacity` KHÔNG phải token của bộ giao diện.** Nó là lựa chọn của người
>    dùng ⇒ lưu ở **`User.patternIntensity`** (`"flat" | "soft" | "bold"`, NULL = chưa chọn) qua
>    Better Auth `additionalFields` — đúng cơ chế `themePreset` (`auth-server.ts:181`) — và **in
>    thẳng lên `<html>`** ở root layout để lần sơn đầu đã đúng, không chớp.
>    `src/themes/PagePatternVars.tsx` chỉ lo phần đổi tại chỗ. Mặc định giải ở
>    `getThemePreference`, **không** phải `DEFAULT` trong DB.
> 3. **Trong player, hoa văn bị che HOÀN TOÀN** — kể cả khi khoá học không đặt nền riêng, vì
>    `PlayerShell` sơn `background.default` đặc kín viewport. Ranh giới §7.4 mục 4 vì thế thoả
>    **mạnh hơn** yêu cầu. Đo thật: hai lớp đặc phủ 1920×911 (`rgb(250,247,242)` nền player +
>    `rgb(240,253,244)` nền khoá học).

### 7.3 Hoa văn từng bộ

Mỗi bộ mang hoa văn của **chính vật nó mang tên**, viết bằng gradient CSS thuần (0 byte ảnh) và
suy từ ramp của bộ đó nên đổi màu là hoa văn đổi theo:

| Bộ        | Hoa văn     | Là gì                                  |
| --------- | ----------- | -------------------------------------- |
| Nhà Nhỏ   | Sợi lanh    | thớ vải đan chéo                       |
| Học Vui   | Mây trời    | vệt mây loang, sáng dần lên đỉnh trang |
| Hộp Màu   | Chấm sáp    | vụn bút sáp, 3 màu của chính bộ        |
| Mực Tím   | Vở kẻ ngang | dòng kẻ 28px + vạch lề                 |
| Bảng Xanh | Bụi phấn    | vệt giẻ lau, sáng ở góc trên           |

Chuỗi CSS chính xác: xem artifact §4, khối `PATTERNS`.

### 7.4 Ranh giới cứng — không thương lượng

- **Hoa văn CHỈ chạm nền trang.** Không bao giờ đặt lên `background.paper` — tức **thân bài học,
  đề kiểm tra, thẻ khoá học**. Chữ trên hoa văn là chỗ đầu tiên người mắt kém bỏ cuộc.
- **Tự phẳng dưới `prefers-contrast: more`.**
- **"Nền phẳng" là lựa chọn người dùng thật**, không phải nút demo.
- Hoa văn theme **không được đè** nền khoá học của giáo viên (`Course.bgType/bgColor/bgImage`).
  Trong player, **nền khoá học thắng**.

### 7.5 Bẫy khi dựng

`ClientWrapper` mới là khung cuộn (`src/components/ClientWrapper/index.tsx:41` — `overflow:"auto"`),
không phải `body`. Nó **hiện không tự sơn nền** nên lớp `fixed` lọt qua được — nhưng nếu ai đó
thêm nền cho nó, **hoa văn biến mất mà không báo lỗi**. Phải có test chốt điều này.

---

## 8. Phần F — Mối nối icon theo môn

### 8.1 Mối nối đã có

`Category.icon String?` (`prisma/schema.prisma:460`) — nullable, **chưa ai đọc**. Không cần
migration để bắt đầu.

### 8.2 Cột giữ KHOÁ, không giữ SVG

Cột chỉ giữ **khoá** (ví dụ `"flask"`). Bảng ánh xạ khoá → component nằm **trong code**, theo đúng
mẫu `src/components/HelpGuide/groupIcons.ts`.

⚠️ **Không cho phép upload SVG.** SVG do người dùng tải lên là đường tiêm mã (script nhúng,
`<foreignObject>`). Bộ icon là **dữ liệu code-owned**, giống brand registry.

### 8.3 Mọi glyph mới theo đúng lưới đang có

`src/components/icons/IconBase.tsx`: `viewBox="0 0 24 24"` (:44), `strokeWidth: 2` (:58),
`strokeLinecap/Join: "round"` (:59-60), `stroke: currentColor` (:57), và
**`[data-dot]` là chấm đặc, không phải vòng tròn** (:65).

Nạp skill `icon-design` trước khi vẽ. **Kiểm trước cái đã có** — 128 tệp trong
`src/components/icons/`; Sách, Máy tính, Địa cầu, Bảng màu, Tai nghe, Trái tim đều dùng lại được.

⚠️ **Cảnh báo kích thước:** phân tử và kính hiển vi nhiều chi tiết, ở 16px sẽ bết. Nếu bộ icon
dùng trong chip lọc (16px) thì phải có biến thể đơn giản hơn.

> **Cập nhật sau khi thi hành (D-362, 2026-08-09).**
>
> 1. **Cảnh báo kích thước ở trên ĐÚNG, và đã cắn thật.** Nguyên tử vẽ ba ellipse (như mockup) ở
>    16–18px bết thành một cục đen. Đã dựng bảng so 16/18/24/96px rồi mới chốt **hai ellipse lệch
>    60°**. Biến thể hai ellipse vuông góc (90°) bị loại vì đối xứng nên hoá **bông hoa bốn cánh** —
>    đúng khuôn "đối xứng luôn đọc thành thứ khác" trong skill `icon-design`. Cân công lý cũng bỏ
>    chấm đỉnh cột vì ở 16px nó dính vào đòn cân.
> 2. **7 glyph mới, không phải 8** (`atom`, `flask`, `scales`, `language`, `music`, `dumbbell`,
>    `briefcase`); 13 môn còn lại **dùng lại glyph sẵn có**. `gdcd` dùng `UsersIcon` chứ không phải
>    khiên: khiên đã là `VerifiedBadgeIcon` (khiên + tick) nên sẽ đụng ở cỡ nhỏ.
> 3. **Không cần backfill `Category.icon`.** Cột vẫn là nguồn **ưu tiên**, nhưng có thêm bảng mặc
>    định theo `slug` (`SUBJECT_ICON_BY_SLUG`) nên bộ icon chạy được ngay với 20 hàng `icon = NULL`
>    hiện tại. Khoá lạ trong cột ⇒ rơi về mặc định theo slug, không mất icon.
> 4. **Cổng:** owner chốt "cả bộ là Nâng Cao trở lên". Ở chrome nền tảng (mega-menu, chip lọc) cổng
>    giải trên tier của **chính người đang xem**; ở bề mặt khoá học phải giải trên tier **chủ khoá**
>    (D-219) — **phần đó CHƯA làm**, xem `notes` của D-362.

---

## 9. Phân rã pha thi hành

Đây là **6 mảng độc lập**, mỗi mảng một plan riêng, mỗi plan một nhánh. **Không gộp.**

| Pha | Nội dung                                | Phụ thuộc | Rủi ro               |
| --- | --------------------------------------- | --------- | -------------------- |
| 1   | Header: mega-menu · trợ giúp · bảng giá | —         | thấp                 |
| 2   | Bảng giá cột dính + lọc                 | —         | thấp                 |
| 3   | Tách gate + 3 skin mới                  | —         | **cao** (thương mại) |
| 4   | Hoa văn nền                             | pha 3     | trung                |
| 5   | Landing dựng lại                        | pha 1     | trung                |
| 6   | Bộ icon theo môn                        | pha 3     | trung                |

**Thứ tự đề xuất: 1 → 2 → 3 → 4 → 5 → 6.** Pha 1 và 2 độc lập, rủi ro thấp, thấy được ngay.
Pha 3 là quyết định thương mại — làm sớm để có thời gian quan sát phản ứng.

---

## 10. Kỷ luật QA — bắt buộc cho TỪNG task

Owner ra lệnh: **"luôn phản biện code như một QA để tránh bug ẩn"**. Mỗi task, trước khi commit:

### 10.1 Đủ 4 vai (D-213)

Mọi đơn vị rẽ theo vai phải có test cho **từng nhánh**: `student` · `teacher` (owner) ·
**co-teacher ACCEPTED** · `admin`. Cộng thêm **khách chưa đăng nhập** — bề mặt lần này chủ yếu
là marketing nên đây là vai đông nhất.

Điểm cần soi riêng cho epic này:

- Mega-menu với khách vs. đã đăng nhập (khoá riêng tư có lọt vào bộ đếm môn không?).
- "Học tiếp chỗ dở" với khách — **phải** đổi thành "Nổi bật", không được ra khối rỗng.
- "Bảng giá" phải **biến mất** với brand `flags.billing:false`.
- Trang trí khoá học: co-teacher khác tier chủ khoá — cổng giải trên **tier chủ khoá**.
- Hoa văn: chủ khoá đã đặt `bgImage` thì hoa văn theme **không được đè**.

### 10.2 Hành vi ẩn

- `resolveLocale` cho mọi `LocalizedString` (`Category.name`, `groupName`) — **không index thẳng**.
- Zod `.partial()` vẫn giữ `.default()` (D-279/280).
- `searchParams.get()` lấy phần tử ĐẦU, `Object.fromEntries` lấy CUỐI.
- `ModernToggle` là công tắc duy nhất (D-285) — không import `Switch` của MUI.
- `ModernDateTimePicker` cho mọi input ngày giờ (D-161).
- Báo lỗi form 3 tầng — không dồn vào toast (spec `2026-08-03-form-error-handling-design.md`).

### 10.3 Edge case

Rỗng · 0 · âm · quá dài · trùng · mất mạng · double-click · unmount giữa chừng.
Riêng epic này: **0 khoá học trong một môn** (mega-menu vẫn hiện môn đó?), **tên môn rất dài
tiếng Việt** (tràn cột?), **bộ lọc bảng giá lọc hết sạch** (đã có `pEmpty`), **DB chưa seed
`Category`** (mega-menu rỗng — phải có trạng thái trống tử tế, không phải panel trắng).

### 10.4 Test

Theo ngưỡng hiện hành: **~70% coverage trên phần code mới là đủ merge** (D-234). File mới trong
`src/lib/`, `src/utils/`, `src/app/api/**`, `scripts/` ⇒ **bắt buộc** có `.test.ts` cùng thư mục.
Component mới có logic ⇒ **bắt buộc** `.test.tsx`. Bug fix ⇒ test đỏ TRƯỚC.
**Không hạ `coverage-baseline.json` hay floor trong `vitest.config.ts`.**

---

## 11. Cố ý KHÔNG làm

- **Không** dựng bảng giá thứ hai — sửa `PricingTable.tsx` tại chỗ.
- **Không** thêm API ghi cho brand/theme — brand registry là code-owned, đó là ranh giới bảo mật.
- **Không** cho upload icon SVG.
- **Không** bật UI kỳ NĂM trước khi bật dữ liệu giá.
- **Không** đụng `isHeaderHidden` / `HEADER_HEIGHT`.
- **Không** thêm dark mode (D-157) — app light-only. Bản mẫu trong artifact giữ nền sáng ở mọi
  chế độ vì đúng như vậy.
- **Không** khoá skin theo cấp học — chỉ gợi ý.

---

## 12. Rủi ro còn mở — cần owner quyết khi tới nơi

1. **Tương phản 3 ramp mới chưa đo bằng công cụ.** Phải đo trước khi merge.
2. **Bảng Xanh có thể trùng hue với Nhà Nhỏ.** Phương án dự phòng: `#2F4858`.
3. **Tách gate làm mất một lý do trả tiền của Nâng Cao.** Có nên bù bằng thứ khác không?
4. **Kênh "Nhắn cho đội hỗ trợ"** chưa chốt đích (email? form? chat?).
5. **Mega-menu đọc DB mỗi request** — cần đo chi phí, cân nhắc cache.
6. **Header chật ở 1024px.** Ngưỡng gộp vào drawer cần thử trên máy thật.

---

## 13. Hằng số thiết kế — trích từ mockup

Trích nguyên văn từ khối `SKINS` và `PATTERNS` trong
[mockup](./2026-08-09-landing-header-pricing-theme-mockup.html). Để ở đây để **grep được** mà
không phải mở HTML. Nếu hai bên lệch: **mockup thắng**.

### 13.1 Ba skin mới — giá trị mockup định nghĩa

> ⚠️ **Đây CHƯA phải ramp đầy đủ.** Mockup chỉ định nghĩa 5 nấc primary (50/100/400/600/700),
> 2 nấc accent (300/600) và 1 nấc premium (500) — vừa đủ để dựng bản mẫu. `Ramp` trong
> `src/brands/types.ts:15` đòi **đủ 50→900**. Pha 3 phải **tự tác giả các nấc còn thiếu**
> (primary 200/300/500/800/900; accent 50/100/200/400/500/700/800/900; và **toàn bộ** ramp
> `premium`/`success`/`error`/`info`/`neutral`), nội suy theo đúng kỷ luật của `nha-nho.ts`.

| Vai trò                   | Hộp Màu (`hop-mau`) | Mực Tím (`muc-tim`) | Bảng Xanh (`bang-xanh`) |
| ------------------------- | ------------------- | ------------------- | ----------------------- |
| `primary[50]`             | `#E8F7F4`           | `#F2EDFA`           | `#E9F1F3`               |
| `primary[100]`            | `#CDEDE7`           | `#E3D8F4`           | `#CFE0E4`               |
| `primary[400]` (`light`)  | `#2FA898`           | `#8A65C7`           | `#3E7E8E`               |
| **`primary[600]`** (main) | **`#0C7A6F`**       | **`#5C3A9E`**       | **`#1B4D5C`**           |
| `primary[700]` (`dark`)   | `#0A6058`           | `#472C7C`           | `#143B47`               |
| `accent[300]` (`light`)   | `#F0906E`           | `#E58BAF`           | `#E39270`               |
| **`accent[600]`** (main)  | **`#C6421F`**       | **`#C2306B`**       | **`#B4441C`**           |
| `premium[500]`            | `#D9930D`           | `#C99339`           | `#C99339`               |
| `background.default`      | `#F7FCFB`           | `#FAF7F1`           | `#F7F9F9`               |
| `background.paper`        | `#FFFFFF`           | `#FFFFFF`           | `#FFFFFF`               |
| `background.body`         | `#ECF6F4`           | `#F2ECE2`           | `#ECF1F1`               |
| `divider`                 | `#DBEAE7`           | `#E4DACB`           | `#DCE4E5`               |
| `text.primary`            | `#16302C`           | `#241F2B`           | `#16211E`               |
| `text.secondary`          | `#5A7370`           | `#6B6255`           | `#5D6B6E`               |
| `shadowRgbLight`          | `10,50,45`          | `40,28,60`          | `20,40,45`              |
| `fonts.display`           | Baloo 2             | Baloo 2             | Baloo 2                 |
| `fonts.body`              | Nunito              | Be Vietnam Pro      | Be Vietnam Pro          |

Cả ba **dùng lại phông đã khai trong hợp nhất ở `layout.tsx`** ⇒ không tải thêm font nào.
`background.header` chưa định nghĩa trong mockup — pha 3 suy theo mẫu `nha-nho.ts:165`
(`rgba(<background.default>, 0.80)`).

### 13.2 Hoa văn nền — chuỗi CSS nguyên văn

Giá trị của `--lh-page-pattern` (xem §7). Tất cả là gradient CSS thuần, **0 byte ảnh**.

```css
/* nha-nho — "Sợi lanh" · background-size: auto */
repeating-linear-gradient(45deg, rgba(31,92,67,.05) 0 1px, transparent 1px 7px),
repeating-linear-gradient(-45deg, rgba(31,92,67,.04) 0 1px, transparent 1px 7px)

/* hoc-vui — "Mây trời" · background-size: 100% 100% */
radial-gradient(120% 62% at 50% -12%, rgba(37,99,235,.16) 0%, transparent 62%),
radial-gradient(46% 28% at 14% 20%, rgba(255,255,255,.95) 0%, transparent 72%),
radial-gradient(38% 22% at 84% 32%, rgba(255,255,255,.9) 0%, transparent 72%)

/* hop-mau — "Chấm sáp" · background-size: 68px 68px */
radial-gradient(circle at 15% 20%, rgba(12,122,111,.20) 0 2.5px, transparent 3px),
radial-gradient(circle at 62% 46%, rgba(198,66,31,.18) 0 2.5px, transparent 3px),
radial-gradient(circle at 88% 78%, rgba(217,147,13,.22) 0 2.5px, transparent 3px),
radial-gradient(circle at 34% 84%, rgba(12,122,111,.14) 0 2px, transparent 2.5px)

/* muc-tim — "Vở kẻ ngang" · background-size: 100% 28px, 100% 100% */
linear-gradient(rgba(92,58,158,.12) 1px, transparent 1px),
linear-gradient(90deg, transparent 0 46px, rgba(194,48,107,.30) 46px 47px, transparent 47px)

/* bang-xanh — "Bụi phấn" · background-size: auto, 100% 100% */
repeating-linear-gradient(102deg, rgba(27,77,92,.055) 0 2px, transparent 2px 9px),
radial-gradient(88% 52% at 18% -4%, rgba(255,255,255,.8), transparent 68%)
```

`--lh-page-pattern-opacity`: `0` (Nền phẳng) · `0.55` (Nhạt, **mặc định**) · `1` (Rõ).

> ⚠️ Màu trong các chuỗi trên đang **viết cứng theo ramp của từng bộ**. Khi đưa vào
> `semantic.ts`, dựng bằng template string từ `ramps.*` như 3 token gradient sẵn có
> (`semantic.ts:59-66`) để đổi ramp là hoa văn đổi theo — đừng chép cứng hex.

### 13.3 Thang z-index của bảng giá dính (§5.2)

| Phần tử                      | z-index |
| ---------------------------- | ------- |
| `thead th.rowhead` (ô góc)   | **14**  |
| `thead th` (hàng gói)        | 12      |
| `tbody td.rowhead` (cột tên) | 11      |
| `tr.pcat td` (tiêu đề nhóm)  | 10      |

Kèm `border-collapse: separate` — `sticky` không chạy với `collapse`.

### 13.4 Hằng số khác đã dùng trong mockup

Đều là token thật, **không phải đề xuất**: `radius` 8/12/18/24/34/pill
(`brand.config.ts:27-34`) · `layout.reading` 720 / `content` 1080 / `wide` 1280 (`:58-63`) ·
`motion` 120/200/320ms + `cubic-bezier(0.2,0.8,0.2,1)` (`:65-71`) · `HEADER_HEIGHT` 64
(`visibility.ts:7`) · lưới icon 24×24 nét 2 round `currentColor` (`IconBase.tsx:44,57-60`).
