# Nhắc gia hạn nhiều mốc + 7 ngày ân hạn (D-471) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Repo này: implementer đọc `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` trước Task 0 (D-420).

**Goal:** Gói trả phí giữ nguyên quyền lợi thêm 7 ngày sau `tierExpiresAt`. Hệ thống gửi thông báo in-app
**và** email ở các mốc T−7, T−3, T−1, đầu ân hạn, ngày cuối ân hạn, và khi đã về Free. Gia hạn cùng gói
trong ân hạn được tính từ hạn cũ.

**Architecture:** Toàn bộ luật thời gian nằm trong lõi thuần `subscription-core.ts` (`subscriptionPhase`,
`effectiveTier` có ân hạn, `computeGrant` có nhánh ân hạn, `reminderStageFor`, `shouldSendReminder`).
40+ chỗ gọi `effectiveTier` tự có ân hạn. Câu chữ nằm trong một module thuần dùng chung cho thông báo và
email. Cron mỏng đi: logic nhắc chuyển vào `src/lib/subscription-reminders.ts`, số liệu cả lô tải một lần.

**Tech Stack:** Next.js 16 App Router, Prisma 7 (PostgreSQL, schema `littlehouse`), MUI 9, Vitest +
Testing Library, Resend qua `sendEmail()`.

**Spec:** `docs/superpowers/specs/2026-11-26-subscription-expiry-reminders-grace-design.md` (đọc kèm; số
dòng trong spec và plan là tham chiếu ngày 2026-11-26 — đối chiếu lại trước khi sửa).

## Global Constraints

- Skill nạp trước khi sửa vùng tương ứng (bản ở `.agents/skills/`): `entitlements`, `database`, `rbac`,
  `component-reuse`, `legal-compliance`.
- Nhánh `feat/subscription-grace-reminders` tạo từ `master`. Kiểm `git branch --show-current` trước mỗi
  commit.
- `GRACE_DAYS = 7`. Ngày hiển thị: `vi-VN`, `{ year: "numeric", month: "2-digit", day: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh" }`.
- Email nhắc là **thư giao dịch**: không mã giảm giá, không link `/pricing`, không chào gói khác. Không
  thêm log nào chứa email thô; log lỗi chỉ ghi `user.id`.
- Không gửi email cho `isDemo = true` hoặc `emailVerified = false`; thông báo in-app vẫn tạo.
- Không sửa `TeachShell`, `ShellTopbar`, `AppPage` hay file nào trong `scripts/check-layout-guard.ts`.
- **Không** sửa điều khoản (`src/components/Legal/content.ts`, `LEGAL_EFFECTIVE_DATE`) — Q1 chờ owner.
  **Không** sửa `demoTeacherTierPatch` — Q2 mặc định chấp nhận 21 ngày.
- Mọi chữ mới vào **cả** `src/i18n/messages/vi.ts` và `en.ts`.
- Bug fix và test mới: thấy **đỏ** trước rồi mới xanh. Không hạ `coverage-baseline.json`. Coverage nhánh
  của code mới ≥ 70%.
- Không đọc/in `.env*`. Không lệnh ghi DB (`db:migrate:deploy`, `db:push`, seed, script ghi DB) —
  `npm run db:generate` thì được. Không merge/push/tag, không đụng `deploy/*`, không `npm run format`
  (chỉ `npx prettier --write <file đã sửa>`), không `next dev`.
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** trailer `Co-Authored-By`. Message tiếng Việt,
  tiền tố `feat(subscription)` / `fix(subscription)` / `test` / `docs`.
- Cổng mỗi task: `npx tsc --noEmit -p .`, `npm run lint`, `npx vitest run <các file test đã đụng>`.

## Quyết định của plan lệch hoặc bổ sung spec (controller xác nhận khi review)

| #   | Nội dung                                                                                                                                                                                                                      | Lý do                                                                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Sửa thêm `src/app/upgrade/page.tsx`: ở phase `grace`, mua gói thấp hơn là **mua mới**, không phải hạ gói bằng ngày còn lại.                                                                                                     | Nếu không, giáo viên ở ân hạn chọn gói thấp hơn sẽ vào luồng `downgradeByCredit`, mà luồng này giờ trả 409. Mục 3.5 không với tới được từ UI. |
| P2  | Interval của link gia hạn = interval của **Order PAID mới nhất của chính gói hiện tại** (mặc định `MONTH`).                                                                                                                    | Cùng luật với `lastPaidPeriod` có sẵn trong `account-ticket.ts`.                                                                    |
| P3  | Logic nhắc chuyển từ route cron vào `src/lib/subscription-reminders.ts`; route chỉ gọi hai hàm.                                                                                                                              | Route mỏng, lib có test riêng.                                                                                                    |
| P4  | Ghi mốc nhắc bằng compare-and-set (`updateMany` có điều kiện giá trị cũ); `count = 0` ⇒ bỏ qua, không tạo thông báo.                                                                                                          | Hai lượt cron chồng nhau hoặc gia hạn giữa chừng không sinh thông báo trùng.                                                         |
| P5  | Thông báo in-app `EXPIRED` tạo **trong** transaction hạ gói (cùng event `EXPIRE`); email gửi sau commit.                                                                                                                       | Hạ gói và thông báo đi cùng nhau hoặc không đi.                                                                                    |
| P6  | Email chào bằng tên (`name`, đã escape) — thêm `name` vào input của template.                                                                                                                                                  | Spec yêu cầu select `name` và escape chuỗi người dùng nhập.                                                                        |
| P7  | Test vai D-213 dùng cổng `live_sessions` của `POST /api/courses/[id]/sessions` (spec ghi "vd. `QUIZ_MEDIA`").                                                                                                                  | Route đó đã có bộ test đủ vai để mở rộng.                                                                                          |
| P8  | Banner `/teach` không ghi tên gói ("Gói của bạn…").                                                                                                                                                                         | Không thêm query tên gói chỉ cho một câu.                                                                                          |

Ngoài phạm vi, ghi lại cho owner: `PricingTable` vẫn gắn nhãn "Hạ gói" cho gói thấp hơn khi đang ân hạn
(bấm vào thì trang `/upgrade` đã hiện đúng luồng mua — P1).

## Review Focus

1. **Gia hạn trong lúc ân hạn rồi cron chạy cùng ngày** ⇒ không bị hạ, không nhận `EXPIRED`, không nhận
   `GRACE_*` (mốc mới tính theo hạn mới). → Task 5 (`updateMany` count 0), Task 4 (hạn mới xa ⇒ `null`).
2. **Hai lượt cron chồng nhau** ⇒ mỗi mốc chỉ một thông báo, một email. → Task 4 (compare-and-set).
3. **Hạn rơi gần nửa đêm UTC** (vd. `2026-11-30T20:00:00Z`) ⇒ email/thông báo ghi `01/12/2026` (giờ VN),
   không ghi `30/11`. → Task 3.
4. **Gói trả phí có `tierExpiresAt = null`** (nhánh phòng thủ) ⇒ không nhắc, không hạ, không banner,
   `graceEndsAt = null`. → Task 1, Task 10.
5. **Giáo viên ở ân hạn bấm gói thấp hơn từ `/pricing`** ⇒ `/upgrade` hiện luồng mua (có giá, không phải
   quy đổi ngày), checkout nhận đơn. → Task 6.

