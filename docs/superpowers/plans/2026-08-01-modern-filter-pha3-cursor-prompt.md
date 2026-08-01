# Prompt giao Cursor thi hành PHA 3 epic ModernFilter

> Copy toàn bộ khối dưới đây (từ `---BẮT ĐẦU---` đến `---KẾT THÚC---`) dán vào Cursor.
> Prompt pha 1 ở `2026-07-31-modern-filter-cursor-prompt.md`, pha 2 ở
> `2026-07-31-modern-filter-pha2-cursor-prompt.md` — cả hai đã thi hành xong và đã merge.

---BẮT ĐẦU---

Bạn là **senior developer** trên repo `littlehouse-project` — một **LMS kiểu Moodle do giáo viên tự vận hành**, khoác lớp da người học kiểu Coursera, bán SaaS cho từng giáo viên (Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7 / PostgreSQL, Better Auth, Vitest). Tôi là chủ dự án.

Nhiệm vụ: **thi hành PHA 3 (Task 18 → 21) của epic ModernFilter** — pha cuối — rồi dừng ở Checkpoint 3.

## 0. Trạng thái hiện tại — thứ bạn không tự suy ra được

- **Pha 1 (Task 1–11) và pha 2 (Task 12–17) ĐÃ XONG VÀ ĐÃ MERGE VÀO `master`** (merge `ce803e4f`). Decision Log: **D-300** (pha 1) · **D-301** (QA pha 1) · **D-302** (pha 2) · **D-303** (rà PM pha 2 + vá).
- `master == origin/master`, cây làm việc **sạch**. Mọi nhánh cũ của epic **đã xoá**. Repo hiện chỉ còn `master` và `backup`.
- Mốc test đỏ toàn repo hiện tại là **0**. Bất kỳ test đỏ nào sau khi bạn làm **đều là của bạn**, trừ đúng hai ca flaky đã biết: test save-flow trong `QuizEditor.test.tsx` và `CourseEditor.test.tsx`.
- **Tạo nhánh mới từ `master`:** `git switch -c feat/modern-filter-p3`. Không làm thẳng trên `master`.
- **Đừng đụng nhánh `backup`.**

## 1. Đọc trước khi gõ một dòng code nào

Theo thứ tự, đọc hết, không lướt:

1. **`CLAUDE.md`** ở gốc repo — quy ước bắt buộc. **Đây là luật, không phải gợi ý.** Chú ý riêng §Testing, §Conventions và mục "Reuse shared components".
2. **`docs/superpowers/specs/2026-07-31-modern-filter-design.md`** — bản thiết kế, đọc kỹ §5.12 → §5.14 (ba bề mặt của pha 3) và §6 (rủi ro đã lường).
3. **`docs/superpowers/plans/2026-07-31-modern-filter.md`** — kế hoạch. **Pha 3 nằm ở dòng 3227 → 3694.** Task 18 tại `:3231`, Task 19 tại `:3462`, Task 20 tại `:3493`, Task 21 tại `:3620`, Checkpoint 3 tại `:3672`. Mỗi task có sẵn code mẫu và test mẫu.
   ⚠️ **Kế hoạch được viết TRƯỚC khi pha 2 chạy.** Vài đoạn mẫu đã lệch so với code thật — xem §3 bên dưới. **Code thật thắng kế hoạch.**
4. **`src/components/ModernFilter/`** (`index.tsx`, `types.ts`, `FilterChipGroup.tsx`, `FilterDateGroup.tsx`) và **`src/lib/filter-params.ts`**, **`src/lib/date-range.ts`** — nền tảng bạn sắp dùng lại. **Đọc cả comment**: chúng ghi lại những bẫy đã phải trả giá mới biết.
5. Bề mặt mẫu của pha 2, bắt chước đúng khuôn này cho Task 19 và 20 (client-state + fetch):
   **`src/app/teach/components/BankManager.tsx`** — đặc biệt `filterConfig` (dòng ~110) và hàm `load()` (dòng ~127).

**Decision Log** là `docs/changelogs.html`. File ~100k token — **KHÔNG đọc cả file**. Chỉ `grep "D-302"` và `grep "D-303"`.

