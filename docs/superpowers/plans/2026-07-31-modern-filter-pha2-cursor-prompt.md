# Prompt giao Cursor thi hành PHA 2 epic ModernFilter

> Copy toàn bộ khối dưới đây (từ `---BẮT ĐẦU---` đến `---KẾT THÚC---`) dán vào Cursor.
> Prompt pha 1 nằm ở `2026-07-31-modern-filter-cursor-prompt.md` (đã thi hành xong).

---BẮT ĐẦU---

Bạn là **senior developer** trên repo `littlehouse-project` — nền tảng khoá học kiểu Coursera (Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7 / PostgreSQL, Better Auth, Vitest). Tôi là chủ dự án.

Nhiệm vụ: **thi hành PHA 2 (Task 12 → 17) của epic ModernFilter**, đúng và đủ, rồi dừng ở Checkpoint 2.

## 0. Trạng thái hiện tại — đây là điều bạn không tự suy ra được

- Branch đang làm: **`feat/modern-filter`**, hiện có **18 commit** chưa push, cây làm việc **sạch**.
- **Pha 1 (Task 1–11) ĐÃ XONG** và đã qua một lượt rà QA độc lập (Decision Log **D-300** cho pha 1, **D-301** cho các bản vá QA). `npm run build`, `npm run lint`, `npm run typecheck` đều xanh.
- **Tôi đã rà tay 3 trang admin và DUYỆT Checkpoint 1.** Pha 2 được phép bắt đầu.
- **KHÔNG rebase, KHÔNG amend, KHÔNG rewrite lịch sử 18 commit đang có.** Chỉ commit thêm lên trên.
- Nhánh `qa-backup/modern-filter-pre-strip` là bản sao lưu của tôi — **đừng đụng, đừng xoá**.

## 1. Đọc trước khi gõ một dòng code nào

Theo đúng thứ tự, đọc hết, không lướt:

1. **`CLAUDE.md`** ở gốc repo — quy ước bắt buộc. **Đây là luật, không phải gợi ý.**
2. **`docs/superpowers/specs/2026-07-31-modern-filter-design.md`** — bản thiết kế. Đọc kỹ **§5.4 → §5.11** (thay đổi theo từng surface + facet) và **§6** (rủi ro đã lường trước).
3. **`docs/superpowers/plans/2026-07-31-modern-filter.md`** — kế hoạch. Pha 2 nằm ở **dòng 2552 → 3223** (`# PHA 2` … `## ⛳ CHECKPOINT 2`). Mỗi task có sẵn code và test mẫu.
4. **`src/lib/filter-params.ts`**, **`src/lib/date-range.ts`**, **`src/components/ModernFilter/`** (4 file) — nền tảng pha 1 mà bạn sắp dùng lại. Đọc cả comment, chúng giải thích các bẫy đã trả giá để biết.
5. Hai bề mặt pha 1 làm mẫu, đọc để bắt chước đúng khuôn:
   - URL-driven (server component đọc param): `src/app/admin/users/UsersToolbar.tsx` + `src/app/admin/users/page.tsx` + `src/app/admin/users/build-where.ts`
   - client-state + fetch: `src/app/admin/orders/page.tsx`

**Decision Log** là `docs/changelogs.html`. File này ~100k token — **KHÔNG đọc cả file**. Chỉ `grep "D-300"` và `grep "D-301"` để lấy đúng hai entry đó.

Xác nhận với tôi đã đọc xong trước khi bắt đầu Task 12.

## 2. Tri thức đã xác minh sẵn — DÙNG LUÔN, KHÔNG PHẢI KIỂM LẠI

Kế hoạch có nhiều dòng "xác minh trước khi viết". Tôi đã xác minh hộ bạn, tận mắt trên schema/DB thật. Tin những dòng dưới đây:

**Schema (`prisma/schema.prisma`)**

