# HANDOFF — Pha 2 của D-354: bảng giá cột dính + lọc so sánh

> **Người nhận:** agent ngoài (senior dev).
> **Người giao & nghiệm thu:** Claude Code, đóng vai **QA/PM khó tính**.
> **Ngày giao:** 2026-08-09. **Decision Log dự kiến:** `D-358`.
> **Nhánh bắt buộc:** `feat/pricing-sticky-table` (cắt từ `master`).

---

## 0. Luật chơi giữa hai bên

1. Bạn viết code. Tôi **không** tin lời khai — tôi đọc diff, chạy lại test, và soi đúng §9.
2. **KHÔNG BỊA CODE, KHÔNG BỊA SỐ.** Mọi khẳng định phải dựa trên thứ bạn **vừa đọc tận mắt**
   trong repo hoặc `node_modules`. Chưa chắc ⇒ `grep`/đọc file trước, hoặc **dừng lại hỏi**.
3. **Số liệu bạn báo cáo phải kèm lệnh đã chạy và output thật.** Ở pha 3 (D-356) agent trước ghi
   "đo bằng code" cho 18 tỉ lệ tương phản mà **không đo cái nào** — sai tới 2.7 điểm, và test chỉ
   assert ngưỡng nên không bao giờ đỏ (D-357 phải sửa lại toàn bộ). **Đừng lặp lại.** Nếu bạn viết
   một con số vào comment hoặc Decision Log, phải có test hoặc output lệnh chứng minh nó.
4. **Gặp mâu thuẫn giữa spec và code thật ⇒ DỪNG, báo cáo, KHÔNG tự quyết.** §2 đã có sẵn hai câu
   hỏi chặn mà **bạn không được tự trả lời**.

---

## 1. Bối cảnh — đọc trước khi gõ dòng nào

| #   | File                                                                         | Đọc phần nào                                                                           |
| --- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | `AGENTS.md` (gốc repo)                                                       | **Toàn bộ.** Đây là luật, không phải gợi ý.                                            |
| 2   | `docs/superpowers/specs/2026-08-09-landing-header-pricing-theme-design.md`   | **§5 (Phần C)** = phạm vi pha này. **§10** = kỷ luật QA. **§12** = rủi ro còn mở.      |
| 3   | `docs/superpowers/specs/2026-08-09-landing-header-pricing-theme-mockup.html` | Nguồn sự thật về **HÌNH**. Nhấp đúp là mở. Owner ra lệnh **bám sát mockup**.           |
| 4   | `docs/changelogs.html`                                                       | **CHỈ** `grep` `D-354`, `D-355`, `D-356`, `D-357`. **ĐỪNG đọc cả file** (~100k token). |

**Trạng thái epic D-354 (6 pha):** pha 1 (Header, D-355) **đã merge và đã lên production**. Pha 3
(tách gate theme + 3 skin, D-356 + nghiệm thu D-357) **xong, đang ở nhánh `feat/theme-gate-split`,
CHƯA merge**. Pha bạn làm là **pha 2**. Pha 4/5/6 ngoài phạm vi.

---

## 2. ⛔ HAI CÂU HỎI CHẶN — owner phải trả lời TRƯỚC khi code

### 2.1 Spec đòi ẩn "tiêu đề nhóm" — nhưng bảng hiện KHÔNG CÓ nhóm nào

Spec §5.2 viết: _"**Tiêu đề nhóm phải tự ẩn** khi bộ lọc làm rỗng nhóm đó, nếu không còn lại tiêu
đề mồ côi."_ Tôi đã kiểm: **bảng đang render PHẲNG**, không hề có tiêu đề nhóm.

- `src/app/pricing/PricingTable.tsx:451` — `{features.map((f, fIdx) => (` đổ thẳng ra `<TableRow>`,
  không gom nhóm, không có hàng tiêu đề.
- `FeatureRow.category` **có tồn tại** trong interface (`PricingTable.tsx:49`) và **được truyền
  xuống** từ `page.tsx:135` — nhưng `grep "category"` trong `PricingTable.tsx` chỉ ra **đúng một
  dòng**: chỗ khai báo kiểu. Nó **chưa bao giờ được render**.