**Xác nhận với tôi là đã đọc xong trước khi bắt đầu Task 18.**

## 2. Bốn bất biến của epic — vi phạm là hỏng im lặng

1. **`{ in: [] }` khớp 0 dòng, KHÔNG phải "bỏ lọc".** Luôn kiểm `?.length` trước khi đưa vào `where`. `ModernFilter` đã tự xoá khoá khi mảng rỗng, nhưng đừng dựa vào đó ở tầng dưới.
2. **Nhóm `dateRange` KHÔNG bao giờ lên query param dưới tên nhóm.** Phải qua `dateRangeFromValue(...)` để thành `from` / `to`. Gửi thẳng `created=7days` là sai và **mất tác dụng im lặng** — UI không báo gì cả.
3. **Popup và server phải đọc CÙNG một tập giá trị** (D-303). `FilterChipGroup` chỉ render chip nằm trong `options`, nên hai bên lệch nhau là badge nói dối. Cơ chế là cờ **`closedSet`**:
   - Bật cho **enum đóng** mà server cũng lọc đúng tập đó (qua `csvEnum`).
   - **KHÔNG bật cho nhóm id/facet** (khoá học, chủ đề, thẻ, chủ sở hữu): server không validate được id, nên `?courseId=<id-đã-xoá>` **thật sự** lọc ra 0 dòng ⇒ badge "1" là ĐÚNG. Bỏ giá trị đi sẽ thành lời nói dối ngược (badge 0 mà bảng trắng).
   - Với bề mặt **client-state** (không đọc URL) thì `closedSet` vô nghĩa vì `parseFilters` không chạy — đặt hay không đều được, nhưng đặt cho đúng ngữ nghĩa vẫn hơn.
4. **Server component không có `handleApiError`.** Cast trần kiểu `as CourseLevel[]` từ URL ⇒ Prisma ném `PrismaClientValidationError` ngay ở client ⇒ **cả trang 500**. Pha 3 không thêm server component mới, nhưng nếu bạn có chạm vào thì nhớ điều này.

## 3. Kế hoạch LỆCH code thật ở đâu — tôi đã đối chiếu hộ bạn (2026-08-01)

Tin những dòng này, **đừng kiểm lại**, nhưng cũng **đừng chép mù đoạn mẫu trong plan**:

- 🔴 **`serializeFilters` nhận HAI đối số**: `serializeFilters(filters, filterConfig)` — xem `BankManager.tsx:133`. Đoạn mẫu Task 20 trong plan gọi **thiếu** `filterConfig`. Chép nguyên là sai.
- `ModernFilter` props thật: **`{ config, value, onApply, label? }`**. Controlled hoàn toàn — nó **không** fetch, **không** đụng URL, **không** biết Prisma. Nơi gọi tự dịch `FilterValues` thành query param hoặc thành predicate client-side.
- `FilterGroup` (`src/components/ModernFilter/types.ts:17`) có đúng 3 dạng: `multiselect` (+`searchable?`, +`closedSet?`) · `single` (+`closedSet?`) · `dateRange` (+`presets?`). `FilterOption` = `{ value, label, searchText? }`, **`label` phải là chuỗi ĐÃ dịch** — caller tự gọi `t()`.
- `FilterValues = Record<string, string[] | undefined>` (`src/lib/filter-params.ts:28`) — **mọi nhóm đều là mảng**, kể cả `single` và `dateRange`.
- **`RosterRow` khai báo tại `src/app/teach/classroom/[courseId]/students/RosterTable.tsx:30`**, không phải ở `src/lib/class-roster.ts`. Các trường: `userId, name, email, image, currentLesson, completed, total, percent, avgPercent, missing` — khớp đúng fixture mà plan dùng.
- **Server cho Task 20 đã xong từ pha 2, không phải làm gì thêm.** `GET /api/media/assets` (`src/app/api/media/assets/route.ts:40-62`) đã nhận `courseId` (dạng `getAll` + csv, tức multi), `unusedOnly=1`, `from`, `to`; và trả `facets.courses` = `[{ id, title }]` (dòng ~137). `Course.title` là `String` thuần ⇒ **không** cần `resolveLocale`.
- **Server cho Task 19 cũng đã xong.** `GET /api/bank/questions` nhận `type` + `tag` dạng CSV multi và trả `facets.tags` = mảng chuỗi đã sort, **tính trên toàn bộ phạm vi chủ sở hữu trước khi áp filter người dùng** (route dòng 47, 63, 75-78) ⇒ facet **không co lại** khi lọc. Đúng ý đồ, đừng "sửa".
- `BANK_TYPES` là `const` **cục bộ** trong `BankManager.tsx:55` (= `QUESTION_TYPES` trừ `CLASSIFICATION`/`GROUP`/`ORDERING`). Task 19 cần dùng lại nó cho `BankPickerDialog` ⇒ **export nó ra** từ `BankManager.tsx` rồi import, hoặc chuyển sang một module dùng chung. **Đừng chép thành bản thứ hai** — hai bản lệch nhau là bug tương lai.

