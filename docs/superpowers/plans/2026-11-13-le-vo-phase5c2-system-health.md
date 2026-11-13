# Đợt 5c-2 "Lề vở": Sức khoẻ hệ thống, log ra file, đăng nhập vượt giới hạn thiết bị — Implementation Plan

> **Implementer:** OrcaRouter khi gọi được (task thuần, ít file), agy cho task nhiều file (D-440). Controller (Claude Opus effort high)
> kiểm diff, cổng, đột biến, trình duyệt, **rà độ khớp mockup**, review 4 vai, ledger. Steps dùng `- [ ]`.

**Goal:** lỗi và log thường của server ghi ra file xoay vòng trong `/var/log/littlehouse` của máy; admin xem chúng ở `/admin/health` (3 tab); cron 15 phút
gửi email sự cố + bản tin lỗi 500; app ghi sự kiện đăng nhập và báo tài khoản vượt `device_limit`.

**Architecture:** một seam server-only `src/lib/observability/` (`reportError`/`logEvent`) chỉ **ghi nối file** — không DB, không email
trên đường lỗi. Đọc/gộp log là hàm thuần trên các dòng JSON. Mọi việc nặng (kiểm DB, cron quá giờ, email, dọn dữ liệu) dồn vào cron
`health-check`, kết quả lưu vào `summary` của lượt `CronRun`. DB thêm đúng ba bảng nhỏ kẻ tấn công không tự sinh được.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 (`sx`), Prisma 7, Better Auth, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-13-le-vo-phase5c2-system-health-design.md` (owner duyệt, commit `fc04b255`). **Mockup chuẩn:**
`docs/superpowers/specs/assets/2026-11-11-le-vo-phase5/admin-health.html` (khung A–E; chi tiết lỗi theo "Màn 3" trong spec §3.4).
Các chỗ lệch mock **đã chốt** ở spec §10 (bỏ "N người dùng", tab Thiết bị thay tab Đăng nhập, ô Ổ log).

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge, push, tag. Implementer **không** chạy `db:migrate:deploy`/`db:push`/seed/script ghi DB.
- Đường lỗi (`reportError`) **không** `await`, **không** ném, **không** chạm DB/Redis/email. Ghi file hỏng ⇒ rơi về `console.*`.
- Mọi dòng log vẫn in ra stdout như hiện nay.
- File: `${LOG_DIR}/error.log` (error+warn), `${LOG_DIR}/app.log` (info+warn); xoay ở **10 MB**, giữ **5** bản (`.1`…`.5`).
- Che dữ liệu: không body/cookie/`authorization`; query có khoá chứa `token|share|secret|key|code|signature|password` ⇒ `***`; email ⇒
  `k***@domain`; IP ghi đủ; `msg` ≤ 1 KB, `stack` ≤ 8 KB, dòng ≤ 16 KB.
- Không thêm thư viện npm (module ghi file tự viết; UA tách bằng regex).
- Mọi API mới dưới `/api/admin/**` qua `requireAdmin`; route cron mới qua `CRON_SECRET` đúng khuôn `cron/asr-sweep`.
- Luật D-220/ entitlement: tier đọc qua `effectiveTier` + `getLimitForTier(tier, FEATURES.DEVICE_LIMIT)`, không đọc `user.tier` trần ở chỗ khác.
- i18n vi + en mọi chữ mới (khoá dưới `admin.health.*`, `admin.overview.*`, `admin.detail.*`, `admin.nav.*`). Chữ hành động kèm icon từ
  `src/components/icons/`. Không màu/cỡ chữ/bo góc literal (`test:style-literals`). Mọi ô nhập có `id` + nhãn.
- Giờ hiển thị ở client sau mount, `timeZone: "Asia/Ho_Chi_Minh"` (khuôn 5c-1).
- Owner cho phép sửa **file** `deploy/crontab.oracle`; **nhánh** `deploy/*` vẫn bất khả xâm phạm.
- **KHÔNG BỊA**: hành vi Better Auth / Next.js / Prisma phải đọc trong `node_modules` trước khi dùng, ghi `file:line` vào commit message.
- agy/OrcaRouter: không `.env*`, không `.claude/settings.json`, không `git checkout/restore/stash/reset` toàn repo, không `git add -A`,
  không `npm test` toàn bộ, không `next dev/start/build`, không Playwright. Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`.

## Review Focus

1. Một route lỗi bị gọi 10.000 lần với id khác nhau trong URL/thông báo ⇒ đúng **một** dấu vân tay, file không vượt 60 MB, không có lần
   ghi DB nào. Task 1 (fingerprint) + Task 2 (xoay vòng).
2. `LOG_DIR` trỏ tới thư mục không tồn tại / chỉ đọc ⇒ request vẫn trả đúng 500 JSON như trước, không treo. Task 2 + Task 3.
3. Admin bấm "Đánh dấu đã sửa", deploy, lỗi xuất hiện lại ⇒ tab Lỗi hiện "Tái phát" và bản tin kế tiếp có đúng lỗi đó **một lần**. Task 6 + Task 7.
4. Giáo viên Premium (limit 5) đăng nhập từ 5 IP ⇒ **không** bị đánh dấu; IP thứ 6 ⇒ bị đánh dấu; admin "đăng nhập thay" không cộng IP. Task 9.
5. Teacher/student gọi bất kỳ `/api/admin/health/**`, `login-warning`, `revoke-all` ⇒ 403; khách ⇒ 401; `?file=../../etc/passwd` không có tác dụng. Task 8 + Task 9.

---

### Task 0: [Controller] Commit plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/le-vo-phase5c/progress.md` (mục 5c-2); thử OrcaRouter; `agy-doctor`.

### Task 1: Che dữ liệu + dấu vân tay (OrcaRouter — hàm thuần)

**Files:** Create `src/lib/observability/types.ts`, `redact.ts`, `fingerprint.ts` + `redact.test.ts`, `fingerprint.test.ts`.

**Interfaces — Produces:**

```ts
// types.ts
export type LogLevel = "info" | "warn" | "error";
export type LogSource = "api" | "render" | "cron" | "email" | "auth" | "payment" | "admin";
export interface LogLine {
  ts: string;
  level: LogLevel;
  source: LogSource;
  msg: string;
  version: string;
  fp?: string;
  route?: string;
  method?: string;
  url?: string;
  status?: number;
  userId?: string;
  requestId?: string;
  ua?: string;
  stack?: string;
  fields?: Record<string, unknown>;
}
export interface ErrorContext {
  source: LogSource;
  level?: "error" | "warn";
  route?: string;
  method?: string;
  status?: number;
  userId?: string;
  requestId?: string;
  req?: Request;
  fields?: Record<string, unknown>;
}
// redact.ts
export const LOG_LIMITS = { msg: 1024, stack: 8192, line: 16384 } as const;
export function redactUrl(url: string): string; // query values of sensitive keys ⇒ "***"
export function maskEmails(text: string): string; // "khoa@gmail.com" ⇒ "k***@gmail.com"
export function redactFields(fields: Record<string, unknown>): Record<string, unknown>; // sensitive keys ⇒ "***", strings masked
export function truncate(text: string, max: number): string;
// fingerprint.ts
export function normalizeMessage(message: string): string;
export function firstAppFrame(stack: string | undefined): string | null; // "src/lib/course-outline.ts:buildOutline"
export function errorFingerprint(input: {
  source: LogSource;
  name: string;
  message: string;
  stack?: string;
}): string; // 16 hex
```

- [ ] **Step 1: Viết test (đỏ)**
  - `redactUrl("/api/x?share=abc&page=2&accessToken=t1&code=9")` ⇒ `"/api/x?share=***&page=2&accessToken=***&code=***"`; URL không query giữ nguyên.
  - `maskEmails("sent to khoa@gmail.com")` ⇒ `"sent to k***@gmail.com"`.
  - `redactFields({ password: "x", cookie: "y", authorization: "z", note: "a@b.vn" })` ⇒ `{ password:"***", cookie:"***", authorization:"***", note:"a***@b.vn" }`.
  - `truncate("a".repeat(2000), LOG_LIMITS.msg).length <= 1024`.
  - `normalizeMessage('User cm8x9k2l40000qz1abc not found at 42')` === `normalizeMessage('User cm9aa00bb0000zz9xyz not found at 7')`; chuỗi trong nháy ⇒ `"…"`; uuid ⇒ `:id`.
  - Hai stack chỉ khác số dòng (`course-outline.ts:88:31` vs `:91:12`) ⇒ cùng `firstAppFrame` và cùng `errorFingerprint`.
  - Frame `node_modules/...` bị bỏ qua; stack không có frame `src/` ⇒ `firstAppFrame` = `null`, fingerprint vẫn ổn định.
  - Khác `source` ⇒ khác fingerprint; kết quả đúng 16 ký tự hex.
- [ ] **Step 2:** `npx vitest run src/lib/observability` ⇒ FAIL (module chưa có).
- [ ] **Step 3:** Cài đặt. Hash dùng `node:crypto` `createHash("sha1")`, cắt 16 ký tự.
- [ ] **Step 4:** Chạy lại ⇒ PASS. **Step 5:** commit `feat(observability): che dữ liệu và dấu vân tay lỗi (5c-2)`.

### Task 2: Ghi file xoay vòng + seam `reportError`/`logEvent` (OrcaRouter)

**Files:** Create `src/lib/observability/log-file.ts`, `src/lib/observability/index.ts` (`import "server-only"`) + tests.

**Interfaces — Consumes:** Task 1. **Produces:**

```ts
// log-file.ts
export type LogFileName = "error.log" | "app.log";
export interface RotatingWriter {
  write(line: string): boolean;
} // false = không ghi được (đã nuốt lỗi)
export function createRotatingWriter(opts: {
  dir: string | undefined;
  file: LogFileName;
  maxBytes?: number;
  maxFiles?: number;
}): RotatingWriter;
// index.ts
export function reportError(error: unknown, ctx: ErrorContext): void;
export function logEvent(
  level: "info" | "warn",
  source: LogSource,
  msg: string,
  fields?: Record<string, unknown>,
): void;
export function getLogDir(): string | undefined; // process.env.LOG_DIR, rỗng ⇒ undefined
```

- Ghi đồng bộ (`fs.appendFileSync`), xoay trước khi ghi nếu `size + line > maxBytes`: `.4→.5`, …, file → `.1`; bản thứ 6 bị xoá.
- `reportError`: dựng `LogLine` (level mặc định `error`, `fp` từ Task 1, `stack` cắt, `version` = `process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"`);
  có `ctx.req` ⇒ thêm `method`, `url` = `redactUrl(pathname+search)`, `requestId` = header `cf-ray`, `ua` = `user-agent`. Ghi `error.log` +
  `console.error`. Mọi ngoại lệ bên trong bị nuốt.
- `logEvent`: ghi `app.log` (+ `error.log` nếu `warn`) + `console.info/warn`; `fields` qua `redactFields`, `msg` qua `maskEmails`.

- [ ] **Step 1: Test (đỏ)** — dùng thư mục tạm (`fs.mkdtempSync`):
  - `maxBytes: 200` ghi 10 dòng 50 byte ⇒ có `error.log` + `error.log.1`…, không có `.6`; mỗi file ≤ 200 byte.
  - `dir: undefined` hoặc thư mục không tồn tại ⇒ `write` trả `false`, không ném.
  - `reportError(new Error("boom"), { source:"api", status:500, req: new Request("http://x/api/a?token=s", { headers:{ "cf-ray":"r1" } }) })`
    ⇒ dòng cuối `error.log` parse được, `url` = `"/api/a?token=***"`, `requestId` = `"r1"`, có `fp`, `level` = `"error"`.
  - `reportError("chuỗi thường", …)` và `reportError(undefined, …)` không ném, vẫn ghi một dòng.
  - `logEvent("info","email","sent to khoa@gmail.com")` ⇒ `app.log` có `k***@gmail.com`, `error.log` không có dòng đó; `logEvent("warn",…)` có ở cả hai.
- [ ] **Step 2–4:** đỏ ⇒ cài ⇒ xanh (`npx vitest run src/lib/observability`). **Step 5:** commit `feat(observability): ghi log ra file xoay vòng (5c-2)`.

### Task 3: Cắm seam vào các điểm ghi (agy)

**Files:** Modify `src/lib/api-helpers.ts`, `src/instrumentation.ts`, `src/lib/email/index.ts`, `src/lib/admin-audit.ts`,
các route `src/app/api/payments/**` (webhook/IPN), **mọi** `src/app/api/**/route.ts` gọi `handleApiError` khi có biến request trong scope;
`src/lib/env-requirements.ts` (thêm `LOG_DIR`, `ALERT_EMAILS` là biến **không bắt buộc**, theo khuôn biến tuỳ chọn có sẵn). Tests cạnh từng file.

**Interfaces — Consumes:** Task 2. **Produces:** `handleApiError(error: unknown, context: string, req?: Request): NextResponse`.

- `handleApiError`: chỉ nhánh rơi xuống 500 gọi `reportError(error, { source: context.includes("/api/cron/") ? "cron" : "api", status: 500, route: context, req })`
  thay `console.error`. Body trả về giữ nguyên `errors.generic`. Nhánh 4xx không ghi gì.
- `instrumentation.ts`: export `onRequestError` — **đọc chữ ký trong `node_modules/next` (types của instrumentation) trước**, ghi `source:"render"`,
  `method`/`path` từ tham số hook, `redactUrl` cho path.
- `sendEmail`: thành công ⇒ `logEvent("info","email", "sent", { template?: subject, to })` (to tự bị che); thất bại ⇒ `reportError(err,{source:"email"})`
  rồi **giữ nguyên** hành vi ném/không ném hiện có.
- `logAdminAction`: thêm `logEvent("info","admin", action, { resource, targetId })`; ghi DB giữ nguyên.
- Payments: `logEvent("info","payment", …)` khi nhận webhook/IPN + kết quả; sai chữ ký ⇒ `logEvent("warn",…)`. Không đổi logic thanh toán.
- Call sites: thêm `req` (hoặc `request`) làm đối số thứ ba ở mọi `handleApiError(...)` trong `route.ts` có tham số request. Việc cơ học —
  không đổi gì khác trong các file đó. Liệt kê số file đã đổi vào commit message.

- [ ] **Step 1: Test (đỏ)** trong `api-helpers.test.ts`: 500 ⇒ có một dòng `error.log` (dùng `LOG_DIR` tạm) với `route` đúng; `ZodError`/`P2025`/
      `AuthError` ⇒ **không** có dòng nào; context `"GET /api/cron/asr-sweep"` ⇒ `source:"cron"`; response 500 vẫn `{ success:false, error:"errors.generic" }`.
      `email/index.test.ts`: provider ném ⇒ có dòng `source:"email"` và hành vi ném/không ném như cũ. `instrumentation.test.ts`: gọi `onRequestError` ⇒ dòng `source:"render"`.
- [ ] **Step 2–4:** đỏ ⇒ cài ⇒ `npx vitest run src/lib/api-helpers.test.ts src/lib/email src/instrumentation.test.ts src/lib/admin-audit.test.ts` xanh,
      rồi chạy test của từng thư mục route đã đổi (`npx vitest run src/app/api`) — xanh.
- [ ] **Step 5:** commit theo nhóm: (a) helper + instrumentation + email + audit + payments + env, (b) call sites cơ học.

### Task 4: Schema + migration viết tay (agy)

**Files:** Modify `prisma/schema.prisma`; Create `prisma/migrations/20261113120000_system_health/migration.sql`.

**Produces (model Prisma, `@@schema("littlehouse")`, `@@map` snake_case như các bảng khác):**

- `CronRun { id cuid; name String; startedAt DateTime @default(now()); finishedAt DateTime?; ok Boolean?; httpStatus Int?; durationMs Int?;
summary Json?; error String? }` — `@@index([name, startedAt])`, `@@index([startedAt])`, map `cron_runs`.
- `enum ErrorIssueStatus { OPEN RESOLVED IGNORED }`; `ErrorIssue { fingerprint String @id; status ErrorIssueStatus @default(OPEN);
resolvedAt DateTime?; resolvedVersion String?; updatedById String?; lastNotifiedAt DateTime?; updatedAt DateTime @updatedAt }`, map `error_issues`.
- `LoginEvent { id cuid; userId String; user User @relation(onDelete: Cascade); createdAt DateTime @default(now()); ip String?; userAgent String?;
method String }` — `@@index([userId, createdAt])`, `@@index([createdAt])`, map `login_events`; thêm `loginEvents LoginEvent[]` vào `User`.
- `User`: thêm `@@index([createdAt])`.

- [ ] **Step 1:** Sửa schema; `npm run db:generate` (chỉ sinh client, không chạm DB).
- [ ] **Step 2:** Sinh SQL **không cần DB**: lưu schema cũ (`git show HEAD:prisma/schema.prisma > <tạm>`), chạy `npx prisma migrate diff` từ schema cũ
      tới schema mới với cờ `--script` (đọc `npx prisma migrate diff --help` của Prisma 7 để lấy đúng tên cờ). Dán kết quả vào `migration.sql`.
- [ ] **Step 3:** `npm run typecheck` xanh. **Step 4:** commit `feat(db): bảng cron_runs, error_issues, login_events + index users.createdAt (5c-2)`.
      Controller kiểm SQL bằng mắt (chỉ CREATE/INDEX, không DROP); **owner** chạy `db:migrate:deploy` khi deploy.

### Task 5: Registry cron + `withCronRun` (OrcaRouter cho phần thuần, agy cho 5 route)

**Files:** Create `src/lib/cron/registry.ts`, `src/lib/cron/evaluate.ts`, `src/lib/cron/with-cron-run.ts` + tests; Modify 5 route
`src/app/api/cron/*/route.ts`, `deploy/crontab.oracle` (thêm `*/15 * * * * … run-cron.sh health-check`).

**Interfaces — Produces:**

```ts
export type CronName =
  | "subscriptions"
  | "notifications-cleanup"
  | "demo-accounts"
  | "media-purge"
  | "asr-sweep"
  | "health-check";