---

### Task 0: Chuẩn bị

- [ ] **Step 1:** Đọc `docs/agent-handbook/ANTIGRAVITY.md`, `PROJECT_MEMORY.md`, spec, plan này; nạp các
      skill ở Global Constraints.
- [ ] **Step 2:** Xác nhận cây sạch và đang ở nhánh việc:

```bash
git status --short          # rỗng
git branch --show-current   # feat/subscription-grace-reminders
```

Nếu nhánh chưa có: `git checkout -b feat/subscription-grace-reminders master`. Commit spec + plan là việc
của controller (đó là `FIX_BASE`).

---

### Task 1: Lõi thuần — phase, ân hạn, `computeGrant`, mốc nhắc

**Files:**

- Modify: `src/lib/subscription-core.ts` (cạnh `effectiveTier` dòng ~106, `isActive`/`computeGrant` dòng ~117-160)
- Test: `src/lib/subscription-core.test.ts`

**Interfaces — Produces:**

```ts
export const GRACE_DAYS = 7;
export type SubscriptionPhase = "free" | "active" | "grace";
export function graceEndsAt(expiresAt: Date | null | undefined): Date | null;
export function subscriptionPhase(
  tier: string | null | undefined,
  expiresAt: Date | null | undefined,
  now: Date,
): SubscriptionPhase;
// effectiveTier: chữ ký giữ nguyên; trả tier trả phí khi phase là active HOẶC grace.

export type ExpiryReminderStage = "T7" | "T3" | "T1" | "GRACE_START" | "GRACE_LAST";
/** Thứ tự = hạng (index càng lớn càng muộn). */
export const EXPIRY_REMINDER_STAGES: readonly ExpiryReminderStage[];
export function reminderStageFor(expiresAt: Date, now: Date): ExpiryReminderStage | null;
export function shouldSendReminder(
  stage: ExpiryReminderStage,
  expiresAt: Date,
  sent: { for: Date | null; stage: ExpiryReminderStage | null },
): boolean;
/** "/upgrade?plan=<planKey>&interval=<MONTH|QUARTER|YEAR>"; interval lạ/null ⇒ MONTH. */
export function renewalPath(planKey: string, interval: string | null | undefined): string;
```

- [ ] **Step 1: Viết test đỏ** (thêm vào `subscription-core.test.ts`; `E = new Date("2026-12-01T00:00:00.000Z")`,
      `D = DAY_MS`)

```ts
describe("subscriptionPhase / effectiveTier — biên ân hạn", () => {
  it.each([
    [-1, "active", "premium"],          // E − 1ms
    [0, "grace", "premium"],            // E
    [7 * D - 1, "grace", "premium"],    // E + 7 ngày − 1ms
    [7 * D, "free", "free"],            // E + 7 ngày
  ])("offset %d ms ⇒ %s", (offset, phase, eff) => {
    const now = new Date(E.getTime() + offset);
    expect(subscriptionPhase("premium", E, now)).toBe(phase);
    expect(effectiveTier("premium", E, now)).toBe(eff);
  });
  it("free / null tier ⇒ free; tier trả phí + expiresAt null ⇒ active", () => {
    expect(subscriptionPhase("free", E, E)).toBe("free");
    expect(subscriptionPhase(null, E, E)).toBe("free");
    expect(subscriptionPhase("ultra", null, E)).toBe("active");
    expect(effectiveTier("ultra", null, E)).toBe("ultra");
  });
  it("graceEndsAt", () => {
    expect(graceEndsAt(E)).toEqual(new Date(E.getTime() + 7 * D));
    expect(graceEndsAt(null)).toBeNull();
  });
});

describe("computeGrant — bảng 3.1", () => {
  const base = { currentMonthly: 99000, purchasedMonthly: 99000, interval: "MONTH", ranks: RANKS };
  it("grace + cùng gói ⇒ RENEW từ hạn cũ: 01/12 → 31/12 (trả ngày 04/12)", () => {
    const r = computeGrant({ ...base, now: new Date("2026-12-04T00:00:00Z"), currentTier: "premium",
      currentExpiresAt: E, purchasedTier: "premium" });
    expect(r).toEqual({ tier: "premium", expiresAt: new Date("2026-12-31T00:00:00Z"), eventType: "RENEW" });
  });
  it("grace + gói cao hơn ⇒ UPGRADE now + 30, không bonus", () => { /* ultra, now 04/12 ⇒ 2027-01-03, "UPGRADE" */ });
  it("grace + gói thấp hơn ⇒ GRANT now + 30", () => { /* current ultra (199000), mua premium ⇒ 2027-01-03, "GRANT" */ });
  it("hết ân hạn (now = E + 7 ngày), caller vẫn truyền tier trả phí ⇒ GRANT now + 30", () => { /* … */ });
  it("tier trả phí + currentExpiresAt null ⇒ GRANT now + term (giữ hành vi cũ)", () => { /* … */ });
});

describe("reminderStageFor — cả hai biên", () => {
  it.each([
    [-7 * D - 1, null], [-7 * D, "T7"], [-3 * D - 1, "T7"], [-3 * D, "T3"],
    [-1 * D - 1, "T3"], [-1 * D, "T1"], [-1, "T1"], [0, "GRACE_START"],
    [6 * D - 1, "GRACE_START"], [6 * D, "GRACE_LAST"], [7 * D - 1, "GRACE_LAST"], [7 * D, null],
  ])("now = E %+d ms ⇒ %s", (offset, stage) => {
    expect(reminderStageFor(E, new Date(E.getTime() + offset))).toBe(stage);
  });
});

describe("shouldSendReminder", () => {
  const OTHER = new Date("2026-11-01T00:00:00Z");
  it.each([
    ["T7", { for: null, stage: null }, true],
    ["T3", { for: E, stage: "T7" }, true],
    ["T7", { for: E, stage: "T7" }, false],          // cùng mốc ⇒ không trùng
    ["T3", { for: E, stage: "T1" }, false],          // không lùi mốc
    ["T7", { for: E, stage: null }, false],          // dữ liệu cũ = đã gửi T7
    ["T3", { for: E, stage: null }, true],
    ["T7", { for: OTHER, stage: "GRACE_LAST" }, true], // hạn đổi ⇒ chu kỳ mới
  ])("%s với %o ⇒ %s", (stage, sent, want) => {
    expect(shouldSendReminder(stage as ExpiryReminderStage, E, sent as never)).toBe(want);
  });
});

describe("renewalPath", () => {
  it("giữ interval hợp lệ, còn lại về MONTH", () => {
    expect(renewalPath("premium", "YEAR")).toBe("/upgrade?plan=premium&interval=YEAR");
    expect(renewalPath("ultra", null)).toBe("/upgrade?plan=ultra&interval=MONTH");
    expect(renewalPath("ultra", "WEEK")).toBe("/upgrade?plan=ultra&interval=MONTH");
  });
});
```

