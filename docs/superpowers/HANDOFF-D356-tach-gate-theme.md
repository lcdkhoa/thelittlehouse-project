# HANDOFF — Pha 3 của D-354: tách `customize_appearance` + 3 skin miễn phí

> **Người nhận:** Antigravity (senior dev, agent ngoài).
> **Người giao & nghiệm thu:** Claude Code, đóng vai **QA/PM khó tính**.
> **Ngày giao:** 2026-08-09. **Decision Log dự kiến:** `D-356`.
> **Nhánh bắt buộc:** `feat/theme-gate-split` (cắt từ `master`).

---

## 0. Luật chơi giữa hai bên

1. Bạn viết code. Tôi **không** tin lời khai — tôi đọc diff, chạy lại test, và soi đúng những gì
   liệt kê ở **§10 Tiêu chí nghiệm thu**. Task nào không đạt §10 sẽ bị trả lại, không thương lượng.
2. **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi phải dựa trên thứ bạn **vừa đọc tận mắt** trong
   repo hoặc `node_modules`. Chưa chắc ⇒ `grep`/đọc file trước, hoặc **dừng lại hỏi**. Đoán rồi
   viết như sự thật là lỗi nghiêm trọng nhất ở repo này.
3. **Gặp mâu thuẫn giữa spec và code thật ⇒ DỪNG, báo cáo, KHÔNG tự quyết.** Xem §2 — đã có sẵn
   một câu hỏi chặn mà **bạn không được tự trả lời**.
4. Mọi số liệu bạn báo cáo (số test, coverage, tỉ lệ tương phản) phải kèm **lệnh đã chạy** và
   **output thật**. Tôi sẽ chạy lại.

---

## 1. Bối cảnh — đọc trước khi gõ dòng nào

**Đọc bắt buộc, theo thứ tự:**

| #   | File                                                                         | Đọc phần nào                                                                                           |
| --- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | `AGENTS.md` (gốc repo)                                                       | **Toàn bộ.** Đây là bản hướng dẫn dành cho agent không phải Claude Code. Nó là luật, không phải gợi ý. |
| 2   | `docs/superpowers/specs/2026-08-09-landing-header-pricing-theme-design.md`   | **§6 (Phần D)** = phạm vi pha này. **§13.1** = bảng màu trích sẵn. **§12** = rủi ro.                   |
| 3   | `docs/superpowers/specs/2026-08-09-landing-header-pricing-theme-mockup.html` | Nguồn sự thật về **HÌNH**. Nhấp đúp là mở, không cần mạng. Owner ra lệnh **bám sát mockup**.           |
| 4   | `docs/changelogs.html`                                                       | **CHỈ** `grep` `D-354` (chốt thiết kế) và `D-355` (pha 1 đã xong). **ĐỪNG đọc cả file** — ~100k token. |
| 5   | `.claude/skills/entitlements/SKILL.md`                                       | **BẮT BUỘC** trước khi đụng bất cứ thứ gì liên quan feature/plan/gate.                                 |

**Trạng thái epic:** D-354 chia 6 pha. **Pha 1 (Header) đã xong và đã merge vào `master`** (D-355).
Pha 3 là pha bạn làm. Pha 2/4/5/6 **không** thuộc phạm vi của bạn.

---

## 2. ⛔ CÂU HỎI CHẶN — phải được owner trả lời TRƯỚC khi code

Tôi phát hiện **spec mâu thuẫn với code thật**. Đây là mâu thuẫn thật, không phải hiểu nhầm:

**Lý do thương mại của D-354 là:** _"khoá cái đầu thì **học sinh** tiểu học buộc phải nhìn giao
diện người lớn"_ — tức mục tiêu là để **HỌC SINH** đổi được skin.

**Nhưng cơ chế spec mô tả chỉ gỡ gate theo TIER**, trong khi code có **HAI** cổng chồng nhau:

```ts
// src/themes/server.ts:22-24
const isStaff = user.role === "teacher" || user.role === "admin";
const canSelect = isStaff && (await hasFeatureForTier(tier, FEATURES.CUSTOMIZE_APPEARANCE));
//                ^^^^^^^^ cổng VAI TRÒ, spec KHÔNG nhắc tới
```

