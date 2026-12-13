# F-069 Error Issues & Log Files

Domain: Platform ops
Status: as-is (verified 2026-12-13)

## Summary

Application logs and errors are written as JSON-lines files under `LOG_DIR` rather than the database (`D-448`), while `ErrorIssue` (`OPEN | RESOLVED | IGNORED`) tracks admin triage state per 16-hex-char error fingerprint. `reportError` (called by `handleApiError` on 5xx/unmapped errors and `onRequestError` in `src/instrumentation.ts`) computes a SHA-1 fingerprint from `source`, `name`, `normalizeMessage(message)`, and `firstAppFrame(stack) ?? route`, redacts URLs/fields/emails, and writes to `error.log` (10 MB × 5 rotations). `logEvent` writes `"info"` to `app.log` and `"warn"` to both `app.log` and `error.log`. `installAccessLog` (`src/instrumentation.ts` → `register()`) patches `http.Server.prototype.emit` to write `access.log` (20 MB × 10 rotations, `/24` or `/48` masked IP + HMAC `ipHash`, user/impersonator via `noteRequestUser`, `D-462`, disabled via `ACCESS_LOG=off`). Client-side `src/instrumentation-client.ts` only sets `zod/v4/core` `config({ jitless: true })` for strict CSP and does not report client errors. Admins inspect errors and logs via `GET /api/admin/health/errors`, `GET`/`PATCH /api/admin/health/errors/{fp}`, `GET /api/admin/health/logs`, `/admin/health?tab=errors|logs`, and `/admin/health/errors/[fp]`.

## Roles

| Role          | Access                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-069-2 (`403` on `/api/admin/health/errors*` and `/api/admin/health/logs`)                                                     |
| teacher-owner | see S-069-2 (`403` on `/api/admin/health/errors*` and `/api/admin/health/logs`)                                                     |
| co-teacher    | see S-069-2 (`403` on `/api/admin/health/errors*` and `/api/admin/health/logs`)                                                     |
| admin         | see S-069-1, S-069-3, S-069-4, S-069-5, S-069-6, S-069-7, S-069-8, S-069-9, S-069-10, S-069-14, S-069-15, S-069-16, S-069-17        |
| teacher       | see S-069-2 (`403` on `/api/admin/health/errors*` and `/api/admin/health/logs`)                                                     |
| anonymous     | see S-069-2, S-069-11, S-069-12, S-069-13 (`401` on admin endpoints; unauthenticated requests logged to `access.log` / `error.log`) |

## Rules

- **BR-069-1:** `GET /api/admin/health/errors`, `GET /api/admin/health/errors/{fp}`, `PATCH /api/admin/health/errors/{fp}`, and `GET /api/admin/health/logs` all call `requireAdmin(req)` (`401` unauthenticated/banned, `403` non-admin or impersonating admin).
  Evidence:
  - decision: D-448
  - endpoint: GET /api/admin/health/errors
  - endpoint: GET /api/admin/health/errors/{fp}
  - endpoint: PATCH /api/admin/health/errors/{fp}
  - endpoint: GET /api/admin/health/logs
  - code: src/app/api/admin/health/errors/route.ts#GET
  - code: src/app/api/admin/health/errors/[fp]/route.ts#GET
  - code: src/app/api/admin/health/errors/[fp]/route.ts#PATCH
  - code: src/app/api/admin/health/logs/route.ts#GET
- **BR-069-2:** `GET /api/admin/health/errors` aggregates `error.log` (and `.1`..`.5`) via `groupErrors`, derives `DisplayStatus` (`"new" | "regressed" | "resolved" | "ignored"`) via `deriveStatus(issue, lastSeen)` (`RESOLVED` with `lastSeen > resolvedAt` becomes `"regressed"`), computes `counts` (`attention`, `resolved`, `ignored`, `all`) after `source`/`q` filtering and before `status` filtering, and strips `latest.stack` from list items.
  Evidence:
  - decision: D-448
  - code: src/lib/observability/log-reader.ts#groupErrors
  - code: src/lib/observability/issue-status.ts#deriveStatus
  - test: src/app/api/admin/health/errors/route.test.ts › GET /api/admin/health/errors › returns 200 with items and counts for admin, stripping latest.stack
  - test: src/app/api/admin/health/errors/route.test.ts › GET /api/admin/health/errors › filters by status and calculates counts before status filtering