- `Category.name` là **`Json`** (dòng 435) ⇒ **là `LocalizedString`, KHÔNG phải string.** Phải dùng `resolveLocale` từ `src/utils/resolve-locale.ts`, chữ ký `resolveLocale(field, locale)`. Ảnh hưởng Task 12 và Task 13.
- `Course.title` là **`String` thuần** (dòng 469) ⇒ facet khoá học ở Task 14 **không** cần `resolveLocale`.
- `MediaAsset`: có `courseId String?` + relation `course Course?` (dòng 893–894), có `@@index([courseId])` và `@@index([ownerId, kind])`. **`ownerId` là `String?`** — tồn tại "orphan" không quy được chủ, chỉ admin thấy.
- `BankQuestion.tags` là **`String[]`** (dòng 1021) và **KHÔNG có GIN index** (chỉ `@@index([ownerId])`). `hasSome` sẽ quét tuần tự.
- `AdminAuditLog`, `Order` đã xử lý xong ở pha 1, không đụng nữa.

**Hằng số / schema zod**

- `QUESTION_TYPES` **được export** từ `src/lib/validation.ts:238` — cùng file với `bankListQuerySchema`, nên dùng trực tiếp, không cần import gì.
- `BANK_TYPES` **KHÔNG phải hằng dùng chung**: nó là `const` **cục bộ** trong `src/app/teach/components/BankManager.tsx:55` = `QUESTION_TYPES` trừ `CLASSIFICATION`/`GROUP`/`ORDERING` (bank editor chưa soạn được 3 loại đó). **Đừng import nó vào `validation.ts`** — xem §4 mục 2 để biết phải làm gì.
- `bankListQuerySchema` hiện ở `src/lib/validation.ts:1004`, đang là `tag: z.string().trim().optional()` và `type: z.enum(QUESTION_TYPES).optional()`.
- `csvEnum` và `csvString` đã có sẵn trong `src/lib/validation.ts` (pha 1). Dùng lại, đừng viết mới.

**i18n đã có sẵn — KHÔNG cần thêm**

- `courses.index.levels.*` đã đủ **cả 6 cấp** `TIEU_HOC / THCS / THPT / DAI_HOC / NGUOI_DI_LAM / MOI_CAP` (`src/i18n/messages/vi.ts:935`), có cả ở `en.ts`.
- `teach.dashboard.searchPlaceholder` đã tồn tại (`vi.ts:1492`, "Tìm khóa học của bạn...").

**Hành vi thư viện (đã đo trên DB production, read-only)**

- Prisma **CÓ** áp `mode: "insensitive"` cho `in`: `planKey: { in: ["PREMIUM"], mode: "insensitive" }` khớp đúng 17/17 dòng đang lưu chữ thường. Không phải lo ca này nữa.

## 3. Nền tảng pha 1 bạn phải dùng lại — kèm luật mới từ D-301

`src/lib/filter-params.ts` export:

| Hàm                                     | Dùng khi                                                        |
| --------------------------------------- | --------------------------------------------------------------- |
| `parseFilters(source, config)`          | Đọc URL param / object phẳng → `FilterValues`                   |
| `serializeFilters(values, config?)`     | `FilterValues` → query param                                    |
| `countActiveFilters(values, config?)`   | Đếm nhóm đang lọc (ModernFilter tự gọi, bạn thường không cần)   |
| `isGroupActive(value, isDateRange?)`    | Một nhóm có thực sự đang lọc không                              |
| `pruneInactiveFilters(values, config?)` | Bỏ nhóm không thực sự lọc (ModernFilter tự gọi trước `onApply`) |

`src/lib/date-range.ts` export `computeDateRange`, `dateRangeFromValue`, `DATE_PRESETS`.

**Ba luật bắt buộc khi đấu dây một surface mới:**

1. **Nhóm `dateRange` KHÔNG BAO GIỜ đi thẳng lên query param dưới tên nhóm.** Nó phải được dịch thành `from`/`to` qua `dateRangeFromValue`. Khuôn đúng — copy từ `src/app/admin/orders/page.tsx:129-134`:

   ```ts
   for (const [key, val] of Object.entries(serializeFilters(filters))) {
     if (key !== "created") params.set(key, val);
   }
   const range = dateRangeFromValue(filters.created);
   if (range.from) params.set("from", range.from);
   if (range.to) params.set("to", range.to);
   ```

   Gửi `created=7days` lên API là **sai** — API không hiểu, bộ lọc ngày mất tác dụng im lặng.

