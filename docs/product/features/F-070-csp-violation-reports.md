# F-070 CSP Violation Reports

Domain: Platform ops
Status: as-is (verified 2026-12-13)

## Summary

The app sends two Content Security Policy headers (`D-457`): an enforced `Content-Security-Policy` (`frame-src` allowlist + `frame-ancestors 'self'`, `src/lib/security-headers.ts` via `buildContentSecurityPolicy`) and a per-request `Content-Security-Policy-Report-Only` (`script-src 'nonce-<nonce>' 'strict-dynamic' https: 'unsafe-inline'` + `object-src 'none'; base-uri 'self'; report-uri /api/csp-report`, set in `src/proxy.ts` using `createNonce` and `buildScriptPolicy`). `POST /api/csp-report` is a public, unauthenticated collector that rate-limits by `clientIp(req)` (`30` reports / `60s` in-process memory limiter), caps request bodies at `8192` bytes, parses both legacy `{ "csp-report": { ... } }` and Reporting API `[{ type: "csp-violation", body: { ... } }]` payloads, sanitises `directive`, `blocked` (origin/keyword/scheme only), and `page` (pathname only, never query/hash/`script-sample`), deduplicates `seen:${directive}|${blocked}|${page}` for `600s`, logs `info` to `app.log`, and always returns an empty `204` across every branch so senders learn nothing.

## Roles

| Role          | Access                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| student       | see S-070-1 (browser may submit unauthenticated `POST /api/csp-report`; receives `204`)                |
| teacher-owner | see S-070-1 (browser may submit unauthenticated `POST /api/csp-report`; receives `204`)                |
| co-teacher    | see S-070-1 (browser may submit unauthenticated `POST /api/csp-report`; receives `204`)                |
| admin         | see S-070-1, S-070-10 (`204` on `POST /api/csp-report`; views logged violations in `LogsTab`)          |
| teacher       | see S-070-1 (browser may submit unauthenticated `POST /api/csp-report`; receives `204`)                |
| anonymous     | see S-070-1, S-070-2, S-070-3, S-070-4, S-070-5, S-070-6, S-070-7, S-070-8, S-070-9 (public collector) |

## Rules

