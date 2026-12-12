# F-067 Scheduled Jobs & Cron Run Tracking

Domain: Platform ops
Status: as-is (verified 2026-12-13)

## Summary

Every scheduled job in the application authenticates via `isCronAuthorized(req)` (`Authorization: Bearer <CRON_SECRET>` compared using SHA-256 + `crypto.timingSafeEqual`, refusing all requests when `CRON_SECRET` is unset or empty) and records its execution lifecycle in `CronRun` via `withCronRun(name, handler)`. `CRON_JOBS` (`src/lib/cron/registry.ts`) defines the 7 registered jobs and their UTC schedules, pinned against `deploy/crontab.oracle` by `registry.test.ts`. `evaluateCron` classifies each job's latest run as `"never"`, `"hung"` (`finishedAt === null` for > 30 minutes), `"failed"` (`ok === false`), `"overdue"` (`now - startedAt` > cycle + grace: 15 minutes for interval jobs, 60 minutes for daily jobs), or `"ok"`, and computes `nextRunAt`. `CronRun` rows older than 30 days are purged in batches by `runHealthCheck` (`F-068`).

## Roles

| Role          | Access                                                                                                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-067-2 (`401` on cron endpoints; user sessions do not satisfy `isCronAuthorized`)                                                                                           |
| teacher-owner | see S-067-2 (`401` on cron endpoints; user sessions do not satisfy `isCronAuthorized`)                                                                                           |
| co-teacher    | see S-067-2 (`401` on cron endpoints; user sessions do not satisfy `isCronAuthorized`)                                                                                           |
| admin         | see S-067-2, S-067-12 (`401` on cron endpoints; views cron status on `/admin/health`)                                                                                            |
| teacher       | see S-067-2 (`401` on cron endpoints; user sessions do not satisfy `isCronAuthorized`)                                                                                           |
| anonymous     | see S-067-1, S-067-2, S-067-3, S-067-4, S-067-5, S-067-6, S-067-7, S-067-8, S-067-9, S-067-10, S-067-11, S-067-13, S-067-14 (`CRON_SECRET` bearer caller vs unauthorized caller) |

## Rules

- **BR-067-1:** `isCronAuthorized(req)` returns `false` whenever `CRON_SECRET` is unset/empty or `Authorization` does not exactly match `Bearer ${CRON_SECRET}`, hashing both strings with SHA-256 before `timingSafeEqual` so comparison time does not leak secret length or prefix matches.
  Evidence:
  - code: src/lib/cron/cron-auth.ts#isCronAuthorized
  - test: src/lib/cron/cron-auth.test.ts › isCronAuthorized › accepts the exact Bearer header for the configured secret
  - test: src/lib/cron/cron-auth.test.ts › isCronAuthorized › refuses everything when CRON_SECRET is unset
- **BR-067-2:** `withCronRun(name, handler)` inserts a `CronRun` row (`startedAt`) before invoking `handler()` (with no concurrency or advisory lock), then updates `finishedAt`, `ok` (`200 <= status < 300`), `httpStatus`, `durationMs`, `summary` (from JSON `data` or non-`success`/`error` keys), and `error` (truncated to 1024 chars), and emits `logEvent("info", "cron", "${name} done", ...)`.
  Evidence:
  - decision: D-448
  - code: src/lib/cron/with-cron-run.ts#withCronRun
  - test: src/lib/cron/with-cron-run.test.ts › withCronRun › thành công: tạo CronRun, chạy handler, cập nhật finishedAt, ok: true, httpStatus: 200 và summary từ data
  - test: src/lib/cron/with-cron-run.test.ts › withCronRun › cắt error của body nếu dài quá 1 KB (1024 ký tự)
- **BR-067-3:** `withCronRun` bookkeeping DB failures (`cronRun.create` or `cronRun.update` throwing) are reported via `reportError` and never block the handler or alter its returned `Response`; if `handler()` throws an uncaught error, `withCronRun` updates `CronRun` with `ok: false`, `httpStatus: 500`, `error` (≤ 1024 chars) and re-throws.
  Evidence:
  - code: src/lib/cron/with-cron-run.ts#withCronRun
  - test: src/lib/cron/with-cron-run.test.ts › withCronRun › prisma.cronRun.create ném: reportError và vẫn chạy handler bình thường
  - test: src/lib/cron/with-cron-run.test.ts › withCronRun › prisma.cronRun.update ném: reportError và vẫn trả về response của handler
