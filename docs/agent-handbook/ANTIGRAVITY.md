# ANTIGRAVITY.md — Sổ tay vận hành cho agent không thuộc hệ sinh thái Claude

Dành cho: Antigravity (Gemini) hoặc bất kỳ agent nào **không phải Claude Code** khi làm việc trong
repo `littlehouse-project`. Lập ngày 2026-10-13 theo khuôn sổ tay của repo `360f-design-system`,
chỉnh cho đúng repo này.

Đây là phần **bổ sung** cho `AGENTS.md`, không thay thế nó. Thứ tự ưu tiên khi mâu thuẫn:

1. Lệnh trực tiếp của owner trong cuộc trò chuyện hiện tại.
2. `AGENTS.md` (bản song song, nội dung giống hệt `CLAUDE.md`) — luật cứng của repo.
3. Spec của việc đang làm (`docs/superpowers/specs/...`) — nguồn chuẩn cho **cái gì**.
4. Plan của việc đang làm (`docs/superpowers/plans/...`) — **thứ tự và cách** làm.
5. File này và `PROJECT_MEMORY.md`.
6. Phán đoán của bạn — **chỉ khi 1–5 không trả lời**, và phải ghi lại thành `Ruling:` (mục 7).

---

## 1. Việc đầu tiên khi bắt đầu một phiên

Làm đúng thứ tự, ghi kết quả mỗi bước vào ledger (mục 5):

1. `git branch --show-current`, `git status --porcelain`, `git log --oneline -10`. Xác nhận bạn
   đứng trên **nhánh việc** mà plan ghi (ví dụ `feat/assignment-choice-questions`), cây sạch.
   **Không bao giờ** làm việc trên `master` hay bất kỳ nhánh `deploy/*` nào.
2. Đọc `docs/agent-handbook/PROJECT_MEMORY.md` (toàn bộ).
3. Đọc `AGENTS.md` (toàn bộ). Phần tiếng Việt trong đó là luật, không phải gợi ý. Rồi đọc **skill
   chủ đề** mà brief nêu, ở `.agents/skills/<tên>/SKILL.md`: `database` (schema, migration, query) ·
   `rbac` (route, guard, ranh giới tin cậy) · `auth` (phiên, đăng nhập, trường `User`) ·
   `component-reuse` (mọi UI). Brief không nêu mà việc chạm tầng đó thì vẫn đọc.
4. Đọc spec **toàn bộ**, rồi plan **toàn bộ**.
5. Mở ledger (mục 5). Có dòng `Task N: complete` thì **không làm lại task N**.
6. Chỉ đọc **phần liên quan** của Decision Log (mục 2). **Không** đọc cả `docs/changelogs.html`
   (~100k token).
7. Chưa có `node_modules` ⇒ `npm ci`. Thiếu `.env.local` ⇒ **dừng, hỏi owner** (không tự tạo, không
   chép secret từ đâu khác).

## 2. "Memory" và "log" nằm ở đâu

Agent Claude có memory riêng **ngoài repo**; bạn **không đọc được** và không cần nó. Phần cần thiết
đã được chép vào `PROJECT_MEMORY.md`.

| Nội dung                                         | Ở đâu                                                | Cách đọc                                                                                                         |
| ------------------------------------------------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Luật repo                                        | `AGENTS.md`                                          | đọc hết                                                                                                          |
| Trạng thái, quyết định của owner, bẫy môi trường | `docs/agent-handbook/PROJECT_MEMORY.md`              | đọc hết                                                                                                          |
| Quyết định kiến trúc (Decision Log)              | `docs/changelogs.html`, mảng `DECISIONS[]`           | `grep -n 'id: "D-4' docs/changelogs.html \| tail -5` để thấy số mới nhất; `grep -n "D-256"` rồi đọc đúng đoạn đó |
| Tầm nhìn, kiến trúc                              | `docs/learning-platform-redesign.md`                 | đọc mục liên quan                                                                                                |
| Spec, plan                                       | `docs/superpowers/specs/`, `docs/superpowers/plans/` | đọc đúng file của việc                                                                                           |
| Tiến độ task                                     | ledger (mục 5)                                       | đọc hết mỗi lần bắt đầu phiên                                                                                    |