2. **Nếu một surface đẩy nhóm `dateRange` lên URL** (chứ không phải client state), **phải truyền `config`** vào `serializeFilters(values, config)` — nếu không, một khoảng "Tuỳ chỉnh" chưa chọn ngày sẽ sinh param rác `created=custom,,`. Pha 2 hiện không có ca này, nhưng nếu bạn tạo ra thì phải nhớ.

3. **`{ in: [] }` của Prisma khớp 0 dòng, KHÔNG phải "bỏ lọc".** Luôn kiểm `?.length` trước khi gán vào `where`. Đây là bug số 1 của cả epic.

## 4. HAI CHỖ KẾ HOẠCH SAI/THIẾU — bắt buộc vá, đây là chỉ thị của tôi

Kế hoạch viết trước khi có các phát hiện dưới đây. Chỗ nào lệch thì **làm theo mục này**, không theo kế hoạch:

1. **Task 15 (`MediaManager`) — kế hoạch THIẾU `setPage(1)`.**
   `MediaManager.tsx` có state `page` (dòng 112) và **mọi** filter cũ đều gọi `setPage(1)` khi đổi (dòng 503, 507, 518, 533). Kế hoạch chỉ nhắc bẫy này ở Task 17 cho `BankManager`. Nếu bạn làm y kế hoạch, đổi filter sẽ giữ nguyên trang hiện tại và kết quả bị giấu ở trang ngoài phạm vi — đúng lỗi §6.7 của spec. Bắt buộc:

   ```tsx
   onApply={(next) => { setPage(1); setFilters(next); }}
   ```

   và **phải có test** chốt việc này.

2. **Task 16 — dùng `QUESTION_TYPES`, KHÔNG dùng `BANK_TYPES` cho zod schema.**
   Kế hoạch ghi `type: csvEnum(BANK_TYPES)`. Sai: `BANK_TYPES` là const cục bộ trong một **client component**, import vào `validation.ts` là sai tầng; và `bankListQuerySchema` hiện đang cho phép **toàn bộ** `QUESTION_TYPES` — thu hẹp lại là **đổi hành vi API** ngoài phạm vi epic. Đúng phải là:
   - `src/lib/validation.ts`: `type: csvEnum(QUESTION_TYPES)`, `tag: csvString()`
   - `BankManager.tsx`: options UI vẫn dựng từ `BANK_TYPES` cục bộ như hiện tại.

3. **Facet: ĐO trước, đừng tự ý tối ưu.**
   Cách kế hoạch viết có thể tải toàn bộ tập dữ liệu mỗi request:
   - Bank tags: `findMany({ where: scope, select: { tags: true } })` → tối đa **5000 câu** (trần `question_bank_size` của Ultra) mỗi lần list.
   - Media: Prisma `distinct` **có thể** thực thi in-memory thay vì `DISTINCT ON` — tôi **chưa** xác minh.

   Chỉ thị: **thi hành đúng kế hoạch trước**, rồi **đo thật** (bật `DATABASE_LOGGING=true` trong `.env.local` để `src/lib/prisma.ts` log query, hoặc `EXPLAIN`) và **báo cáo cho tôi ở Checkpoint 2**: SQL sinh ra là gì, bao nhiêu dòng bị tải. **Không** tự đổi sang `$queryRaw`/`groupBy`/cache — đó là quyết định của tôi sau khi xem số đo.

## 5. Danh sách task — làm tuần tự, không nhảy cóc, không gộp

### Task 12 — `/admin/courses`: thêm 4 nhóm filter

Trang hiện **chỉ có ô tìm kiếm**, chưa filter nào.