- **BR-067-4:** `CRON_JOBS` is the single registry of all 7 scheduled jobs (`subscriptions`, `notifications-cleanup`, `unverified-accounts`, `media-purge`, `course-edit-log-purge`, `asr-sweep`, `health-check`) and is pinned to match `deploy/crontab.oracle` in both job names and UTC schedules.
  Evidence:
  - decision: D-448
  - code: src/lib/cron/registry.ts#CRON_JOBS
  - test: src/lib/cron/registry.test.ts › CRON_JOBS registry › khớp hoàn toàn các dòng run-cron.sh trong deploy/crontab.oracle về tên và lịch
- **BR-067-5:** `evaluateCron(job, last, now)` evaluates state in strict precedence: `"never"` (`last === null`) → `"hung"` (`finishedAt === null` and `now - startedAt > 30m`) → `"failed"` (`ok === false`) → `"overdue"` (`now - startedAt > cycleMs + graceMs`, where `graceMs` is `15m` for `everyMinutes` and `60m` for `dailyAtUtc`) → `"ok"`, and `computeNextRunAt` returns the next UTC trigger strictly after `now`.
  Evidence:
  - decision: D-448
  - code: src/lib/cron/evaluate.ts#evaluateCron
  - code: src/lib/cron/evaluate.ts#computeNextRunAt
  - test: src/lib/cron/evaluate.test.ts › evaluateCron › thứ tự ưu tiên: hung > failed > overdue > ok

## Scenarios

### S-067-1 Exact Bearer CRON_SECRET authorizes a cron call

Role: anonymous
Given `CRON_SECRET` is configured in the environment and a request carries `Authorization: Bearer <CRON_SECRET>`
When `isCronAuthorized(req)` runs
Then it returns `true`, allowing the cron route to proceed into `withCronRun`
Evidence:

- code: src/lib/cron/cron-auth.ts#isCronAuthorized
- test: src/lib/cron/cron-auth.test.ts › isCronAuthorized › accepts the exact Bearer header for the configured secret

### S-067-2 Missing, unset, wrong, or malformed Authorization header is rejected

Role: anonymous, student, teacher, teacher-owner, co-teacher, admin
Given `CRON_SECRET` is unset or empty, or the request has no `Authorization` header, a lowercase `bearer` scheme, a bare secret without `Bearer `, a prefix/trailing-char mismatch, or only a user session cookie
When `isCronAuthorized(req)` runs
Then it returns `false` and the cron route returns `401` without writing a `CronRun` row
Evidence:

- code: src/lib/cron/cron-auth.ts#isCronAuthorized
- test: src/lib/cron/cron-auth.test.ts › isCronAuthorized › refuses everything when CRON_SECRET is unset
- test: src/lib/cron/cron-auth.test.ts › isCronAuthorized › refuses a lowercase bearer scheme
- test: src/lib/cron/cron-auth.test.ts › isCronAuthorized › refuses the bare secret without the Bearer scheme

### S-067-3 Successful cron execution records CronRun summary, duration, and 2xx status

Role: anonymous
Given an authorized cron request where `handler()` returns `200` JSON `{ success: true, data: { ... } }`
When `withCronRun` completes
Then `CronRun` is updated with `finishedAt`, `ok: true`, `httpStatus: 200`, `durationMs`, and `summary = body.data`, and `logEvent` writes an `info` `"${name} done"` line to `app.log`
Evidence:

- code: src/lib/cron/with-cron-run.ts#withCronRun
- test: src/lib/cron/with-cron-run.test.ts › withCronRun › thành công: tạo CronRun, chạy handler, cập nhật finishedAt, ok: true, httpStatus: 200 và summary từ data

### S-067-4 Non-2xx response from handler records ok: false and truncated error

