# Màu loại bài suy từ skin + hai lỗi đo được (Đ-1 / Đ-2 / Đ-9a)

- **Ngày:** 2026-08-12
- **Nhánh:** `feat/lesson-type-colors` (tách từ `master`)
- **Nguồn gốc:** đợt rà UI/UX **D-382**. Spec này chỉ lấy 3 trong 9 phát hiện; owner
  chốt phạm vi ngày 2026-08-12.
- **Decision Log dự kiến:** `D-383` (master đang dừng ở `D-381`; `D-382` nằm trên nhánh
  `docs/d382-ui-ux-audit` chưa merge ⇒ khi merge sẽ có xung đột nhỏ ở đuôi `];`, giữ cả
  hai entry theo thứ tự ID).

---

## 1. Vấn đề

Đo được ngày 2026-08-12, tất cả đã xác minh lại tận mắt trong code:

### 1.1 Màu loại bài bị tắt ở một chỗ trên bề mặt học sinh (Đ-1)

`LESSON_TYPE_META` (`src/components/LessonTypeIcon/index.tsx:29`) gán cho mỗi loại bài một
palette riêng. Nhưng `LessonPane.tsx:350-366` ép **cả** icon 18px **và** nhãn chữ hoa về
`primary.main`, nên đầu bài học nào cũng một màu thương hiệu.