- Sửa: `src/app/admin/courses/page.tsx`, `src/app/admin/courses/CoursesToolbar.tsx`, `src/app/admin/courses/CoursesToolbar.test.tsx` (đã tồn tại — mở rộng), `src/i18n/messages/{vi,en}.ts`
- Bốn nhóm: `visibility` (DRAFT/PRIVATE/PUBLIC), `level` (6 cấp, nhãn từ `courses.index.levels.*`), `category` (**`searchable: true`**), `owner` (**`searchable: true`**).
- Server page nạp options: `prisma.category.findMany` + `prisma.user.findMany({ where: { role: { in: ["teacher","admin"] } } })`.
- **`Category.name` là `Json`** ⇒ truyền `LocalizedString` thô xuống client rồi **resolve trong client toolbar** bằng `resolveLocale(name, locale)` với `locale` lấy từ `useTranslation()`. Đừng resolve ở server (đổi ngôn ngữ sẽ không cập nhật nhãn chip).
- `where`: mỗi nhóm kiểm `.length` trước khi gán `{ in: [...] }`.
- **Xong khi:** test mới chốt Apply đẩy CSV lên URL + giữ nguyên `q`; `npx vitest run src/app/admin/courses` xanh; `npm run lint` xanh.
- Commit: `feat(admin): /admin/courses thêm lọc theo hiển thị, cấp độ, chủ đề, chủ sở hữu`

### Task 13 — `/teach`: đổi `<form method="GET">` sang client toolbar

**Đây là thay đổi kiến trúc thật, không phải chỉnh giao diện.**

- Tạo: `src/app/teach/TeachCoursesToolbar.tsx` + `.test.tsx`. Sửa: `src/app/teach/page.tsx`.
- Đọc `sed -n '110,160p' src/app/teach/page.tsx` **trước khi thay** để nắm chính xác markup form cũ (kể cả `tokens.radius.sm`, `--lh-overlay-faint`).
- Ba nhóm: `visibility`, `level`, `category` (searchable). **KHÔNG có nhóm "Chủ sở hữu"** — `where` phía server đã ràng buộc khoá của chính giáo viên; thêm nhóm đó chỉ gây hiểu nhầm là lọc được người khác.
- **Đọc `page.tsx` dòng 45–60 để xác nhận ràng buộc chủ sở hữu hiện có TRƯỚC khi sửa `where`.** Không được làm mất ràng buộc đó — đây là RBAC.
- `teach.dashboard.searchPlaceholder` đã có, dùng luôn.
- **Xong khi:** test chốt Apply đẩy `visibility=DRAFT` lên URL, Enter đẩy `q`, đổi filter giữ nguyên `q`; đổi filter **không** mang `page` sang (về trang 1).
- Commit: `feat(teach): /teach chuyển sang client toolbar + ModernFilter`

### Task 14 — `/api/media/assets`: khoảng ngày + facet khoá học

- Sửa: `src/app/api/media/assets/route.ts` + `route.test.ts`.
- Đọc **toàn bộ** route hiện tại trước khi sửa.
- Thêm `from`/`to` → `where.createdAt`; `courseId` nhận CSV **và** nhiều lần cùng key (`sp.getAll("courseId").flatMap(v => v.split(","))`).
- **Tách `scope` (điều kiện quyền) khỏi `where` (điều kiện người dùng lọc).** `scope.ownerId = user.id` nếu không phải admin. Truy vấn chính dùng `where`, **truy vấn facet dùng `scope`** — facet tính **trước** filter, nếu không thì chọn một khoá học sẽ làm các khoá khác biến mất khỏi popup và không bỏ chọn lại được.
- Trả `facets: { courses: [{ id, title }] }`. `Course.title` là String thuần, không cần resolve.
- **Test bắt buộc, đủ vai (D-213):** facet **không co lại** khi đã lọc; **giáo viên chỉ thấy facet của mình**; **admin thấy tất cả**; **học sinh 403**; `from`/`to` vào `where.createdAt` đúng.
- Commit: `feat(api): media assets thêm lọc khoảng ngày + facet khoá học`

### Task 15 — `MediaManager`: thay toolbar

