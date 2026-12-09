# Đợt nâng gói + vá bảo mật + quy trình PR — thiết kế ngắn

- Ngày: 2026-12-08 · Trạng thái: **owner đã duyệt 2026-12-08** · Decision Log dự kiến: D-478
- Bối cảnh: dự án 1/3 của chương trình chuẩn hoá FE/BE (2 = tài liệu BE tiếng Anh, 3 = Storybook).
  Dự án này chạy trước vì Storybook phụ thuộc phiên bản React/Next/MUI/vitest.
- Skill implementer phải nạp: `database` (Prisma minor), `auth` (better-auth), `component-reuse`
  (MUI minor), `release` (chỉ đọc — đợt này KHÔNG tag).

## 1. Ý định

Owner muốn: (1) hết lỗ bảo mật từ package, (2) stack theo kịp phiên bản mới, (3) từ nay **mọi thay
đổi đi qua Pull Request**. Lý do chung: có dấu vết review + CI trên từng thay đổi, và mã nguồn
sạch khi audit (owner có thể bán mã nguồn sau này).

## 2. Hiện trạng đo 2026-12-08

- `npm audit`: 6 lỗ (2 high, 4 moderate), **cả 6 dưới `exceljs` 4.4.0** (unzipper Zip Slip,
  archiver/archiver-utils/zip-stream/glob). Code chỉ GHI xlsx (`src/lib/classroom-excel.ts:314`,
  không có `.load`/`.read`) ⇒ đường Zip Slip không chạm được, nhưng máy quét vẫn báo.
  `npm audit fix --force` hạ exceljs xuống 1.7.0 — **cấm**.
- `npm outdated`: 58 gói, 11 major.
- Dependabot đã bật từ D-466 (`.github/dependabot.yml`), PR mở:

  | PR  | Nội dung             | CI `verify` |
  | --- | -------------------- | ----------- |
  | #17 | 46 gói minor/patch   | pass        |
  | #10 | node-html-parser 9   | pass        |
  | #11 | eslint 10            | fail (9 s)  |
  | #9  | typescript 7         | fail (9 s)  |
  | #12 | @types/node 26       | fail        |
  | #7  | actions/setup-node 7 | fail (23 m) |

- Runtime: Node 24 (`Dockerfile`, `ci.yml`, `deploy-oracle.yml`).
- `ci.yml` đã chạy `verify` trên `pull_request: [master]`.
- **CI không tin được (phát hiện khi lập plan):** 25 lần chạy gần nhất mất 23–33 phút. Bước
  `npm test` có `timeout-minutes: 30` ⇒ phần lớn lần "failure" là **hết giờ**, không phải test đỏ
  (run 48026409386 trên master 2026-12-08: `The action 'Run npm test' has timed out after 30
minutes`). 975 file test, một job tuần tự. Comment trong `ci.yml` ghi "~6 phút" — đã cũ.
  Quy trình PR vô nghĩa nếu cổng đỏ ngẫu nhiên ⇒ sửa trước mọi PR khác.
- `actions/checkout@v4`, `actions/setup-node@v4` chạy Node 20 đã bị GitHub đánh dấu deprecated
  (cảnh báo trong log CI) — liên quan PR #7.
- `deploy-oracle.yml` job `verify` đang **comment** bước `npm test` (dòng 41–42) ⇒ câu "red tests
  block deploy" trong CLAUDE.md (mục Deploy gate D-393) không còn đúng. Ngoài phạm vi sửa; ghi vào
  Decision Log.

## 3. Quyết định của owner (phiên 2026-12-08)

1. **Mọi thay đổi đi qua PR** — đảo nếp "merge local, không PR" (CLAUDE.md:249).
2. **Owner bấm Merge.** Claude mở PR, review, đo, báo "sẵn sàng"; không tự merge.
3. Lỗ exceljs: vá bằng **`overrides`** ngay; thay thư viện (`write-excel-file`) là backlog
   (`docs/backlog-tinh-nang.md`).
4. Dependabot giữ cơ chế PR hàng tuần (gom minor/patch).
5. Không nâng: **Prisma 8** (latest trên npm là RC), **TypeScript 7**, **`@types/node` > 24**.

## 4. Các phương án đã cân nhắc

- **Nâng tất cả lên latest một lần** — loại: 11 major trong một diff, đỏ thì không biết do gói nào;
  kéo theo bản RC (Prisma 8) và types lệch runtime (`@types/node` 26).