Điền đủ thân các test có `/* … */` theo giá trị trong comment.

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/subscription-core.test.ts`
Expected: FAIL (`subscriptionPhase is not a function`, `effectiveTier` trả `free` ở offset 0).

- [ ] **Step 3: Cài đặt** trong `src/lib/subscription-core.ts`

- `subscriptionPhase`: tier `null`/`"free"` ⇒ `free`; `expiresAt` null ⇒ `active`; `now < expiresAt` ⇒
  `active`; `now < expiresAt + GRACE_DAYS` ⇒ `grace`; còn lại `free`.
- `effectiveTier` = `subscriptionPhase(...) === "free" ? "free" : tier`. Sửa JSDoc: "đọc là free khi hết ân hạn".
- `computeGrant`: bỏ `isActive`. Thứ tự: `purchasedDays` → phase `free` **hoặc** `currentExpiresAt == null`
  ⇒ `GRANT now + term`; cùng gói ⇒ `RENEW currentExpiresAt + term`; phase `grace` và
  `ranks[purchased] < ranks[current]` ⇒ `GRANT now + term`; còn lại nhánh `UPGRADE` hiện có (ở grace
  `remainingDays = 0` nên bonus tự bằng 0). Sửa comment `GrantInput.currentTier`: "effective tier — đang ân
  hạn thì vẫn là gói trả phí".
- `reminderStageFor`: đúng bảng spec 3.1 với `left = expiresAt − now`, `graceLeft = graceEndsAt − now`.
- `shouldSendReminder`: `sent.for` null hoặc khác `expiresAt` ⇒ `true`; ngược lại so hạng với
  `sent.stage ?? "T7"`, chỉ `true` khi hạng mới lớn hơn.
- `renewalPath`: interval hợp lệ khi là key của `TERM_DAYS`; `encodeURIComponent(planKey)`.

- [ ] **Step 4: Chạy lại test lõi, thấy xanh**

Run: `npx vitest run src/lib/subscription-core.test.ts` → PASS.

- [ ] **Step 5: Chạy toàn bộ vitest, sửa fixture cũ**

Run: `npx vitest run`
Test nào đỏ vì fixture dùng "hết hạn hôm qua" để mang nghĩa free: **dời fixture** về ≥ 8 ngày trước
(`Date.now() - 8 * DAY`), **không** đổi assertion. Test nào khẳng định đúng ngữ nghĩa cũ "hết hạn là free
ngay" (vd. trong `subscription-core.test.ts`) thì đổi sang biên mới. Ghi danh sách file đã sửa vào báo cáo.
Expected: PASS toàn bộ (trừ flake đã biết trong `QuizEditor`/`CourseEditor`).

- [ ] **Step 6: Commit**

```bash
git add src/lib/subscription-core.ts src/lib/subscription-core.test.ts <các test đã dời fixture>
git commit -m "feat(subscription): 7 ngày ân hạn trong lõi thuần, computeGrant tính gia hạn từ hạn cũ (D-471)"
```

---

### Task 2: Schema + migration cột `expiryReminderStage`

**Files:**

- Modify: `prisma/schema.prisma` (model `User` dòng ~76; thêm enum)
- Create: `prisma/migrations/20261126120000_expiry_reminder_stage/migration.sql`
- Modify: `src/lib/subscription.ts` (4 chỗ `expiryReminderFor: null`: ~78, ~140, ~235, ~278),
  `src/lib/auth-server.ts` (~495)
- Test: `src/lib/subscription.test.ts` (~423, ~467, ~546), `src/lib/auth-server.test.ts` (~911, ~947)

**Interfaces — Produces:** Prisma enum `ExpiryReminderStage` (giá trị trùng union ở Task 1), cột
`User.expiryReminderStage ExpiryReminderStage?`.

- [ ] **Step 1: Đổi kỳ vọng test trước** — mọi `data` đang có `expiryReminderFor: null` trong 5 chỗ test trên
      thêm `expiryReminderStage: null`.
- [ ] **Step 2:** `npx vitest run src/lib/subscription.test.ts src/lib/auth-server.test.ts` → FAIL.
- [ ] **Step 3: Schema**

```prisma
enum ExpiryReminderStage {
  T7
  T3
  T1
  GRACE_START
  GRACE_LAST

  @@schema("littlehouse")
}
```

Trong `User`, sửa comment dòng `expiryReminderFor` thành `// expiry date the last reminder was sent for
(dedupe, D-471)` và thêm ngay dưới:
`expiryReminderStage    ExpiryReminderStage? // mốc nhắc cuối cùng đã gửi cho expiryReminderFor (D-471)`.

- [ ] **Step 4: Migration** (nguyên văn)

```sql
-- D-471: mốc nhắc gia hạn cuối cùng đã gửi cho users.expiryReminderFor. Additive only, cột nullable.
-- CreateEnum
CREATE TYPE "littlehouse"."ExpiryReminderStage" AS ENUM ('T7', 'T3', 'T1', 'GRACE_START', 'GRACE_LAST');

-- AlterTable
ALTER TABLE "littlehouse"."users" ADD COLUMN "expiryReminderStage" "littlehouse"."ExpiryReminderStage";
```

Kiểm timestamp sort sau thư mục mới nhất (`20261125130000_*`). **Không** chạy `db:migrate:deploy`.

- [ ] **Step 5:** `npm run db:generate`, rồi thêm `expiryReminderStage: null` cạnh mọi
      `expiryReminderFor: null` ở `subscription.ts` và `auth-server.ts`.
- [ ] **Step 6:** Test Step 2 → PASS; `npx tsc --noEmit -p .` sạch.
- [ ] **Step 7: Commit** — `feat(subscription): cột users.expiryReminderStage + migration (D-471)`.

---

### Task 3: Câu chữ dùng chung + template email

**Files:**

- Create: `src/lib/subscription-reminder-copy.ts`, `src/lib/subscription-reminder-copy.test.ts`
- Modify: `src/i18n/messages/vi.ts` + `en.ts` (`notifications.expiry`, dòng ~905),
  `src/lib/email/templates.ts` (cạnh `ownerTransferInviteEmail` ~623), `src/lib/email/templates.test.ts`

**Interfaces:**

- Consumes: `ExpiryReminderStage` (Task 1).
- Produces:

```ts
// subscription-reminder-copy.ts — thuần, không "server-only"
export type ExpiryNoticeStage = ExpiryReminderStage | "EXPIRED";
export interface ExpiryUsage { seatsUsed: number; freeSeatLimit: number; privateCourses: number }
export interface ExpiryCopyInput {
  stage: ExpiryNoticeStage;
  tierName: string;        // tier.toUpperCase(), như cron cũ
  expiresAt: Date;
  graceEndsAt: Date;
  usage?: ExpiryUsage | null;
}
type ExpiryMessages = (typeof vi)["notifications"]["expiry"];
export function formatVnDate(d: Date): string;
export function expiryCopy(input: ExpiryCopyInput, m: ExpiryMessages): { title: string; body: string; usage: string | null };
/** title/body dạng "vi / en"; body nối thêm câu usage (nếu có) sau một dấu cách. */
export function buildExpiryNotification(input: ExpiryCopyInput): { title: string; body: string };

// templates.ts
export function subscriptionExpiryEmail(
  to: string,
  input: ExpiryCopyInput & { name: string; url: string },
  brand?: BrandConfig, // mặc định getBrand()
): EmailMessage;
```

- [ ] **Step 1: i18n** — thay khối `notifications.expiry` (vi nguyên văn; en là bản dịch tương đương):

