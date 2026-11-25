# Plan — Tài khoản demo không bị khoá (D-470)

Spec: `docs/superpowers/specs/2026-11-25-demo-accounts-no-ban-design.md` (nguồn sự thật; plan này
chỉ chia việc). Nhánh `feat/demo-no-ban` từ `master`. Skill chủ đề: `auth`, `database`, `rbac`,
`entitlements`.

Mỗi task: viết test trước, thấy đỏ, rồi code; `npx prettier --write <file đã sửa>`.

## Task 1 — Hàm thuần `demoTeacherTierPatch`

- `src/lib/demo-accounts.ts`: thêm `DEMO_TIER_DAYS = 14` và `demoTeacherTierPatch(user, now)` theo
  bảng luật spec §3.1. Dùng `effectiveTier` từ `@/lib/subscription-core`.
- `src/lib/demo-accounts.test.ts`: một test cho **mỗi dòng** của bảng (6 dòng) + biên
  `tierExpiresAt` đúng bằng target ⇒ `null`.
- Dùng hằng `DEMO_TIER_DAYS` ở route tạo lô (`src/app/api/admin/demo-accounts/route.ts`, chỗ
  `14 * 24 * 60 * 60 * 1000`) — chỉ đổi hằng, không đổi hành vi.

## Task 2 — Hook đăng nhập đầu

- `src/lib/auth-server.ts` (`session.create.after`, khoảng dòng 453-481): thêm `role` vào `select`;
  thay `prisma.user.update` đóng dấu bằng `prisma.$transaction` như spec §3.1 (`updateMany` có điều
  kiện `demoFirstLoginAt: null`, `subscriptionEvent.create` `GRANT` khi `count === 1` và có patch);
  sau commit, có patch ⇒ `const { refreshUserSessionCache } = await import("@/lib/session-cache");`
  rồi gọi. Sửa comment cũ cho đúng.
- `src/lib/auth-server.test.ts` (các test quanh dòng 768-840): cập nhật 3 test đóng dấu cho cách ghi
  mới; thêm test theo hành vi:
  - giáo viên demo, Ultra tạo-lúc-trước ⇒ `tierExpiresAt` mới = now+14d, có event `GRANT`, có
    refresh;
  - giáo viên demo đã về free ⇒ cấp lại ultra + `tierStartedAt`;
  - giáo viên demo được admin gia hạn dài ⇒ chỉ đóng dấu, không event, không refresh;
  - học sinh demo ⇒ chỉ đóng dấu;
  - Impersonate ⇒ không ghi gì;
  - `updateMany` trả `count: 0` (đăng nhập đồng thời) ⇒ không event, không refresh.

## Task 3 — Gỡ cron `demo-accounts`

Theo spec §3.3: xoá route + test; gỡ khỏi `CronName`/`CRON_JOBS`; xoá dòng crontab; xoá khoá i18n
`admin.health.cron.demo-accounts` (vi + en); xoá `evictUserSessions` + test của nó; đổi tên cron ví
dụ trong 5 file test đã liệt kê. `grep -rn "demo-accounts" src deploy` sau task chỉ còn route admin
`/api/admin/demo-accounts` và nơi gọi nó.

## Task 4 — Chữ admin

Theo spec §3.4: `hint`, bỏ `autoLockOn` (UI + vi + en + test), `bannedDesc` (vi + en).

## Task 5 — Migration mở khoá

`prisma/migrations/20261125130000_unban_expired_demo_accounts/migration.sql` đúng nội dung spec §3.5,
có comment đầu file nói vì sao và thứ tự áp (sau deploy). **Không chạy** migration.

## Cổng (controller chạy lại)

`npx tsc --noEmit`, `npm run lint`, `npm run test:i18n` (nếu có), vitest các file đã chạm +
`npx vitest run src/lib src/app/api src/app/admin`, `npm run build`. Đột biến: đảo điều kiện
`role === "teacher"`, bỏ điều kiện `< target`, bỏ guard `count === 1` ⇒ test phải đỏ.