```ts
// src/components/Header/components/HeaderAuth.tsx:235-270
{isStaff && <Divider />}          // cả khối chọn giao diện bị ẩn với student
{isStaff && ( ... )}
{isStaff && THEME_IDS.map(...)}
```

Và comment ở `src/themes/server.ts` nói thẳng: _"Students never select a theme."_

⇒ **Nếu chỉ gỡ cổng tier, `canSelect` rút thành `isStaff` và HỌC SINH VẪN KHÔNG ĐỔI ĐƯỢC SKIN** —
tức pha 3 sẽ **không đạt được chính lý do nó tồn tại**.

**Bạn KHÔNG được tự chọn.** Có hai phương án loại trừ nhau:

- **(A) Mở cho mọi vai** — gỡ cả `isStaff`. Học sinh chọn được skin. Đúng lý do thương mại, nhưng
  là thay đổi hành vi rộng hơn spec viết, và phải trả lời tiếp: trong trang khoá học, skin của
  **chủ khoá học** vẫn đè lên skin của học sinh (hành vi D-181 hiện tại) — giữ hay đổi?
- **(B) Chỉ gỡ cổng tier** — đúng nguyên văn spec §6.1, giáo viên mọi gói chọn được, học sinh thì
  không. Lý do "học sinh tiểu học" **không được giải quyết** ở pha này.

**Hành động của bạn:** hỏi owner, ghi câu trả lời vào Decision Log, rồi mới code. Nếu owner chọn
(A), toàn bộ §4 Task 3 phải mở rộng và **phải có test cho vai `student`**.

---

## 3. Phạm vi

### 3.1 Trong phạm vi

1. **Tách `customize_appearance` làm hai** (spec §6.1):

   | Cờ                                      | Khoá cái gì                                         | Gói              |
   | --------------------------------------- | --------------------------------------------------- | ---------------- |
   | _(bỏ gate)_                             | `User.themePreset` — skin toàn app                  | **Mọi gói**      |
   | `customize_appearance` (giữ nguyên key) | `Course.accentKey`, `Course.bgType/bgColor/bgImage` | Nâng Cao trở lên |
   | `subject_icon_pack` (**key MỚI**)       | bộ icon theo môn cho khoá học                       | Nâng Cao trở lên |

2. **Ba skin mới, miễn phí** (spec §6.2 + §13.1): `hop-mau` (Hộp Màu) · `muc-tim` (Mực Tím) ·
   `bang-xanh` (Bảng Xanh).

### 3.2 NGOÀI phạm vi — kéo vào là bị trả lại

- **Hoa văn nền** (pha 4) — kể cả khi bạn thấy nó "đi cùng skin". KHÔNG.
- **Bộ icon theo môn thật** (pha 6). Pha này **chỉ tạo cái cờ `subject_icon_pack`**, chưa có UI
  nào tiêu thụ nó, chưa đụng `Category.icon`.
- Bảng giá dính (pha 2) · Landing (pha 5).
- **Đừng** đổi giá, đừng đụng `Plan.price`, đừng bật giá QUÝ/NĂM (đang `isActive=false` có chủ ý).

---

## 4. Bản đồ code — đã xác minh tận mắt 2026-08-09

> Số dòng đúng tại thời điểm giao. **Vẫn phải `grep` xác nhận trước khi sửa** — đừng sửa mù theo số dòng.

### Nơi `customize_appearance` đang được dùng (11 chỗ, đã liệt kê đủ)