⇒ Ràng buộc "ẩn tiêu đề nhóm rỗng" đang nói về một tính năng **chưa được xây**. Hai phương án loại
trừ nhau, **bạn không được tự chọn**:

- **(A)** Pha 2 gom nhóm theo `category` **rồi** mới làm lọc — phạm vi lớn hơn spec §5.1 viết
  (§5.1 chỉ liệt kê 3 việc, không có gom nhóm), nhưng khớp mockup và làm ràng buộc §5.2 có nghĩa.
- **(B)** Pha 2 **giữ bảng phẳng**, bỏ hẳn ràng buộc tiêu đề nhóm khỏi phạm vi. Đúng nguyên văn
  §5.1, nhưng bảng vẫn dài và phẳng, tức mục tiêu "so sánh được" chỉ giải quyết một nửa.

### 2.2 `< 720px` chuyển sang "chọn 2 gói để so" là một CHẾ ĐỘ RIÊNG

Spec §5.2 dòng cuối đòi: _"`< 720px`: đổi sang chế độ **chọn 2 gói để so**, không bắt cuộn ngang 3
cột."_ Đây không phải một câu CSS — nó là **một giao diện thứ hai** (bộ chọn 2 gói + bảng 2 cột +
state). Hiện tại mobile đang cuộn ngang (`Box` có `minWidth: 640`, `PricingTable.tsx:404`).

**Hỏi owner:** pha 2 làm luôn chế độ này, hay tách thành pha riêng? Nếu làm luôn thì test phải phủ
cả hai chế độ và **`resize_window` của công cụ Chrome KHÔNG đổi được viewport** (đã thử ở pha 1,
báo thành công nhưng ảnh chụp vẫn desktop) ⇒ owner phải tự kiểm tay bản mobile.

**Hành động:** hỏi owner cả hai câu, ghi câu trả lời vào Decision Log, rồi mới code.

---

## 3. Phạm vi

### 3.1 Trong phạm vi (spec §5.1)

Sửa **tại chỗ** trong `src/app/pricing/PricingTable.tsx` — **không dựng bảng thứ hai**.

1. **Hàng gói dính trên** — `position: sticky; top: 0` trên `<th>` của `<thead>`.
2. **Cột tên tính năng dính trái** — `position: sticky; left: 0`.
3. **Ô tìm tính năng** + **nút "Chỉ hiện điểm khác biệt"** (ẩn dòng mà cả 3 ô giá trị bằng nhau).

### 3.2 NGOÀI phạm vi — kéo vào là bị trả lại

- **Đổi giá, đụng `Plan.price`, bật giá QUÝ/NĂM.** Xem §4 bẫy 3 — chuyện này **đã xong sẵn**, đừng
  đụng vào.
- Hoa văn nền (pha 4) · Landing (pha 5) · icon theo môn (pha 6) · theme skin (pha 3, nhánh khác).
- **Đừng đụng `src/lib/entitlements.ts`** hay registry cờ. Bảng giá chỉ _đọc_.

---

## 4. Bản đồ code — đã xác minh tận mắt 2026-08-09

> Số dòng đúng tại thời điểm giao. **Vẫn phải `grep` xác nhận trước khi sửa.**

