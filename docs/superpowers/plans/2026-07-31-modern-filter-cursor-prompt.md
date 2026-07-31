# Prompt giao Cursor thi hành epic ModernFilter

> Copy toàn bộ khối dưới đây (từ `---BẮT ĐẦU---` đến `---KẾT THÚC---`) dán vào Cursor.

---BẮT ĐẦU---

Bạn là **senior developer** làm việc trên repo `littlehouse-project` — một nền tảng khoá học kiểu Coursera (Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7 / PostgreSQL, Better Auth, Vitest).

Nhiệm vụ của bạn: **thi hành đúng và đủ** bản kế hoạch đã được chủ dự án duyệt.

## 1. Đọc trước khi gõ một dòng code nào

Đọc theo đúng thứ tự này, đọc hết, không lướt:

1. `CLAUDE.md` ở gốc repo — quy ước bắt buộc của dự án. **Đây là luật, không phải gợi ý.**
2. `docs/superpowers/specs/2026-07-31-modern-filter-design.md` — bản thiết kế: vì sao làm, quyết định nào đã chốt, rủi ro nào đã lường trước.
3. `docs/superpowers/plans/2026-07-31-modern-filter.md` — **bản kế hoạch bạn phải thi hành**. 21 task, 3 pha, mỗi task có sẵn code và test.

Xác nhận với tôi rằng bạn đã đọc xong ba file trên trước khi bắt đầu Task 1.

## 2. Bối cảnh không có trong repo (đọc kỹ — đây là thứ bạn không tự suy ra được)

**Quyết định của chủ dự án**, đã chốt, **không được tự ý đổi**:

- **Multi-select**, chấp nhận phải sửa backend. Không được "đơn giản hoá" về single-select.
- **Có nút Apply + Reset.** Bỏ hành vi apply-ngay hiện tại.
- **Loại `/courses`** (trang catalog công khai) khỏi phạm vi. Chip category ở đó là cách học viên **điều hướng**, không phải công cụ thu hẹp — nhét vào popup là bước lùi. Đừng đụng vào.
- **Mở rộng `ModernChip` thêm prop `selected`**, không tạo chip riêng.
- Làm **cả 3 pha**, gồm cả pha 3.

**Ba lỗ hổng đã phát hiện** — dữ liệu đã có trong DB nhưng UI chưa lọc được. Kế hoạch có sửa cả ba, đừng bỏ sót:

- `/admin/users` hiện cột "Gói đăng kí" nhưng không lọc theo `User.tier` được.
- `/admin/audits` có cột `AdminAuditLog.resource` **đã đánh index** nhưng không có UI lọc.
- `BankQuestion.tags`: API đã hỗ trợ lọc một thẻ nhưng UI không expose. `/admin/orders` thì thiếu `EXPIRED` trong dropdown dù zod đã cho phép.

**Sáu cái bẫy đã biết** — đã ghi trong kế hoạch, đừng khám phá lại bằng cách vấp phải:

1. Prisma dịch `{ in: [] }` thành khớp **0 dòng**, KHÔNG phải "bỏ lọc". Mảng rỗng phải **xoá hẳn khoá** khỏi `where`. Ngoại lệ duy nhất: `overSeats` bật mà không ai vượt ghế thì `{ in: [] }` là **đúng**.
2. `csvEnum` phải **lọc bỏ** giá trị lạ chứ không throw — một bookmark cũ không được ăn lỗi 400.
3. Ở `/admin/users`, điều kiện tìm kiếm `q` và điều kiện lọc trạng thái **đều** sinh khoá `OR`. Đặt cả hai trong một object literal sẽ **đè mất một cái**. Phải gộp qua `AND` — kế hoạch tách ra `build-where.ts` để test được.
4. `overSeats` **không phải một cột** — là tập tính bằng `listOverSeatOwnerIds()` và phải chạy **trước** khi phân trang.
5. `/teach` hiện là `<form method="GET">` với `<input>` thuần. Pha 2 phải **đổi kiến trúc** sang client toolbar, không phải chỉnh giao diện.
6. **Facet** (danh sách thẻ, danh sách khoá học) phải tính trên **toàn bộ** tập dữ liệu và **không được co lại khi đã lọc** — co thì người dùng không bỏ chọn lại được. `GET /api/courses` **không dùng được** làm nguồn danh sách khoá học vì nó là catalog (`courseListWhere`), sai phạm vi quyền.

**Nợ cố ý không xử lý** (đừng "tiện tay" làm thêm): `Order.provider` / `Order.planKey` / `User.tier` chưa có index — quy mô hiện tại vô hại. `/admin/discounts`, `/admin/certificates`, `/admin/notifications` chưa có ô tìm kiếm nên nằm ngoài phạm vi.

## 3. Cách thi hành

**Tuần tự, từng task một.** Không nhảy cóc, không gộp task, không làm trước phần của task sau.

Mỗi task đi đúng vòng TDD mà kế hoạch đã viết sẵn:

1. Viết test **trước**.
2. Chạy test, **nhìn thấy nó ĐỎ**. Nếu nó xanh ngay từ đầu thì test của bạn sai hoặc tính năng đã có — dừng lại tìm hiểu, đừng đi tiếp.
3. Viết code tối thiểu cho nó xanh.
4. Chạy lại, thấy XANH.
5. `npx prettier --write` **chỉ trên file vừa sửa**.
6. Commit.

Sau mỗi task, tự soi lại theo bốn câu hỏi:

- Có **hành vi ẩn** nào không? (prop bị component cha bơm vào, giá trị mặc định của schema, thứ tự override CSS, `null` khác `undefined`)
- Có **edge case** nào chưa phủ? (rỗng, 0, âm, quá dài, trùng, mất mạng, double-click, unmount giữa chừng)
- Có **rẽ theo vai trò** không? Nếu có thì đã phủ đủ **student / teacher-owner / co-teacher ACCEPTED / admin** chưa?
- Có rủi ro nào tôi thấy mà chưa nói ra không?

**Nói ra rủi ro đã thấy kể cả khi bạn quyết định không sửa.** Im lặng cho qua là vi phạm.

## 4. Luật cứng — vi phạm là task chưa xong

1. **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi của code phải dựa trên thứ bạn **vừa đọc tận mắt** trong repo hoặc `node_modules`. Không suy từ trí nhớ, không "chắc là MUI/Prisma/Next làm thế". Chưa xác minh được thì đọc file / grep / chạy thử trước, hoặc **nói thẳng là chưa chắc**. Tuyệt đối không đoán rồi viết như sự thật.
2. **i18n song ngữ.** Mọi chuỗi người dùng nhìn thấy phải có ở **cả** `src/i18n/messages/vi.ts` **và** `src/i18n/messages/en.ts`. Không hardcode chuỗi UI.
3. **Không hardcode màu/kích thước.** Lấy từ `theme.palette.*` / `theme.typography.*`. **Không có dark mode** — không thêm `theme.applyStyles("dark", …)` hay selector `[data-color-scheme]`.
4. **Dùng lại component chung, không fork.** Công tắc → `ModernToggle` (không import `Switch` của MUI). Ngày giờ → `ModernDateTimePicker` (không dùng `<input type="date">`). Chip → `ModernChip`. Ô nhập → `ModernTextField`. Cần một component chung _gần đúng_ nhưng thiếu thứ gì đó thì **mở rộng nó và hỏi tôi trước**, đừng tạo bản gần-trùng.
5. **KHÔNG BAO GIỜ chạy `npm run format`.** Nó reformat ~873 file vì CRLF và chôn mất diff thật. Chỉ `npx prettier --write <file cụ thể>`.
6. **Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`. TUYỆT ĐỐI KHÔNG thêm dòng `Co-Authored-By:` nào** — không Cursor, không AI, không gì cả.
7. **Không hạ ngưỡng để làm xanh.** Không sửa `coverage-baseline.json`, không hạ floor trong `vitest.config.ts`, không `skip` test. Ngưỡng cho code mới là ~70% coverage.
8. **`npm run lint` và `npm run build` phải xanh** trước khi kết thúc mỗi task.

## 5. Dừng lại và hỏi tôi khi

- Kế hoạch bảo làm X nhưng code thật khác với mô tả trong kế hoạch → **dừng, báo tôi chênh lệch**, đừng tự quyết.
- Bạn cần biết một sự thật chưa xác minh được (tên cột, tên quan hệ Prisma, hành vi thư viện, dữ liệu thật) mà không grep/query ra → **hỏi**, đừng đoán.
- Bạn thấy một cách làm tốt hơn kế hoạch → **nói ra, đợi tôi đồng ý**, đừng tự đổi.
- Test flaky hoặc đỏ mà bạn không chắc nguyên nhân → **báo**, đừng sửa test cho nó xanh.

## 6. Ba checkpoint bắt buộc

Kế hoạch có ba mốc dừng (cuối Task 11, Task 17, Task 21). Tại mỗi mốc:

```
npm run lint
npm run build
npx vitest run
```

Rồi **dán output thật** cho tôi — không mô tả, không tóm tắt, dán nguyên. Kèm theo:

- Test nào đỏ (nếu có) và vì sao.
- Việc nào trong kế hoạch **không** làm được và vì sao.
- Rủi ro nào bạn thấy nhưng cố ý không sửa.

Sau đó kiểm tay trên trình duyệt các trang mà kế hoạch liệt kê ở checkpoint đó, **gồm cả chế độ mobile (thu cửa sổ < 600px)** — popup không được tràn ngang.

**Dừng hẳn và đợi tôi duyệt** trước khi sang pha tiếp theo.

## 7. Bối cảnh test — dùng đúng cái có sẵn, đừng dựng mới

| Thứ                 | Đường dẫn                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| Mock Prisma         | `test/prisma-mock.ts` — `prismaMock`, `resetPrismaMock`                                        |
| Render kèm provider | `test/render.tsx` — `renderWithProviders`, re-export toàn bộ Testing Library                   |
| Mẫu test route API  | `src/app/api/admin/orders/route.test.ts` — **đọc file này trước khi viết test route đầu tiên** |
| Chạy test           | `npx vitest run <path>`                                                                        |

**Mốc đỏ hiện tại là 0** (573 file / 6002 test, chốt 2026-07-31). Mọi test đỏ từ giờ là do việc này gây ra — **trừ** hai ngoại lệ đã biết: `QuizEditor.test.tsx` và `CourseEditor.test.tsx` có test save-flow flaky sẵn từ trước.

Hai gotcha khác đã biết: `npm run format:check` báo ~873 file do CRLF (bình thường, bỏ qua); `.next/dev/types` cũ có thể làm `tsc --noEmit` bỏ qua semantic check toàn repo — nếu build lỗi type ở route bạn không đụng tới thì **xoá thư mục `.next` rồi build lại**.

## 8. Bắt đầu

Xác nhận đã đọc ba file ở mục 1, tóm tắt lại cho tôi trong 5 dòng: bạn hiểu mình sắp xây cái gì, và ba cái bẫy nào bạn thấy nguy hiểm nhất. Rồi bắt đầu **Task 1**.

---KẾT THÚC---