| File:dòng                                                        | Khoá cái gì                         | Sau pha 3                                                                                        |
| ---------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/configs/features.ts:137`                                    | định nghĩa registry                 | **Sửa comment** cho hết nói "umbrella"; thêm key mới `subject_icon_pack`                         |
| `src/app/api/account/theme/route.ts:23`                          | **skin toàn app**                   | ⚠️ **GỠ GATE**                                                                                   |
| `src/themes/server.ts:24`                                        | `canSelect` cho skin                | ⚠️ **GỠ GATE tier** (và `isStaff` nếu owner chọn (A))                                            |
| `src/themes/registry.ts:34` `resolveSkinId`                      | skin                                | ⚠️ `canUse` thành hằng `true` — **KHÔNG xoá tham số** (spec §6.1 nói rõ, chữ ký còn dùng ở test) |
| `src/app/courses/components/player-chrome.ts:67`                 | skin chủ khoá học trong player      | ⚠️ **GỠ GATE**                                                                                   |
| `src/app/courses/[slug]/page.tsx:94`                             | skin chủ khoá học ở trang tổng quan | ⚠️ **GỠ GATE**                                                                                   |
| `src/components/Header/components/HeaderAuth.tsx:96,250,259,274` | UI chọn skin                        | ⚠️ **GỠ gate `canSelect`** (xem §2 về `isStaff`)                                                 |
| `src/app/api/courses/[id]/route.ts:121`                          | `Course.accentKey`                  | ✅ **GIỮ NGUYÊN** — trang trí khoá học vẫn trả phí                                               |
| `src/app/api/courses/[id]/route.ts:130`                          | `Course.bgType/bgColor/bgImage`     | ✅ **GIỮ NGUYÊN**                                                                                |
| `src/app/teach/components/CourseAccentPicker.tsx:26,42`          | UI accent                           | ✅ **GIỮ NGUYÊN**                                                                                |
| `src/app/teach/components/CourseBackgroundPicker.tsx:55,66`      | UI nền khoá học                     | ✅ **GIỮ NGUYÊN**                                                                                |
| `src/lib/owner-transfer.ts:218`                                  | xem trước khi chuyển chủ            | ✅ **GIỮ NGUYÊN** — nó nói về trang trí khoá học, đúng nghĩa mới                                 |

**Bẫy số 1 — cũng là bẫy dễ mắc nhất:** cùng một cờ đang khoá **HAI** thứ khác hẳn nhau (skin
người dùng vs trang trí khoá học). Gỡ nhầm một dòng ở cột "GIỮ NGUYÊN" là **cho không tính năng trả
phí**. Gỡ thiếu một dòng ở cột "GỠ GATE" là **skin vẫn bị khoá** và pha này vô nghĩa. Đọc kỹ cột
"Khoá cái gì" cho **từng** dòng.

### Nơi thêm skin mới

| File                                                     | Việc                                                                                                                                                               |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/themes/types.ts:6`                                  | `ThemeId` là union ĐÓNG — thêm `"hop-mau" \| "muc-tim" \| "bang-xanh"`                                                                                             |
| `src/themes/registry.ts:17` `THEMES`                     | thêm 3 entry                                                                                                                                                       |
| `src/themes/registry.ts:22` `THEME_IDS`                  | thêm 3 id (thứ tự này là **thứ tự hiển thị** trong menu)                                                                                                           |
| `src/i18n/messages/vi.ts` + `en.ts`, khối `themes.names` | thêm 3 tên, **cả hai catalog**                                                                                                                                     |
| `src/app/layout.tsx`                                     | **KHÔNG cần đụng** — cả 3 skin dùng lại Baloo 2 / Be Vietnam Pro / Nunito đã khai sẵn trong hợp nhất font. Nếu bạn thấy cần thêm font ⇒ bạn làm sai, dừng lại hỏi. |

**Skin lấy dữ liệu từ đâu:** `ThemeSkin = Pick<BrandConfig, "ramps" | "semantic" | "shadowRgbLight" | "fonts">`
(`src/themes/types.ts:9`). Hai skin hiện có **mượn nguyên** `nhaNho`/`hocVui` qua `skinOf()`. Ba skin
mới **không có brand tương ứng** ⇒ bạn phải tự tác giả object `ThemeSkin`. Đặt ở đâu là quyết định
của bạn, nhưng **đừng nhét vào `src/brands/`** — chúng là skin, không phải brand (brand = identity:
tên/logo/billing/domain). Gợi ý: `src/themes/skins/<id>.ts`.

**Bẫy số 2 — ramp trong spec §13.1 CHƯA ĐỦ.** Mockup chỉ định nghĩa primary 50/100/400/600/700,
accent 300/600, premium 500. Nhưng `Ramp` (`src/brands/types.ts:18`) đòi **đủ 50→900**, và
`BrandRamps` (`types.ts:24`) đòi **7 ramp**: `primary`/`accent`/`premium`/`neutral`/`success`/
`error`/`info` — trong đó `neutral` là `NeutralRamp`, có thêm nấc `0` (trắng) và `950`. Bạn phải
**tự nội suy các nấc còn thiếu**, theo đúng kỷ luật đang có ở `src/brands/nha-nho.ts`. Đừng chép
đại ramp của Nhà Nhỏ rồi đổi mỗi primary — nhìn là biết.