- **BR-070-1:** `POST /api/csp-report` is public (browsers send CSP reports without session cookies), exports `POST` only (other methods fall through to Next's `405`), and always returns `204` with an empty body (`NO_CONTENT`) on every branch — valid report, rate-limited, oversized, malformed JSON, or unknown shape.
  Evidence:
  - decision: D-457
  - endpoint: POST /api/csp-report
  - code: src/app/api/csp-report/route.ts#POST
  - test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › always answers with an empty 204
  - test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › exports POST only — GET falls through to Next's 405
- **BR-070-2:** Rate limiting uses `clientIp(req)` with an in-process memory limiter (`maxKeys: 10_000`) at `30` reports per IP per `60s`; requests over the limit return `204` silently without reading the body or logging.
  Evidence:
  - decision: D-457
  - code: src/app/api/csp-report/route.ts#POST
  - code: src/lib/client-ip.ts#clientIp
  - test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › rate-limits by client IP using in-process memory limiter
  - test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › rate-limited (hit returns false): 204 and no log, the sender is not told
- **BR-070-3:** Request bodies are capped at `8192` bytes (`MAX_BODY_BYTES`) via both the `content-length` header and a streaming `ReadableStream` byte counter that cancels early on overflow; both legacy `csp-report` and Reporting API `[{ type: "csp-violation", body }]` shapes are extracted.
  Evidence:
  - code: src/app/api/csp-report/route.ts#POST
  - test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › content-length > 8192 with small body: rejects without reading the stream
  - test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › stops reading oversize stream early: cancels reader and pulls fewer than 4 chunks
- **BR-070-4:** Extracted fields are sanitised before logging: `directive` (`^[a-z-]{1,64}$`, else `"unknown"`), `blocked` (keyword `^[a-z-]{1,40}$`, URL `origin`, or scheme for opaque URLs like `data:`, capped at `256` chars), and `page` (URL `pathname` only, capped at `256` chars); query strings (`?share=`), hashes, full URLs, and `script-sample` are never logged, and identical `directive|blocked|page` tuples are deduplicated for `600s` (`10m`).
  Evidence:
  - decision: D-457
  - code: src/app/api/csp-report/route.ts#POST
  - test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › never logs a query string, a full URL, the sample, or the share token
  - test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › deduplicates: same directive|blocked|page within 10 minutes logs only once
- **BR-070-5:** `src/proxy.ts` strips any client-supplied CSP headers (`content-security-policy`, `content-security-policy-report-only`, `x-content-security-policy`, `x-webkit-csp`), generates a 16-byte base64 nonce via `createNonce()`, and sets `Content-Security-Policy-Report-Only` (`buildScriptPolicy`) + `x-nonce`, while `src/lib/security-headers.ts` sets the enforced `frame-src`/`frame-ancestors` policy (`buildContentSecurityPolicy`).
  Evidence:
  - decision: D-457
  - code: src/lib/csp.ts#buildContentSecurityPolicy
  - code: src/lib/csp.ts#buildScriptPolicy
  - code: src/lib/csp-nonce.ts#createNonce
  - code: src/lib/security-headers.ts#buildSecurityHeaders
  - test: src/lib/security-headers.test.ts › buildSecurityHeaders (D-455 F8) › keeps the CSP value identical to buildContentSecurityPolicy()

## Scenarios

### S-070-1 Legacy csp-report payload logs sanitised origin and pathname and returns 204

Role: anonymous, student, teacher, teacher-owner, co-teacher, admin
Given a `POST /api/csp-report` request with `{ "csp-report": { "effective-directive": ..., "blocked-uri": ..., "document-uri": ... } }`
When the payload is parsed and sanitised
Then it logs one `info` event `"csp report-only violation"` with `{ directive, blocked, page }` (origin + pathname only) to `app.log` and returns empty `204`
Evidence:

- decision: D-457
- endpoint: POST /api/csp-report
- code: src/app/api/csp-report/route.ts#POST
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › accepts the legacy csp-report shape: 204 and one info log with origin and path only

### S-070-2 Reporting API array payload logs identically and returns 204

Role: anonymous
Given a `POST /api/csp-report` request with `[{ type: "csp-violation", body: { effectiveDirective, blockedURL, documentURL } }]`
When `extract` finds the `csp-violation` entry
Then it logs `{ directive, blocked, page }` identically to the legacy shape and returns `204`
Evidence:

- code: src/app/api/csp-report/route.ts#POST
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › accepts the Reporting API array shape with the same result

### S-070-3 Effective directive takes precedence over violated directive

Role: anonymous
Given a CSP report containing both `effective-directive` and `violated-directive` (or `effectiveDirective` / `violatedDirective`)
When `fromFields` extracts `directive`
Then `effective` is preferred, falling back to `violated` only when `effective` is absent
Evidence:

- code: src/app/api/csp-report/route.ts#POST
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › prefers the effective directive over the violated one
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › falls back to the violated directive when no effective one is given

### S-070-4 Keywords, opaque schemes, unparseable URIs, and long labels are sanitised

Role: anonymous
Given `blocked-uri` as `"inline"`/`"eval"`, an opaque `"data:text/javascript,..."` URI, an unparseable string, or a >256-char origin/pathname
When `blockedLabel` and `pageLabel` normalise them
Then keywords pass through, opaque schemes reduce to scheme name (`"data"`), unparseable values become `"unknown"`, and labels truncate at `256` chars, stripping queries/tokens/`script-sample`
Evidence:

- code: src/app/api/csp-report/route.ts#POST
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › passes keyword sources through as-is (inline, eval)
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › reduces an opaque scheme (data:) to the scheme name without its payload
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › never logs a query string, a full URL, the sample, or the share token
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › caps blockedLabel at 256 chars for very long origin/URL

### S-070-5 Rate limit over 30/60s per IP returns 204 silently without logging

Role: anonymous
Given a client IP exceeding `30` `POST /api/csp-report` requests within `60` seconds
When `limiter.hit("ip:" + ip, 30, 60)` returns `false`
Then the handler returns `204` without reading the body or writing to `app.log`
Evidence:

- code: src/app/api/csp-report/route.ts#POST
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › rate-limited (hit returns false): 204 and no log, the sender is not told

### S-070-6 Oversized content-length or streaming body (> 8192 bytes) aborts and returns 204

Role: anonymous
Given a `POST /api/csp-report` request with `content-length > 8192` or a streamed body exceeding `8192` bytes
When the size guard triggers
Then `content-length > 8192` rejects without reading the stream, oversized streams cancel `reader` early, and both return `204` with no log
Evidence:

- code: src/app/api/csp-report/route.ts#POST
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › content-length > 8192 with small body: rejects without reading the stream
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › stops reading oversize stream early: cancels reader and pulls fewer than 4 chunks

### S-070-7 Malformed JSON, empty body, or unknown JSON shape returns 204 without logging

Role: anonymous
Given an empty body, malformed JSON, or JSON lacking `csp-report` / `csp-violation`
When `POST /api/csp-report` processes the request
Then it returns `204` without calling `logEvent` or throwing
Evidence:

- code: src/app/api/csp-report/route.ts#POST
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › malformed JSON: 204 and no log
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › a JSON body of an unknown shape: 204 and no log

### S-070-8 Duplicate violation tuples within 10 minutes are logged once

Role: anonymous
Given two reports with the same `(directive, blocked, page)` within `600` seconds vs a different tuple
When `limiter.claim("seen:...", 600)` runs
Then the duplicate is suppressed (`204`, no second log) while a distinct tuple logs separately
Evidence:

- code: src/app/api/csp-report/route.ts#POST
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › deduplicates: same directive|blocked|page within 10 minutes logs only once
- test: src/app/api/csp-report/route.test.ts › POST /api/csp-report › different directive|blocked|page combinations are logged separately

### S-070-9 Proxy strips client CSP headers and issues per-request Report-Only nonce policy

Role: anonymous
Given a non-API page request passing through `src/proxy.ts`
When `proxy` constructs headers
Then client-supplied CSP headers are deleted, a fresh 24-char base64 `nonce` (`createNonce()`) is stamped into `x-nonce` and `Content-Security-Policy-Report-Only`, and `buildScriptPolicy` includes `'unsafe-eval'` only when `dev: true`
Evidence:

- decision: D-457
- code: src/proxy.ts#proxy
- code: src/lib/csp.ts#buildScriptPolicy
- code: src/lib/csp-nonce.ts#createNonce
- test: src/lib/csp.test.ts › buildScriptPolicy (D-457 H4, Report-Only) › returns exactly the production shape

### S-070-10 Admin views logged CSP report-only violations in LogsTab

Role: admin
Given an `admin` opening `/admin/health?tab=logs` (`LogsTab`, `F-069`) and filtering for `csp report-only violation`
When `GET /api/admin/health/logs` reads `app.log`
Then `LogsTab` displays the `info` log lines with sanitised `{ directive, blocked, page }` fields escaped as React text
Evidence:

- code: src/app/admin/health/LogsTab.tsx#LogsTab
- code: src/app/api/admin/health/logs/route.ts#GET

## Endpoints

| Method & Path        | Purpose                                                          |
| -------------------- | ---------------------------------------------------------------- |
| POST /api/csp-report | Public, rate-limited CSP Report-Only violation collector (`204`) |

## UI surfaces

None — API only.

## Data

None — writes `info` events to `app.log` under `LOG_DIR` (`F-069`).

## Open questions

None.