export type CronSchedule =
  { everyMinutes: number } | { dailyAtUtc: { hour: number; minute: number } };
export const CRON_JOBS: { name: CronName; labelKey: string; schedule: CronSchedule }[];
export type CronState = "ok" | "failed" | "overdue" | "hung" | "never";
export interface CronRunLite {
  startedAt: Date;
  finishedAt: Date | null;
  ok: boolean | null;
  summary?: unknown;
  error?: string | null;
  durationMs?: number | null;
}
export function evaluateCron(
  job: (typeof CRON_JOBS)[number],
  last: CronRunLite | null,
  now: Date,
): { state: CronState; nextRunAt: Date };
export function withCronRun(name: CronName, handler: () => Promise<Response>): Promise<Response>;
```

- `evaluateCron`: `hung` = `finishedAt` null và `now − startedAt > 30 phút`; `failed` = `ok === false`; `overdue` = `now − startedAt > chu kỳ + ân hạn`
  (ân hạn 15 phút khi `everyMinutes ≤ 15`, 60 phút cho `dailyAtUtc`); không có lượt ⇒ `never`. Thứ tự ưu tiên: hung > failed > overdue > ok.
- `withCronRun`: tạo `CronRun` lúc bắt đầu, gọi handler, `ok = res.status` 2xx, `httpStatus`, `durationMs`, `summary` = `data` của body JSON
  (đọc qua `res.clone()`), `error` = `error` của body (cắt 1 KB); `logEvent("info","cron", "<name> done", {...})`. Lỗi ghi `CronRun` ⇒ `reportError`
  rồi vẫn trả response của handler. **Không** `reportError` cho lượt hỏng (handler đã ghi).
- 5 route: bọc thân handler (sau kiểm `CRON_SECRET` — lượt 401 **không** tạo `CronRun`). `media-purge`: tại các `catch` từng mục
  (~`route.ts:68/120/147`) thêm `reportError(err, { source:"cron", level:"warn", route:"media-purge" })` và trả thêm `failed: <số mục lỗi>` trong `data`.
  Payload hiện có giữ nguyên các khoá cũ.

- [ ] **Step 1: Test (đỏ)**
  - `registry.test.ts`: đọc `deploy/crontab.oracle`, tách các dòng `run-cron.sh <name>` ⇒ tập tên **bằng** `CRON_JOBS.map(name)` và lịch khớp
    (`*/10` ⇔ `everyMinutes:10`, `0 2 * * *` ⇔ `dailyAtUtc {2,0}`). Xoá một dòng crontab ⇒ test đỏ (controller đột biến).
  - `evaluate.test.ts` (`now` cố định UTC): asr-sweep chạy 24 phút trước ⇒ `ok`; 26 phút ⇒ `overdue`; subscriptions chạy 24h50' trước ⇒ `ok`, 25h01' ⇒ `overdue`;
    `ok:false` ⇒ `failed`; `finishedAt:null` 31 phút ⇒ `hung`; `null` ⇒ `never`; `nextRunAt` của daily 02:00 khi `now` = 03:00 ⇒ hôm sau 02:00.
  - `with-cron-run.test.ts` (mock prisma): handler trả 500 ⇒ `CronRun.ok=false`, `httpStatus 500`; handler 200 `{data:{restarted:2}}` ⇒ `summary` có `restarted:2`;
    `prisma.cronRun.create` ném ⇒ vẫn trả đúng response handler.
  - Route test hiện có của 5 cron giữ xanh; thêm: request thiếu secret ⇒ 401 và **không** gọi `cronRun.create`; media-purge một mục R2 ném ⇒ 200, `data.failed = 1`.
- [ ] **Step 2–4:** đỏ ⇒ cài ⇒ `npx vitest run src/lib/cron src/app/api/cron` xanh. **Step 5:** commit (thuần) + commit (5 route + crontab).

### Task 6: Đọc log + trạng thái lỗi (OrcaRouter)

**Files:** Create `src/lib/observability/log-reader.ts`, `src/lib/observability/issue-status.ts` + tests.

**Interfaces — Produces:**

```ts
export function readLogLines(dir: string | undefined, file: LogFileName): LogLine[]; // mới → cũ, qua .1…​.5; dòng hỏng bị bỏ; cache theo (size, mtime) từng file
export interface ErrorGroup {
  fp: string;
  source: LogSource;
  level: "error" | "warn";
  msg: string;
  route?: string;
  status?: number;
  count: number;
  firstSeen: string;
  lastSeen: string;
  firstSeenTruncated: boolean;
  latest: LogLine;
  hourly: number[]; /* 24 phần tử, cũ → mới */
}
export function groupErrors(lines: LogLine[], now: Date): ErrorGroup[]; // sắp lastSeen giảm dần
export type DisplayStatus = "new" | "resolved" | "regressed" | "ignored";
export function deriveStatus(
  issue: { status: "OPEN" | "RESOLVED" | "IGNORED"; resolvedAt: Date | null } | null,
  lastSeen: Date,
): DisplayStatus;
export const needsAttention: (s: DisplayStatus) => boolean; // new | regressed
export type LogLevelFilter = "all" | "info" | "warn" | "error";
export function filterLogs(
  lines: LogLine[],
  f: { level: LogLevelFilter; q?: string; from?: Date; to?: Date },
): LogLine[];
export function paginate(
  lines: LogLine[],
  cursor: string | null,
  size?: number,
): { items: LogLine[]; nextCursor: string | null }; // size mặc định 200
```

- `firstSeenTruncated` = dòng cũ nhất còn đọc được thuộc chính nhóm đó **và** đã có file xoay `.5` (log cũ hơn đã mất).
- `filterLogs` level: `info` = info+warn+error ("Info+"), `warn` = warn+error, `error` = error; `q` khớp `msg`, `route`, `requestId` (không phân biệt hoa thường).

- [ ] **Step 1: Test (đỏ)** — đủ 4 hàng bảng spec §3.2: không có issue ⇒ `new`; `RESOLVED` resolvedAt sau lastSeen ⇒ `resolved`; `RESOLVED` lastSeen sau
      resolvedAt ⇒ `regressed`; `IGNORED` ⇒ `ignored`; `OPEN` ⇒ `new`. `groupErrors`: 3 dòng cùng `fp` ⇒ một nhóm `count 3`, `hourly` cộng đúng giờ;
      dòng ngoài 24h không vào `hourly` nhưng vẫn vào `count`. `readLogLines` đọc `error.log` + `.1` theo đúng thứ tự mới→cũ, bỏ dòng JSON hỏng;
      file đổi `size` ⇒ cache bị bỏ. `filterLogs` mỗi mức + `q` theo request id. `paginate` 450 dòng ⇒ 200/200/50, cursor cuối `null`.
- [ ] **Step 2–4.** **Step 5:** commit `feat(observability): đọc và gộp log lỗi (5c-2)`.

### Task 7: Cron `health-check` + email (agy)

**Files:** Create `src/lib/health/checks.ts`, `src/lib/health/incidents.ts`, `src/lib/health/bulletin.ts`, `src/lib/health/run-health-check.ts`,
`src/app/api/cron/health-check/route.ts` + tests; Modify `src/lib/email/templates.ts` (+ test).

**Interfaces — Consumes:** Task 2, 4, 5, 6. **Produces:**

```ts
export interface HealthSummary {
  checkedAt: string;
  version: string;
  db: { ok: boolean; ms: number | null };
  logDir: { ok: boolean; usedBytes: number | null; freeBytes: number | null };
  crons: { name: CronName; state: CronState; lastStartedAt: string | null; nextRunAt: string }[];
  openIncidents: string[]; // khoá: "db" | "logdir" | `cron:${CronName}:${CronState}`
  errors24h: { needsAttention: number; regressed: number; occurrences: number; warnings: number };
  alertEmailsConfigured: boolean;
  bulletinSent: number;
  purged: { cronRuns: number; loginEvents: number };
}
export function pingDb(): Promise<{ ok: boolean; ms: number | null }>; // SELECT 1, timeout 5 s
export function checkLogDir(dir: string | undefined): {
  ok: boolean;
  usedBytes: number | null;
  freeBytes: number | null;
}; // ghi thử + fs.statfsSync
export function diffIncidents(
  prevOpen: string[],
  current: string[],
): { opened: string[]; closed: string[] };
export function selectBulletin(
  groups: ErrorGroup[],
  issues: Map<
    string,
    {
      status: "OPEN" | "RESOLVED" | "IGNORED";
      resolvedAt: Date | null;
      lastNotifiedAt: Date | null;
    }
  >,
): ErrorGroup[]; // ≤ 10
export function getAlertRecipients(): string[]; // ALERT_EMAILS, tách dấu phẩy, trim, bỏ rỗng
export function runHealthCheck(now: Date): Promise<HealthSummary>;
export function getLatestHealthSummary(): Promise<HealthSummary | null>; // summary của lượt health-check gần nhất
```

- `selectBulletin`: chỉ `source` `api|render`, `status` 500, `deriveStatus` ∈ {new, regressed}, và **chưa báo cho lần này**: không có issue,
  hoặc `lastNotifiedAt` null, hoặc (`regressed` và `lastNotifiedAt < resolvedAt`). `IGNORED` không bao giờ vào.
- `runHealthCheck`: `prevOpen` lấy từ `getLatestHealthSummary()` (DB chết ⇒ biến module trong bộ nhớ); tính incidents (DB không ok, ổ log không ok,
  mỗi cron `failed|overdue|hung` — **trừ** `health-check` tự nó); `opened`/`closed` khác rỗng ⇒ **một** email sự cố (liệt kê mở + đã ổn lại);
  bản tin khác rỗng ⇒ **một** email + `upsert ErrorIssue { lastNotifiedAt: now }` cho từng fp đã gửi; dọn `CronRun`/`LoginEvent` cũ hơn 30 ngày
  theo lô `take: 1000`; ghi summary qua `withCronRun` (route trả `jsonOk(summary)`).
- Không có `ALERT_EMAILS` ⇒ không gửi, `alertEmailsConfigured:false`.
- Mẫu email (vi, khuôn `adminOrderNotificationEmail`): `healthIncidentEmail(to, { opened, closed, appUrl })`, `errorBulletinEmail(to, { groups, appUrl })`
  — mỗi lỗi: thông báo, route, số lần, Mới/Tái phát (+ "sửa ở bản X, tái phát ở bản Y" từ `resolvedVersion`/`latest.version`), link `/admin/health/errors/<fp>`.

- [ ] **Step 1: Test (đỏ)**: `diffIncidents(["db"],["cron:asr-sweep:failed"])` ⇒ opened `["cron:asr-sweep:failed"]`, closed `["db"]`;
      `selectBulletin`: IGNORED loại; new chưa báo vào; new đã báo loại; regressed với `lastNotifiedAt < resolvedAt` vào; 15 nhóm hợp lệ ⇒ 10; nhóm `warn`/`email`/`cron` loại.
      `runHealthCheck` (mock prisma + sendEmail): lượt 1 DB lỗi ⇒ 1 email sự cố; lượt 2 vẫn lỗi ⇒ 0 email; lượt 3 hết ⇒ 1 email "đã ổn lại";
      không `ALERT_EMAILS` ⇒ 0 lần `sendEmail`; hai lỗi mới ⇒ đúng **một** email bản tin chứa cả hai. Route: thiếu secret ⇒ 401.
- [ ] **Step 2–4.** **Step 5:** commit `feat(health): cron health-check, email sự cố và bản tin lỗi (5c-2)`.

### Task 8: API admin cho sức khoẻ (OrcaRouter)

**Files:** Create `src/app/api/admin/health/errors/route.ts`, `errors/[fp]/route.ts`, `logs/route.ts`, `check/route.ts` + `route.test.ts` mỗi cái.

**Interfaces — Consumes:** Task 6, 7. **Produces (envelope `jsonOk`):**

- `GET errors?status=attention|resolved|ignored|all&q=&source=` ⇒ `{ items: (ErrorGroup & { status: DisplayStatus })[], counts: { attention, resolved, ignored, all } }`.
- `GET errors/[fp]` ⇒ `ErrorGroup & { status; issue: { resolvedAt; resolvedVersion } | null }`; không có ⇒ 404.
- `PATCH errors/[fp]` body `{ status: "RESOLVED" | "IGNORED" | "OPEN" }` (zod) ⇒ upsert `ErrorIssue` (`RESOLVED` ⇒ `resolvedAt: now`,
  `resolvedVersion: NEXT_PUBLIC_APP_VERSION`, `updatedById`); `logAdminAction({ resource:"error_issue", action:"error_issue.<status lower>", targetId: fp })`.
- `GET logs?level=&q=&from=&to=&cursor=` ⇒ `{ items: LogLine[], nextCursor }` (đọc cả `app.log` và `error.log`, trộn theo `ts`, bỏ trùng).
- `POST check` ⇒ `{ db, logDir, version, uptimeSec }` (live, không email, không ghi `CronRun`).
- Không nhận tên file/đường dẫn từ query.

- [ ] **Step 1: Test (đỏ)** mỗi route: khách ⇒ 401, student/teacher ⇒ 403, admin ⇒ 200 (mock `requireAdmin` theo khuôn route admin hiện có);
      `PATCH` status lạ ⇒ 400; `PATCH RESOLVED` rồi `GET errors/[fp]` với dòng log mới hơn ⇒ `status:"regressed"`; `GET logs?file=../../x` bỏ qua tham số.
- [ ] **Step 2–4.** **Step 5:** commit `feat(admin): API đọc lỗi, log và kiểm sức khoẻ (5c-2)`.

### Task 9: Sự kiện đăng nhập, tín hiệu, hai hành động (agy)

**Files:** Create `src/lib/login-events.ts`, `src/lib/device-signal.ts`, `src/app/api/admin/users/[id]/login-warning/route.ts`,
`src/app/api/admin/users/[id]/sessions/revoke-all/route.ts`, `src/app/api/admin/users/[id]/logins/route.ts` + tests; Modify
`src/lib/auth-server.ts` (hook `session.create.after` + `advanced.ipAddress`), `src/lib/admin-overview-core.ts`, `src/lib/admin-overview.ts`,
`src/lib/email/templates.ts`.

**Interfaces — Produces:**

```ts
export type LoginMethod =
  "password" | "google" | "magic-link" | "email-verification" | "one-time-token" | "other";