---

## 5. Việc phải làm, theo thứ tự

> Mỗi task = một commit. **KHÔNG gộp.** Test viết TRƯỚC, phải thấy ĐỎ, rồi mới viết code
> (`superpowers:test-driven-development`). Không có test đỏ ⇒ chưa chứng minh được gì.

**Task 0.** Hỏi owner câu ở §2. Không có câu trả lời thì **không bắt đầu Task 3**.

**Task 1 — Ba skin mới, chưa nối vào registry.**
Tạo `src/themes/skins/*.ts` + test. Test phải chốt: đủ 7 ramp, đủ nấc 50→900 (`neutral` thêm 0 và
950), và **mọi cặp `main`/`contrastText` đạt AA ≥ 4.5:1**. Viết luôn hàm đo tương phản trong test —
đừng đo bằng mắt, đừng dán số bạn tra trên web. Ghi tỉ lệ đo được vào comment như `nha-nho.ts` làm.

**Task 2 — Nối vào registry.**
`ThemeId` + `THEMES` + `THEME_IDS` + i18n vi/en. Test: `isThemeId` nhận 5 id, từ chối rác;
`getThemeSkin` trả đúng skin; id lạ vẫn rơi về brand mặc định.

**Task 3 — Gỡ gate cho skin.** (phụ thuộc Task 0)
5 chỗ ở cột "GỠ GATE". `resolveSkinId` giữ tham số `canUse`. Test: người `free` chọn được skin và
skin đó **thật sự** được áp (đừng chỉ assert hàm trả về string — assert cái người dùng thấy).

**Task 4 — Cờ mới `subject_icon_pack`.**
Theo **D-200**, thêm một key `FEATURE_REGISTRY` cần **ba** thứ, thiếu một là hỏng:

1. `src/configs/features.ts` — entry mới, `type: "boolean"`, `default: false` (fail-closed),
   `category: FeatureCategory.Customize`.
2. `prisma/seed-content/plans.ts` — thêm vào `SEED_FEATURES` **và** bật trong `SEED_MATRIX` cho
   premium + ultra (xem `customize_appearance` ở dòng ~399 và ~440 làm mẫu).
3. `src/i18n/messages/vi.ts` **và** `en.ts`, khối `features.names` — nhãn **khác nhau** giữa hai
   ngôn ngữ (script kiểm tra sẽ báo lỗi nếu nhãn vi giống hệt en).

Chạy `npm run test:features` — nó bắt đúng loại lệch này và **không cần DB**.

**Task 5 — Sửa nhãn `customize_appearance` cho khớp nghĩa mới.**
Nhãn hiện tại nói "Tùy biến nền tảng (giao diện nền)" / "Appearance customization (content
background)" ở `vi.ts:3308` / `en.ts:3302`, và "Tùy biến giao diện (màu nền nội dung)" trong seed
(`plans.ts:139`). Sau khi tách, cờ này **chỉ còn** trang trí khoá học — nhãn phải nói đúng thế, nếu
không người mua đọc bảng giá sẽ tưởng mình đang mua skin (đã miễn phí). Sửa cả `features.ts:135-136`
comment ("General customize umbrella" đã sai).

**Task 6 — Kiểm chứng & đóng phiên.** Xem §8 và §9.

---

## 6. Luật coding — repo này thi hành nghiêm

Trích + cụ thể hoá từ `AGENTS.md`. **Đọc `AGENTS.md` vẫn là bắt buộc**, đây chỉ là phần bạn chắc
chắn chạm tới.

1. **Không hardcode màu/kích thước** trong component. Lấy qua `theme.palette.*` /
   `theme.typography.*` / `var(--lh-*)` / `radius` từ `src/styles/brand.config.ts`. **Ngoại lệ duy
   nhất của pha này:** file định nghĩa ramp/semantic của skin mới — đó _là_ nơi hex được phép sống.
2. **KHÔNG thêm dark mode** (D-157). Không `theme.applyStyles("dark", …)`, không
   `[data-color-scheme]`. App là light-only.
3. **i18n đủ vi + en** cho mọi chữ người dùng thấy. `en.ts` phải khớp shape của `vi.ts`
   (compile-time) ⇒ thêm key ở `vi.ts` mà quên `en.ts` là **đỏ lúc build**.
