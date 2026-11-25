# Tài khoản demo không còn bị khoá — giáo viên demo về gói free sau 14 ngày (D-470)

Ngày: 2026-11-25 · Owner đã chốt 2 câu hỏi trong phiên.

## 1. Bối cảnh (đo trong code hôm nay)

- Cron `demo-accounts` (`src/app/api/cron/demo-accounts/route.ts`) đặt `banned=true` cho **mọi** tài
  khoản demo (giáo viên + học sinh) đủ 14 ngày kể từ `demoFirstLoginAt`, rồi huỷ session.
- Giáo viên demo nhận `tier: "ultra"`, `tierExpiresAt = lúc tạo + 14 ngày`
  (`src/app/api/admin/demo-accounts/route.ts`). Cron `subscriptions` (`expireDueSubscriptions`) tự hạ
  về `free` theo mốc **lúc tạo**, không theo lần đăng nhập đầu. Giáo viên nhận tài khoản muộn 10 ngày
  chỉ còn 4 ngày Ultra.
- Học sinh demo là `free` từ đầu.

## 2. Quyết định của owner

1. Tài khoản demo **không bị khoá** nữa. Hết 14 ngày, giáo viên demo chỉ về gói `free` như người dùng
   thường; học sinh demo không đổi gì.
2. Mốc 14 ngày Ultra của giáo viên demo tính từ **lần đăng nhập thật đầu tiên**.
3. Các tài khoản demo đã bị cron khoá trước đây được **mở khoá lại**.

## 3. Thiết kế

### 3.1 Lần đăng nhập đầu đặt lại mốc Ultra

Hook `databaseHooks.session.create.after` (`src/lib/auth-server.ts`) đã đóng dấu `demoFirstLoginAt`
ở lần đăng nhập thật đầu (không tính Impersonate). Mở rộng: cùng lúc đóng dấu, với user
`role === "teacher"`, tính bản vá gói bằng một hàm thuần mới trong `src/lib/demo-accounts.ts`:

```ts
export const DEMO_TIER_DAYS = 14;
export function demoTeacherTierPatch(
  user: { role: string | null; tier: string | null; tierExpiresAt: Date | null },
  now: Date,
): { tier: "ultra"; tierStartedAt?: Date; tierExpiresAt: Date } | null;
```

Luật (target = `now + 14 ngày`; `eff = effectiveTier(tier, tierExpiresAt, now)`):

| Trạng thái lúc đăng nhập đầu                                          | Kết quả                                                        |
| --------------------------------------------------------------------- | -------------------------------------------------------------- |
| `role !== "teacher"`                                                  | `null` (không đổi)                                             |
| `eff === "free"` (ví dụ tài khoản để lâu, cron subscriptions đã hạ)   | `{ tier: "ultra", tierStartedAt: now, tierExpiresAt: target }` |
| `eff === "ultra"` và `tierExpiresAt` có giá trị và `< target`         | `{ tier: "ultra", tierExpiresAt: target }`                     |
| `eff === "ultra"` và `tierExpiresAt >= target` (admin đã gia hạn dài) | `null`                                                         |
| `eff === "ultra"` và `tierExpiresAt === null` (vĩnh viễn)             | `null`                                                         |
| `eff` là gói trả phí khác (admin đặt `premium`)                       | `null`                                                         |

Ghi DB — một `prisma.$transaction`:

- `tx.user.updateMany({ where: { id, demoFirstLoginAt: null }, data: { demoFirstLoginAt: now, ...patch, expiryReminderFor: null khi có patch } })`.
  Điều kiện `demoFirstLoginAt: null` làm hai lần đăng nhập đồng thời chỉ ghi một lần.
- `count === 1` và có patch ⇒ `tx.subscriptionEvent.create` kiểu `"GRANT"`, `fromTier`/`toTier`/
  `fromExpiresAt`/`toExpiresAt` đúng như trước/sau.
- Sau khi commit, có patch ⇒ làm mới snapshot session (Redis giữ tier cũ). Dùng
  `refreshUserSessionCache` qua **dynamic import** `await import("@/lib/session-cache")` vì
  `session-cache.ts` import `auth-server.ts` (import tĩnh tạo vòng). Lỗi refresh không làm hỏng
  đăng nhập (helper đã nuốt lỗi).

Học sinh demo: chỉ đóng dấu `demoFirstLoginAt` như cũ (vẫn qua `updateMany` có điều kiện).

### 3.2 Hạ gói

Không thêm code. `expireDueSubscriptions` (cron `subscriptions`, 02:00 UTC) hạ về `free`, ghi
`SubscriptionEvent` `EXPIRE`, làm mới session. Thông báo "sắp hết hạn" 7 ngày trước vẫn chạy như user
thường (mục đích: gợi ý mua gói).

### 3.3 Gỡ cron `demo-accounts`

Cron không còn việc. Gỡ hẳn:

- `src/app/api/cron/demo-accounts/route.ts` + `route.test.ts`.
- `"demo-accounts"` khỏi `CronName` và `CRON_JOBS` (`src/lib/cron/registry.ts`). Incident mở có
  khoá `cron:demo-accounts:*` tự đóng ở lượt health-check kế tiếp (`diffIncidents` chỉ dựng tập mở
  từ `CRON_JOBS`).