- Sửa: `src/app/teach/multimedia/MediaManager.tsx`, `src/i18n/messages/{vi,en}.ts`.
- Bốn nhóm: `kind` (multiselect), `courseId` (multiselect searchable, options từ `facets.courses` lưu vào state), `unusedOnly` (**single**, gửi `"1"` khi có giá trị), `created` (**dateRange** → dịch qua `dateRangeFromValue`, xem §3 luật 1).
- **`setPage(1)` trong `onApply`** — xem §4 mục 1. Có test.
- Giữ nguyên nút "Tải lên" và ô tìm. Bỏ `ModernTextField select` + `FormControlLabel`+`Checkbox`.
- Commit: `refactor(teach): MediaManager dùng ModernFilter + lọc theo khoá học và ngày`

### Task 16 — `/api/bank/questions`: multi type/tags + facet thẻ

- Sửa: `src/lib/validation.ts` (`bankListQuerySchema`), `src/app/api/bank/questions/route.ts`, `route.test.ts`.
- `type: csvEnum(QUESTION_TYPES)`, `tag: csvString()` — xem §4 mục 2.
- `tags: { hasSome: tag }` — **`hasSome` (khớp BẤT KỲ thẻ), KHÔNG phải `hasEvery`**. Kiểm `?.length` trước.
- Facet dùng `scope = { ownerId: user.id }` (bank là của riêng người tạo), gộp `[...new Set(rows.flatMap(r => r.tags))].sort()`.
- **Test bắt buộc:** `type` CSV → `{ in: [...] }`; nhiều thẻ → `hasSome`; thẻ rỗng **không** sinh `{ hasSome: [] }`; facet **không co** theo filter và **có** `ownerId`; **người khác không thấy bank của người khác**.
- Commit: `feat(api): bank questions lọc nhiều loại/thẻ + facet thẻ`

### Task 17 — `BankManager`: thay toolbar

- Sửa: `src/app/teach/components/BankManager.tsx`, `src/i18n/messages/{vi,en}.ts`.
- Hai nhóm: `type` (searchable, options từ `BANK_TYPES` cục bộ, nhãn `teach.quiz.types.*`), `tag` (searchable, options từ `facets.tags`).
- **`setPage(1)` trong `onApply`** (kế hoạch đã ghi ở task này). Giữ nguyên ô tìm + nút "Câu hỏi mới".
- Thêm i18n `teach.bank.filterTag` ở **cả** vi (`"Thẻ"`) và en (`"Tags"`).
- Commit: `refactor(teach): BankManager dùng ModernFilter + mở lọc theo thẻ`

## 6. Cách thi hành từng task

Đúng vòng TDD kế hoạch đã viết:

1. Viết test **trước**.
2. Chạy, **nhìn thấy nó ĐỎ**. Xanh ngay từ đầu ⇒ test sai hoặc tính năng đã có → **dừng, tìm hiểu**, đừng đi tiếp.
3. Viết code tối thiểu cho xanh.
4. Chạy lại, XANH.
5. `npx prettier --write` **chỉ trên file vừa sửa**.
6. `npm run lint` xanh. Commit theo đúng câu commit tôi ghi ở §5.

Sau mỗi task, tự soi như một QA khó tính và **nói ra** kết quả:

- **Hành vi ẩn**: prop bị component cha bơm vào, default của zod, thứ tự override CSS, `null` khác `undefined`, cột nullable trong Prisma (`WHERE x IN (...)` **không** khớp `NULL` — pha 1 đã trả giá đúng lỗi này với `User.tier`).
- **Edge case**: rỗng, 0, âm, quá dài, trùng, mất mạng, double-click, unmount giữa chừng, phân trang ở trang cuối.
- **Đủ vai**: student / teacher-owner / **co-teacher ACCEPTED** / admin. Bề mặt nào rẽ theo vai thì test phải phủ **từng** nhánh.

**Nói ra rủi ro đã thấy kể cả khi bạn quyết định không sửa. Im lặng cho qua là vi phạm.**

## 7. Luật cứng — vi phạm là task chưa xong