- **BR-069-3:** `GET /api/admin/health/errors/{fp}` and `PATCH /api/admin/health/errors/{fp}` validate `fp` against `/^[0-9a-f]{16}$/` (`400` on invalid); `GET` returns `404` if `fp` is absent from `error.log`, whereas `PATCH` validates `{ status: "RESOLVED" | "IGNORED" | "OPEN" }` via zod, upserts `ErrorIssue` (stamping `resolvedAt = now` and `resolvedVersion` only on `RESOLVED`, clearing both to `null` on `IGNORED`/`OPEN`), and records `AdminAuditLog` (`error_issue.resolved|ignored|open`).
  Evidence:
  - decision: D-448
  - code: src/app/api/admin/health/errors/[fp]/route.ts#PATCH
  - test: src/app/api/admin/health/errors/[fp]/route.test.ts › GET /api/admin/health/errors/[fp] › returns 404 when group is not found in logs
  - test: src/app/api/admin/health/errors/[fp]/route.test.ts › PATCH /api/admin/health/errors/[fp] › upserts RESOLVED with resolvedAt and resolvedVersion, logs audit action, and returns { fingerprint, status }
- **BR-069-4:** `GET /api/admin/health/logs` reads only hardcoded `app.log` and `error.log` plus their rotations `.1`…`.5` (`MAX_ROTATIONS = 5`, each file parsed in full and cached in a module-level `Map` keyed by `size:mtimeMs`, ignoring any `?file=` query param to prevent path traversal), merges newest-first while deduplicating `warn` lines present in both files, filters by `level` (default `"info"`, unrecognized falls back to `"info"`), `q` (`msg`/`route`/`requestId`), and valid ISO `from`/`to`, and paginates with a numeric offset `cursor` (default page size `200`).
  Evidence:
  - decision: D-448
  - code: src/app/api/admin/health/logs/route.ts#GET
  - code: src/lib/observability/log-reader.ts#filterLogs
  - code: src/lib/observability/log-reader.ts#paginate
  - test: src/app/api/admin/health/logs/route.test.ts › GET /api/admin/health/logs › supports pagination with cursor and ignores ?file=../../etc/passwd path traversal
- **BR-069-5:** `reportError` and `logEvent` redact URLs (`redactUrl` + `maskEmails`), `fields` (`redactFields` word-based key matching + `maskEmails`, depth cap 3), and `requestMeta` (`maskIp` `/24` or `/48`, HMAC `hashIp` keyed by `BETTER_AUTH_SECRET`, origin-only `referer`), while `ua` is truncated (`256`–`512` chars) without email/token redaction and `userId` is logged verbatim.
  Evidence:
  - decision: D-462
  - code: src/lib/observability/index.ts#reportError
  - code: src/lib/observability/redact.ts#redactFields
  - code: src/lib/observability/request-meta.ts#requestMeta
  - test: src/lib/observability/index.test.ts › reportError › ghi ip đã che từ request
  - test: src/lib/observability/redact.test.ts › redactUrl › che token và callback URL lồng trong verify-email

## Scenarios

### S-069-1 Admin lists aggregated error groups with counts and stripped stacks

Role: admin
Given an authenticated `admin` calling `GET /api/admin/health/errors`
When `groupErrors` aggregates `error.log` (+ `.1`..`.5`) and joins `ErrorIssue`
Then `counts` (`attention`, `resolved`, `ignored`, `all`) reflect `source`/`q` filters before `status` filtering (default `status=attention`), and each item omits `latest.stack`
Evidence:

- endpoint: GET /api/admin/health/errors
- code: src/app/api/admin/health/errors/route.ts#GET
- test: src/app/api/admin/health/errors/route.test.ts › GET /api/admin/health/errors › returns 200 with items and counts for admin, stripping latest.stack
- test: src/app/api/admin/health/errors/route.test.ts › GET /api/admin/health/errors › filters by status and calculates counts before status filtering

### S-069-2 Unauthenticated or non-admin caller is rejected on all error and log endpoints

Role: anonymous, student, teacher, teacher-owner, co-teacher
Given an unauthenticated visitor (`401`) or a non-admin / impersonating admin (`403`)
When calling `GET /api/admin/health/errors`, `GET`/`PATCH /api/admin/health/errors/{fp}`, or `GET /api/admin/health/logs`
Then `requireAdmin(req)` rejects with `401` or `403` before reading `LOG_DIR` or `ErrorIssue`
Evidence:

- code: src/app/api/admin/health/errors/route.ts#GET
- code: src/app/api/admin/health/errors/[fp]/route.ts#GET
- code: src/app/api/admin/health/errors/[fp]/route.ts#PATCH
- code: src/app/api/admin/health/logs/route.ts#GET
- test: src/app/api/admin/health/errors/route.test.ts › GET /api/admin/health/errors › returns 401 when unauthenticated
- test: src/app/api/admin/health/errors/route.test.ts › GET /api/admin/health/errors › returns 403 when non-admin (teacher/student)
- test: src/app/api/admin/health/logs/route.test.ts › GET /api/admin/health/logs › returns 401 when unauthenticated

### S-069-3 Admin views error detail and regressed status for a valid fingerprint

Role: admin
Given an authenticated `admin` calling `GET /api/admin/health/errors/{fp}` for a 16-hex-char fingerprint present in `error.log`
When `deriveStatus` compares `ErrorIssue.resolvedAt` against `group.lastSeen`
Then it returns `200` with full `latest.stack`, `hourly` 24-bucket counts, `issue` snapshot, and `status: "regressed"` if a newer occurrence arrived after `resolvedAt`
Evidence:

- endpoint: GET /api/admin/health/errors/{fp}
- code: src/app/api/admin/health/errors/[fp]/route.ts#GET
- test: src/app/api/admin/health/errors/[fp]/route.test.ts › GET /api/admin/health/errors/[fp] › returns 200 with full group details, status, and issue snapshot
- test: src/app/api/admin/health/errors/[fp]/route.test.ts › GET /api/admin/health/errors/[fp] › returns status: 'regressed' when issue is RESOLVED but a log line is newer than resolvedAt

### S-069-4 Invalid fingerprint format (400) or missing log group (404) on error detail

Role: admin
Given an authenticated `admin` requesting `GET /api/admin/health/errors/{fp}`
When `fp` does not match `/^[0-9a-f]{16}$/` or is absent from `error.log`
Then invalid `fp` returns `400` and missing `fp` returns `404`
Evidence:

- code: src/app/api/admin/health/errors/[fp]/route.ts#GET
- test: src/app/api/admin/health/errors/[fp]/route.test.ts › GET /api/admin/health/errors/[fp] › returns 400 when fp format is invalid
- test: src/app/api/admin/health/errors/[fp]/route.test.ts › GET /api/admin/health/errors/[fp] › returns 404 when group is not found in logs

### S-069-5 Admin updates ErrorIssue status (RESOLVED, IGNORED, OPEN) and records audit log

Role: admin
Given an authenticated `admin` sending `PATCH /api/admin/health/errors/{fp}` with `{ status: "RESOLVED" | "IGNORED" | "OPEN" }`
When `errorIssuePatchSchema.parse` succeeds
Then `prisma.errorIssue.upsert` stores `status`, `updatedById`, and `resolvedAt`/`resolvedVersion` (populated for `RESOLVED`, `null` for `IGNORED`/`OPEN`), and `logAdminAction` records `error_issue.resolved|ignored|open`
Evidence:

- endpoint: PATCH /api/admin/health/errors/{fp}
- code: src/app/api/admin/health/errors/[fp]/route.ts#PATCH
- test: src/app/api/admin/health/errors/[fp]/route.test.ts › PATCH /api/admin/health/errors/[fp] › upserts RESOLVED with resolvedAt and resolvedVersion, logs audit action, and returns { fingerprint, status }
- test: src/app/api/admin/health/errors/[fp]/route.test.ts › PATCH /api/admin/health/errors/[fp] › upserts IGNORED with null resolvedAt and resolvedVersion
- test: src/app/api/admin/health/errors/[fp]/route.test.ts › PATCH /api/admin/health/errors/[fp] › upserts OPEN with null resolvedAt and resolvedVersion

### S-069-6 Invalid status payload (400) vs malformed JSON (500) on PATCH /api/admin/health/errors/{fp}

Role: admin
Given an authenticated `admin` calling `PATCH /api/admin/health/errors/{fp}`
When `body.status` fails `errorIssuePatchSchema` (`400`) or `await req.json()` throws `SyntaxError` on malformed JSON
Then invalid `status` returns `400`, whereas malformed JSON falls through to `handleApiError` and returns `500` (`errors.generic`)
Evidence:

- code: src/app/api/admin/health/errors/[fp]/route.ts#PATCH
- code: src/lib/api-helpers.ts#handleApiError
- test: src/app/api/admin/health/errors/[fp]/route.test.ts › PATCH /api/admin/health/errors/[fp] › returns 400 when body status is invalid

### S-069-7 Concurrent PATCH RESOLVED and new error occurrence race on resolvedAt

Role: admin
Given an `admin` calling `PATCH /api/admin/health/errors/{fp}` (`RESOLVED`) while a new `error.log` entry is written in the same millisecond
When `deriveStatus` later checks `lastSeen.getTime() > resolvedAt.getTime()`
Then an occurrence logged strictly before `resolvedAt` stays `"resolved"`, while one logged after `resolvedAt` transitions the derived status to `"regressed"`
Evidence:

- code: src/lib/observability/issue-status.ts#deriveStatus
- code: src/app/api/admin/health/errors/[fp]/route.ts#PATCH

### S-069-8 Admin reads merged, filtered, cursor-paginated logs without path traversal

Role: admin
Given an authenticated `admin` calling `GET /api/admin/health/logs` with `?level=all&q=...&from=...&to=...&cursor=...&file=../../etc/passwd`
When the handler reads `app.log` and `error.log`
Then `?file=` is ignored, `warn` lines duplicated across both files are deduplicated once while parallel identical `error` lines are kept, and `paginate` returns up to `200` items + `nextCursor`
Evidence:

- endpoint: GET /api/admin/health/logs
- code: src/app/api/admin/health/logs/route.ts#GET
- test: src/app/api/admin/health/logs/route.test.ts › GET /api/admin/health/logs › supports pagination with cursor and ignores ?file=../../etc/passwd path traversal
- test: src/app/api/admin/health/logs/route.test.ts › GET /api/admin/health/logs › keeps two identical error lines from parallel requests
- test: src/app/api/admin/health/logs/route.test.ts › GET /api/admin/health/logs › drops only the error.log copy of a warn line that is also in app.log

### S-069-9 Missing LOG_DIR or rotated log files degrade gracefully

Role: admin
Given `LOG_DIR` unset/missing or the oldest rotated file (`error.log.5`) missing or truncated
When `readLogLinesWithMeta` and `groupErrors` run
Then missing `LOG_DIR` returns `{ lines: [], truncatedBefore: null }` without throwing, and groups whose `firstSeen <= truncatedBefore` set `firstSeenTruncated: true`
Evidence:

- code: src/lib/observability/log-reader.ts#readLogLinesWithMeta
- code: src/lib/observability/log-reader.ts#groupErrors

### S-069-10 Rotating writer shifts .log.1..5 at 10 MB (error/app) and .log.1..10 at 20 MB (access)

Role: admin
Given `createRotatingWriter` writing a line that pushes the active file over `maxBytes` (`10 MB` × `5` for `error.log`/`app.log`; `20 MB` × `10` for `access.log`)
When `writer.write(line)` executes
Then existing files shift `.1` → `.2` … `.maxFiles` (deleting the oldest) before appending to the active file, and `serializeLine` trims oversized lines to `16384` bytes (`LOG_LIMITS.line`)
Evidence:

- code: src/lib/observability/log-file.ts#createRotatingWriter
- code: src/lib/observability/index.ts#reportError
- test: src/lib/observability/index.test.ts › reportError › vẫn ghi JSON hợp lệ khi dữ liệu quá lớn

### S-069-11 reportError and handleApiError fingerprint and log 5xx and render errors

Role: anonymous
Given an unhandled exception caught by `handleApiError` (API/cron) or `onRequestError` in `src/instrumentation.ts` (RSC/render)
When `reportError` runs
Then it computes `errorFingerprint` (normalizing quoted strings, UUIDs, long IDs, and numbers, plus `firstAppFrame(stack) ?? route`), masks emails/URLs/fields, and writes JSON to `error.log` and `console.error`
Evidence:

- code: src/lib/api-helpers.ts#handleApiError
- code: src/instrumentation.ts#onRequestError
- code: src/lib/observability/fingerprint.ts#errorFingerprint
- test: src/lib/observability/index.test.ts › reportError › ghi lỗi kèm thông tin request
- test: src/lib/observability/fingerprint.test.ts › normalizeMessage › chuẩn hoá id dài và số

### S-069-12 installAccessLog logs redacted per-request access lines with userId and impBy