Role: anonymous
Given `handler()` catches an error via `handleApiError` and returns a `500` JSON response `{ success: false, error: "..." }`
When `withCronRun` inspects the cloned response
Then `CronRun` is updated with `ok: false`, `httpStatus: 500`, and `error` truncated to `1024` characters without calling `reportError` a second time
Evidence:

- code: src/lib/cron/with-cron-run.ts#withCronRun
- test: src/lib/cron/with-cron-run.test.ts › withCronRun › handler trả 500: CronRun.ok = false, httpStatus 500, error từ body, KHÔNG reportError cho lượt hỏng (handler đã ghi)
- test: src/lib/cron/with-cron-run.test.ts › withCronRun › cắt error của body nếu dài quá 1 KB (1024 ký tự)

### S-067-5 Uncaught throw inside handler records ok: false and re-throws

Role: anonymous
Given `handler()` throws an uncaught `Error` before returning a `Response`
When `withCronRun` catches the exception
Then it updates `CronRun` (if `runId` exists) with `finishedAt`, `ok: false`, `httpStatus: 500`, `durationMs`, and `truncate(err.message, 1024)`, emits `logEvent("info", "cron", "${name} done", { ok: false, ... })`, and re-throws `err` (unpinned by `with-cron-run.test.ts`)
Evidence:

- code: src/lib/cron/with-cron-run.ts#withCronRun

### S-067-6 CronRun bookkeeping DB failure does not abort the cron handler

Role: anonymous
Given `prisma.cronRun.create` or `prisma.cronRun.update` rejecting due to a DB error
When `withCronRun` runs
Then `reportError` logs the bookkeeping failure, `handler()` still executes (on create failure), and the handler's `Response` is returned unchanged
Evidence:

- code: src/lib/cron/with-cron-run.ts#withCronRun
- test: src/lib/cron/with-cron-run.test.ts › withCronRun › prisma.cronRun.create ném: reportError và vẫn chạy handler bình thường
- test: src/lib/cron/with-cron-run.test.ts › withCronRun › prisma.cronRun.update ném: reportError và vẫn trả về response của handler

### S-067-7 Concurrent overlapping cron invocations create separate CronRun rows with no lock

Role: anonymous
Given two overlapping requests to the same cron endpoint while the first is still running
When `withCronRun` executes for each request
Then no advisory or in-memory lock serializes them; both insert separate `CronRun` rows and execute `handler()` concurrently
Evidence:

- code: src/lib/cron/with-cron-run.ts#withCronRun

### S-067-8 CRON_JOBS registry stays in lockstep with deploy/crontab.oracle

Role: anonymous
Given the 7 definitions in `CRON_JOBS` (`subscriptions`, `notifications-cleanup`, `unverified-accounts`, `media-purge`, `course-edit-log-purge`, `asr-sweep`, `health-check`)
When `registry.test.ts` compares them against `deploy/crontab.oracle`
Then every `run-cron.sh <name>` line and cron expression matches `CRON_JOBS` in name and schedule
Evidence:

- code: src/lib/cron/registry.ts#CRON_JOBS
- test: src/lib/cron/registry.test.ts › CRON_JOBS registry › khớp hoàn toàn các dòng run-cron.sh trong deploy/crontab.oracle về tên và lịch

### S-067-9 evaluateCron distinguishes never, hung, failed, overdue, and ok in precedence order

Role: anonymous
Given a job definition and its latest `CronRun` row (or `null`) at time `now`
When `evaluateCron(job, last, now)` runs
Then `null` returns `"never"`, `finishedAt === null` with `diffMs > 30m` returns `"hung"` (even if older than cycle+grace), `ok === false` returns `"failed"`, `diffMs > cycleMs + graceMs` (`15m` interval / `60m` daily) returns `"overdue"`, and otherwise `"ok"`
Evidence:

- code: src/lib/cron/evaluate.ts#evaluateCron
- test: src/lib/cron/evaluate.test.ts › evaluateCron › trả về 'never' khi chưa từng có lượt chạy nào (last is null)
- test: src/lib/cron/evaluate.test.ts › evaluateCron › lượt chạy chưa xong (finishedAt: null) quá 30 phút => state: 'hung'
- test: src/lib/cron/evaluate.test.ts › evaluateCron › thứ tự ưu tiên: hung > failed > overdue > ok

