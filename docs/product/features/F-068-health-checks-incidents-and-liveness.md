# F-068 Health Checks, Incidents & Liveness

Domain: Platform ops
Status: as-is (verified 2026-12-13)

## Summary

Platform health spans three endpoints: `GET /api/health` (public Docker/deploy liveness probe returning process status, version, uptime, and `config: "ok" | "incomplete"` without touching the DB, `D-401`), `POST /api/admin/health/check` (admin-only live ping of DB + `LOG_DIR` returning `{ db, logDir, version, uptimeSec, alertEmailsConfigured }` without sending emails or writing `CronRun`), and `GET /api/cron/health-check` (scheduled every 15 minutes in `deploy/crontab.oracle`, wrapped in `withCronRun("health-check", ...)`). `runHealthCheck` checks DB (`pingDb` 5s timeout), `LOG_DIR` (`checkLogDir` write probe + `.log` size sum + `statfsSync` free bytes), and the 7 `CRON_JOBS` (not R2, Bunny, or email); diffs `openIncidents` against the prior run to email `ALERT_EMAILS` recipients (`healthIncidentEmail`, escaped via `escapeHtml`); aggregates 24h `error.log` counts and sends up to 10 unnotified/regressed 500 `api`/`render` groups in one `errorBulletinEmail` (stamping `ErrorIssue.lastNotifiedAt`); and purges `CronRun` and `LoginEvent` rows older than 30 days in batches. Admins inspect the Overview tab on `/admin/health` (`HealthView` → `HealthOverviewTab`) and `/admin` (`AdminOverviewView`).

## Roles

| Role          | Access                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| student       | see S-068-1, S-068-3 (`200` on `GET /api/health`; `403` on `POST /api/admin/health/check`; `401` on `GET /api/cron/health-check`)                                        |
| teacher-owner | see S-068-1, S-068-3 (`200` on `GET /api/health`; `403` on `POST /api/admin/health/check`; `401` on `GET /api/cron/health-check`)                                        |
| co-teacher    | see S-068-1, S-068-3 (`200` on `GET /api/health`; `403` on `POST /api/admin/health/check`; `401` on `GET /api/cron/health-check`)                                        |
| admin         | see S-068-1, S-068-2, S-068-3, S-068-13, S-068-14, S-068-15 (`POST /api/admin/health/check`, `/admin/health` Overview; `403` while impersonating a non-admin in S-068-3) |
| teacher       | see S-068-1, S-068-3 (`200` on `GET /api/health`; `403` on `POST /api/admin/health/check`; `401` on `GET /api/cron/health-check`)                                        |
| anonymous     | see S-068-1, S-068-3, S-068-4, S-068-5, S-068-6, S-068-7, S-068-8, S-068-9, S-068-10, S-068-11, S-068-12, S-068-16 (`GET /api/health` + cron)                            |

## Rules

- **BR-068-1:** `GET /api/health` is public, `force-dynamic`, never queries the DB, and always returns `200 { status: "ok", version, uptime, config: checkEnv().ok ? "ok" : "incomplete" }` (omitting missing env variable names so the public endpoint leaks no secrets; skipped by `access.log` via `shouldSkipPath`).
  Evidence:
  - decision: D-401
  - endpoint: GET /api/health
  - code: src/app/api/health/route.ts#GET
  - code: src/lib/observability/access-log.ts#shouldSkipPath
  - test: src/app/api/health/route.test.ts › GET /api/health › KHÔNG truy vấn DB — prisma bị mock rỗng mà vẫn 200
  - test: src/app/api/health/route.test.ts › GET /api/health › cờ config › vẫn trả status ok khi cấu hình thiếu — probe đo tiến trình sống, không đo cấu hình
- **BR-068-2:** `POST /api/admin/health/check` enforces `requireAdmin(req)` (`401`/`403`) and runs only `pingDb()` + `checkLogDir(getLogDir())`, returning `200 { db, logDir, version, uptimeSec, alertEmailsConfigured }` without sending emails or writing `CronRun`.
  Evidence:
  - decision: D-448
  - endpoint: POST /api/admin/health/check
  - code: src/app/api/admin/health/check/route.ts#POST
  - test: src/app/api/admin/health/check/route.test.ts › POST /api/admin/health/check › returns 200 with live check results { db, logDir, version, uptimeSec } without sending email or writing CronRun