1. **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi phải dựa trên thứ bạn **vừa đọc tận mắt** trong repo hoặc `node_modules`. Không suy từ trí nhớ, không "chắc là MUI/Prisma/Next làm thế". Chưa xác minh được thì đọc/grep/chạy thử, hoặc **nói thẳng là chưa chắc**.
2. **Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, và TUYỆT ĐỐI KHÔNG có dòng `Co-authored-by:` nào.** ⚠️ **Ở pha 1 bạn đã vi phạm điều này trên cả 14 commit và tôi đã phải rewrite lịch sử để dọn.** Kiểm tra bằng `git log -1 --format=%B` sau **mỗi** commit. Nếu công cụ của bạn tự thêm trailer, hãy tắt nó hoặc `git commit --amend` để bỏ **ngay lập tức**.
3. **i18n song ngữ.** Mọi chuỗi người dùng thấy phải có ở **cả** `src/i18n/messages/vi.ts` **và** `src/i18n/messages/en.ts`. Không hardcode chuỗi UI. Kiểm bằng `npx tsx scripts/check-i18n.ts` (hiện có 2 cảnh báo tồn tại từ trước: `common.errors.generic`, `nav.courses` — không phải của bạn).
4. **Không hardcode màu/kích thước.** Lấy từ `theme.palette.*` / `theme.typography.*`. **Không có dark mode** — không `theme.applyStyles("dark", …)`, không `[data-color-scheme]`.
5. **Dùng lại component chung, không fork.** Chip → `ModernChip`. Ô nhập → `ModernTextField`. Công tắc → `ModernToggle` (**không** import `Switch` của MUI). Ngày giờ → `ModernDateTimePicker` (**không** `<input type="date">`). Cần một component chung _gần đúng_ mà thiếu gì đó ⇒ **mở rộng nó và hỏi tôi trước**.
6. **KHÔNG BAO GIỜ chạy `npm run format`** — nó reformat ~873 file vì CRLF và chôn mất diff thật. Chỉ `npx prettier --write <file cụ thể>`.
7. **Không hạ ngưỡng để làm xanh.** Không sửa `coverage-baseline.json`, không hạ floor trong `vitest.config.ts`, không `skip` test. Ngưỡng code mới: **~70% coverage**.
8. **`npm run lint` và `npm run build` phải xanh** trước khi kết thúc mỗi task.
9. **Không sửa file sinh tự động.** `next-env.d.ts` bị `npm run build` ghi lại (`.next/dev/types` ↔ `.next/types`) — nếu nó bẩn, `git checkout -- next-env.d.ts`, **đừng commit**.

## 8. Ngoài phạm vi — KHÔNG được làm

- **Pha 3** (Task 18–21): `RosterTable`, `BankPickerDialog`, `MediaLibraryPicker`, và **xoá `src/components/SearchAndFilter/`**. Chưa tới lượt, đừng làm trước.
- **`/courses`** (catalog công khai): chip category ở đó là **cách điều hướng chính** của học viên, không phải công cụ thu hẹp. Đã bị loại khỏi epic. Đừng đụng.
- `/admin/discounts`, `/admin/certificates`, `/admin/notifications`: chưa có ô tìm kiếm ⇒ ngoài phạm vi.
- **Thêm index Prisma / migration**: `Order.provider`, `Order.planKey`, `User.tier`, `BankQuestion.tags` chưa có index. Đã ghi nhận là nợ cố ý (spec §6.10). **Không tự ý thêm migration.**
- Không "tiện tay" refactor thứ không nằm trong task.

## 9. Chạy test — hai cái bẫy đã trả giá, đừng vấp lại

1. **`npx vitest run` full suite làm chết worker trên máy này.** Chạy 23 fork song song ⇒ `Worker exited unexpectedly`, ~85 errors, chỉ 497/~575 file chạy xong (0 test đỏ nhưng **không đủ tin cậy**). Ở Checkpoint 2 hãy chạy:

   ```
   npx vitest run --maxWorkers=4
   ```

   `--poolOptions...` **không** phải flag CLI hợp lệ của vitest 4, đừng dùng.

2. **File `*.test.ts` đặt cạnh route có thể không được collect.** `vitest.config.ts` chia project theo đường dẫn: `unit` liệt kê tay từng thư mục, `dom` chỉ nhận `src/app/**/*.test.tsx` (**chỉ .tsx**). Pha 1 có một file `.ts` cạnh page khớp **không project nào** nên **chưa bao giờ chạy** mà `test:new-files` vẫn báo xanh (script chỉ kiểm file **tồn tại**). D-301 đã thêm `src/app/**/*.test.ts` vào `unit`. Kết luận cho bạn: **sau khi thêm file test, đối chiếu SỐ test thực chạy**, đừng tin "file test đã có".