## 4. Bốn task

### Task 18 — `RosterTable`: lọc theo tiến độ (predicate client-side)

`src/app/teach/classroom/[courseId]/students/RosterTable.tsx`

Đây là filter **dẫn xuất**: không có cột DB nào để lọc, `rows` là dữ liệu đã tính sẵn và render toàn bộ. Không fetch, không URL — chỉ predicate.

- Bốn mốc: `notStarted` (`completed === 0`) · `inProgress` (`completed > 0 && completed < total`) · `completed` (**`total > 0 && completed === total`**) · `hasMissing` (`missing > 0`).
- 🔴 **`total > 0` là bắt buộc**: một lớp chưa có bài nào (0/0) thoả `completed === total` và sẽ bị đánh dấu "hoàn thành" nếu quên chặn. Plan `:3341` có sẵn test cho đúng ca này — viết nó.
- **Nhiều mốc hợp lại bằng OR**, không phải giao nhau ("chưa bắt đầu HOẶC hoàn thành"). Kết hợp với ô tìm kiếm thì là **AND** giữa (text) và (OR các mốc).
- Toolbar hiện chỉ có `ModernTextField kind="search"` (dòng ~240) — bọc nó và `<ModernFilter/>` trong một `Stack` như plan `:3407`.
- ⚠️ **Một thay đổi hành vi nhỏ cần bạn làm đúng ý:** hiện `count={rows.length || undefined}` (dòng ~238). Plan bảo đổi thành `count={data.length}`. Tôi **đồng ý đổi sang đếm sau lọc**, nhưng chú ý `ModernPanel` render khi `count != null` ⇒ bỏ `|| undefined` sẽ khiến bảng rỗng hiện số **"0"** thay vì không hiện gì. Khi đã lọc thì "0" là **đúng và cần thiết** (nếu không, người dùng tưởng bảng lỗi). Cứ dùng `count={data.length}`, và nói lại cho tôi biết đây là thay đổi có chủ đích.
- i18n: thêm `teach.hub.roster.progressFilter` + `teach.hub.roster.progress.{notStarted,inProgress,completed,hasMissing}` vào **cả `vi.ts` và `en.ts`** (nội dung ở plan `:3427-3449`).

### Task 19 — `BankPickerDialog`: thay toolbar bằng `ModernFilter`

`src/app/teach/components/BankPickerDialog.tsx`

- Hiện có `typeFilter` là **một chuỗi đơn** (dòng 74) render qua `ModernTextField select` + `MenuItem` (dòng 152-169). Thay bằng `filters: FilterValues` + `<ModernFilter/>`.
- **Config phải GIỐNG HỆT `BankManager`** (nhóm `type` + nhóm `tag`, cả hai `multiselect` + `searchable`) để hai bề mặt trên cùng một dữ liệu hành xử như nhau. Cần thêm state `tagFacet` và đọc `json.data.facets?.tags ?? []` sau khi fetch — y như `BankManager.tsx:139`.
- Dùng `serializeFilters(filters, filterConfig)` để ghép param, **không** tự nối tay `type=...`.
- Đừng quên đưa `filters` vào dependency của `load()`/`useEffect`, và **reset `page` về 1 khi filter đổi** (nếu không, đang ở trang 3 mà lọc còn 1 trang thì thấy danh sách rỗng).
- 🔴 **Đây là Popover LỒNG trong Dialog — phải kiểm trên trình duyệt THẬT** (mở một bài quiz → "Thêm từ ngân hàng" → bấm nút lọc):
  - Popup có nằm **trên** dialog không (z-index)?
  - Bấm chip có bị focus-trap của dialog nuốt sự kiện không?
  - Phím Escape đóng popup hay đóng luôn cả dialog?
  - Nếu Escape đóng cả dialog: đó là sự kiện nổi bọt của MUI. Sửa bằng cách chặn nổi bọt trong `onKeyDown` của Popover — nhưng **đọc `node_modules/@mui/material/Modal` trước khi sửa, đừng đoán**.