```ts
expiry: {
  title: "Gói {tier} sắp hết hạn",
  body: "Gói {tier} hết hạn ngày {date}. Gia hạn để giữ nguyên quyền lợi.",
  graceStartTitle: "Gói {tier} đã hết hạn",
  graceStartBody:
    "Gói đã hết hạn ngày {date}. Bạn vẫn giữ quyền lợi đến hết {graceEnd}. Sau ngày đó tài khoản chuyển về Free.",
  graceLastTitle: "Hôm nay là ngày cuối giữ quyền lợi gói {tier}",
  graceLastBody: "Ngày cuối giữ quyền lợi. Từ ngày mai tài khoản chuyển về Free.",
  expiredTitle: "Tài khoản đã chuyển về gói Free",
  expiredBody:
    "Tài khoản đã chuyển về Free. Dữ liệu, khoá học và học viên hiện có vẫn giữ nguyên. Gia hạn bất kỳ lúc nào để mở lại tính năng.",
  usage:
    "Hiện bạn có {seatsUsed} học viên trong lớp (gói Free cho {freeSeatLimit}) và {privateCourses} khoá riêng tư. Khi về Free, học viên hiện có vẫn ở lại nhưng bạn không nhận thêm được.",
},
```

- [ ] **Step 2: Test đỏ cho module câu chữ** (`subscription-reminder-copy.test.ts`)

- `formatVnDate(new Date("2026-11-30T20:00:00Z"))` = `"01/12/2026"`.
- `it.each` 6 mốc × `vi`/`en`: `T7`/`T3`/`T1` dùng `title`/`body`; `GRACE_START` → `graceStart*`;
  `GRACE_LAST` → `graceLast*`; `EXPIRED` → `expired*`. Mỗi kết quả **không còn** ký tự `{`.
- `GRACE_START` với `expiresAt = E`, `graceEndsAt = E + 7d` ⇒ body chứa `"01/12/2026"` và `"08/12/2026"`.
- Usage `{ seatsUsed: 40, freeSeatLimit: 15, privateCourses: 0 }` ⇒ `usage` chứa `"40"` và `"15"`;
  `{ 5, 15, 2 }` ⇒ có usage; `{ 5, 15, 0 }` ⇒ `null`; `usage` vắng ⇒ `null`.
- `buildExpiryNotification` ⇒ `title` khớp `/^Gói PREMIUM sắp hết hạn \/ .+PREMIUM/`, body chứa `" / "`.

- [ ] **Step 3: Test đỏ cho template** (thêm vào `templates.test.ts`)

- `T7`, `expiresAt = 2026-11-30T20:00:00Z`, `url = "https://app.test/upgrade?plan=premium&interval=MONTH"`:
  `subject` chứa `brand.email.name` và `"sắp hết hạn"`; `html` chứa `"01/12/2026"` và `url`; `text` chứa `url`.
- `name = '<img src=x onerror=alert(1)>'` ⇒ `html` chứa `"&lt;img"`, không chứa `"<img src=x"`.
- Usage `{40, 15, 2}` ⇒ `html` chứa `"40 học viên"`; usage `{5, 15, 0}` ⇒ không chứa `"học viên trong lớp"`.
- `EXPIRED` ⇒ `html` chứa `"Tài khoản đã chuyển về gói Free"`.
- Pháp lý — `it.each` cả 6 mốc: `html` và `text` **không** chứa `"/pricing"`, `"giảm giá"`, `"khuyến mãi"`.

- [ ] **Step 4:** `npx vitest run src/lib/subscription-reminder-copy.test.ts src/lib/email/templates.test.ts` → FAIL.
- [ ] **Step 5: Cài đặt**

- Copy module: một helper nội bộ thay **mọi** `{key}` (replaceAll); chọn key theo bảng ở Step 2.
- Template theo khuôn `ownerTransferInviteEmail`: `subject = [${brand.email.name}] ${copy.title}` (bản vi);
  `layout({ heading: copy.title, intro: "Chào <strong>${escapeHtml(name)}</strong>,<br>" + copy.body (+
  "<br><br>" + copy.usage nếu có), cta: { label: "Gia hạn gói", url }, outro: "Bạn nhận email này vì tài
  khoản của bạn có gói dịch vụ trả phí.", footnote: "© ${brand.email.name}", fallbackLabel: "Hoặc mở liên
  kết này:", brandName, brandPrimary: brand.ramps.primary[600] })`; `text` = body + usage + url.

- [ ] **Step 6:** Test Step 4 → PASS; `npm run test:i18n` → PASS.
- [ ] **Step 7: Commit** — `feat(subscription): câu chữ nhắc theo mốc + email subscriptionExpiryEmail (D-471)`.

---

### Task 4: Số liệu cả lô + gửi nhắc (`subscription-reminders.ts`)

**Files:**

- Modify: `src/lib/class-seats.ts` (thêm hàm cạnh `listOverSeatOwnerIds` ~235), `src/lib/class-seats.test.ts`
- Create: `src/lib/subscription-reminders.ts`, `src/lib/subscription-reminders.test.ts`

**Interfaces:**

- Consumes: Task 1 (`GRACE_DAYS`, `addDays`, `graceEndsAt`, `reminderStageFor`, `shouldSendReminder`,
  `renewalPath`), Task 3 (`buildExpiryNotification`, `subscriptionExpiryEmail`, `ExpiryUsage`,
  `ExpiryNoticeStage`), `getLimitForTier` + `FEATURES.MAX_ACTIVE_STUDENTS`, `sendEmail`, `getBrand`.
- Produces:

```ts
// class-seats.ts
/** Số học viên chiếm ghế (lớp MANAGED + ACTIVE) theo chủ khoá. ownerIds rỗng ⇒ Map rỗng, không query. */
export async function countSeatsByOwner(ownerIds: string[]): Promise<Map<string, number>>;

// subscription-reminders.ts — import "server-only" đầu file
export const EXPIRY_RECIPIENT_SELECT: {
  id: true; tier: true; tierExpiresAt: true; email: true; name: true;
  role: true; brandId: true; isDemo: true; emailVerified: true;
};
export interface ExpiryRecipient {
  id: string; tier: string | null; tierExpiresAt: Date | null; email: string; name: string;
  role: string | null; brandId: string | null; isDemo: boolean; emailVerified: boolean;
}
export interface ExpiryContext { renewPath: string; usage: ExpiryUsage | null }
/** userId → interval của Order PAID mới nhất có planKey = tier hiện tại (P2). Một query. */
export async function latestRenewIntervals(users: { id: string; tier: string | null }[]): Promise<Map<string, string>>;
/** Tối đa 4 query cho cả lô, bất kể số user. usage chỉ cho role "teacher". */
export async function loadExpiryContext(users: ExpiryRecipient[]): Promise<Map<string, ExpiryContext>>;
/** false khi isDemo / chưa verify / sendEmail ném lỗi (lỗi chỉ log user.id). */
export async function deliverExpiryEmail(user: ExpiryRecipient, stage: ExpiryNoticeStage, ctx: ExpiryContext): Promise<boolean>;
export async function sendExpiryReminders(now: Date): Promise<{ reminderCount: number; reminderEmailCount: number }>;
```

- [ ] **Step 1: Test đỏ `countSeatsByOwner`** (`class-seats.test.ts`): `[]` ⇒ Map rỗng và
      `prisma.enrollment.groupBy` không được gọi; hai lớp của owner A (3 + 2) + một lớp của owner B (4) ⇒
      `A → 5, B → 4`; `groupBy` được gọi với `where.class` = `{ kind: "MANAGED", status: "ACTIVE", course:
      { ownerId: { in: ["A", "B"] } } }`.