- **Chỉ bật cảnh báo bảo mật, không PR Dependabot** — loại: owner chốt mọi thay đổi qua PR.
- **Chọn:** chia PR nhỏ theo rủi ro, tận dụng PR Dependabot đã xanh, mỗi PR CI xanh mới merge.

## 5. Thiết kế

| Bước | PR                                       | Nội dung                                                                                                                                                                                                                                         | Ai làm     |
| ---- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| 0    | **PR-0** `ci/shard-vitest`               | Tách `ci.yml` thành job `checks` (lint, typecheck, i18n, audit) + job `test` chạy `vitest run --shard=N/4` theo matrix 4 phần, `fail-fast: false`; mỗi shard `timeout-minutes: 20`; sửa comment "~6 phút". Mục tiêu: không shard nào quá 15 phút | agy        |
| 1    | **PR-A** `chore/deps-wave-pr-workflow`   | Sửa CLAUDE.md + AGENTS.md (dòng 249 và mục Conventions) thành quy trình PR; sửa comment `ci.yml`, `dependabot.yml`; thêm `ignore` Dependabot cho `typescript` ≥ 7 và `@types/node` ≥ 25; spec này; 2 mục backlog; Decision Log D-478             | Controller |
| 2    | **PR-B** `chore/audit-exceljs-overrides` | `overrides` ép `unzipper`/`archiver`/`glob` (dưới `exceljs`) lên bản đã vá; `npm audit` = 0; test xuất Excel xanh                                                                                                                                | agy        |
| 3    | **#17** (Dependabot)                     | Rebase sau PR-B nếu xung đột lockfile; chạy local `npm run build` + `npm run test:layout` (Next/MUI đổi); dán số đo vào PR                                                                                                                       | Controller |
| 4    | **#10** (Dependabot)                     | CI xanh; kiểm nhanh chỗ dùng `node-html-parser`                                                                                                                                                                                                  | Controller |
| 5    | **#11**, **#7** (Dependabot)             | Điều tra CI đỏ. Sửa được ⇒ commit lên nhánh PR. Không ⇒ đóng kèm lý do + `ignore`                                                                                                                                                                | agy        |
| 6    | Đóng **#9**, **#12**                     | Comment lý do (mục 3.5)                                                                                                                                                                                                                          | Controller |
| 7    | **PR-C** `chore/test-stack-major`        | vitest 5 + `@vitest/coverage-v8` 5 + jsdom 31 + `@testing-library/jest-dom` 8, cùng một PR; coverage baseline không giảm                                                                                                                         | agy        |

**Thứ tự merge:** PR-0 → PR-A → PR-B → #17 → #10 → (#11, #7) → PR-C. PR-0 thêm vào sau khi
owner duyệt bản đầu (phát hiện CI hết giờ) — cần owner xác nhận. Mỗi bước dùng master mới nhất.

**Cổng mỗi PR:** CI `verify` xanh. Thêm ở local khi PR đụng build/layout: `npm run build`,
`npm run test:layout` (D-393 — dán số đo vào PR). Không hạ `coverage-baseline.json`.

**Review:** reviewer độc lập `opus`/`high`, 4 lăng kính, tối đa 3 vòng, cho PR-B và PR-C
(PR do agy làm). PR Dependabot: controller kiểm CI + đo local.

## 6. Ngoài phạm vi

- Thay `exceljs` (backlog). Prisma 8, TypeScript 7 (spike riêng khi có bản ổn định + hỗ trợ của Next /
  typescript-eslint). Tag deploy (owner quyết, theo skill `release`). Storybook, tài liệu BE.

## 7. Để lại cho người làm

- Phiên bản cụ thể đã vá của `unzipper`/`archiver`/`glob` và cách viết `overrides` lồng dưới
  `exceljs` (giữ override `uuid` hiện có) — phải chứng minh `exceljs` vẫn ghi được file
  (test xuất Excel hiện có).
- Nguyên nhân CI đỏ của #11/#7.

## 8. Rủi ro

- Ép `archiver` major mới dưới `exceljs` có thể đổi API stream ⇒ file xlsx hỏng mà test không bắt
  nếu test chỉ mock. Kiểm: mở file sinh ra bằng `exceljs` đọc lại hoặc unzip kiểm cấu trúc.
- #17 đụng Next/MUI/Tiptap: vùng layout (D-392) và trang sửa bài (D-477) ⇒ `test:layout` + mở
  trang sửa bài kiểm console không có React #185.
- Dependabot có thể mở lại PR major đã đóng nếu thiếu `ignore`.