- **BR-068-3:** `GET /api/cron/health-check` enforces `isCronAuthorized(req)` (`401`) and runs `runHealthCheck(new Date())` inside `withCronRun("health-check", ...)` (catching errors with `handleApiError`); `runHealthCheck` checks DB (`SELECT 1` with 5s timeout), `LOG_DIR` (write/unlink `.health-probe`, sum `*.log*` bytes, `statfsSync`), and all 7 `CRON_JOBS` (excluding `health-check` itself from `openIncidents` so it does not self-report).
  Evidence:
  - decision: D-448
  - endpoint: GET /api/cron/health-check
  - code: src/app/api/cron/health-check/route.ts#GET
  - code: src/lib/health/run-health-check.ts#runHealthCheck
  - code: src/lib/health/checks.ts#pingDb
  - code: src/lib/health/checks.ts#checkLogDir
  - test: src/app/api/cron/health-check/route.test.ts › GET /api/cron/health-check › executes withCronRun and returns 200 with summary when secret matches
- **BR-068-4:** Incident notifications diff `currentOpen` against `prevOpen` (taken from the latest `ok: true` `CronRun` summary if newer than `lastOpenIncidentsInMemory`, else `lastOpenIncidentsInMemory`) and email `ALERT_EMAILS` (`getAlertRecipients()`) via `healthIncidentEmail` (HTML-escaped via `escapeHtml`) whenever `opened` or `closed` is non-empty; `selectBulletin` sends at most 10 `api`/`render` `error`-level `500` groups (new unnotified or regressed with `lastNotifiedAt < resolvedAt`, excluding `IGNORED`) in one `errorBulletinEmail` and upserts `ErrorIssue.lastNotifiedAt = now`.
  Evidence:
  - decision: D-448
  - code: src/lib/health/incidents.ts#diffIncidents
  - code: src/lib/health/bulletin.ts#getAlertRecipients
  - code: src/lib/health/bulletin.ts#selectBulletin
  - code: src/lib/email/templates.ts#healthIncidentEmail
  - code: src/lib/email/templates.ts#errorBulletinEmail
  - test: src/lib/health/run-health-check.test.ts › runHealthCheck › tracks incident opening and closing across consecutive runs
  - test: src/lib/health/run-health-check.test.ts › runHealthCheck › gathers multiple new 500 errors into exactly ONE bulletin email and updates ErrorIssue
- **BR-068-5:** `runHealthCheck` purges `CronRun` (`startedAt < now - 30d`) and `LoginEvent` (`createdAt < now - 30d`) in batches of 1000 (up to 10 batches each); on `/admin/health` and `/admin`, `resolveLiveHealthSummary` re-evaluates live `CronRun` rows over the latest snapshot and marks `health-check` `"overdue"` when `checkedAt` is older than 30 minutes (unless its latest finished run is `"failed"`).
  Evidence:
  - decision: D-448
  - code: src/lib/health/run-health-check.ts#resolveLiveHealthSummary
  - test: src/lib/health/run-health-check.test.ts › runHealthCheck › purges CronRun and LoginEvent older than 30 days in batches
  - test: src/lib/health/run-health-check.test.ts › resolveLiveHealthSummary › treats health-check as overdue only when the snapshot is older than 30 minutes

## Scenarios

### S-068-1 Public liveness probe returns 200 without querying the database

Role: anonymous, student, teacher, teacher-owner, co-teacher, admin
Given a request to `GET /api/health` (from Docker healthcheck in `docker-compose.yml` or `deploy/deploy.sh`)
When the handler runs
Then it returns `200 { status: "ok", version, uptime, config: "ok" | "incomplete" }` without querying Prisma, keeping `status: "ok"` even when env vars are missing
Evidence:

- decision: D-401
- endpoint: GET /api/health
- code: src/app/api/health/route.ts#GET
- test: src/app/api/health/route.test.ts › GET /api/health › KHÔNG truy vấn DB — prisma bị mock rỗng mà vẫn 200
- test: src/app/api/health/route.test.ts › GET /api/health › cờ config › trả 'incomplete' khi còn biến bắt buộc chưa đặt
- test: src/app/api/health/route.test.ts › GET /api/health › cờ config › vẫn trả status ok khi cấu hình thiếu — probe đo tiến trình sống, không đo cấu hình

### S-068-2 Admin triggers on-demand live check without emailing or writing CronRun

Role: admin
Given an authenticated `admin` clicking "Check Now" (`POST /api/admin/health/check`)
When `requireAdmin(req)` passes
Then the handler runs `pingDb()` and `checkLogDir(getLogDir())` and returns `200 { db, logDir, version, uptimeSec, alertEmailsConfigured }` without sending any email or creating a `CronRun` row
Evidence:

- endpoint: POST /api/admin/health/check
- code: src/app/api/admin/health/check/route.ts#POST
- test: src/app/api/admin/health/check/route.test.ts › POST /api/admin/health/check › returns 200 with live check results { db, logDir, version, uptimeSec } without sending email or writing CronRun

### S-068-3 Non-admin, unauthenticated, or impersonating caller is rejected on POST /api/admin/health/check

Role: anonymous, student, teacher, teacher-owner, co-teacher, admin
Given an unauthenticated visitor (`401`) or a signed-in non-admin / `admin` currently impersonating a non-admin user (`403`, Better Auth's intended behaviour via `getAuthContext`/`requireAdmin`)
When calling `POST /api/admin/health/check`
Then `requireAdmin(req)` throws `AuthError` and `handleApiError` returns `401` or `403`
Evidence:

- code: src/app/api/admin/health/check/route.ts#POST
- code: src/lib/auth.ts#requireAdmin
- test: src/app/api/admin/health/check/route.test.ts › POST /api/admin/health/check › returns 401 when unauthenticated
- test: src/app/api/admin/health/check/route.test.ts › POST /api/admin/health/check › returns 403 when non-admin

### S-068-4 Unauthorized cron caller receives 401 on GET /api/cron/health-check

Role: anonymous
Given a request to `GET /api/cron/health-check` with missing `Authorization`, wrong token, or unset `CRON_SECRET`
When `isCronAuthorized(req)` runs
Then the route returns `401` without invoking `withCronRun` or `runHealthCheck`
Evidence:

- endpoint: GET /api/cron/health-check
- code: src/app/api/cron/health-check/route.ts#GET
- test: src/app/api/cron/health-check/route.test.ts › GET /api/cron/health-check › returns 401 when authorization header is missing
- test: src/app/api/cron/health-check/route.test.ts › GET /api/cron/health-check › returns 401 when authorization token is wrong
- test: src/app/api/cron/health-check/route.test.ts › GET /api/cron/health-check › returns 401 when CRON_SECRET is not set

### S-068-5 Authorized health-check cron runs full check and records CronRun

Role: anonymous
Given a valid `Authorization: Bearer <CRON_SECRET>` request to `GET /api/cron/health-check`
When `withCronRun("health-check", ...)` runs `runHealthCheck(new Date())`
Then it returns `200` with the `HealthSummary` payload (DB, `logDir`, 7 crons, `openIncidents`, `errors24h`, `bulletinSent`, `purged`) and records it in `CronRun` (errors inside `runHealthCheck` are caught by `handleApiError` → `500`)
Evidence:

- code: src/app/api/cron/health-check/route.ts#GET
- test: src/app/api/cron/health-check/route.test.ts › GET /api/cron/health-check › executes withCronRun and returns 200 with summary when secret matches
- test: src/app/api/cron/health-check/route.test.ts › GET /api/cron/health-check › handles error during runHealthCheck via handleApiError

### S-068-6 pingDb times out after 5 seconds and returns ok: false without throwing

Role: anonymous
Given a DB `SELECT 1` query that throws or hangs past 5 seconds
When `pingDb()` executes
Then it returns `{ ok: false, ms: null }` without throwing outward so `runHealthCheck` can record a `"db"` incident
Evidence:

- code: src/lib/health/checks.ts#pingDb
- test: src/lib/health/checks.test.ts › pingDb › returns ok: false and ms: null when query throws without throwing outward
- test: src/lib/health/checks.test.ts › pingDb › times out if query exceeds 5 seconds and returns ok: false

### S-068-7 checkLogDir probes writeability, sums .log* sizes, and handles missing LOG_DIR

Role: anonymous
Given `LOG_DIR` is undefined, non-existent, or a writable directory containing `.log*` files
When `checkLogDir(dir)` runs
Then missing/unwritable directories return `{ ok: false, usedBytes: null, freeBytes: null }`, while a writable directory writes+unlinks `.health-probe`, sums `.log` file sizes, and reads `freeBytes` via `statfsSync`
Evidence:

- code: src/lib/health/checks.ts#checkLogDir
- test: src/lib/health/checks.test.ts › checkLogDir › returns ok: false and nulls when dir is undefined
- test: src/lib/health/checks.test.ts › checkLogDir › returns ok: false and nulls when dir does not exist
- test: src/lib/health/checks.test.ts › checkLogDir › probes write/delete, sums *.log* files and gets freeBytes on valid dir

### S-068-8 Incident diffing notifies ALERT_EMAILS on open and recovery, even across DB outages

Role: anonymous
Given `ALERT_EMAILS` configured and consecutive `runHealthCheck` runs where an incident (`db`, `logdir`, or `cron:<name>:<state>`) opens and later closes
When `diffIncidents(prevOpen, currentOpen)` detects non-empty `opened` or `closed`
Then `healthIncidentEmail` is sent to each recipient in `ALERT_EMAILS` (using `lastOpenIncidentsInMemory` when DB was down so recovery is still emailed; no emails when `ALERT_EMAILS` is empty)
Evidence:

- code: src/lib/health/run-health-check.ts#runHealthCheck
- code: src/lib/health/incidents.ts#diffIncidents
- code: src/lib/health/bulletin.ts#getAlertRecipients
- test: src/lib/health/run-health-check.test.ts › runHealthCheck › tracks incident opening and closing across consecutive runs
- test: src/lib/health/run-health-check.test.ts › runHealthCheck › sends recovery incident email when DB recovers even if DB summary is stale from before crash
- test: src/lib/health/run-health-check.test.ts › runHealthCheck › sends no emails when ALERT_EMAILS is not configured

### S-068-9 Error bulletin batches up to 10 unnotified/regressed 500 errors and stamps lastNotifiedAt

Role: anonymous
Given `error.log` containing multiple `api`/`render` `error`-level `500` groups (new unnotified or regressed with `lastNotifiedAt < resolvedAt`, excluding `IGNORED`, non-500, and `warn`)
When `selectBulletin` and `runHealthCheck` run with `ALERT_EMAILS` configured
Then up to 10 groups are sent in a single `errorBulletinEmail` per recipient (with HTML-escaped message/route) and each included fingerprint is upserted in `ErrorIssue` with `lastNotifiedAt = now`
Evidence:

- code: src/lib/health/bulletin.ts#selectBulletin
- code: src/lib/email/templates.ts#errorBulletinEmail
- test: src/lib/health/run-health-check.test.ts › runHealthCheck › gathers multiple new 500 errors into exactly ONE bulletin email and updates ErrorIssue
- test: src/lib/health/bulletin.test.ts › selectBulletin › caps result at 10 items when given 15 valid groups
- test: src/lib/health/bulletin.test.ts › selectBulletin › excludes non-500 status and non-api/render sources and warnings

### S-068-10 runHealthCheck purges CronRun and LoginEvent older than 30 days in batches

Role: anonymous
Given `CronRun` and `LoginEvent` rows with timestamps strictly before `now - 30 days`
When `runHealthCheck` reaches step 8
Then it deletes up to 10 batches of 1000 rows per table via `deleteMany` and records counts in `summary.purged` (swallowing partial DB errors)
Evidence:

- code: src/lib/health/run-health-check.ts#runHealthCheck
- test: src/lib/health/run-health-check.test.ts › runHealthCheck › purges CronRun and LoginEvent older than 30 days in batches
- test: src/lib/health/run-health-check.test.ts › runHealthCheck › uses exact now - 30 days timestamp for purging old records

### S-068-11 Two concurrent health-check cron runs have no lock and can double-send alerts

Role: anonymous
Given two overlapping `GET /api/cron/health-check` calls before the first updates `CronRun.summary` or `ErrorIssue.lastNotifiedAt`
When both execute `runHealthCheck` concurrently
Then neither `withCronRun` nor `runHealthCheck` holds an advisory lock, so both may diff against the same prior snapshot and send duplicate incident or bulletin emails
Evidence:

- code: src/lib/health/run-health-check.ts#runHealthCheck
- code: src/lib/cron/with-cron-run.ts#withCronRun

### S-068-12 Email send failures inside runHealthCheck are swallowed without failing the cron run

Role: anonymous
Given `sendEmail` rejecting for an `ALERT_EMAILS` recipient during incident or bulletin dispatch
When `runHealthCheck` catches the error
Then it continues to the next recipient and still returns `200` with the `HealthSummary`
Evidence:

- code: src/lib/health/run-health-check.ts#runHealthCheck

### S-068-13 AdminHealthPage re-evaluates live cron state and handles missing or failing snapshots

Role: admin
Given an `admin` loading `/admin/health`
When `AdminHealthPage` runs `getLatestHealthSummary()` + `resolveLiveHealthSummary()`
Then stale snapshots (> 30m) mark `health-check` `"overdue"` (unless latest finished run `"failed"`), missing snapshots check if the latest `health-check` run failed (`emptyReason: "failing"` vs `"never"`), and `errorBadgeCount` falls back to `summary.errors24h.needsAttention` if `getAdminBadges` rejects
Evidence:

- code: src/app/admin/health/page.tsx#AdminHealthPage
- test: src/app/admin/health/page.test.tsx › AdminHealthPage › re-evaluates snapshot from 3 days ago as health-check overdue with incident
- test: src/app/admin/health/page.test.tsx › AdminHealthPage › falls back to summary.errors24h.needsAttention when getAdminBadges rejects
- test: src/app/admin/health/page.test.tsx › AdminHealthPage › sets emptyReason to failing when there is no snapshot and latest health-check failed

### S-068-14 HealthView switches ?tab=overview|errors|logs and updates state on Check Now

Role: admin
Given an `admin` on `/admin/health`
When they switch tabs (`overview`, `errors`, `logs`) or click "Check Now" (`POST /api/admin/health/check`)
Then URL `?tab=` updates (`overview` removes `?tab`), and "Check Now" updates `uptimeSec`, `db`, `logDir`, and `openIncidents` in place (or shows a `ModernAlert` banner when `summary` is null)
Evidence:

- code: src/app/admin/health/HealthView.tsx#HealthView
- test: src/app/admin/health/HealthView.test.tsx › HealthView › switches tab and updates URL on click
- test: src/app/admin/health/HealthView.test.tsx › HealthView › calls live check endpoint on Check Now click
- test: src/app/admin/health/HealthView.test.tsx › HealthView › keeps empty state and shows live check alert when there is no snapshot (both ok)

### S-068-15 HealthOverviewTab renders incident band, 4 metric cards, and cron table

Role: admin
Given `HealthOverviewTab` receiving `summary` (or `null`)
When rendered
Then it displays green/red status band with translated incident keys, 4 metric cards (App version/uptime, DB status/ms, `LOG_DIR` used/free bytes, 24h errors + `alertEmailsConfigured` note), and the 7-row cron table (or `emptySummary`/`emptySummaryFailing` empty state)
Evidence:

- code: src/app/admin/health/HealthOverviewTab.tsx#HealthOverviewTab
- test: src/app/admin/health/HealthOverviewTab.test.tsx › HealthOverviewTab › renders green band when openIncidents is empty
- test: src/app/admin/health/HealthOverviewTab.test.tsx › HealthOverviewTab › renders red band and incident count when openIncidents has items
- test: src/app/admin/health/HealthOverviewTab.test.tsx › HealthOverviewTab › shows not writable when logDir.ok is false

### S-068-16 Flapping incident sends one email per 15-minute cron run without throttling

Role: anonymous
Given an incident (e.g., `cron:asr-sweep:overdue`) that toggles between open and resolved across consecutive 15-minute `GET /api/cron/health-check` runs
When `diffIncidents(prevOpen, currentOpen)` finds non-empty `opened` or `closed` on each run
Then `runHealthCheck` sends a `healthIncidentEmail` to every `ALERT_EMAILS` recipient on every flip with no cooldown or per-incident throttle beyond the open/close diff
Evidence:

- code: src/lib/health/run-health-check.ts#runHealthCheck
- code: src/lib/health/incidents.ts#diffIncidents

## Endpoints

| Method & Path                | Purpose                                                        |
| ---------------------------- | -------------------------------------------------------------- |
| POST /api/admin/health/check | Admin-only live DB + `LOG_DIR` check (no email, no `CronRun`)  |
| GET /api/cron/health-check   | Scheduled 15m health check, incident/bulletin email, 30d purge |
| GET /api/health              | Public Docker/deploy liveness probe (no DB, `config` flag)     |

## UI surfaces

- **admin:** `/admin/health` (`AdminHealthPage` → `HealthView` → `HealthOverviewTab` when `activeTab === "overview"`), inside `AdminShell` (`<AuthGuard roles={["admin"]}>`).
  Evidence:
  - code: src/app/admin/health/page.tsx#AdminHealthPage
  - code: src/app/admin/health/HealthView.tsx#HealthView
  - code: src/app/admin/health/HealthOverviewTab.tsx#HealthOverviewTab
- **admin:** `/admin` (`AdminIndexPage` → `AdminOverviewView`) renders `data.system` (`HealthSummary`) from `getAdminOverview`.
  Evidence:
  - code: src/app/admin/page.tsx#AdminIndexPage
  - code: src/lib/admin-overview.ts#getAdminOverview

## Data

- `CronRun` (queried for latest `health-check` + 7 job runs; purged > 30 days)
- `ErrorIssue` (`lastNotifiedAt` updated by bulletin)
- `LoginEvent` (purged > 30 days; model owned by Identity & auth)

## Open questions

None.