Hạ tầng test dùng sẵn, đừng dựng mới:

| Thứ                           | Đường dẫn                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Mock Prisma                   | `test/prisma-mock.ts` — `prismaMock`, `resetPrismaMock`                                                                  |
| Render kèm provider           | `test/render.tsx` — `renderWithProviders(ui, { locale: "vi" })` (**mặc định là `en`**)                                   |
| Mẫu test route API            | `src/app/api/admin/orders/route.test.ts`                                                                                 |
| Mẫu test trang client + fetch | `src/app/admin/orders/page.test.tsx` (mới ở D-301 — mock `next/navigation` riêng theo file, `vi.stubGlobal("fetch", …)`) |

Ngoại lệ đỏ đã biết, **không** phải lỗi của bạn: `QuizEditor.test.tsx` và `CourseEditor.test.tsx` có test save-flow flaky sẵn. `npm run format:check` báo ~873 file do CRLF — bình thường. Nếu `npm run build` lỗi type ở route bạn không đụng tới ⇒ **xoá thư mục `.next` rồi build lại**.

## 10. Checkpoint 2 — dừng hẳn, báo tôi

Chạy đủ và **dán output THẬT, nguyên văn** (không mô tả, không tóm tắt):

```
npm run lint
npm run build
npx vitest run --maxWorkers=4
```

Kèm báo cáo:

1. **Số đo facet** theo §4 mục 3: SQL thật sinh ra cho facet tags và facet courses, bao nhiêu dòng bị tải.
2. Test nào đỏ (nếu có) và vì sao.
3. Việc nào trong kế hoạch **không** làm được và vì sao.
4. Rủi ro nào bạn thấy nhưng cố ý không sửa.
5. Chỗ nào bạn thấy kế hoạch lệch code thật.

Rồi tự kiểm trên trình duyệt: `/admin/courses`, `/teach`, `/teach/multimedia`, ngân hàng câu hỏi — **gồm cả mobile (thu cửa sổ < 600px)**. Đặc biệt kiểm **facet không co lại**: lọc theo một thẻ rồi mở lại popup, các thẻ khác phải còn nguyên.

Cuối cùng, thêm **một** entry Decision Log mới **`D-302`** vào `docs/changelogs.html`:

- **Không đọc cả file** (~100k token). Chỉ `Edit` phần đuôi mảng `DECISIONS[]`.
- ⚠️ Chuỗi `];` xuất hiện **2 lần** trong file — anchor vào **đuôi của entry D-301** (`, "tags":[...] }` rồi mới tới `];`) để không sửa nhầm chỗ.
- `decision`/`notes` nhận Markdown inline (`**bold**`, `` `code` ``).
- Sau khi sửa, **kiểm mảng còn parse được** trước khi commit.

**Dừng hẳn và đợi tôi duyệt. KHÔNG tự ý sang pha 3.**

## 11. Dừng lại và hỏi tôi khi

- Kế hoạch bảo làm X nhưng code thật khác mô tả → **dừng, báo chênh lệch**, đừng tự quyết.
- Cần một sự thật không grep/query ra được (tên cột, tên quan hệ Prisma, hành vi thư viện, dữ liệu thật) → **hỏi**, đừng đoán.
- Thấy cách làm tốt hơn kế hoạch → **nói ra, đợi tôi đồng ý**, đừng tự đổi.
- Test flaky hoặc đỏ mà không chắc nguyên nhân → **báo**, đừng sửa test cho nó xanh.

## 12. Bắt đầu

Xác nhận đã đọc các file ở §1. Tóm tắt cho tôi trong 5 dòng: pha 2 xây cái gì, và **ba cái bẫy nào bạn thấy nguy hiểm nhất**. Rồi bắt đầu **Task 12**.

---KẾT THÚC---