- Dòng `0 4 * * * … demo-accounts` trong `deploy/crontab.oracle`.
- Khoá i18n `admin.health.cron.demo-accounts` (vi + en).
- Test đang dùng chuỗi `"demo-accounts"` làm **ví dụ tên cron** (`with-cron-run.test.ts`,
  `run-health-check.test.ts`, `templates.test.ts`, `HealthOverviewTab.test.tsx`,
  `AdminOverviewView.test.tsx`): đổi sang tên cron còn tồn tại (`media-purge` hoặc
  `unverified-accounts`) khi kiểu `CronName` bắt buộc; chỗ chỉ là chuỗi tự do thì vẫn đổi cho khỏi
  gây hiểu nhầm. Giữ nguyên ý nghĩa assertion.
- `evictUserSessions` (`src/lib/session-cache.ts:42`): nơi gọi duy nhất là cron này (grep
  2026-11-25) ⇒ gỡ hàm cùng test của nó, không để code chết.
- **Giữ** index `@@index([isDemo, demoFirstLoginAt])` và cột — không DDL.

### 3.4 Chữ cho admin

- `admin.demoAccounts.hint` (vi + en): bỏ câu "tự khoá"; nói giáo viên demo được Ultra 14 ngày
  **kể từ lần đăng nhập đầu**, hết hạn thì về gói Miễn phí; học sinh demo không cấp gói.
- `UserActionsPanel.tsx:531-544`: bỏ dòng "Tự khoá vào ngày …" (`autoLockOn`) và khoá i18n đó. Ngày
  hết Ultra đã hiện ở dòng gói (`tier · tierExpiresAt`, dòng 523). Cập nhật
  `UserActionsPanel.test.tsx` cho khớp (test cũ về ngày tự khoá ⇒ thay bằng test khẳng định dòng đó
  **không** còn).
- `admin.overview…bannedDesc` (vi "chủ yếu tài khoản demo hết hạn 14 ngày" + en): đổi thành mô tả
  trung tính (ví dụ vi "do admin khoá", en "locked by an admin").
- Comment cũ nói "cron khoá demo" ở `auth-server.ts` hook: sửa cho đúng hành vi mới.

### 3.5 Mở khoá tài khoản demo đã bị khoá — migration dữ liệu

`prisma/migrations/20261125130000_unban_expired_demo_accounts/migration.sql`, idempotent, không DDL:

```sql
UPDATE "littlehouse"."users"
SET "banned" = false, "banReason" = NULL, "banExpires" = NULL, "updatedAt" = NOW()
WHERE "isDemo" = true
  AND "banned" = true
  AND "banReason" = 'Tài khoản demo — hết 14 ngày kể từ lần đăng nhập đầu';
```

Chỉ đúng chuỗi lý do cron đã ghi ⇒ tài khoản admin khoá vì lý do khác giữ nguyên. Không cấp lại
Ultra cho các tài khoản này (đã quá 14 ngày; gói đã hết hoặc sẽ hết theo cron subscriptions).
Controller áp bằng `npm run db:migrate:deploy` **sau** khi deploy code mới (nếu áp trước, cron cũ
02h→04h UTC có thể khoá lại).

## 4. Ngoài phạm vi (cố ý không làm)

- Không đổi route tạo lô: vẫn cấp `ultra` + `tierExpiresAt = lúc tạo + 14 ngày` (để admin bấm
  Impersonate xem trước thấy Ultra). Hệ quả đã biết: tài khoản để quá ~7 ngày chưa phát có thể nhận
  một thông báo "sắp hết hạn" với ngày cũ; quá 14 ngày thì cron subscriptions hạ về free rồi lần
  đăng nhập đầu cấp lại Ultra. Chấp nhận.
- Không động tới `device-signal.ts` / `admin-overview.ts` (lọc `isDemo` cho thống kê — vẫn đúng).

## 5. Tiêu chí chấp nhận

- Giáo viên demo đăng nhập lần đầu ở ngày T ⇒ `tierExpiresAt = T + 14 ngày`, có 1
  `SubscriptionEvent` `GRANT`; sau T+14 cron subscriptions đưa về `free`; tài khoản **không** bị
  khoá, đăng nhập được, dữ liệu còn nguyên.
- Học sinh demo đăng nhập lần đầu ⇒ chỉ có `demoFirstLoginAt`; không đổi gói; không bị khoá.
- Admin Impersonate ⇒ không đóng dấu, không đổi gói (giữ hành vi cũ).
- Lần đăng nhập thứ hai ⇒ không đổi gì.
- Admin đã gia hạn Ultra dài hơn / đặt Premium trước lần đăng nhập đầu ⇒ giữ nguyên.
- `GET /api/cron/demo-accounts` không còn (404); `CRON_JOBS` không còn mục đó; crontab không gọi.
- Migration mở khoá đúng tài khoản demo bị cron khoá, không đụng tài khoản bị khoá vì lý do khác.

## 6. Deploy (owner/controller)

1. Merge + tag `*-v*`, push tag.
2. Trên server: `crontab deploy/crontab.oracle` (bỏ dòng demo-accounts — nếu quên, `run-cron.sh` gọi
   route 404 mỗi ngày lúc 04:00 UTC, ghi lỗi vào `~/cron.log`).
3. Sau khi container mới chạy: `npm run db:migrate:deploy` (migration mở khoá).