**Ghi Decision Log:** thêm một object mới vào **cuối** mảng `DECISIONS[]` bằng cách sửa đúng phần
đuôi `    },\n  ];`. Không sửa entry cũ — đảo quyết định bằng entry mới có `"reverses": true`. Sau khi
sửa, **chứng minh** mảng còn là JS hợp lệ:

```bash
node -e "const s=require('fs').readFileSync('docs/changelogs.html','utf8');const a=s.indexOf('const DECISIONS = [');const b=s.indexOf('\n  ];',a);eval(s.slice(a,b+5).replace('const DECISIONS','globalThis.D'));console.log(D.length, D.at(-1).id)"
```

Một entry chỉ được chứa điều **đã đo trong phiên** (lệnh + dòng output thật). Viết "đã kiểm, ổn"
mà không có số là lỗi.

## 3. Phân vai — bạn là IMPLEMENTER, không phải reviewer

`AGENTS.md` (D-435) chốt ba vai để giảm token Claude. Từ D-440, controller thử OrcaRouter trước;
bạn nhận việc khi OrcaRouter không dùng được.

| Vai            | Ai làm                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------- |
| Implementer    | **Bạn** (Antigravity). Làm tuần tự theo plan, TDD, tự soát QA từng task, sửa lỗi sau review. |
| Controller     | **Claude Opus**. Viết spec, plan và brief, gọi bạn qua `agy-delegate`, kiểm lại kết quả.     |
| Reviewer 4 vai | **Claude Opus**, do controller gọi **sau khi** cả nhánh qua cổng.                            |

Hệ quả:

- **Không sinh subagent.** Subagent bắt đầu từ ngữ cảnh trắng và dễ bịa code.
- **Controller không tin digest của bạn.** Nó đọc `agy-trace --audit`, `git diff` và tự chạy lại
  các cổng. Báo cáo phải đúng với những gì trace cho thấy.
- **Bạn chạy không có người trực và mọi lệnh được tự duyệt.** Vì vậy các luật ở mục 7 là trách
  nhiệm của bạn, không có hộp thoại nào chặn giúp. `.env.local` trỏ tới database thật dùng chung.
- **Không tự tuyên bố "đã review", "đã qua QA", "production-ready".** Trạng thái cuối cùng của bạn
  luôn là `READY FOR EXTERNAL AUDIT`.
- **Không merge, không push, không tag.** Merge vào `master`, merge `master` → `deploy/oracle`,
  đánh tag `prod-v…` là việc của owner sau review.

## 4. Tự soát QA sau MỖI task (trước khi commit)

`AGENTS.md` bắt buộc: soát **hành vi ẩn**, **edge case**, **đủ 4 vai**, và **nói ra rủi ro đã thấy
kể cả khi không sửa**. Ghi kết quả vào ledger dưới dòng của task.

**Vai & quyền**

- [ ] Mọi route ghi đi qua `requirePermission(...)` (`src/lib/auth.ts`). Không tự viết check role.
- [ ] Hành vi rẽ theo vai thì có test cho **từng** vai: student · teacher-owner · co-teacher
      ACCEPTED · admin (D-213). Khách `?share=` và học viên tự do (lớp OPEN) khi liên quan.
- [ ] Dữ liệu bí mật (đáp án, `sample`, `explanation`) bị **strip ở server** cho học sinh, có test.
- [ ] Cổng gói (tier) phía tác giả giải theo **tier của CHỦ KHOÁ** (`useOwnerFeature`), không phải
      tier người đang thao tác (D-219).

**Hành vi ẩn**

- [ ] zod `z.object` **xoá key lạ** — field mới phải khai trong schema, có test parse giữ nguyên.
- [ ] `.partial()` **vẫn giữ `.default()`** — PATCH có thể ghi đè giá trị bằng default.
- [ ] `null` khác `undefined`: `JSON.stringify` bỏ `undefined`, giữ `null`.
- [ ] Component cha `cloneElement` bơm prop; thứ tự CSS/override; `sx` biên dịch thành class Emotion.

**Edge case**

- [ ] Rỗng, 0, âm, quá dài, trùng, double-click, mất mạng, unmount giữa chừng.
- [ ] Dữ liệu CŨ trong DB/R2 có hình dạng cũ vẫn đọc được (không migration ngầm).
- [ ] Owner đổi cấu hình **sau khi** học sinh đã nộp: bài cũ vẫn hiện, không bị nuốt.