export function loginMethodFromPath(path: string | undefined): LoginMethod;
export function normalizeLoginIp(ip: string | null | undefined): string | null; // "" ⇒ null
export function recordLoginEvent(input: {
  userId: string;
  ip?: string | null;
  userAgent?: string | null;
  path?: string;
}): Promise<void>; // không ném
export interface DeviceOverLimit {
  userId: string;
  ipCount: number;
  limit: number;
  tier: string;
  paid: boolean;
}
export function computeOverLimit(
  rows: { userId: string; ip: string | null }[],
  users: {
    id: string;
    role: string;
    isDemo: boolean;
    tier: string;
    paid: boolean;
    limit: number;
  }[],
): DeviceOverLimit[]; // paid trước, rồi ipCount giảm
export function getDeviceOverLimit(
  now: Date,
): Promise<{ count: number; top: (DeviceOverLimit & { name: string | null; email: string })[] }>; // top ≤ 5
export function getUserDeviceStats(
  userId: string,
  now: Date,
): Promise<{ ipCount24h: number; limit: number; tier: string; lastWarningAt: string | null }>;
```

- Hook: sau phần đá phiên cũ, nếu **không** `impersonatedBy` ⇒ `await recordLoginEvent({ userId, ip: session.ipAddress, userAgent: session.userAgent, path: ctx?.path })`
  - `logEvent("info","auth","sign-in", { userId, method })`. **Đọc `node_modules/better-auth`** để lấy đúng `path` của: đăng nhập email,
    callback Google, magic link verify, verify-email (auto sign-in), one-time-token verify — ghi các path đó thành hằng trong `login-events.ts`.
- `advanced.ipAddress.ipAddressHeaders`: đọc tên tuỳ chọn + mặc định trong `node_modules/better-auth` rồi đặt `["cf-connecting-ip", "x-forwarded-for"]`.
  Ghi trong commit message: thay đổi này cũng đổi khoá rate-limit.
- `computeOverLimit`: đếm IP khác nhau (bỏ `null`), đánh dấu khi `ipCount > limit`; loại `role === "admin"` và `isDemo`. `paid` = tier hiệu lực ≠ `free`.
  `getDeviceOverLimit` chỉ đọc `LoginEvent` có `createdAt ≥ now − 24h`; limit theo `effectiveTier` + `getLimitForTier(tier, FEATURES.DEVICE_LIMIT)`.
- Overview: thêm `SignalKey` `"deviceOverLimit"` vào `SIGNAL_ORDER` **ngay trước** `"impersonation24h"` (tone mặc định của `signalTone`);
  `AdminOverview` thêm `deviceOverLimitTop` (≤ 5, từ `getDeviceOverLimit`). Hỏng ⇒ count 0, top rỗng (trang vẫn sống).
- `POST login-warning`: `requireAdmin`; user không có ⇒ 404; đã có `AdminAuditLog` `action:"user.login_warning"`, `targetId:id` trong 24h ⇒
  409 `{ error: "admin.loginWarning.tooSoon" }`; gửi `loginWarningEmail(to, { ipCount, limit, planName })` (vi + en trong cùng một email) và
  `createTransactionalNotification({ userId, title, body, icon })` (chữ tiếng Việt, khuôn `certificates/[code]/revoke/route.ts:64`); `logAdminAction`.
- `POST sessions/revoke-all`: `requireAdmin`; `id === admin.id` ⇒ 400 (khuôn chặn tự khoá hiện có của route `ban` — đọc và làm y hệt);
  `auth.api.revokeUserSessions({ body: { userId: id }, headers: req.headers })` (đã có ở `node_modules/better-auth/dist/plugins/admin/admin.mjs:80`);
  `logAdminAction({ action: "sessions.revoke_all" })`.
- `GET logins` ⇒ `{ stats: getUserDeviceStats(...), items: LoginEvent 30 ngày, mới nhất trước, take 200 }`.

- [ ] **Step 1: Test (đỏ)**: `loginMethodFromPath` cho từng path đã đọc + path lạ ⇒ `"other"`; `normalizeLoginIp("")` ⇒ `null`.
      `computeOverLimit`: premium limit 5 với 5 IP ⇒ không; 6 IP ⇒ có; free limit 2 với 3 IP ⇒ có; admin 9 IP ⇒ không; demo 9 IP ⇒ không;
      IP `null` không đếm; sắp paid trước. Hook (`auth-server.test.ts`, khuôn test D-343 có sẵn): session có `impersonatedBy` ⇒ không ghi `LoginEvent`;
      `recordLoginEvent` ném ⇒ đăng nhập vẫn thành công. `login-warning`: lần 2 trong 24h ⇒ 409; student/teacher ⇒ 403; thành công ⇒ 1 email + 1 thông báo + 1 audit.
      `revoke-all`: tự mình ⇒ 400; admin khác ⇒ 200 + audit. Overview test: signal `deviceOverLimit` đứng trước `impersonation24h`.
- [ ] **Step 2–4.** **Step 5:** commit theo cụm (lib + hook / routes / overview).

### Task 9b: Mã thiết bị thay đếm IP (agy) — spec §5.4

**Files:** Modify `src/proxy.ts` (+ test), `prisma/schema.prisma` + `prisma/migrations/20261113120000_system_health/migration.sql`
(thêm cột, KHÔNG migration mới), `src/lib/login-events.ts`, `src/lib/device-signal.ts`, `src/lib/auth-server.ts`,
`src/app/api/admin/users/[id]/logins/route.ts`, `src/lib/email/templates.ts` (loginWarningEmail), `login-warning/route.ts` + tests.

**Produces:** `DEVICE_COOKIE = "lh_did"`; `parseDeviceId(raw: string | undefined | null): string | null` (UUID, ≤ 36);
`deviceKey(row: { deviceId: string | null; userAgent: string | null }): string | null`; `DeviceOverLimit` đổi `ipCount` ⇒
`deviceCount` + giữ `ipCount`; `getUserDeviceStats` trả thêm `deviceCount24h`.

- [ ] Test (đỏ): proxy đặt `lh_did` khi thiếu, giữ nguyên khi có, không đụng `/api`; `parseDeviceId` nhận UUID, từ chối chuỗi lạ/dài;
      hook ghi `deviceId` từ cookie của request; `computeOverLimit`: free limit 1 với 1 thiết bị đổi 3 IP ⇒ KHÔNG; 2 mã thiết bị ⇒ CÓ;
      thiếu mã ⇒ rơi về `ua:` (2 UA khác ⇒ 2 thiết bị); cả hai rỗng ⇒ không đếm.
- [ ] Cài; chạy test liên quan + typecheck + lint; commit `feat(auth): mã thiết bị qua cookie lh_did, tín hiệu đếm thiết bị (5c-2 T9b)`.

### Task 10: Icon + rail + trang `/admin/health` 3 tab + chi tiết lỗi (agy)

**Files:** Create `src/components/icons/ActivityIcon.tsx` (port lucide "activity", đọc **skill `icon-design`** `.claude/skills/icon-design/SKILL.md`
trước); `src/app/admin/health/page.tsx`, `HealthView.tsx`, `HealthOverviewTab.tsx`, `ErrorsTab.tsx`, `LogsTab.tsx`,
`src/app/admin/health/errors/[fp]/page.tsx`, `ErrorDetailView.tsx` + tests; Modify `src/components/AppShell/admin-nav-items.ts`
(mục `/admin/health`, `labelKey:"admin.nav.health"`, icon `ActivityIcon`, `badgeKey:"health"`), `AdminBadgeKey` thêm `"health"`,
`getAdminBadges` trả thêm `health` (= số nhóm `needsAttention` có `lastSeen` 24h, đọc qua Task 6, lỗi ⇒ 0), i18n vi/en.

- Dựng **đúng mock** khung A, B, C và "Màn 3" (spec §3.4): dải trạng thái, 4 ô, bảng Cron (dùng `TimeMargin`, `table-sx`), thanh công cụ
  (lọc nhanh dạng nút nhóm, ô tìm 240px, Bộ lọc nguồn, `ActiveFilterChips`), bảng Lỗi với `RowActionsMenu` (Đánh dấu đã sửa / Bỏ qua / Mở lại),
  chi tiết lỗi (dải nhận diện + 2 nút, bảng khoá–giá trị trên lề đỏ, biểu đồ cột 24 giờ vẽ bằng `Box`, stack monospace ẩn dòng `node_modules`),
  tab Log (dòng monospace, bấm mở ngữ cảnh JSON, link "mở lỗi đã gộp"/"lọc theo request id", "Tải cũ hơn").
- Bỏ "N người dùng" và dòng "Người dùng" (spec §10.10). "Lần đầu" khi `firstSeenTruncated` ⇒ "trước dd/MM".
- Tab trên URL `?tab=overview|errors|logs` (mặc định overview, giá trị lạ ⇒ overview) — khuôn `UserActionsPanel.tsx:115`.
- Dữ liệu: Tổng quan đọc `getLatestHealthSummary()` qua một `GET` nhỏ hoặc server component — người làm chọn, nhưng nút "Kiểm lại ngay" gọi
  `POST /api/admin/health/check`. Không có summary ⇒ trạng thái rỗng "chưa có lượt kiểm — kiểm tra crontab".
- Loading/lỗi theo D-344 + 3 tầng. Trang vẫn `AuthGuard roles={["admin"]}` như trang admin khác.

- [ ] **Step 1: Test (đỏ)**: rail có mục Sức khoẻ hệ thống + badge khi `health > 0`; `?tab=logs` mở tab Log, `?tab=xyz` ⇒ Tổng quan;
      tab Lỗi lọc "Cần xem" gọi API `status=attention`; menu ⋯ "Đánh dấu đã sửa" gọi `PATCH` đúng `fp` rồi dòng đổi chip; summary có cron `failed`
      ⇒ dải đỏ; không có summary ⇒ trạng thái rỗng; chi tiết lỗi không render dòng `node_modules` khi chưa bấm "hiện".
- [ ] **Step 2–4.** **Step 5:** commit theo cụm (icon / rail+badge / từng tab / chi tiết).

### Task 11: Trang Hôm nay — thẻ "Hệ thống" + tín hiệu vượt giới hạn (OrcaRouter)

**Files:** Modify `src/app/admin/components/AdminOverviewView.tsx` (+ test), `src/lib/admin-overview.ts` (đưa `getLatestHealthSummary` vào dữ
liệu trang: thêm `system: HealthSummary | null` vào `AdminOverview`), i18n.

- Thay khung kẻ gạch `admin.overview.systemErrors.*` (~dòng 1102) bằng thẻ "Hệ thống" đúng khung D: 3 dòng check (DB + ổ log + email cảnh báo;
  Cron hỏng/quá giờ kèm tên; Lỗi cần xem kèm "N mới · M tái phát"), link "Sức khoẻ hệ thống →" `/admin/health`. `system` null ⇒ "chưa đọc được".
- Dòng tín hiệu `deviceOverLimit`: nhãn "Đăng nhập vượt giới hạn thiết bị (24 giờ)", dòng phụ liệt kê tối đa 5 tên (link `/admin/users/[id]?tab=devices`).
- Xoá key i18n `admin.overview.systemErrors.*` nếu không còn dùng.

- [ ] **Step 1: Test (đỏ)**: `system` có cron failed ⇒ chấm đỏ + tên cron; `system` null ⇒ chữ "chưa đọc được"; `deviceOverLimitTop` 2 người ⇒ 2 link đúng href.
- [ ] **Step 2–4.** **Step 5:** commit.

### Task 12: Tab "Thiết bị & đăng nhập" của chi tiết người dùng (agy)

**Files:** Modify `src/app/admin/users/[id]/UserActionsPanel.tsx` (+ test), `src/app/admin/users/useAdminUserActions.ts` (+ test), i18n.

- Nhãn tab `devices` ⇒ "Thiết bị & đăng nhập ({count})". Trong tab: hộp cảnh báo khi `ipCount24h > limit` (khung E), nút **Gửi cảnh báo**
  (`POST login-warning`) và **Đăng xuất mọi thiết bị** (`POST sessions/revoke-all`, tắt khi `isSelf`); mỗi nút có hộp xác nhận, `loading`,
  cờ busy theo hành động (khuôn `busyAction` của hook); 409 ⇒ `ModernAlert` trong hộp xác nhận (tầng 2). Danh sách phiên hiện có giữ nguyên.
- Bảng **Lịch sử đăng nhập** (dữ liệu `GET logins`): lúc (`TimeMargin`), IP (IPv6 ⇒ hậu tố "/64"), thiết bị (`describeUserAgent(ua)` —
  hàm regex nhỏ, thêm vào `src/lib/user-agent.ts` + test: "Chrome 142 · Android", "Safari · iPhone", không nhận ra ⇒ "—"), cách đăng nhập (chip).

- [ ] **Step 1: Test (đỏ)**: vượt giới hạn ⇒ hộp cảnh báo + 2 nút; không vượt ⇒ không có hộp; `isSelf` ⇒ nút đăng xuất disabled; 409 ⇒ thông báo
      trong hộp xác nhận, không toast; gửi xong ⇒ "Cảnh báo gần nhất" cập nhật; bảng lịch sử render IPv6 có "/64".
- [ ] **Step 2–4.** **Step 5:** commit.

### Task 13: `docker-compose.yml` (agy)

- `services.app.volumes: ["/var/log/littlehouse:/app/logs"]` (spec §0 mục 4b: không dùng Block Volume). Không đổi gì khác. Commit `chore(deploy): mount ổ log cho container app (5c-2)`.

### Task 14: [Controller] Cổng, đột biến, trình duyệt, review, ghi nhận

- Cổng: typecheck, lint, test:i18n, test:style-literals, test:input-labels, toàn bộ `npx vitest run`, `npm run build` (rồi `git checkout -- next-env.d.ts`).
- Đột biến (≥ 1 mỗi task; phần giờ chạy `TZ=UTC`): bỏ `redactUrl` trong `reportError`; đổi `>` thành `>=` trong `computeOverLimit`; bỏ điều kiện
  `IGNORED` trong `selectBulletin`; xoá dòng `health-check` trong crontab; bỏ nhánh `impersonatedBy`; bỏ xoay vòng; bỏ guard `isSelf` của revoke-all.
- Trình duyệt thật (`npm run start` với `LOG_DIR` tạm): 3 tab + chi tiết lỗi + tab Thiết bị ở 1280 và 390 — `docOverflow 0`, bảng/log cuộn trong khung;
  so cạnh nhau với mock; tạo lỗi thật (route thử 500 bằng request sai) ⇒ thấy trong tab Lỗi và tab Log. `test:layout` chạy hồi quy.
- Rà `git diff FIX_BASE` không có `console.error` mới ở server ngoài seam; không có `prisma.` trong `src/lib/observability/`.
- Reviewer Opus 4 vai, tối đa 3 vòng. Decision Log D-448; memory; checklist §9 của spec nhắc owner khi deploy.