### Task 20 — `MediaLibraryPicker`: thêm ba nhóm filter mới

`src/components/Media/MediaLibraryPicker.tsx`

- Ba nhóm **mới**: `courseId` (multiselect, `searchable`, nguồn từ `facets.courses`, **KHÔNG `closedSet`**) · `unusedOnly` (single, một lựa chọn giá trị `"1"`) · `created` (dateRange).
- 🔴 **`kind` KHÔNG phải filter.** Nó là prop do nơi gọi khoá cứng (dòng 41-44), và `status=READY` cũng ép cứng (dòng 78). Cả hai phải **giữ nguyên** kể cả khi người dùng đã lọc thứ khác. Plan `:3505` và `:3536` có sẵn hai test chốt đúng điều này — viết cả hai.
- Ghép query đúng thứ tự: ép cứng trước, filter sau, và **`created` phải bị loại khỏi vòng lặp** rồi dịch riêng qua `dateRangeFromValue` thành `from`/`to` (plan `:3588-3597` — nhớ sửa lời gọi `serializeFilters` thành 2 đối số).
- 🔴 **Bẫy đã biết:** effect ở dòng 53-60 reset state mỗi khi `kind` đổi (dialog dùng lại **một** picker cho mọi loại media). Phải reset **cả `filters`** ở đó — nếu không, mở picker ảnh rồi chuyển sang picker video sẽ mang theo bộ lọc khoá học của lượt trước.
- Thêm `filters` vào dependency của effect fetch (hiện là `[kind, debouncedQ]`).
- i18n: `editor.media.filterCourse` / `filterUsage` / `filterUploaded` vào **cả** `vi.ts` và `en.ts`.

### Task 21 — Dọn dẹp + Decision Log

- **Xoá `src/components/SearchAndFilter/`** (2 file: `SearchFilterBar.tsx` + `SearchFilterBar.test.tsx`).
  Tôi đã grep xác nhận **0 file nào import nó** — nó là code chết. **Nhưng vẫn tự chạy lại `grep -rn "SearchFilterBar\|SearchAndFilter" src/` trước khi xoá.** Nếu ra kết quả ngoài hai file đó, **DỪNG và báo tôi.**
- Thêm entry Decision Log mới vào **cuối** mảng `DECISIONS[]` trong `docs/changelogs.html`: **`Edit` phần đuôi `];`**, KHÔNG đọc cả file. Chạy `tail -20 docs/changelogs.html` để biết ID kế tiếp (hiện mới nhất là **D-307**).
  ⚠️ **KHÔNG chạy prettier lên `docs/changelogs.html`.**
- Đổi dòng `**Trạng thái:**` trong `docs/superpowers/specs/2026-07-31-modern-filter-design.md` thành đã thi hành xong pha 1–3, kèm ngày.

## 5. Kỷ luật bắt buộc — tôi sẽ kiểm

### Test