4. **Tái dùng component chung, không fork.** Cần sửa một component dùng chung ⇒ **hỏi owner trước**.
5. **Prettier CHỈ trên file bạn vừa sửa**: `npx prettier --write <file…>`.
   **TUYỆT ĐỐI KHÔNG `npm run format`** — nó format cả repo, ~873 file đổi vì CRLF và chôn mất diff
   thật. Đây là lỗi tôi sẽ bắt ngay khi nhìn `git diff --stat`.
6. **Commit dưới tên `lcdkhoa <lcdkhoa@hotmail.com>`, KHÔNG thêm trailer `Co-Authored-By:`.**
   Không có dòng đồng tác giả của bất kỳ agent nào.
7. Commit message nhiều dòng: dùng `git commit -F <file>`, đừng dùng here-string.
8. **`npm run lint` và `npm run build` phải xanh** trước khi bạn tuyên bố xong.

---

## 7. Test — ngưỡng và phạm vi

- **File mới** trong `src/lib/`, `src/utils/`, `src/app/api/**`, `scripts/` ⇒ **phải** có `.test.ts`
  cùng thư mục. Component mới **có logic** ⇒ `.test.tsx`. (`src/themes/` đã có tiền lệ:
  `registry.test.ts`, `server.test.ts`, `skin-css-vars.test.ts`.)
- **Ngưỡng: ~70% coverage trên code mới** là đủ để merge (D-234).
- **TUYỆT ĐỐI KHÔNG hạ `coverage-baseline.json` hay floor trong `vitest.config.ts`** để làm xanh.
  Đây là lỗi loại "gian lận", không phải lỗi kỹ thuật.
- **Test theo HÀNH VI, đủ mọi VAI (D-213).** Đơn vị nào rẽ theo vai thì phải phủ **từng** nhánh:
  `khách chưa đăng nhập` · `student` · `teacher (owner)` · **`co-teacher` ACCEPTED** · `admin`.
  Assert **cái người dùng thấy / payload trả ra**, **KHÔNG** assert lời gọi mock.
- Pha này còn phải phủ trục **tier**: `free` · `premium` · `ultra`. Cụ thể, hai ma trận bắt buộc:

  |                                       | free    | premium | ultra   |
  | ------------------------------------- | ------- | ------- | ------- |
  | chọn skin toàn app                    | ✅ được | ✅ được | ✅ được |
  | đặt `Course.accentKey` / nền khoá học | ❌ 403  | ✅ được | ✅ được |
  | `subject_icon_pack`                   | ❌      | ✅      | ✅      |

  Test "free đặt được accent" mà xanh ⇒ bạn đã gỡ nhầm gate. Đó là test tôi sẽ tự viết nếu bạn không viết.

- **Owner-tier vs actor-tier (D-219):** gate mà server giải trên tier của **CHỦ khoá học** thì
  client phải dùng `useOwnerFeature`/`useOwnerLimit` từ `OwnerEntitlementContext`, **không** phải
  `useFeature` của actor. Sai chỗ này thì **co-teacher** thấy ổ khoá sai. Pha này đụng đúng vùng đó.

**Gotcha đã biết, đừng khám phá lại:** `QuizEditor.test.tsx` / `CourseEditor.test.tsx` có test
save-flow **flaky sẵn** trên master; `npm run format:check` báo ~873 file do CRLF; `npm run lint`
còn **đúng 9 lỗi** ở `src/components/icons/*.js` — **nợ có sẵn trên master, KHÔNG phải của bạn,
đừng "sửa cho xanh"**.

---

## 8. Môi trường — những thứ đã tốn thời gian của phiên trước