- [ ] **Step 2: Test đỏ `subscription-reminders.test.ts`** (mock `@/lib/prisma` = `prismaMock`,
      `@/lib/email` → `sendEmail: vi.fn()`, `@/lib/entitlements` → `getLimitForTier` trả `15`,
      `@/lib/class-seats` → `countSeatsByOwner`; `NOW = 2026-12-01T02:00:00Z`; `$transaction` chạy
      callback với `prismaMock`)

`loadExpiryContext`:

- 3 user (2 teacher, 1 student) ⇒ `order.findMany`, `course.groupBy`, `countSeatsByOwner`,
  `getLimitForTier` mỗi hàm **đúng 1 lần**; student có `usage: null`; teacher có `{ seatsUsed, freeSeatLimit: 15, privateCourses }`.
- Order mới nhất của teacher A là `YEAR` ⇒ `renewPath = "/upgrade?plan=premium&interval=YEAR"`; user
  không có order ⇒ `interval=MONTH`.
- Chỉ student ⇒ không gọi `countSeatsByOwner` / `course.groupBy`.

`sendExpiryReminders` — mỗi case kiểm **kết quả quan sát được** (thông báo, ghi DB, email, số đếm):

| Case | Dữ liệu user | Kỳ vọng |
| --- | --- | --- |
| mốc T3 lần đầu | hết hạn sau 2 ngày, `for = null` | 1 `notification.create` (`type: "TRANSACTIONAL"`, `audience: "USER"`, `ctaUrl` = renewPath); `user.updateMany` data `{ expiryReminderFor: E, expiryReminderStage: "T3" }`; 1 email; `{ reminderCount: 1, reminderEmailCount: 1 }` |
| chạy lại cùng ngày | `for = E`, `stage = "T3"` | không thông báo, không email, `{0, 0}` |
| dữ liệu cũ | hết hạn sau 5 ngày, `for = E`, `stage = null` | không gửi `T7` |
| đã gia hạn | `for = OLD`, `stage = "GRACE_LAST"`, hết hạn sau 6 ngày | gửi `T7` |
| gia hạn xa trong lúc chạy | hết hạn sau 40 ngày (DB trả về do mock) | `reminderStageFor` = null ⇒ không gửi |
| ân hạn | hết hạn 2 ngày trước | title chứa `"đã hết hạn"` (`GRACE_START`) |
| demo | `isDemo: true` | thông báo có, `sendEmail` không gọi, `{1, 0}` |
| chưa verify | `emailVerified: false` | như demo |
| email lỗi | `sendEmail` rejects | thông báo có, hàm resolve, `{1, 0}` |
| cron chồng nhau (P4) | `user.updateMany` trả `{ count: 0 }` | **không** `notification.create`, không email, `{0, 0}` |
| lỗi một user | user 1 làm `$transaction` ném lỗi | user 2 vẫn được gửi |

Thêm một test hình dạng query: `user.findMany` nhận `where` =
`{ tier: { not: "free" }, tierExpiresAt: { gt: NOW − 7d, lte: NOW + 7d } }`.

- [ ] **Step 3:** `npx vitest run src/lib/class-seats.test.ts src/lib/subscription-reminders.test.ts` → FAIL.
- [ ] **Step 4: Cài đặt**

- `countSeatsByOwner`: cùng cách `listOverSeatOwnerIds` (groupBy `classId` → `class.findMany` lấy
  `course.ownerId` → cộng dồn), lọc thêm `course.ownerId in`.
- `latestRenewIntervals`: `order.findMany({ where: { status: "PAID", OR: users.map(u => ({ userId: u.id,
  planKey: u.tier })) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], distinct: ["userId"], select:
  { userId: true, interval: true } })`; bỏ user `tier` null/free khỏi `OR`; danh sách rỗng ⇒ Map rỗng.
- `loadExpiryContext`: `Promise.all` của `latestRenewIntervals`, `countSeatsByOwner(teacherIds)`,
  `course.groupBy({ by: ["ownerId"], where: { visibility: "PRIVATE", ownerId: { in: teacherIds } },
  _count: { _all: true } })`, `getLimitForTier("free", FEATURES.MAX_ACTIVE_STUDENTS)`; bỏ hai query giữa
  khi không có teacher.
- `deliverExpiryEmail`: origin = `(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "")`
  (như `courses/[id]/transfer/route.ts`); brand = `getBrand(user.brandId)`.
- `sendExpiryReminders`: query ở Step 2 (select `EXPIRY_RECIPIENT_SELECT` + `expiryReminderFor` +
  `expiryReminderStage`) → lọc `reminderStageFor` + `shouldSendReminder` → `loadExpiryContext(due)` →
  mỗi user trong `try`: transaction gồm compare-and-set **trước**

  ```ts
  const { count } = await tx.user.updateMany({
    where: { id: u.id, tierExpiresAt: u.tierExpiresAt, expiryReminderFor: u.expiryReminderFor,
             expiryReminderStage: u.expiryReminderStage },
    data: { expiryReminderFor: u.tierExpiresAt, expiryReminderStage: stage },
  });
  if (count === 0) return false;
  // rồi tx.notification.create(...)
  ```

  sau commit mới `deliverExpiryEmail`. `catch` ⇒ `console.error("[subscription] reminder failed for user", u.id, err)`.

- [ ] **Step 5:** Test Step 3 → PASS.
- [ ] **Step 6: Commit** — `feat(subscription): nhắc gia hạn nhiều mốc, số liệu cả lô, email sau commit (D-471)`.

---

### Task 5: Hạ gói sau ân hạn + thông báo `EXPIRED`; cron mỏng

**Files:**

- Modify: `src/lib/subscription.ts` (`expireDueSubscriptions` ~258), `src/app/api/cron/subscriptions/route.ts`
- Test: `src/lib/subscription.test.ts`, `src/app/api/cron/subscriptions/route.test.ts`

**Interfaces:**

- Consumes: Task 4 (`EXPIRY_RECIPIENT_SELECT`, `loadExpiryContext`, `deliverExpiryEmail`,
  `sendExpiryReminders`), Task 3 (`buildExpiryNotification`).
- Produces:

```ts
export async function expireDueSubscriptions(now?: Date): Promise<{ expiredCount: number; expiredEmailCount: number }>;
// GET /api/cron/subscriptions → { success, expiredCount, expiredEmailCount, reminderCount, reminderEmailCount }
```

- [ ] **Step 1: Test đỏ `expireDueSubscriptions`** (mock `@/lib/subscription-reminders`:
      `loadExpiryContext` trả Map có `renewPath`, `deliverExpiryEmail` trả `true`; `findMany` dùng
      `mockImplementation` lọc một mảng trong bộ nhớ theo `where.tierExpiresAt.lt`, để biên được kiểm bằng
      hành vi):

- user A hết hạn 3 ngày, user B hết hạn 7 ngày + 1 phút ⇒ chỉ B bị hạ: `{ expiredCount: 1, expiredEmailCount: 1 }`.
- `updateMany` của B có `where.tierExpiresAt = { lt: NOW − 7d }` và data
  `{ tier: "free", tierExpiresAt: null, tierStartedAt: null, expiryReminderFor: null, expiryReminderStage: null }`.