- **Bug fix ⇒ viết test tái hiện TRƯỚC khi sửa, và phải thấy nó ĐỎ trước rồi mới xanh.** Không có test đỏ ⇒ chưa chứng minh được là bug.
- Ngưỡng: **~70% coverage trên phần code mới** là đủ. **Tuyệt đối KHÔNG hạ `coverage-baseline.json` hay floor 90% trong `vitest.config.ts`** để làm xanh.
- **Nếu một test bạn viết XANH ngay từ đầu** (vì nó chỉ ghim hành vi vốn đã đúng), phải **mutation-test** để chứng minh nó có răng: bỏ/đổi một dòng code sản phẩm, thấy test đỏ **đúng chỗ**, rồi hoàn nguyên. Báo lại là đã làm.
- **Test theo VAI TRÒ:** `RosterTable` rẽ nhánh theo `classKind`/`classStatus` (MANAGED+ACTIVE có menu thao tác dòng; OPEN và ENDED chỉ đọc). Bộ lọc phải hoạt động ở **cả ba** trạng thái — có ít nhất một test chốt việc lọc vẫn chạy khi bảng ở chế độ chỉ-đọc. Assert **hành vi quan sát được** (ai hiện, ai biến mất, URL gửi đi), **không** assert lời gọi mock.
- Chạy full suite bằng **`npx vitest run --maxWorkers=4`** — không có flag này thì worker chết trên máy tôi. `--poolOptions...` không phải flag CLI hợp lệ của vitest 4.

### i18n

Mọi chữ người dùng nhìn thấy phải có **cả `vi` và `en`**, không hardcode. Số khoá hai file phải bằng nhau.

### Build / format / commit

- `npm run lint` và `npm run build` phải **xanh** trước khi kết thúc.
- Nếu `npm run build` đỏ với lỗi vô nghĩa trong `.next/dev/types/validator.ts` (kiểu `Cannot find name 'Unused'`) thì đó là `.next` cũ: **`rm -rf .next` rồi build lại** mới là kết quả thật. Build cũng ghi lại `next-env.d.ts` ⇒ `git checkout -- next-env.d.ts`, đừng commit.
- **KHÔNG chạy `npm run format`** (nó format cả repo, ~873 file churn vì CRLF). Chỉ `npx prettier --write` **đúng những file bạn sửa**.
- **Commit từng task một**, message tiếng Việt theo mẫu trong plan. Author phải là `lcdkhoa <lcdkhoa@hotmail.com>` và **KHÔNG thêm trailer `Co-Authored-By:`** dưới mọi hình thức.
- Message nhiều dòng thì dùng `git commit -F <file>`, đừng dùng here-string.

### Tự phản biện (bắt buộc, không phải tuỳ chọn)

Sau mỗi task, đọc lại code bằng con mắt **đi tìm lỗi**, không phải đi tìm sự đồng thuận. Soi: hành vi **ẩn** (prop bị component cha bơm vào, default của schema, `null` vs `undefined`), **edge case** (rỗng, 0, âm, trùng, double-click, unmount giữa chừng, đổi `kind` khi đang lọc), và **mọi nhánh vai trò**. **Nêu ra rủi ro bạn thấy kể cả khi bạn không sửa** — im lặng cho qua là vi phạm.

### KHÔNG BỊA CODE

Mọi khẳng định về hành vi của code phải dựa trên thứ **vừa đọc tận mắt** trong repo hoặc `node_modules`. Không suy từ trí nhớ, không "chắc là MUI/Prisma/Next làm thế". Chưa xác minh được thì **đọc file / grep / chạy thử trước**, hoặc **nói thẳng là chưa chắc**. Gặp chỗ chưa có căn cứ hoặc chưa được chốt thì **dừng hỏi tôi** — đừng tự ý làm nốt cho xong.

## 6. Checkpoint 3 — bàn giao

Chạy và **dán output THẬT** (không tóm tắt, không "đã xanh"):

```bash
npm run lint && npm run build && npx vitest run --maxWorkers=4
```

Rồi liệt kê rõ ràng:

1. Test nào đỏ (nếu có) và vì sao — nhớ mốc đỏ hiện tại là **0**.
2. Việc nào trong plan bạn **không** làm được và vì sao.
3. Rủi ro bạn đã thấy nhưng **cố ý không sửa**.
4. Kết quả kiểm tay Popover-trong-Dialog ở Task 19 (z-index / focus-trap / Escape) trên trình duyệt thật.

**Dừng lại, không tự merge, không push lên `master`.** Chờ tôi rà tay.

---KẾT THÚC---