**Giao diện**

- [ ] Không mã màu hex; màu/size từ `theme.palette.*` / `tokens`. App chỉ có light mode.
- [ ] MUI 9: style qua `sx`, không system props; `Drawer` dùng `slotProps.paper`.
- [ ] Công tắc dùng `ModernToggle`; ngày giờ dùng `ModernDateTimePicker`. Không tạo component dùng
      chung mới khi đã có cái gần giống — **mở rộng và hỏi owner trước** (`AGENTS.md`).
- [ ] Mọi input có `id` + nhãn; trong hàng lặp `id` mang chỉ số. Chạy `npm run test:input-labels`.
- [ ] Mọi chữ người dùng thấy có ở **cả** `vi.ts` và `en.ts`.
- [ ] Báo lỗi form 3 tầng (field / banner form / toast hệ thống) — không dồn hết vào toast.
- [ ] Dùng component `Modern*` ⇒ đã đọc `<Name>.stories.tsx` của nó. Thêm/sửa prop hoặc trạng thái
      của `Modern*` ⇒ sửa story; `npx vitest run src/components/stories.test.tsx` xanh (D-480).

**Test**

- [ ] Mỗi test mới đã được thấy **ĐỎ** trước. Test viết sau code (xanh ngay) ⇒ **đột biến code sản
      phẩm** cho nó đỏ, rồi hoàn tác. Ghi `mutation … RED ok` vào ledger.
- [ ] Assert **hành vi quan sát được** (payload, chữ người dùng thấy, side effect như ghi R2), không
      assert chi tiết triển khai.
- [ ] Nghi ngờ mọi assertion phủ định (`not.toBeInTheDocument`, `toEqual([])`): điều gì làm nó đỏ?
- [ ] File test mới khớp một project trong `vitest.config.ts` (chạy riêng nó và **nhìn số test** —
      "No test files found" nghĩa là nó không bao giờ chạy).

## 5. Vòng lặp mỗi task

Ledger: `.superpowers/sdd/<tên-plan>/progress.md`. Kiểm `git check-ignore -v .superpowers/x` trước;
nếu thư mục **không** bị ignore, đặt ledger ngoài repo và ghi đường dẫn vào báo cáo cuối. Ledger là
**append-only**:

```
# SDD ledger — plan: <đường dẫn plan>
BASE: <hash>
Baseline tests: <dòng Test Files / Tests>
Task 1: implemented <hash>
Task 1: mutation <mô tả> RED ok
Task 1: self-QA — rủi ro: <…>
Task 1: complete
Ruling: <quyết định> — <vì sao> — <hậu quả nếu sai>
```

Mỗi task:

1. Đọc mục task trong plan, cùng các mục spec nó trỏ tới.
2. Viết test → chạy → **thấy đỏ đúng lý do** (đọc thông điệp lỗi).
3. Viết code tối thiểu → chạy → xanh. Chạy lại cả file test liên quan, không chỉ test mới.
4. Tự soát mục 4. Rủi ro thấy được mà không sửa ⇒ ghi ledger.
5. `npx prettier --write <đúng các file đã sửa>`. **Cấm** `npm run format` (nó định dạng lại ~873
   file vì CRLF và chôn mất diff thật).
6. `git branch --show-current` → phải là nhánh việc. Stage **danh sách file tường minh** (không
   `git add -A`). Commit.
7. Ghi ledger.

**Chỉ chạy tuần tự.** Sau khi mất ngữ cảnh/đổi phiên, **tin ledger và `git log` hơn trí nhớ**.

## 6. Cổng bắt buộc

Theo task (plan ghi lệnh cụ thể): `npx vitest run <các file test liên quan>`.

Cuối nhánh (chạy hết, chép **dòng tóm tắt thật** vào ledger):