- B có `subscriptionEvent.create` type `EXPIRE` **và** `notification.create` trong cùng transaction, title
  chứa `"Free"`, `ctaUrl` = renewPath; `deliverExpiryEmail` gọi với stage `"EXPIRED"`.
- `deliverExpiryEmail` trả `false` (demo/lỗi) ⇒ `{ 1, 0 }`, hàm không ném.
- `updateMany` trả `count: 0` (đã gia hạn giữa chừng) ⇒ không event, không thông báo, không email, `{ 0, 0 }`.
- Không user nào đến hạn ⇒ không gọi `loadExpiryContext`.

- [ ] **Step 2: Test đỏ route** — mock thêm `@/lib/subscription-reminders` (`sendExpiryReminders`).
      `expireDueSubscriptions` trả `{ expiredCount: 4, expiredEmailCount: 3 }`, `sendExpiryReminders` trả
      `{ reminderCount: 2, reminderEmailCount: 1 }` ⇒ body `toEqual({ success: true, expiredCount: 4,
      expiredEmailCount: 3, reminderCount: 2, reminderEmailCount: 1 })`; hai hàm nhận **cùng một** `Date`.
      Bỏ test "sends a reminder…" cũ (logic đã chuyển sang lib). Giữ nguyên 3 test 401/500.
- [ ] **Step 3:** `npx vitest run src/lib/subscription.test.ts src/app/api/cron/subscriptions/route.test.ts` → FAIL.
- [ ] **Step 4: Cài đặt**

- `expireDueSubscriptions`: `cutoff = addDays(now, -GRACE_DAYS)` dùng cho **cả** `findMany` và
  `updateMany`; select `EXPIRY_RECIPIENT_SELECT`; `loadExpiryContext(due)` một lần trước vòng lặp; trong
  transaction sau event: `tx.notification.create` với `buildExpiryNotification({ stage: "EXPIRED", tierName,
  expiresAt: u.tierExpiresAt, graceEndsAt: graceEndsAt(u.tierExpiresAt), usage })`; sau commit:
  `refreshUserSessionCache` rồi `deliverExpiryEmail`. Sửa JSDoc: "hạ user hết ân hạn".
- Route: `const now = new Date()` → gọi hai hàm → trả JSON 5 khoá. Bỏ import `vi`/`en`.

- [ ] **Step 5:** Test Step 3 → PASS.
- [ ] **Step 6: Commit** — `feat(subscription): cron chỉ hạ gói sau 7 ngày ân hạn, báo + email khi về Free (D-471)`.

---

### Task 6: Checkout, hạ gói, trang `/upgrade` ở phase ân hạn

**Files:**

- Modify: `src/app/api/payments/checkout/route.ts:44-53`, `src/lib/subscription.ts` (`downgradeByCredit` ~108),
  `src/app/upgrade/page.tsx:65-71`, `src/app/upgrade/UpgradeForm.tsx` (`getFriendlyError` ~108),
  `src/i18n/messages/vi.ts` + `en.ts` (`errors.subscription`, dòng ~218)
- Test: `src/app/api/payments/checkout/route.test.ts`, `src/app/api/payments/downgrade/route.test.ts`,
  `src/lib/subscription.test.ts`, `src/app/upgrade/UpgradeForm.test.tsx`
- Create: `src/app/upgrade/page.test.tsx`

**Interfaces:** Consumes `subscriptionPhase` (Task 1). Produces mã lỗi
`DomainError("errors.subscription.downgradeInGrace", 409)`.

- [ ] **Step 1: Test đỏ**

- Checkout: session `{ tier: "ultra", tierExpiresAt: now − 2d }` mua `premium` ⇒ 200, `order.create` được
  gọi; `{ tier: "ultra", tierExpiresAt: now + 10d }` mua `premium` ⇒ 400 `INVALID_TRANSITION`.
- `applySubscriptionForOrder` (`vi.setSystemTime(new Date("2026-12-04T00:00:00Z"))`, user hết hạn
  `2026-12-01`): order `premium`/`MONTH` khi user `premium` ⇒ `user.update` data `tierExpiresAt =
  2026-12-31T00:00:00Z`, `tierStartedAt` giữ giá trị cũ, event `RENEW`; order `ultra` ⇒ `2027-01-03`,
  `UPGRADE`; user `ultra`, order `premium` ⇒ `2027-01-03`, `GRANT`, `tierStartedAt = now`.
- `downgradeByCredit` user ở ân hạn ⇒ reject `DomainError` message `"errors.subscription.downgradeInGrace"`,
  `status 409`; `user.update` không gọi. Route downgrade ⇒ 409, `body.error = "errors.subscription.downgradeInGrace"`.
- `page.test.tsx` (mock `./UpgradeForm` thành component ghi lại props, mock `@/lib/auth`, `@/lib/prisma`,
  `@/lib/subscription` `getPlanContext`, `@/lib/discounts`, `@/brands/server`, `@/i18n/server`):
  user `ultra` ân hạn + `?plan=premium` ⇒ `prorationPreview.isDowngrade === false`, `bonusDays === 0`,
  `newExpiresAt` = now + 30d; user `ultra` còn hạn + `?plan=premium` ⇒ `isDowngrade === true`; user
  `premium` ân hạn + `?plan=premium` ⇒ `newExpiresAt` = hạn cũ + 30d.
- `UpgradeForm`: API trả 409 `{ error: "errors.subscription.downgradeInGrace" }` ⇒ hiện chữ i18n, không
  hiện key thô.

- [ ] **Step 2:** Chạy các file test trên → FAIL.
- [ ] **Step 3: Cài đặt**

- Checkout: `const phase = subscriptionPhase(user.tier, user.tierExpiresAt, now)`; chặn
  `INVALID_TRANSITION` chỉ khi `phase !== "grace" && targetRank < currentRank`.
- `downgradeByCredit`: sau kiểm `curTier === "free"`, trước kiểm rank:
  `if (subscriptionPhase(user.tier, user.tierExpiresAt, now) === "grace") throw new DomainError("errors.subscription.downgradeInGrace", 409);`
  Comment một dòng: ngày còn lại = 0, cho đi tiếp thì gói mới lại được 7 ngày ân hạn.
- `upgrade/page.tsx`: `isDowngrade = targetRank < userRank && phase !== "grace"`.
- `UpgradeForm`: thêm `case "errors.subscription.downgradeInGrace": return t(code);`.
- i18n `errors.subscription.downgradeInGrace` — vi: "Gói của bạn đang trong 7 ngày ân hạn nên không đổi
  sang gói thấp hơn bằng số ngày còn lại được. Hãy mua gói mới."; en: "Your plan is in its 7-day grace
  period, so it can't be switched to a cheaper plan using remaining days. Please buy a new plan instead."

- [ ] **Step 4:** Test → PASS; `npm run test:i18n` → PASS.
- [ ] **Step 5: Commit** — `feat(subscription): checkout cho mua gói thấp hơn khi ân hạn, chặn hạ gói bằng ngày còn lại (D-471)`.

---

### Task 7: Chỗ đọc hạn không qua `effectiveTier` — 3 route upload, admin overview, kiểm kê

**Files:**

- Modify: `src/app/api/media/audio-upload-url/route.ts:80`, `src/app/api/media/upload-image/route.ts:39`,
  `src/app/api/media/video/create/route.ts:65`, `src/lib/admin-overview.ts:169`