| Triệu chứng                                                               | Sự thật                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run test:run`                                                        | **KHÔNG TỒN TẠI.** Script thật là **`npm test`** (= `vitest run`), chạy ~5 phút. Gõ `npm run` để xem danh sách thật.                                                                                                           |
| `npm run build` đỏ ở `.next/dev/types/validator.ts`, lỗi cú pháp vô nghĩa | Artefact dev cũ. **`rm -rf .next` rồi build lại.** Không phải lỗi code của bạn.                                                                                                                                                |
| `npm run build` đổi `next-env.d.ts`                                       | Nó lật đường dẫn types dev↔prod. **Revert, đừng commit** — sẽ lật lại ngay khi ai đó chạy `npm run dev`.                                                                                                                       |
| Coverage đọc không nổi                                                    | Reporter `text` cắt cụt tên file thành `index.tsx` trùng lặp. Dùng `--coverage.reporter=json-summary` rồi đọc `coverage/coverage-summary.json`.                                                                                |
| Script `tsx` cần DB                                                       | Phải đặt **trong repo** mới resolve được `@prisma/client`; ở thư mục tạm là `MODULE_NOT_FOUND`. Chạy `npx tsx --env-file=.env.local ./probe.ts` rồi **xoá ngay** (đừng tạo trong `scripts/` — file mới ở đó bắt buộc có test). |
| `prisma migrate dev`                                                      | **Luôn hỏng** ở shadow DB trên máy này. Pha này **không cần migration** — `subject_icon_pack` là hàng `Feature` do seed tạo, không phải cột. Nếu bạn thấy mình cần migration ⇒ dừng, hỏi.                                      |
| `master` vs `origin/master`                                               | `master` đang **ahead** và **chưa push** có chủ ý. **ĐỪNG tự `git push`** — push `master` là **deploy Vercel thật**.                                                                                                           |

---

## 9. Ghi chép cuối phiên — BẮT BUỘC, cả hai nơi

Repo này có nhiều agent cùng làm. Bỏ mục này là nguyên nhân số một gây lệch ngữ cảnh giữa các phiên.
**Đây là luật của repo, không phải gợi ý.**

### 9.1 Decision Log — `docs/changelogs.html` (trong repo)

Thêm object `D-356` vào **cuối** mảng `DECISIONS[]` bằng cách `Edit` phần đuôi `];`.
**KHÔNG đọc cả file** (~100k token) — chỉ `Read` ~20 dòng cuối để xem định dạng, rồi `Edit` đuôi.

Hình dạng (khớp các entry đang có):

```js
    {
      id: "D-356",
      date: "2026-08-__",
      decision:
        '**Tóm tắt in đậm.** Chi tiết… (Markdown inline: **bold**, `code`, $LaTeX$)',
      notes:
        'Bằng chứng, số đo, thứ CỐ Ý không làm, bẫy cho phiên sau…',
      tags: ["Entitlements", "Design", "Testing"],
    },
  ];
```

**Bắt buộc có trong `notes`:** câu trả lời của owner cho §2 và lý do · tỉ lệ tương phản **đo được**
của từng cặp màu · con số test/coverage thật · những gì bạn **cố ý không làm**.
Đảo một quyết định cũ thì thêm entry mới có `"reverses": true` — **không sửa lịch sử**.

### 9.2 Memory — thư mục **NGOÀI** repo

```
C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\
```

Quy tắc suy đường dẫn nếu khác máy: `<HOME>/.claude/projects/<đường-dẫn-repo-thay-mọi-ký-tự-không-
phải-chữ-số-bằng-gạch-ngang>/memory/` — ở đây `D:\personal_repo\littlehouse-project` →
`D--personal-repo-littlehouse-project`.

**Việc cụ thể của bạn:**

1. **Cập nhật file có sẵn** `landing-header-pricing-theme-epic.md` (đừng tạo file trùng): đổi
   trạng thái pha 3, ghi câu trả lời của owner cho §2.
2. Nếu có gotcha mới đáng một file riêng, tạo file `.md` mới **kèm frontmatter**:

```markdown
---
name: <slug-kebab-case-trùng-tên-file-không-đuôi>
description: <một dòng — dùng để quyết định có nạp lại ở phiên sau hay không>
metadata:
  type: user | feedback | project | reference
---