| Cổng | Lệnh                        | Kỳ vọng                                                                |
| ---- | --------------------------- | ---------------------------------------------------------------------- |
| G1   | `npm run lint`              | exit 0                                                                 |
| G2   | `npm run typecheck`         | exit 0 (xem bẫy `.next/dev/types` ở PROJECT_MEMORY)                    |
| G3   | `npm run test:i18n`         | exit 0                                                                 |
| G4   | `npm run test:input-labels` | exit 0                                                                 |
| G5   | `npm test`                  | số đỏ **không vượt** mốc đo đầu phiên; không đỏ nào trong file bạn sửa |
| G6   | `npm run build`             | exit 0                                                                 |
| G7   | `npm run test:new-files`    | không file source mới nào thiếu test                                   |
| G8   | `npm run test:layout-guard` | không đụng file chịu lực layout                                        |
| G9   | coverage code mới           | branches ≥ ~70% trên file mới/sửa (đo bằng `--coverage.include`)       |
| G10  | `npm run docs:check`        | exit 0                                                                 |

**G10** bắt buộc khi nhánh đụng `src/app/api/**`, `src/lib/**`, `prisma/schema.prisma`, `scripts/docs/**` hoặc `docs/product/**`; G10 đỏ do lệch ⇒ chạy `npm run docs:api`, soát diff và commit vào cùng nhánh.

G8 báo có file chịu lực bị đụng ⇒ bắt buộc `npm run test:layout` (Playwright, trình duyệt thật,
cần app đang chạy và biến `LAYOUT_PLAYER_URL`). **Controller chạy cổng này, bạn không chạy.** Ghi
rõ vào báo cáo để controller chạy — "chưa kiểm được" **không** phải lý do được ship (AGENTS.md,
D-393).

Không chạy được một cổng ⇒ ghi `NOT RUN` + lý do. **Cấm** viết "pass" khi chưa chạy trong phiên.
Pipe vitest qua `tail` có thể giấu exit code — đọc dòng `Test Files` / `Tests`.

## 7. Khi nào tự quyết, khi nào dừng hỏi

**Tự quyết rồi ghi `Ruling:`** cho: mâu thuẫn nhỏ giữa plan và spec (**spec thắng**), chi tiết
spec chưa nêu, tên biến nội bộ, số dòng trong plan lệch vài dòng so với file thật.

**Dừng và hỏi owner** (không đoán). Khi chạy qua `agy-delegate`, không ai trả lời được giữa chừng:
dừng việc, ghi câu hỏi vào báo cáo cuối, và controller sẽ chuyển cho owner.

1. Git phá huỷ hoặc ra ngoài: `reset --hard`, `--force`, xoá nhánh, rebase, **merge/push/tag**,
   mọi thao tác trên `deploy/*`.
2. Secret, `.env*`, token, quyền. Không đọc hoặc in `.env*`. Không chạy `next dev`: nó chèn khối
   `nextjs-agent-rules` vào `AGENTS.md` (D-424), và việc cần app chạy thật là của controller.
3. **Database thật**: `npm run db:migrate:deploy`, `db:push`, seed, script ghi DB — DB là Supabase
   **dùng chung** với app khác. Plan không yêu cầu thì không chạy.
4. Mục `OPEN QUESTION` / "Câu hỏi mở" trong spec — **luôn** thuộc nhóm này.
5. Phải sửa file chịu lực layout, hoặc mở rộng component dùng chung mà spec chưa được owner duyệt.
6. Test cũ đỏ ở chỗ bạn **không** đụng: không sửa assertion cho khớp. Kiểm `git log` của file đó,
   ghi lại, báo owner.
7. Plan/spec hỏng đến mức mọi hướng đều là đoán.

Hỏi bằng một câu cụ thể, kèm lựa chọn và khuyến nghị.

## 8. Commit

- Tác giả `lcdkhoa <lcdkhoa@hotmail.com>`. **Không** dòng `Co-Authored-By` hay chữ ký agent.
- Message dạng `feat(scope): …`, `fix(scope): …`, `docs: …`, `refactor(scope): …` — xem
  `git log --oneline -20` để theo giọng có sẵn (tiếng Việt, có mã `D-###`).
- Message nhiều dòng: viết ra file rồi `git commit -F <file>`.

## 9. Báo cáo bàn giao (cuối nhánh)

Gửi owner, đồng thời ghi vào ledger:

1. `git log --oneline master..HEAD`.
2. Bảng cổng G1–G9 với dòng output thật (hoặc `NOT RUN` + lý do).
3. Mọi `Ruling:` đã đưa ra.
4. Test đỏ có sẵn không do mình (kèm bằng chứng: đỏ cả trên `master`).
5. Rủi ro đã thấy mà không sửa.
6. Trạng thái: **READY FOR EXTERNAL AUDIT**.