| File                                    | Sự thật đã kiểm                                                                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/pricing/PricingTable.tsx`      | 534 dòng, client component, **là nơi duy nhất phải sửa**                                                                           |
| `PricingTable.tsx:405`                  | `<Table sx={{ borderCollapse: "separate", borderSpacing: 0 }}>` — **điều kiện tiên quyết của spec §5.2 ĐÃ CÓ SẴN**, đừng "sửa" lại |
| `PricingTable.tsx:401`                  | `Paper` bọc ngoài có `overflowX: "auto"` — xem **bẫy 1**, đây là chỗ dễ vỡ nhất của pha này                                        |
| `PricingTable.tsx:404`                  | `<Box sx={{ minWidth: 640 }}>` — cơ chế cuộn ngang hiện tại                                                                        |
| `PricingTable.tsx:451`                  | `features.map(...)` — vòng lặp bạn sẽ lọc                                                                                          |
| `PricingTable.tsx:49`                   | `category: string \| null` — khai báo nhưng **chưa render** (xem §2.1)                                                             |
| `PricingTable.tsx:77-145`               | `ToggleButtonGroup` chọn kỳ hạn — **đã có sẵn và đã tự ẩn đúng**, xem bẫy 3                                                        |
| `src/app/pricing/page.tsx:43`           | `if (!(await getRequestBrand()).flags.billing) redirect("/courses")` — brand tắt billing không vào được                            |
| `src/app/pricing/page.tsx:57`           | `prisma.feature.findMany({ where: { enabled: true }, orderBy: { order: "asc" } })` — nguồn hàng tính năng                          |
| `src/app/pricing/PricingTable.test.tsx` | 323 dòng, đã có sẵn — **mở rộng, đừng viết file test thứ hai**                                                                     |

### Ba cái bẫy — đừng phát hiện lại

**Bẫy 1 — `overflowX: "auto"` ở `Paper` có thể GIẾT sticky dọc.** Theo CSS, khi một trục
`overflow` là `auto`/`hidden` còn trục kia là `visible`, trục `visible` **bị tính lại thành
`auto`** — tức `Paper` (`PricingTable.tsx:401`) nhiều khả năng đang là scroll container **cả hai
chiều**. `position: sticky; top: 0` bám vào scroll container gần nhất, mà `Paper` **không bị giới
hạn chiều cao** nên không bao giờ cuộn dọc ⇒ **header dính sẽ không dính khi cuộn trang**.
**Tôi CHƯA dựng lên đo — bạn phải kiểm trong trình duyệt thật trước khi chọn cách sửa**, đừng tin
jsdom (jsdom không tính layout, test sẽ xanh trong khi mắt thấy hỏng).

**Bẫy 2 — khung cuộn của app KHÔNG phải `window`/`body`.** Là `ClientWrapper`
(`src/components/ClientWrapper/index.tsx:41`, `overflow: "auto"`), và header app cao **64px**
dính sẵn ở trên. `top: 0` thuần sẽ nhét hàng gói **xuống dưới** header. Lấy offset từ hằng số
header đang có, **đừng hardcode `64`**.

**Bẫy 3 — kỳ hạn QUÝ/NĂM ĐÃ được xử lý đúng, đừng "sửa" nữa.** Spec §5.3 cảnh báo giá QUÝ/NĂM có
bản ghi nhưng `isActive = false`. Tôi đã kiểm: `page.tsx:54` lọc `prices: { where: { isActive: true } }`,
và `PricingTable.tsx:84` chỉ giữ interval nào **có ít nhất một gói `amount > 0`**. ⇒ nút QUÝ/NĂM
**đã tự ẩn**. Đụng vào là tạo bug mới cho một vấn đề không tồn tại.

**Bẫy 4 — thứ tự z-index đã có sẵn lời giải trong spec §5.2, dùng đúng nó:**
`thead th` = 12 · `td.rowhead` = 11 · `thead th.rowhead` (ô góc) = **14** · tiêu đề nhóm = 10.
Ô góc phải cao hơn **cả hai**, nếu không chữ ô khác chui qua.

---

## 5. Việc phải làm, theo thứ tự

> Mỗi task = một commit. **KHÔNG gộp.** Test viết TRƯỚC, phải thấy **ĐỎ**, rồi mới viết code
> (`superpowers:test-driven-development`). Không có test đỏ ⇒ chưa chứng minh được gì.

**Task 0.** Hỏi owner hai câu ở §2. Không có câu trả lời thì không bắt đầu Task 3.

**Task 1 — Ô tìm tính năng.** Lọc theo tên tính năng đã dịch (thứ người dùng **nhìn thấy**, không
phải `key`). Test: gõ chuỗi khớp 1 dòng ⇒ chỉ dòng đó còn; gõ chuỗi không khớp ⇒ có **trạng thái
rỗng có chữ**, không phải bảng trắng; xoá ô ⇒ về đủ dòng. Nhớ dấu tiếng Việt (tìm "bieu tuong" có
cần khớp "biểu tượng" không — **hỏi owner**, đừng tự quyết).

**Task 2 — Nút "Chỉ hiện điểm khác biệt".** Ẩn dòng mà **cả 3 gói cho cùng một giá trị**. Cẩn thận:
so sánh phải trên **giá trị đã resolve** (`enabledCells` + `cellValues`), không phải chuỗi hiển thị.
Test bắt buộc: một dòng boolean cả 3 gói cùng `false` ⇒ ẩn; một dòng number khác value ⇒ hiện;
**bật cả hai bộ lọc cùng lúc** ⇒ giao của hai điều kiện.

**Task 3 — Dính hàng + dính cột + ô góc.** (phụ thuộc Task 0)
Sửa CSS tại chỗ. **Phải mở trình duyệt thật và cuộn** — cả dọc lẫn ngang — rồi chụp màn hình.
jsdom **không** chứng minh được sticky.

**Task 4 — Kiểm chứng & đóng phiên.** Xem §7 và §8.

---

## 6. Luật coding — repo này thi hành nghiêm

1. **Không hardcode màu/kích thước.** Lấy qua `theme.palette.*` / `theme.typography.*` /
   `var(--lh-*)` / `tokens.radius` (file này đã dùng `tokens.radius.md`).
2. **KHÔNG thêm dark mode** (D-157). Không `theme.applyStyles("dark", …)`.
3. **i18n đủ vi + en** cho mọi chữ mới (ô tìm kiếm, nút lọc, trạng thái rỗng). `en.ts` phải khớp
   shape `vi.ts` ⇒ thêm ở `vi.ts` mà quên `en.ts` là **đỏ lúc build**. Khối có sẵn: `pricing.*`
   (`vi.ts:3253`).
4. **Tái dùng component chung, không fork.** Cần ô nhập ⇒ tìm trong `src/components/` trước; cần
   công tắc ⇒ **`ModernToggle`** (D-285), **không** import `Switch` của MUI. Cần sửa một component
   dùng chung ⇒ **hỏi owner trước**.
5. **Báo lỗi form 3 tầng** nếu có input: field → banner → toast. Mọi input nhận `error` +
   `helperText` + **`id`** (thiếu `id`, MUI không nối `aria-describedby`).
6. **Prettier CHỈ trên file bạn vừa sửa**: `npx prettier --write <file…>`.
   **TUYỆT ĐỐI KHÔNG `npm run format`** — nó đổi ~873 file vì CRLF và chôn mất diff thật.
7. **Commit dưới tên `lcdkhoa <lcdkhoa@hotmail.com>`, KHÔNG có trailer `Co-Authored-By:`.**
   Commit nhiều dòng: `git commit -F <file>`, đừng dùng here-string.
8. **`npm run lint` và `npm run build` phải xanh** trước khi tuyên bố xong.

---

## 7. Test — ngưỡng và phạm vi

- Mở rộng **`PricingTable.test.tsx`** đang có, đừng tạo file thứ hai.
- **Ngưỡng: ~70% coverage trên code mới** là đủ để merge (D-234).
- **TUYỆT ĐỐI KHÔNG hạ `coverage-baseline.json` hay floor trong `vitest.config.ts`.** Đây là lỗi
  loại "gian lận", không phải lỗi kỹ thuật.
- **Test theo HÀNH VI, đủ mọi VAI (D-213).** `/pricing` là bề mặt marketing nên vai đông nhất là
  **khách chưa đăng nhập**. Phủ: `khách` · `student` · `teacher free` · `teacher premium`
  (`currentPlanKey` khác nhau ⇒ nút CTA khác nhau) · `admin`.
- **Assert cái người dùng thấy**, không assert lời gọi mock hay chi tiết triển khai.
- **Đừng assert sticky bằng jsdom.** jsdom không tính layout: `toHaveStyle({position:"sticky"})`
  chỉ chứng minh bạn đã viết chuỗi CSS đó, không chứng minh nó dính. Test đơn vị lo **lọc**;
  **dính** thì kiểm bằng mắt trong trình duyệt thật + ảnh chụp.

**Gotcha đã biết, đừng khám phá lại:** `npm run test:run` **KHÔNG tồn tại** — script thật là
**`npm test`** (~6 phút). `npm run build` đỏ ở `.next/dev/types/validator.ts` là artefact dev cũ ⇒
`rm -rf .next` rồi build lại. `npm run build` sửa `next-env.d.ts` ⇒ **revert, đừng commit**.
`npm run lint` còn **đúng 9 lỗi** ở `src/components/icons/*.js` — **nợ có sẵn trên master, KHÔNG
phải của bạn, đừng "sửa cho xanh"**. `npm run format:check` báo ~873 file do CRLF.

---

## 8. Ghi chép cuối phiên — BẮT BUỘC, cả hai nơi

### 8.1 Decision Log — `docs/changelogs.html`

Thêm object `D-358` vào **cuối** mảng `DECISIONS[]` bằng cách `Edit` phần đuôi `];`. **KHÔNG đọc cả
file.** Bắt buộc có trong `notes`: câu trả lời của owner cho §2 · **con số test thật kèm lệnh đã
chạy** · những gì bạn **cố ý không làm** · rủi ro bạn thấy mà không sửa.

### 8.2 Memory — thư mục **NGOÀI** repo

```
C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\
```

Cập nhật **file có sẵn** `landing-header-pricing-theme-epic.md` (đổi trạng thái pha 2, ghi câu trả
lời của owner). Gotcha mới đáng một file riêng ⇒ file `.md` mới **kèm frontmatter**
(`name`/`description`/`metadata.type`) **cộng một dòng chỉ mục** trong `MEMORY.md`.

> **Nếu agent của bạn không ghi được file ngoài repo:** đừng im lặng bỏ qua. **Nói thẳng trong tin
> nhắn cuối phiên**, kèm **nguyên văn nội dung lẽ ra phải ghi**, để owner tự dán vào.

### 8.3 `AGENTS.md` ↔ `CLAUDE.md`

Hai file hướng dẫn song song ở gốc repo, **bắt buộc giống hệt nhau**. Sửa một mà quên file kia là lỗi.

---

## 9. Tiêu chí nghiệm thu — tôi sẽ soi đúng những mục này

**Đúng/sai (không đạt là trả lại ngay):**

- [ ] `npm test` — **0 đỏ**, số test **≥** mốc lúc bạn cắt nhánh (ghi lại mốc đó trước khi sửa gì).
- [ ] `npm run build` xanh (sau `rm -rf .next` nếu cần).
- [ ] `npm run lint` — **đúng 9 lỗi cũ** ở `src/components/icons/*.js`, không hơn.
- [ ] `git diff --stat` **không** có ~873 file (dấu hiệu đã lỡ chạy `npm run format`).
- [ ] Không commit nào mang trailer `Co-Authored-By:`. `next-env.d.ts` **không** trong diff.
- [ ] `coverage-baseline.json` và floor trong `vitest.config.ts` **không đổi**.

**Hành vi:**

- [ ] Ô tìm khớp theo **tên đã dịch**, không phải `key`; không khớp gì ⇒ **trạng thái rỗng có chữ**.
- [ ] "Chỉ hiện điểm khác biệt" so trên **giá trị đã resolve**, không phải chuỗi hiển thị.
- [ ] **Hai bộ lọc bật cùng lúc** cho đúng giao của hai điều kiện.
- [ ] Nút kỳ hạn QUÝ/NĂM **vẫn ẩn** (bạn không được vô tình bật nó lên).
- [ ] Brand `flags.billing:false` **vẫn** không vào được `/pricing`.
- [ ] Không hàng tính năng nào biến mất khi **không** bật bộ lọc nào (so số hàng trước/sau).

**Hình:**

- [ ] Ảnh chụp: cuộn dọc (hàng gói còn dính, **không bị header 64px che**), cuộn ngang (cột tên còn
      dính), và **ô góc** không bị chữ chui qua.
- [ ] Nếu owner chọn làm chế độ `<720px`: ảnh chụp bản hẹp, do **owner tự thu nhỏ cửa sổ**
      (`resize_window` của công cụ Chrome **không đổi được viewport** — đã thử ở pha 1).

**Ghi chép:**

- [ ] `D-358` đã vào `docs/changelogs.html`, có đủ 4 thứ bắt buộc ở §8.1.
- [ ] Memory đã cập nhật (hoặc đã báo cáo nguyên văn vì không ghi được).

**Báo cáo cuối:** nêu **rủi ro bạn nhìn thấy kể cả khi không sửa**. Repo này coi việc im lặng cho
qua một rủi ro đã thấy là vi phạm quy ước, không phải là gọn gàng.