<nội dung; liên kết file khác bằng [[ten-file-khac]]>
```

3. **Mỗi file mới phải có một dòng chỉ mục** trong `MEMORY.md` cùng thư mục:
   `- [Tiêu đề](ten-file.md) — móc câu ngắn`. `MEMORY.md` **chỉ là mục lục** — đừng nhét nội dung vào.

**Ghi cái KHÔNG suy ra được từ repo:** mốc tiến độ, quyết định của owner, hướng đi tiếp, gotcha mới,
"thứ đã thử và thất bại". **KHÔNG** ghi lại thứ code / git / Decision Log đã nói.

> **Nếu agent của bạn không ghi được file ngoài repo:** đừng im lặng bỏ qua. **Nói thẳng trong tin
> nhắn cuối phiên** rằng bạn không ghi được memory, **kèm nguyên văn nội dung lẽ ra phải ghi**, để
> owner tự dán vào. Im lặng bỏ qua = phiên sau mất ngữ cảnh mà không ai biết.

### 9.3 `AGENTS.md` ↔ `CLAUDE.md`

Repo giữ **hai file hướng dẫn song song, bắt buộc giống hệt nhau về nội dung** ở thư mục gốc.
**Nếu bạn sửa một file, phải sửa file kia trong cùng thay đổi.** Đã từng trôi 5 ngày và ra lệnh sai
cho agent khác.

---

## 10. Tiêu chí nghiệm thu — tôi sẽ soi đúng những mục này

Tôi chạy lại tất cả. Không đạt ⇒ trả lại.

**Đúng/sai (không đạt là trả lại ngay):**

- [ ] `npm test` — **0 đỏ**. Mốc trước pha này: **654 file / 7349 test xanh**. Số của bạn phải ≥ mốc đó.
- [ ] `npm run build` xanh (sau `rm -rf .next` nếu cần).
- [ ] `npm run lint` — **đúng 9 lỗi cũ** ở `src/components/icons/*.js`, không hơn.
- [ ] `npm run test:features` xanh.
- [ ] `git diff --stat` **không** có ~873 file (dấu hiệu đã lỡ chạy `npm run format`).
- [ ] Không có commit nào mang trailer `Co-Authored-By:`.
- [ ] `next-env.d.ts` **không** nằm trong diff.
- [ ] `coverage-baseline.json` và floor trong `vitest.config.ts` **không đổi**.

**Ma trận gate — tôi tự viết test nếu bạn không viết:**

- [ ] Người `free` **chọn được** skin toàn app, và skin đó **thật sự áp** lên giao diện.
- [ ] Người `free` **VẪN BỊ 403** khi đặt `Course.accentKey` (`api/courses/[id]/route.ts:121`).
- [ ] Người `free` **VẪN BỊ 403** khi bật nền khoá học (`route.ts:130`).
- [ ] `subject_icon_pack` fail-closed: `free` = `false`, premium/ultra = `true`.
- [ ] Đường **xoá/tắt** không bao giờ bị gate (chủ khoá học hết hạn gói vẫn tắt được trang trí).
- [ ] `admin` bỏ qua mọi kiểm tra tier.
- [ ] **co-teacher ACCEPTED** thấy ổ khoá theo tier của **CHỦ** khoá học, không phải của chính mình.

**Chất lượng skin:**

- [ ] Đủ **7 ramp**, mỗi ramp đủ **50→900** (`neutral` thêm `0` và `950`).
- [ ] **Mọi** cặp `main`/`contrastText` đạt **AA ≥ 4.5:1**, có **test đo bằng code** và tỉ lệ ghi
      trong comment. Tôi sẽ tự đo lại — số phải khớp.
- [ ] **KHÔNG** thêm font nào vào `src/app/layout.tsx`.
- [ ] Chọn từng skin trong menu avatar, chụp màn hình: header, `/courses`, `/teach`, trang khoá học.
- [ ] **Trả lời rủi ro trùng hue:** Bảng Xanh `#1B4D5C` gần Nhà Nhỏ `#1F5C43`. Dựng lên rồi **nhìn**
      và nói thẳng có trùng không. Nếu trùng, đổi primary sang xám phiến `#2F4858` (owner để ngỏ).
      **Đừng im lặng cho qua** — tôi sẽ hỏi.

**Ghi chép:**

- [ ] `D-356` đã vào `docs/changelogs.html`, có đủ 4 thứ bắt buộc ở §9.1.
- [ ] Memory đã cập nhật (hoặc đã báo cáo nguyên văn vì không ghi được).
- [ ] Nếu có sửa `CLAUDE.md`/`AGENTS.md` thì **cả hai** cùng đổi.

**Báo cáo cuối:** nêu **rủi ro bạn nhìn thấy kể cả khi không sửa**. Repo này coi việc im lặng cho
qua một rủi ro đã thấy là vi phạm quy ước, không phải là gọn gàng.