- Test: ba `route.test.ts` cạnh từng route, `src/lib/admin-overview.test.ts`

- [ ] **Step 1: Test đỏ — upload** (session `{ role: "teacher", tier: "ultra", tierExpiresAt: now − 8d }`,
      không `courseId`). Mock downstream **theo tier** để kiểm bằng kết quả:

- `video/create`: `getLimitForTier` = `tier === "free" ? 0 : 2048` ⇒ 403 `"Video upload is not available on your plan"`.
  Đối chứng: `tierExpiresAt = now − 3d` (ân hạn) ⇒ qua cổng dung lượng.
- `audio-upload-url` và `upload-image`: `assertStorageWithin` mock ném `FeatureError` khi
  `ownerTier === "free"` ⇒ 403. Đối chứng ân hạn ⇒ không ném.

- [ ] **Step 2:** Chạy ba file test → FAIL (route đang truyền `"ultra"`). Ghi output đỏ vào báo cáo.
- [ ] **Step 3:** Ba route: thay `user.tier` bằng `effectiveTier(user.tier, user.tierExpiresAt, new Date())`
      (`effectiveTier` đã import ở audio/video; thêm import ở upload-image).
- [ ] **Step 4: Test đỏ — admin overview** (`vi.setSystemTime(NOW)`): lời gọi `prisma.user.count` có
      `where.tier = { not: "free" }` nhận `tierExpiresAt.lt` = `NOW − 8 ngày`
      (`paidPastExpiryDays` 1 + `GRACE_DAYS` 7). Chạy → FAIL.
- [ ] **Step 5:** `paidPastExpiryCutoff = new Date(nowMs - (ADMIN_SIGNAL_THRESHOLDS.paidPastExpiryDays + GRACE_DAYS) * D)`.
- [ ] **Step 6:** Mọi test Task 7 → PASS.
- [ ] **Step 7: Kiểm kê** — `git grep -n "tierExpiresAt" -- src scripts`. Ghi vào báo cáo một bảng: mọi
      chỗ so `tierExpiresAt` với thời điểm hiện tại mà **không** qua `effectiveTier`/`subscriptionPhase`,
      kèm cách xử lý (đã sửa / chỉ hiển thị / không cần). Chỗ nào chưa có trong plan và đổi hành vi ⇒
      dừng, hỏi controller.
- [ ] **Step 8: Commit** — `fix(subscription): route upload và tín hiệu admin tính hạn có ân hạn (D-471)`.

---

### Task 8: Test vai D-213 khi chủ khoá đang ân hạn / đã hết ân hạn

Task này không sửa code sản phẩm: nó ghim hành vi Task 1 tạo ra. Test xanh ngay ⇒ chứng minh đỏ bằng
đột biến tạm `GRACE_DAYS = 0` (chạy, thấy đỏ, hoàn tác).

**Files:**

- Test: `src/app/api/courses/[id]/sessions/route.test.ts`, `src/lib/class-invite-service.test.ts`

- [ ] **Step 1: Sessions route** — describe mới `"Ân hạn chủ khoá — đủ vai (D-471)"`.
      `mockedRequireFeatureForTier.mockImplementation(async (tier) => { if (tier !== "ultra") throw new AuthError(403, "Forbidden"); })`.
      `prismaMock.course.findUnique` trả `owner: { tier: "ultra", tierExpiresAt: GRACE }` với `GRACE = now − 3d`:

- (a) chủ khoá `{ id: "t1", role: "teacher" }` ⇒ 201.
- (b) trợ giảng ACCEPTED `{ id: "co1", role: "teacher" }` (requirePermission resolve ctx co1) ⇒ 201.
- Một test so sánh: chạy (a) và (b) ⇒ `expect(statusA).toBe(statusB)`.
- (d) admin ⇒ 201, `requireFeatureForTier` không gọi.
- Lặp (a)(b) với `tierExpiresAt = now − 8d` ⇒ cả hai 403, `liveSession.create` không gọi; admin vẫn 201.

- [ ] **Step 2: `acceptClassInvite`** — `assertSeatsAvailable` mock:
      `async ({ ownerTier }) => { if (ownerTier === "free") throw new DomainError("CLASS_FULL", 403); }`.
      (c) owner `{ tier: "premium", tierExpiresAt: now − 3d, bonusSeats: 0, bonusSeatsExpiresAt: null }` ⇒
      resolve `{ classId, courseId }`; `tierExpiresAt = now − 8d` ⇒ reject `CLASS_FULL`.
- [ ] **Step 3:** Chạy hai file → PASS; đột biến `GRACE_DAYS = 0` → các case ân hạn FAIL; hoàn tác → PASS.
- [ ] **Step 4: Commit** — `test(subscription): ghim quyền lợi ân hạn cho chủ khoá, trợ giảng, học viên, admin (D-471)`.

---

### Task 9: Thẻ gói ở `/account` — `account-ticket` + `PlanTicket`

**Files:**

- Modify: `src/lib/account-ticket.ts`, `src/app/account/components/PlanTicket.tsx`,
  `src/i18n/messages/vi.ts` + `en.ts` (`account.payment`)
- Test: `src/lib/account-ticket.test.ts`, `src/app/account/components/PlanTicket.test.tsx`

**Interfaces:**

- Consumes: `subscriptionPhase`, `graceEndsAt`, `renewalPath` (Task 1).
- Produces — thêm vào `AccountTicketData`:

```ts
phase: SubscriptionPhase;
graceEndsAt: string | null; // ISO; null khi free hoặc không có hạn
renewUrl: string | null;    // renewalPath(planKey, interval của lastPaidPeriod); null khi free
```

- [ ] **Step 1: Test đỏ**

- `account-ticket`: user `premium` hết hạn 3 ngày, order mới nhất `YEAR` ⇒ `phase: "grace"`,
  `planKey: "premium"`, `graceEndsAt` = ISO của hạn + 7d, `renewUrl: "/upgrade?plan=premium&interval=YEAR"`;
  còn hạn 30 ngày ⇒ `phase: "active"`; hết hạn 8 ngày ⇒ `phase: "free"`, `renewUrl: null`,
  `tierExpiresAt: null`. Student trả phí ⇒ `renewUrl` có (order được tra), `period` vẫn `null`.
- `PlanTicket`: `phase: "grace"` ⇒ có `role="alert"` chứa ngày hết hạn và ngày hết ân hạn; nút "Gia hạn"
  có `href = data.renewUrl`. `active` > 7 ngày ⇒ không alert. `active` ≤ 7 ngày ⇒ không alert, dòng hạn
  vẫn `tone="warning"` như cũ. `free` ⇒ không alert.

- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3: Cài đặt**

- `getAccountTicketData`: gọi `lastPaidPeriod(userId, planKey)` khi `!isFree` (mọi vai); `period` trả ra
  vẫn chỉ khi `wantsPeriod`. Tính `phase`, `graceEndsAt`, `renewUrl`.
- `PlanTicket`, nhánh `variant === "paid"`: khi `data.phase === "grace"`, phần tử đầu của `stub` là
  `<ModernAlert severity="warning">{t("account.payment.graceAlert", { date, graceEnd })}</ModernAlert>`
  (ngày qua `formatDate(..., locale)`). Nút renew sẵn có đổi `href` thành
  `data.renewUrl ?? \`/upgrade?plan=${data.planKey}\`` — không thêm nút thứ hai.
