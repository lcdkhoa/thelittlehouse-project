# Tài liệu tham chiếu BE — tầng C (cổng chặn lệch)

- Ngày: 2026-12-13 · Trạng thái: **owner duyệt 2026-12-13** (hướng A) · Decision Log dự kiến: D-494
- Bối cảnh: tầng B (D-482) sinh `docs/api` từ code; tầng A (D-483 → D-493) viết 71 feature spec có
  dòng chứng cứ trỏ vào code. Spec tầng B, G5: tầng C chỉ cần "sinh lại rồi `git diff --exit-code`".
- Skill implementer phải nạp: không skill chủ đề nào (chỉ đụng script, workflow, tài liệu).

## 1. Ý định

Tài liệu sinh từ code chỉ có giá trị khi nó khớp code. Lệch đã xảy ra thật: các PR code sau D-482
đổi guard (quiz import `withFeature` → `requireFeatureForTier`, PATCH sessions thêm
`requireFeatureForTier`) mà không sinh lại `docs/api`. Controller phát hiện bằng tay ở #30 (commit
`57c1b878`). Tầng C phát hiện lệch đó bằng máy.

## 2. Mục tiêu / không làm / phản mục tiêu

**Mục tiêu**

- G1. Một lệnh `npm run docs:check`: sinh lại `docs/api`, báo lệch, chạy `docs:specs:check`.
  Exit khác 0 khi có lệch hoặc spec hỏng. Lệnh in tên file lệch và cách sửa
  ("chạy `npm run docs:api` rồi commit").
- G2. CI chạy `docs:check` sau mỗi lần merge vào `master` có đụng code hoặc tài liệu liên quan,
  **kể cả** khi PR chỉ sửa `docs/**`.
- G3. Agent (agy, Orca, Claude) chạy `docs:check` trước khi mở PR. Handbook ghi điều này thành cổng.

**Không làm**

- Không thêm trigger `pull_request` (D-484, quota Actions).
- Không chặn deploy: `deploy-oracle.yml` giữ nguyên. Lệch tài liệu không được chặn hotfix khẩn
  (cùng lý do `npm audit` chỉ đặt ở CI master, D-466).
- Không sửa scanner (#144 F2–F7 vẫn chờ, chỉ làm nếu cổng này báo nhiễu).
- Không tự commit kết quả sinh lại trong CI.

**Phản mục tiêu** (chạy được mà vẫn coi là hỏng)

- Cổng xanh trên Windows chỉ vì bỏ qua file mới chưa track (`git diff` không thấy file untracked;
  generator có thể sinh file ERD mới).
- Cổng đỏ trên Windows ở cây sạch. Đo 2026-12-13: sau `npm run docs:api` trên cây sạch,
  `git status --porcelain -- docs/api` báo 4 file `M` (`gaps.md`, `openapi.json`,
  `permission-matrix.{json,md}`). Khác biệt chỉ là CRLF; `git diff --ignore-cr-at-eol` rỗng.
- Lệnh để lại `docs/api` đã bị ghi đè khi người chạy không muốn: lệnh không tự khôi phục, nhưng in
  rõ trạng thái để người chạy quyết định commit hay `git checkout -- docs/api`.

## 3. Cách làm đã cân nhắc

- **A. Báo sau merge + cổng local** — owner chọn 2026-12-13. Rẻ (đo local: `docs:api` ~15 s,
  `docs:specs:check` ~3 s), không chặn deploy, khớp quy trình PR không có CI. Điểm yếu: `master` có
  thể đỏ sau merge; PR kế tiếp phải sinh lại.
- B. A + thêm vào job `verify` của deploy. Loại: chặn cả hotfix khẩn.
- C. Workflow riêng trigger `pull_request` lọc theo path. Loại: đốt lại quota D-484 vừa cắt.

## 4. Thiết kế

1. **Script** `scripts/docs/check.ts` (+ `check.test.ts`), `package.json`:
   `"docs:check": "tsx scripts/docs/check.ts"`.
   - Bước 1: chạy generator (cùng hàm/lệnh mà `docs:api` dùng).
   - Bước 2: lấy danh sách file đổi dưới `docs/api` từ `git status --porcelain -- docs/api`
     (bắt cả sửa, xoá, untracked). Với file `M`, chỉ tính là lệch khi
     `git diff --ignore-cr-at-eol --quiet -- <file>` báo có khác (lọc nhiễu CRLF trên Windows).
     File `??` và `D` luôn tính là lệch.
   - Bước 3: chạy `docs:specs:check` (dù bước 2 lệch hay không, để báo đủ một lần).
   - Exit 0 chỉ khi không lệch và spec OK. Có lệch ⇒ in danh sách + hướng dẫn sửa.
   - Phần quyết định "file nào là lệch" là hàm thuần, nhận output git dạng chuỗi ⇒ test không cần
     chạy git thật.
2. **CI** — workflow mới `.github/workflows/docs-check.yml`:
   - `on: push: branches: [master]` với `paths:` `src/**`, `prisma/schema.prisma`, `scripts/docs/**`,
     `docs/api/**`, `docs/product/**`, `GLOSSARY.md`, `package.json`, `package-lock.json`; và
     `workflow_dispatch`.
   - Một job: checkout, setup-node 24 (cache npm), `npm ci` (env `DATABASE_URL`/`DIRECT_URL` giả như
     `ci.yml`, vì postinstall chạy `prisma generate`), `npm run docs:check`.
   - Workflow riêng, không phải bước trong `ci.yml`, vì `ci.yml` bỏ qua `docs/**` và `*.md`
     (`paths-ignore`), mà spec tầng A nằm ở `docs/product/**`. Gỡ `paths-ignore` thì mỗi PR chỉ có
     tài liệu sẽ chạy 4 shard test.
   - `concurrency` giống `ci.yml` (huỷ lượt cũ).
3. **Handbook & hướng dẫn gốc**
   - `docs/agent-handbook/ANTIGRAVITY.md` §6: thêm cổng G10 `npm run docs:check` — bắt buộc khi
     nhánh đụng `src/app/api/**`, `src/lib/**`, `prisma/schema.prisma`, `scripts/docs/**`,
     `docs/product/**`; kỳ vọng exit 0; lệch ⇒ chạy `npm run docs:api` và commit kết quả.
   - `docs/agent-handbook/CONTROLLER.md` §4: controller chạy lại `docs:check` trước khi mở PR.
   - `CLAUDE.md` mục Testing (deploy gate) thêm một dòng về `docs-check.yml`; sinh lại `AGENTS.md`
     cùng nội dung.
   - `docs/api/README.md` mục Commands: thêm `docs:check`.
4. **Decision Log** D-494 + cập nhật trạng thái tầng C trong spec tầng B (§8) hoặc kế hoạch rollout.

## 5. Để lại cho implementer

Cách gọi generator từ script (import hàm hay spawn `npm run docs:api`), định dạng thông báo lỗi,
tên job trong workflow.