Role: anonymous
Given `installAccessLog()` called in `register()` (`src/instrumentation.ts`) and `ACCESS_LOG !== "off"`
When a non-static request (excluding `/_next/static/`, `/_next/image`, `/favicon`, `/api/health`, static extensions) finishes or aborts
Then `access.log` records `method`, redacted `url`, `status`, `durMs`, `kind` (`api|action|rsc|page`), `/24`/`/48` `ip`, `ipHash`, `country`, `ua`, `referer` origin, and `userId`/`role`/`impBy` (noted via `noteRequestUser` in `getAuthContext` and cleared on finish)
Evidence:

- decision: D-462
- code: src/instrumentation.ts#register
- code: src/lib/observability/access-log.ts#installAccessLog
- code: src/lib/observability/access-log.ts#noteRequestUser
- test: src/lib/observability/access-log.test.ts › access log (real http server) › writes one redacted line per request, with the noted user
- test: src/lib/observability/access-log.test.ts › access log (real http server) › writes impBy when the noted user is an impersonation target

### S-069-13 Client-side instrumentation disables zod JIT only (no client error reporting)

Role: anonymous
Given a browser loading the Next.js client bundle
When `src/instrumentation-client.ts` (no exported symbol; verified no `window.onerror` or `unhandledrejection` handlers exist in `src/`) executes before client code
Then it calls `config({ jitless: true })` from `zod/v4/core` to satisfy strict CSP (`no eval`) and performs no client-side error capture or upload
Evidence:

- decision: D-457
- test: src/instrumentation-client.test.ts › instrumentation-client (D-457 Z1) › sets zod jitless to true

### S-069-14 ErrorsTab filters, debounces search, ignores stale responses, and patches issue status

Role: admin
Given an `admin` on `/admin/health?tab=errors` (`ErrorsTab`)
When they switch status pills (`attention`, `resolved`, `ignored`, `all`), filter by `source`, type in search (300ms debounce), or mark a row `RESOLVED` / `IGNORED` / `OPEN` via `RowActionsMenu`
Then stale in-flight fetches are discarded via `requestIdRef`, `PATCH` refreshes the list and counts, and error strings render as escaped React text
Evidence:

- code: src/app/admin/health/ErrorsTab.tsx#ErrorsTab
- test: src/app/admin/health/ErrorsTab.test.tsx › ErrorsTab › fetches errors with default status=attention on mount
- test: src/app/admin/health/ErrorsTab.test.tsx › ErrorsTab › calls PATCH when marking as resolved from row action menu
- test: src/app/admin/health/ErrorsTab.test.tsx › ErrorsTab › ignores a stale response that resolves after a newer one

### S-069-15 LogsTab filters by level and range, paginates older lines, and expands JSON context

Role: admin
Given an `admin` on `/admin/health?tab=logs` (`LogsTab`)
When they select `level` (`all`/`info`/`warn`/`error`), apply `range` (`1h`/`24h`/`7d`), search `q` (300ms debounce), click "Load older", or expand a log row
Then `LogsTab` appends cursor pages and toggles `node_modules` stack hiding (`maskStackLines`) without `dangerouslySetInnerHTML`
Evidence:

- code: src/app/admin/health/LogsTab.tsx#LogsTab
- code: src/app/admin/health/health-helpers.ts#maskStackLines
- test: src/app/admin/health/LogsTab.test.tsx › LogsTab › fetches logs on mount and renders lines
- test: src/app/admin/health/LogsTab.test.tsx › LogsTab › expands JSON context on click and toggles library stack lines

### S-069-16 ErrorDetailView and AdminLayout badge surface error detail and 24h attention count

Role: admin
Given an `admin` visiting `/admin/health/errors/[fp]` (`AdminErrorDetailPage` → `ErrorDetailView`) or any `/admin` page (`AdminLayout` → `getAdminBadges`)
When `ErrorDetailView` fetches `GET /api/admin/health/errors/{fp}` and `getAdminBadges` scans 24h `error.log` groups
Then `ErrorDetailView` shows the 24h bar chart, masked stack, `user-agent` summary, and `RESOLVED`/`IGNORED` buttons (`404` empty state when missing), while `AdminLayout` passes `badges.health` to `AdminShell`
Evidence:

- code: src/app/admin/health/errors/[fp]/page.tsx#AdminErrorDetailPage
- code: src/app/admin/health/errors/[fp]/ErrorDetailView.tsx#ErrorDetailView
- code: src/app/admin/layout.tsx#AdminLayout
- code: src/lib/admin-overview.ts#getAdminBadges
- test: src/app/admin/health/errors/[fp]/ErrorDetailView.test.tsx › ErrorDetailView › fetches error detail, hides node_modules stack lines by default, and reveals on click
- test: src/app/admin/health/errors/[fp]/ErrorDetailView.test.tsx › ErrorDetailView › renders 404 empty state when error group is not found

### S-069-17 PATCH /api/admin/health/errors/{fp} upserts orphan ErrorIssue rows without checking error.log

Role: admin
Given an authenticated `admin` sending `PATCH /api/admin/health/errors/{fp}` with a valid 16-hex-char `fp` that does not exist in `error.log`
When `errorIssuePatchSchema.parse` succeeds
Then `prisma.errorIssue.upsert` creates an `ErrorIssue` row in the database without checking `error.log` (contrasting `GET`, which returns `404`), leaving an orphan row with no purge job
Evidence:

- code: src/app/api/admin/health/errors/[fp]/route.ts#PATCH
- code: src/app/api/admin/health/errors/[fp]/route.ts#GET

## Endpoints

| Method & Path                       | Purpose                                                               |
| ----------------------------------- | --------------------------------------------------------------------- |
| GET /api/admin/health/errors        | Aggregated error groups from `error.log` + `ErrorIssue` status counts |
| GET /api/admin/health/errors/{fp}   | Full error group detail + `ErrorIssue` snapshot for 16-hex `fp`       |
| PATCH /api/admin/health/errors/{fp} | Upsert `ErrorIssue` status (`RESOLVED`/`IGNORED`/`OPEN`) + audit log  |
| GET /api/admin/health/logs          | Merged, filtered, cursor-paginated `app.log` + `error.log` lines      |

## UI surfaces

- **admin:** `/admin/health?tab=errors` (`ErrorsTab`, mounted by `HealthView` inside `AdminHealthPage`) and `/admin/health?tab=logs` (`LogsTab`, mounted by `HealthView`).
  Evidence:
  - code: src/app/admin/health/ErrorsTab.tsx#ErrorsTab
  - code: src/app/admin/health/LogsTab.tsx#LogsTab
  - code: src/app/admin/health/HealthView.tsx#HealthView
- **admin:** `/admin/health/errors/[fp]` (`AdminErrorDetailPage` → `ErrorDetailView`) inside `AdminShell`.
  Evidence:
  - code: src/app/admin/health/errors/[fp]/page.tsx#AdminErrorDetailPage
  - code: src/app/admin/health/errors/[fp]/ErrorDetailView.tsx#ErrorDetailView
- **admin:** Sidebar health badge on every `/admin/*` page (`AdminLayout` → `getAdminBadges` → `AdminShell`).
  Evidence:
  - code: src/app/admin/layout.tsx#AdminLayout
  - code: src/lib/admin-overview.ts#getAdminBadges

## Data

- `ErrorIssue` (no retention purge: `errorIssue.delete` / `deleteMany` is absent across `src/`, `scripts/`, and `deploy/`)
- `ErrorIssueStatus`

## Open questions

- **OQ-069-1:** Open product decision (`R-10` in `docs/legal-compliance.md` — "Luật sư xác nhận"): `access.log` rotated files are deleted after 30 days (`deploy/crontab.oracle`) and `error.log`/`app.log` rotate only by size (`10 MB` × `5`), as acknowledged in `docs/legal-compliance.md` §3.2 ("`access.log` xoá bản xoay vòng sau 30 ngày (D-462), `error.log` chỉ xoay theo dung lượng (R-10)"). Tracked in #140.
- **OQ-069-2:** `src/lib/observability/request-meta.ts` reads the first `x-forwarded-for` entry when `cf-connecting-ip` is absent instead of `clientIp(req)` (`src/lib/client-ip.ts`), contradicting `.agents/skills/rbac/SKILL.md` ("**`clientIp(req)` from `src/lib/client-ip.ts` is the only way to read the caller's IP.** The first entry of `X-Forwarded-For` is whatever the client typed."). Note: `.agents/skills/legal-compliance/SKILL.md` names `request-meta.ts` as the sanctioned path; production runs behind cloudflared (`D-462`), where Cloudflare supplies `cf-connecting-ip` (`src/lib/client-ip.ts`); raw IP is masked to `/24` or `/48` before writing, and only `ipHash` derives from the spoofable value (separate instance beside `#98`, which covers `src/proxy.ts`). Tracked in #141.