- i18n `account.payment.graceAlert` — vi: "Gói đã hết hạn ngày {date}. Bạn vẫn giữ quyền lợi đến hết
  {graceEnd}."; en: "Your plan expired on {date}. You keep its benefits until the end of {graceEnd}."

- [ ] **Step 4:** Test → PASS; `npm run test:i18n` → PASS.
- [ ] **Step 5: Commit** — `feat(account): thẻ gói báo ân hạn, nút gia hạn đúng kỳ (D-471)`.

---

### Task 10: Banner gia hạn ở `/teach`

**Files:**

- Modify: `src/lib/subscription.ts` (thêm `getSubscriptionStatus`), `src/app/teach/page.tsx:47-53`,
  `src/app/teach/components/today/TeacherToday.tsx`, `src/i18n/messages/vi.ts` + `en.ts` (`teach.today`)
- Create: `src/app/teach/components/today/SubscriptionBanner.tsx`, `SubscriptionBanner.test.tsx`
- Test: `src/lib/subscription.test.ts`, `src/app/teach/page.test.tsx`,
  `src/app/teach/components/today/TeacherToday.test.tsx`

**Interfaces:**

- Consumes: Task 1 (`subscriptionPhase`, `graceEndsAt`, `renewalPath`, `GRACE_DAYS`), Task 4 (`latestRenewIntervals`).
- Produces:

```ts
// subscription.ts
export interface SubscriptionStatus {
  phase: SubscriptionPhase;
  tier: string;               // "free" khi phase free
  expiresAt: string | null;   // ISO
  graceEndsAt: string | null; // ISO
  expiringSoon: boolean;      // phase "active" && expiresAt − now ≤ 7 ngày
  renewUrl: string | null;    // null khi phase free
}
export async function getSubscriptionStatus(userId: string, now?: Date): Promise<SubscriptionStatus>;

// SubscriptionBanner.tsx ("use client")
export default function SubscriptionBanner(props: { status: SubscriptionStatus | null }): JSX.Element | null;
// TeacherToday: thêm prop tuỳ chọn `subscription?: SubscriptionStatus | null`
```

- [ ] **Step 1: Test đỏ `getSubscriptionStatus`** (đọc DB, không đọc session): ân hạn ⇒ `phase: "grace"`,
      `expiringSoon: false`, `renewUrl` có interval từ `latestRenewIntervals`; còn 5 ngày ⇒ `active`,
      `expiringSoon: true`; còn 30 ngày ⇒ `expiringSoon: false`; `tier: "ultra", tierExpiresAt: null` ⇒
      `active`, `expiringSoon: false`, `graceEndsAt: null`; hết hạn 8 ngày ⇒ `phase: "free"`, `renewUrl:
      null`; user không tồn tại ⇒ trạng thái free, không ném.
- [ ] **Step 2: Test đỏ component** (`SubscriptionBanner.test.tsx`): `null` ⇒ không render gì; `active`,
      `expiringSoon: false` ⇒ không gì; `active`, `expiringSoon: true` ⇒ `role="alert"` chứa ngày hết hạn,
      link "Gia hạn" `href = renewUrl`; `grace` ⇒ `role="alert"` chứa ngày hết hạn + ngày hết ân hạn;
      `free` ⇒ không gì. `TeacherToday.test.tsx`: truyền status ân hạn ⇒ banner hiện ở **cả** hai nhánh
      `hasCourses: true` và `false`. `page.test.tsx`: mock `@/lib/subscription` `getSubscriptionStatus` trả
      ân hạn ⇒ trang có chữ banner.
- [ ] **Step 3:** Chạy → FAIL.
- [ ] **Step 4: Cài đặt**

- `getSubscriptionStatus`: `prisma.user.findUnique({ where: { id }, select: { tier: true, tierExpiresAt: true } })`
  → phase → nếu không free: `latestRenewIntervals([{ id, tier }])` → `renewalPath`.
- `SubscriptionBanner`: `grace` ⇒ `ModernAlert severity="error"` + `t("teach.today.subscription.grace", { date, graceEnd })`;
  `expiringSoon` ⇒ `severity="warning"` + `t("teach.today.subscription.expiringSoon", { date })`; kèm
  `ModernButton size="small" buttonVariant="secondary" href={renewUrl}` nhãn `t("account.payment.renew")`.
  Ngày qua `formatDate(new Date(iso), locale)`.
- `TeacherToday`: render `<SubscriptionBanner status={subscription ?? null} />` là phần tử đầu trong nội
  dung `AppPage` ở cả hai nhánh (nhánh rỗng bọc banner + `StarterChecklist` trong `<Stack spacing={3}>`).
- `page.tsx`: `const [data, subscription] = await Promise.all([getTeacherToday(user, now), getSubscriptionStatus(user.id, now)])`.
- i18n `teach.today.subscription` — vi: `expiringSoon`: "Gói của bạn hết hạn ngày {date}. Gia hạn để giữ
  nguyên quyền lợi."; `grace`: "Gói của bạn đã hết hạn ngày {date}. Bạn vẫn giữ quyền lợi đến hết
  {graceEnd}. Sau ngày đó tài khoản chuyển về Free." en là bản dịch.

- [ ] **Step 5:** Test → PASS; `npm run test:i18n`, `npm run test:new-files` → PASS.
- [ ] **Step 6: Commit** — `feat(teach): banner nhắc gia hạn và ân hạn ở trang Hôm nay (D-471)`.

---

### Task 11: Cổng cuối + báo cáo

- [ ] **Step 1: Chạy đủ cổng** (mỗi lệnh phải xanh; `build` lỗi route types cũ ⇒ xoá `.next` rồi build lại):

```bash
npx tsc --noEmit -p .
npm run lint
npx vitest run
npm run test:coverage:ratchet   # chỉ báo cáo; KHÔNG re-bank xuống
npm run test:features
npm run test:i18n
npm run test:new-files
npm run build
```

- [ ] **Step 2:** `npx prettier --write` chỉ trên các file đã sửa; `git status` không còn file ngoài phạm
      vi (thay đổi chỉ khoảng trắng/xuống dòng ở file khác ⇒ hoàn tác).
- [ ] **Step 3: Báo cáo cho controller** gồm: output các cổng; danh sách test đã dời fixture (Task 1
      Step 5); output đỏ-trước của Task 7; kết quả đột biến Task 8; bảng kiểm kê `tierExpiresAt` (Task 7
      Step 7); coverage nhánh của file mới; mọi chỗ lệch plan kèm lý do.

### Sau khi implementer xong (controller / owner — implementer không làm)

1. Review 4 vai theo `docs/agent-handbook/CONTROLLER.md` §5; xác nhận bảng P1–P8.
2. Ghi entry **D-471** vào Decision Log (`docs/changelogs.html`, sửa đuôi `];`).
3. Owner: `npm run db:migrate:deploy` **trước** khi tag; kiểm `EMAIL_PROVIDER=resend` trên server.
4. Owner quyết Q1 (câu ân hạn trong điều khoản ⇒ tăng `LEGAL_EFFECTIVE_DATE`, mọi user đồng ý lại) và Q2
   (giáo viên demo 21 ngày hay đúng 14).