**Đính chính khung của D-382:** entry cũ mô tả đây là lệch vai D-213 ("giáo viên thấy màu,
học sinh không"). **Sai.** Đếm đủ 5 chỗ dựng `LessonTypeIcon` trên bề mặt học sinh:

| Chỗ dựng                            | Trạng thái               |
| ----------------------------------- | ------------------------ |
| `LessonPane.tsx:350`                | ép `primary.main` ❌     |
| `PlayerRail.tsx:396`                | ép `text.secondary` ❌   |
| `overview/SyllabusAccordion.tsx:38` | đúng palette loại bài ✅ |
| `PlayerProgressBar.tsx:190`         | đúng, tile có wash ✅    |
| `Landing/HeroChapterRail.tsx:135`   | đúng ✅                  |

Học sinh **đã** thấy màu loại bài ở 3/5 chỗ. Đây không phải lệch vai mà là **thiếu nhất
quán trong chính bề mặt học sinh**: cùng một trang player, `PlayerProgressBar` hiện tile có
màu còn nhãn ngay dưới nó lại là màu thương hiệu.

### 1.2 Sáu loại bài không có sáu màu (Đ-2)

Đo hue OkLCH của 6 token semantic trên cả 6 skin (`design-review.local/hue-spread.ts`):

| Skin                                          | khoảng hue nhỏ nhất hôm nay | cặp đụng ở 0°                                           |
| --------------------------------------------- | --------------------------- | ------------------------------------------------------- |
| nha-nho, hoc-vui, hop-mau, muc-tim, bang-xanh | **0°**                      | AUDIO/ASSIGNMENT (cùng `info`)                          |
| tia-sang                                      | **0°**                      | READING/AUDIO/ASSIGNMENT — đụng **ba chiều** (xem dưới) |

Và một phát hiện **D-382 chưa thấy**: `src/themes/skins/tia-sang.ts:18` và `:98` cùng khai
`600: "#026597"` ⇒ trong Tia Sáng `primary.main` và `info.main` là **cùng một hex**, nên
READING / AUDIO / ASSIGNMENT **đụng ba chiều**. Tia Sáng chỉ có **5 hue phân biệt** trên 6
token semantic ⇒ **không thể** cho 6 loại bài 6 hue nếu chỉ dùng token semantic. Chứng minh
được, không phải phỏng đoán.

Vá rẻ (`ASSIGNMENT → warning`) đã đo và **không đủ**: Tia Sáng vẫn 0°, Hộp Màu 6.7°, Nhà Nhỏ
9.4°.

### 1.3 `ModernEmptyState` sizing icon bằng code chết (Đ-9a)

`src/components/ModernEmptyState/index.tsx:54` đặt `"& > svg": { fontSize: 38 }`. Đây là
**code chết**: `IconBase.tsx:45-46` ghi `width`/`height` làm **attribute** SVG, CSS
`font-size` không đổi được attribute (di sản bộ icon MUI cũ dùng `width:1em`, sót lại sau
D-337→341).

Hệ quả đo được trên **20** call site: **6** chỗ không truyền `size` ⇒ icon **24px**
(`IconBase.tsx:28`) trong ô **76px**; 10 chỗ truyền 28; 1 chỗ 32; 3 chỗ 38 ⇒ **4 cỡ cho
cùng một slot**.

---

## 2. Giải pháp

### 2.1 Đ-1 — bỏ ép màu ở `LessonPane`

Bỏ `sx={{ color: "primary.main" }}` ở icon và `color: "primary.main"` ở nhãn. Giữ nguyên
mọi thứ khác: `size={18}`, `tile={false}`, `fontWeight: 800`, chữ hoa, `letterSpacing`.

**`PlayerRail.tsx:396` GIỮ NGUYÊN MỜ — có chủ ý, không phải bug.** Lý do, ghi lại để phiên
sau đừng "sửa": hàng đó đã tiêu màu cho icon **trạng thái** 18px
(`text.disabled` khoá / `success.main` đã xong), trạng thái active báo bằng
`borderLeft: primary.main` + `bgcolor`, còn icon loại bài chỉ **13px** — cỡ mà hue khó phân
biệt nhất. Tô màu nó là đặt **hai nghĩa màu** vào một hàng, đúng cái ràng buộc "không mã
hoá hai hệ bằng hue trên cùng màn hình". Kèm test chốt trạng thái mờ này.

### 2.2 Đ-2 — suy 6 màu từ ramp của skin

Module thuần mới `src/styles/lesson-type-colors.ts`, không phụ thuộc React/MUI:

```
lessonTypeColors(skin) -> Record<LessonType, { color: string; wash: string }>
```

**Hue: lưới CỐ ĐỊNH, cách đều 60°.** Giữ quy ước người dùng đã biết:

| Loại bài   | hue               |
| ---------- | ----------------- |
| VIDEO      | 20° (đỏ)          |
| ASSIGNMENT | 80°               |
| DISCUSSION | 140° (xanh lá)    |
| READING    | 200°              |
| AUDIO      | 260° (xanh dương) |
| QUIZ       | 320°              |

Lưới cố định ⇒ 60° được bảo đảm bởi **cấu trúc**, ở mọi skin, kể cả skin thêm sau. Không
phải kiểm lại bằng tay mỗi lần thêm skin.

**L và C: suy từ ramp của skin** (đây là phần "theo skin"):

1. `L₀`, `C₀`, `h₀` = OkLCH của `ramps.primary[600]`.
2. `appetite = C₀ / maxChroma(L₀, h₀)` — "khẩu vị bão hoà" của skin.
   Lấy `C₀` thô sẽ ra **màu bùn** với skin ít bão hoà; phải tiêu lại **tỉ lệ** ở hue mới.
3. `L = clamp(L₀, 0.42, 0.56)`. Không kẹp thì Bảng Xanh (`L₀` 0.333) ra cả 6 màu gần **đen**.
4. `C = appetite × maxChroma(L, hue)`.
5. **Chỉ giảm `L`** (bước 0.005) tới khi AA ≥ 4.5 trên **cả bốn** nền. Không bao giờ tăng.
   Có chốt an toàn `L ≤ 0.2` để vòng lặp không chạy vô hạn; với 6 skin hiện tại nó **không
   bao giờ chạm** (đậm thêm nhiều nhất là ΔL 0.025, ở Trời Xanh/DISCUSSION).

**Bốn nền phải kiểm:**

1. `semantic.background.paper` — icon/nhãn trên thẻ (`neutral[0]` = `#FFFFFF` ở cả 6 skin).
2. `semantic.background.default` — `SyllabusAccordion`, `HeroChapterRail` (`neutral[50]`).
3. `semantic.background.body` — `--lh-surface-raised`, mặt nổi nhẹ (`neutral[100]`).
   **Đây là nền TỐI NHẤT trong ba mặt sáng, và là nền thực sự RÀNG BUỘC.**
4. **wash 12% của chính nó** trộn lên thẻ — `LessonTypeIcon/index.tsx:80` đặt
   `bgcolor: rgba(main / 0.12)` rồi `color: main` lên trên.

**Lịch sử hai lần đính chính ở đúng chỗ này — ghi lại vì nó là bài học về công cụ đo:**

1. Bản nháp đầu chỉ kiểm nền 1, 2, 4 và gọi nền 4 (wash) là "nền khó nhất".
2. Vòng tự phản biện "đính chính" rằng wash **gần như không bao giờ ràng buộc**, vì đo thấy
   `contrast(màu, wash) == contrast(màu, thẻ)` ở cả 36 ca. **Đính chính đó SAI**, và nó sai vì
   tin vào một script có bug.
3. Bước đối chiếu TS ↔ `.mjs` (Task 2 Step 5 của plan) lộ ra 6/36 hex lệch nhau. Nguyên nhân:
   `wash12()` trong `design-review.local/*.mjs` gọi `Math.round()` trên giá trị **0..1**, nên
   mọi kênh bị snap về 0/1 ⇒ wash **luôn ra `#FFFFFF`** ⇒ phép kiểm wash là **vô hiệu**. Đó mới
   là lý do `onCard == onWash` ở cả 36 hàng — không phải tính chất toán học.

**Sự thật sau khi sửa script (TS và `.mjs` giờ khớp cả 36 hex):** wash là nền **RÀNG BUỘC
CHẶT NHẤT ở 36/36 màu** (đếm được: `card 0, page 0, body 0, wash 36`). Sàn chính xác là
**4.5005:1** tại AUDIO của Trời Xanh, **trên nền wash**. Nói cách khác khung ban đầu (mục 1)
là đúng; chính vòng phản biện mới là chỗ sai.

Nền 3 (`background.body`) **vẫn giữ** dù hiện không phải nền ràng buộc: nó là mặt thật của
`--lh-surface-raised`, phép kiểm rẻ, và một skin sau có `body` tối hơn thì nó sẽ ràng buộc.
Với wash được tính đúng thì nền `body` không còn làm đổi hex nào.

Hàm phải **đọc token** `semantic.background.paper` / `.default` / `.body`, **không hardcode**
`#FFFFFF`. Đã đo: cả 6 skin hiện tại đều có `paper: neutral[0]` = `#FFFFFF`, nhưng skin sau có
thể dùng thẻ hơi ngà — hardcode thì AA sai âm thầm.

**Kết quả đã kiểm** (TS `lessonTypeColors` đối chiếu khớp từng hex với
`design-review.local/validate-rooms-fixed.mjs` sau khi sửa bug `wash12`): 6 skin × 6 loại =
**36 màu, thấp nhất 4.5005:1, 0 màu dưới AA**, tách hue nhỏ nhất 60°. Ràng buộc chặt nhất là
AUDIO của Trời Xanh, **4.5005:1 trên nền wash**.

**Cảnh báo cho phiên sau:** sàn 4.5005 chỉ hơn ngưỡng AA **0.0005**. Bước đậm-dần là 0.005 nên
đó là độ phân giải thật của thuật toán, không phải may. Nhưng hệ quả là **bất kỳ** thay đổi nào ở
`ramps.primary[600]` của Trời Xanh, ở `WASH_ALPHA`, hay ở ngưỡng `AA` đều có thể đẩy nó xuống
dưới — và test sẽ đỏ (đúng như thiết kế). Đừng "nới test"; đổi tham số thì để vòng đậm-dần chạy lại.

**Đường dẫn tới component** — dùng hook có sẵn, không thêm cơ chế:

`semanticCssVars` (`src/styles/semantic.ts:23`) thêm 12 biến
`--lh-lesson-<type>` + `--lh-lesson-<type>-wash`. Vì `skinCssVars`
(`src/themes/skin-css-vars.ts:34`) đã gộp `semanticCssVars`, 12 biến này **tự động** vừa ra
`:root` vừa được `SkinThemeProvider` **bọc lại theo subtree** ⇒ học sinh thấy màu theo skin
của **chủ khoá học**, đúng như các biến `--lh-*` khác.

Dùng biến wash **tính trước** chứ không dùng `color-mix()`: đo được repo hiện có **0** chỗ
dùng `color-mix` ⇒ không mở tiền lệ mới trong một thay đổi nhỏ.

`LESSON_TYPE_META` đổi `palette: LessonPaletteKey` thành cặp biến CSS, ví dụ:

```ts
READING: { color: "var(--lh-lesson-reading)", wash: "var(--lh-lesson-reading-wash)", Icon: BookOpenIcon }
```

`LessonTypeIcon` dùng `meta.color` cho `color` và `meta.wash` cho `bgcolor` của tile — bỏ
`rgba(...mainChannel / 0.12)` vì biến CSS không có channel triple. `LessonPaletteKey` chỉ
được tham chiếu **trong chính file của nó** (đã grep cả repo) ⇒ xoá được, không lan.

`LessonTypeIcon` thêm một prop optional `data-testid` **chuyển tiếp thẳng xuống `IconBase`**
(`IconBase` đã nhận sẵn prop này — `IconBase.tsx:33`; chỉ `LessonTypeIcon` là không chuyển
tiếp). Owner đã đồng ý thêm. Cần nó để test chốt được "rãnh giữ mờ" ở §2.1 — nếu không,
`IconBase` **không** spread `...rest` nên mọi `data-*` khác bị **bỏ rơi im lặng** và test thành
xanh rỗng.

**Ràng buộc import (quan trọng):** `lesson-type-colors.ts` chỉ được
`import type { LessonType }`, **không** `import { LESSON_TYPES }` ở runtime.
Lý do đo được: `src/lib/validation.ts:1-14` kéo theo zod + ~14 module `lib/*`
(`assignment-questions`, `chart-question`, `group-question`, `quiz-proctor`,
`admin-audit-actions`, …). `semantic.ts` được `theme.ts` dùng, mà `theme.ts` nằm trên đường
client của **mọi** trang; hiện `semantic.ts` chỉ import `page-pattern` + type. Nên danh sách
khoá ở runtime lấy từ `Object.keys(LESSON_TYPE_HUE)`; kiểu `Record<LessonType, number>` vẫn
làm "thêm loại bài mà quên bảng màu" thành **lỗi biên dịch**, giữ nguyên bảo đảm D-282.
(Đã kiểm: **không** có vòng import — `themes/registry.ts` chỉ import brands/skins/types, không
chạm `styles/semantic`. Và **không** có vấn đề hiệu năng: `semanticCssVars` chỉ được gọi từ
`theme.ts:247` (đã memo) và `skin-css-vars.ts:41` (có cache riêng) ⇒ chạy một lần mỗi skin.)

### 2.3 Đ-9a — `ModernEmptyState`

Xoá `"& > svg": { fontSize: 38 }`. Truyền `size={32}` tường minh ở cả **20** call site
(32/76 ≈ 42%, tỉ lệ thường dùng cho icon trong tile). **Không** đổi API, **không**
`cloneElement` — tránh đúng loại "hành vi ẩn do cha bơm prop" mà quy ước repo bắt phải soi.

---

## 3. Ba hệ quả chấp nhận có ý thức

1. **Màu loại bài của Nhà Nhỏ ĐỔI.** Không tránh được: chính Nhà Nhỏ đang 9.4° / 16.5° / 0°,
   nên không cách nào tách ra mà giữ nguyên giá trị cũ. **Đây không phải ca "ảnh chụp
   trước/sau phải trùng khít" như D-379** — D-379 nói về bo góc, và spec này không đụng bo góc.
2. **Màu loại bài của Bảng Xanh SÁNG HƠN primary của chính nó** (`L₀` 0.333 → kẹp 0.42).
   Cố ý, do bước 3.
3. **Lưới hue này đụng lưới màu nhóm môn đã phác ở phiên trước** (200° vs 218° = 18°;
   260° vs 281° = 21°). Chấp nhận được **chỉ vì** hai hệ tách theo **bề mặt**: hue nhóm môn ở
   catalog, hue loại bài ở trong khoá học. **Nếu Đ-3 sau này cần cả hai trên một màn hình
   thì hai lưới đụng nhau và một lưới phải dịch.** Ghi ra để phiên sau không tưởng là đã an toàn.

---

## 4. Test

Ngưỡng: ~70% trên code mới (D-234). Bug fix phải có test **đỏ trước**.

- **`src/styles/lesson-type-colors.test.ts`** — cổng thật, test theo **tính chất** chứ không
  snapshot hex: với **mọi** skin trong `THEMES` × mọi `LESSON_TYPES`, assert AA ≥ 4.5 trên cả
  **bốn** nền và tách hue ≥ 60°. Vì lặp qua registry nên **skin thêm sau cũng bị soi**, và sửa
  ramp làm tụt tương phản sẽ đỏ. Snapshot hex thì chỉ "xanh rỗng".
- **`LessonPane`** — assert nhãn + icon lấy màu **theo loại bài**, và hai loại khác nhau cho
  hai màu khác nhau (viết trước, phải thấy ĐỎ với code hiện tại). Kèm vòng vai
  (student / teacher-owner / co-teacher ACCEPTED / admin) assert **tất cả ra CÙNG một màu** —
  bề mặt này không được rẽ theo vai (D-213).
  **Nói thẳng giới hạn của test này:** `LessonPane` chỉ nhận `isTeacher` / `canModerate` /
  `preview` / `isGuest` — không có tham số nào phân biệt _co-teacher_ với _admin_, nên 4 vai
  gọi tên thực chất chỉ còn **3 tổ hợp prop khác nhau**. Ghi đúng như vậy trong test thay vì
  nhận là "phủ 4 vai"; muốn phủ thật 4 vai thì phải test ở tầng resolve prop, ngoài phạm vi đợt này.
- **`PlayerRail`** — test chốt icon loại bài **vẫn mờ**, để lựa chọn có chủ ý ở §2.1 không bị
  phiên sau lặng lẽ đảo.
- **`ModernEmptyState`** — assert icon dựng ra có `width`/`height` = `32` dạng **attribute**.
  Đây đúng là assertion mà `fontSize: 38` cũ sẽ **không** thoả ⇒ chứng minh được lỗi cũ.
  Không assert `el.style.fontSize` (rỗng với `sx`).

---

## 5. Ngoài phạm vi

Đ-3 (màu nhóm môn + icon môn), Đ-5 (trục shape/density/scale), Đ-6 (hoa văn nền — hoãn tới
khi xem được catalog), Đ-7 (nhãn/`id` cho 49 `FieldLabel`), Đ-8 (bề rộng trường).

**Đ-9b đã ĐÓNG bằng số đo, không còn là việc phải làm.** D-382 nói hộp 2 dòng ở
`CourseCard.tsx:334` (`height: 2.6rem`) cắt vào nét chữ. Đo lại bằng ảnh chụp 4×, cùng một
element chỉ đổi `height`:

| Body font      | skin dùng nó                          | đáy nét chữ | mép cắt | nét chữ mất |
| -------------- | ------------------------------------- | ----------- | ------- | ----------- |
| Be Vietnam Pro | nha-nho, bang-xanh, muc-tim, tia-sang | 41.75px     | 41.59px | **0 hàng**  |
| Nunito         | hoc-vui, hop-mau                      | 41.50px     | 41.59px | **0 hàng**  |

Chênh 4.65px rơi vào **leading trống**, không vào nét chữ. Ảnh 4× cho thấy mọi **dấu nặng**
(ạ ẹ ọ ộ ợ) và mọi descender g/y/p còn nguyên trong bản ĐÃ cắt.

**Nhưng khoảng an toàn chỉ ±0.1–0.2px** và đó là một **con số ma** trùng khớp tình cờ với
đúng hai font đang ship. Skin sau thêm body font có descender sâu hơn **sẽ** cắt thật. Ghi
lại như rủi ro cho đợt Đ-5 (trục scale), không sửa bây giờ.