### S-067-10 computeNextRunAt calculates the next UTC trigger strictly after now

Role: anonymous
Given a `dailyAtUtc` schedule (e.g., `02:00 UTC`) or an `everyMinutes` schedule (e.g., `10` or `15`)
When `computeNextRunAt(schedule, now)` runs
Then daily schedules return today's UTC target if `target > now` else tomorrow's, and interval schedules advance to the next minute multiple strictly greater than `now`
Evidence:

- code: src/lib/cron/evaluate.ts#computeNextRunAt
- test: src/lib/cron/evaluate.test.ts › evaluateCron › tính nextRunAt › daily 02:00 khi now = 03:00 UTC => 02:00 UTC ngày hôm sau
- test: src/lib/cron/evaluate.test.ts › evaluateCron › tính nextRunAt › everyMinutes 10 khi now = 03:10:00.000Z => 03:20 UTC cùng ngày

### S-067-11 CronRun rows older than 30 days are purged in batches by health-check

Role: anonymous
Given `CronRun` rows with `startedAt < now - 30 days`
When `GET /api/cron/health-check` executes `runHealthCheck` (`F-068`; `POST /api/admin/health/check` does not purge)
Then up to 10 batches of 1000 rows are deleted via `prisma.cronRun.deleteMany` and the count is reported in `summary.purged.cronRuns`
Evidence:

- code: src/lib/health/run-health-check.ts#runHealthCheck
- test: src/lib/health/run-health-check.test.ts › runHealthCheck › purges CronRun and LoginEvent older than 30 days in batches

### S-067-12 Admin views all 7 cron statuses, durations, and next run times on /admin/health

Role: admin
Given an `admin` viewing the Overview tab on `/admin/health` (`HealthOverviewTab`)
When `summary.crons` is rendered
Then each of the 7 registered jobs shows its schedule (`Asia/Ho_Chi_Minh`), status chip (`ok` / `failed` / `overdue` / `hung` / `never`, plus a warning chip if `failed > 0`), last run time, duration, and next run time
Evidence:

- code: src/app/admin/health/HealthOverviewTab.tsx#HealthOverviewTab
- test: src/app/admin/health/HealthOverviewTab.test.tsx › HealthOverviewTab › shows warning chip with failure count when a cron succeeded with failed items

### S-067-13 Cross-cutting cron routes link to their respective feature specs

Role: anonymous
Given the 7 registered cron endpoints (`/api/cron/course-edit-log-purge` in `F-024`, `/api/cron/notifications-cleanup` in `F-033`, `/api/cron/unverified-accounts` in `F-044`, `/api/cron/subscriptions` in `F-054`, `/api/cron/media-purge` in `F-064`, `/api/cron/asr-sweep` in `F-065`, and `/api/cron/health-check` in `F-068`)
When any of them runs
Then it enforces `isCronAuthorized(req)` and delegates execution tracking to `withCronRun`
Evidence:

- code: src/lib/cron/registry.ts#CRON_JOBS
- code: src/lib/cron/with-cron-run.ts#withCronRun

### S-067-14 Missing or non-JSON response body leaves summary undefined without failing withCronRun

Role: anonymous
Given `handler()` returns a non-JSON response or an unparseable JSON body
When `withCronRun` clones and parses the response
Then the parse error is caught silently and `CronRun` is still updated with `finishedAt`, `ok`, `httpStatus`, and `durationMs`
Evidence:

- code: src/lib/cron/with-cron-run.ts#withCronRun

## Endpoints

None — shared cron infrastructure; each cron endpoint is mapped in its own feature spec (`F-024`, `F-033`, `F-044`, `F-054`, `F-064`, `F-065`, and `F-068` for `GET /api/cron/health-check`).

## UI surfaces

- **admin:** Cron status table inside `HealthOverviewTab` on `/admin/health` (see `F-068` for full mount chain).
  Evidence:
  - code: src/app/admin/health/HealthOverviewTab.tsx#HealthOverviewTab

## Data

- `CronRun`

## Open questions

None.
