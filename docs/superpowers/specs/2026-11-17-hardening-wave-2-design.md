# Hardening wave 2 — design

> Status: approved for implementation 2026-11-17 (owner: "soạn spec + plan và thực hiện wave 2").
> Source: the "Đợt 2 còn lại" list in Decision Log D-456 and `docs/auth.md` §9.
> Plan: `docs/superpowers/plans/2026-11-17-hardening-wave-2.md`.
> Skills that govern this work: `rbac`, `component-reuse`, `database` (read-only here).
> Branch: `fix/hardening-wave-2`, **stacked on `fix/hardening-wave-1`** (wave 1 is not merged yet;
> merging wave 2 merges wave 1 too).

## 1. Goal

Close the next layer of the 2026-11-16 audit with no behaviour change for legitimate users:
unsafe link schemes from authored content, no abuse brake without Upstash, no script policy, and
no gate that stops new raw MUI primitives. Every fix is local and testable in vitest; the CSP part
also gets a real-browser check by the controller.

## 2. Scope

| #   | Gap (D-456 "Đợt 2")                                                             | Fix                                                                                   |
| --- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| H1  | `ExternalEmbed` renders the authored URL as `href` with no scheme check         | `safeHref` (wave 1) on that link and on the four live-session join links              |
| H2  | Zod `.url()` accepts `javascript:` and `data:` (measured: `safeParse` → `true`) | One `httpUrl()` helper: `http:`/`https:` only, on the seven URL fields                |
| H3  | `enforceRateLimit` / `claimIdempotencyKey` are no-ops without Upstash           | In-process fallback, bounded memory                                                   |
| H4  | No `script-src`; Next would accept a nonce but none is issued                   | Per-request nonce in `src/proxy.ts` + **Report-Only** script policy + report endpoint |
| H5  | Rule 1 of `component-reuse` (no raw wrapped MUI primitive) is prose only        | `npm run test:mui-wrapped` ratchet, per-file baseline that only falls                 |

## 3. Out of scope (wave 3 or later) — and why

- **Enforcing** the script policy. H4 ships it as `Content-Security-Policy-Report-Only`; enforcing
  comes after production reports are read (owner decision). The enforced CSP from wave 1
  (`frame-src`, `frame-ancestors`) is unchanged.
- **Migrating** the ~86 raw imports (43 `Button`, 21 `Tooltip`, 16 `Chip`, 5 `TextField`,
  1 `Dialog` — single-line imports only; multi-line add more). Each swap changes how a screen looks
  and several touch layout-bearing files, so each batch needs a browser check. H5 stops the count
  from growing; batches are wave 3.
- **String status columns → enums** (`Order.status`, `Discount.kind`/`type`,
  `SubscriptionEvent.type`, `CertRevocationRequest.status`, `DeviceLoginRequest.status`,
  `User.role`). A cast fails on any row whose value is outside the enum, and the controller cannot
  read the production DB (auto-mode blocks it). Owner runs the read-only check in §6 first.
  `User.role` stays a string regardless: Better Auth writes it.
- `style-src` nonces (Emotion), `Permissions-Policy`, white-label direction (North Star §7.2).

## 4. Design per item

### H1 — safe href on authored links

Facts: `src/components/content/ExternalEmbed.tsx:34` renders `href={url}`; `url` is a block attr
from the lesson body in R2, never validated server-side. When the source is not on the embed
allowlist the block falls back to this link, so `javascript:…` reaches every learner as a
clickable link. Live-session URLs are validated `https://` on write (`validation.ts` around line
1486), so the four join links are defence in depth only.

- `ExternalEmbed.tsx`: `href={safeHref(url)}` (`@/utils/safe-href`, wave 1).
- Same for the join links: `src/app/my-learning/components/today/UpcomingList.tsx` (`item.liveUrl`),
  `src/app/my-learning/schedule/components/ScheduleList.tsx` (`item.liveUrl`),
  `src/app/teach/components/classroom/LiveSessionsPanel.tsx` (`s.url`),
  `src/app/teach/components/today/TeacherToday.tsx` (`session.url`).
- No visible change for a valid URL.

### H2 — `httpUrl()` in validation

- `src/lib/validation.ts` gets one exported helper
  `httpUrl(message?: string)` = `z.string().trim().url(message).refine(isHttpUrl, message ?? "URL must be http or https")`,
  where `isHttpUrl(v)` is `new URL(v).protocol` ∈ {`http:`, `https:`} (try/catch ⇒ false).
  Keep `.max()`, `.nullable()`, `.optional()` chained exactly as each field has them today.
- Apply to the seven fields that today use `z.string().trim().url()` / `z.string().url()`:
  profile `image` (~line 87, keep its i18n message key), `bgImage` (~149), `videoUrl` (~438),
  `audioUrl` (~442), `mediaUrl` (~506), the `{ url, kind }` media item (~523), `imageUrl` (~1347).
  The implementer re-greps `\.url(` in the file and lists every hit in the ledger; any other hit is
  reported, not changed.
- Live-session `url` already refines `https://`; leave it.
- `course-backup-schema.ts` extends these schemas; its tests must stay green (a backup contains
  R2/Cloudinary `https` URLs).

### H3 — rate limit without Upstash

Facts: production is one `app` container (`docker-compose.yml`), so an in-process store sees
every request. All 32 route tests that reach `enforceRateLimit` mock `@/lib/rate-limit`, so the
fallback does not leak into them.

- New module `src/lib/memory-rate-limit.ts` (no `server-only` import; pure, clock injectable):
  - `createMemoryLimiter({ maxKeys = 50_000, now = Date.now })` returns
    `{ hit(key, limit, windowSec): boolean; claim(key, ttlSec): boolean; size(): number }`.
  - `hit` = sliding log: keep the timestamps of `key` that are inside the window; if fewer than
    `limit`, push `now()` and return `true`; else return `false` (the rejected call is not stored).
  - `claim` = first call for `key` within `ttlSec` returns `true`, later calls `false`; an expired
    claim can be taken again.
  - Bound: before inserting a **new** key when `size() >= maxKeys`, drop expired entries; if still
    full, delete the oldest-inserted keys (Map order) until there is room. Memory never exceeds
    `maxKeys` keys × `limit` timestamps.
- `src/lib/rate-limit.ts`: one module-level limiter. When `redis` is `null`,
  `enforceRateLimit` uses `hit(\`${opts.name}:${identifier}\`, opts.limit, opts.windowSec)`and
throws`RateLimitError`on`false`; `claimIdempotencyKey`uses`claim(\`idem:${key}\`, ttlSec)`.
  With Redis configured nothing changes.
- `src/lib/env-requirements.ts`: the two Upstash `breaks` texts now say the brake falls back to
  per-process memory (lost on restart, not shared across instances).
- Update the existing "without Upstash configured" tests in `rate-limit.test.ts`: they pin the old
  no-op; they must now pin the fallback (limit+1th call throws, idempotency second claim is false).

### H4 — script nonce, Report-Only

Facts: Next reads the nonce from the **request** header `content-security-policy` **or**
`content-security-policy-report-only`
(`node_modules/next/dist/server/route-modules/app-page/parse-request-headers.js`) and stamps it on
its own scripts. The root layout awaits `getRequestBrand()` (headers), so every page renders per
request and can carry a fresh nonce. The repo has no `<script>` / `<Script>` in `.tsx`; the only
runtime script injection is the YouTube IFrame API in `VideoLessonPlayer.tsx` (created by our
bundle, so `'strict-dynamic'` trusts it).

- `src/lib/csp.ts` (keep its relative imports) gains
  `buildScriptPolicy(nonce: string, opts: { dev: boolean }): string` returning, joined by `; `:
  - `script-src 'nonce-<nonce>' 'strict-dynamic' https: 'unsafe-inline'` + ` 'unsafe-eval'` when
    `dev` (Next dev needs eval). `https:` and `'unsafe-inline'` are ignored by CSP3 browsers when a
    nonce is present; they keep old browsers working. This is the standard strict-CSP shape.
  - `object-src 'none'`
  - `base-uri 'self'`
  - `report-uri /api/csp-report`
    It throws on a nonce that does not match `^[A-Za-z0-9+/=]{16,}$`.
- New `src/lib/csp-nonce.ts`: `createNonce(): string` = base64 of 16 bytes from
  `crypto.getRandomValues` (Web Crypto; works in the proxy runtime).
- `src/proxy.ts`, only on the final `NextResponse.next(...)` path (not on redirects): create a
  nonce, build the policy with `dev = process.env.NODE_ENV !== "production"`, set it on
  `requestHeaders` as `content-security-policy-report-only`, and set the same value on the
  response header `Content-Security-Policy-Report-Only`. Also set request header `x-nonce` (for any
  future server component that needs it). The enforced CSP from `next.config.ts` is untouched.
- New route `src/app/api/csp-report/route.ts` (`runtime = "nodejs"`, `dynamic = "force-dynamic"`,
  POST only, public — browsers send reports without a session):
  - `enforceRateLimit(clientIp(req), { name: "csp-report", limit: 30, windowSec: 60 })`; on
    `RateLimitError` return 204 anyway (never tell the sender).
  - Read `await req.text()`; if longer than 8 KB return 204 without parsing.
  - Accept both shapes: legacy `{ "csp-report": { … } }` (`application/csp-report`) and Reporting
    API `[{ type: "csp-violation", body: { … } }]` (`application/reports+json`). Extract
    `violated-directive`/`effectiveDirective`, `blocked-uri`/`blockedURL`,
    `document-uri`/`documentURL`.
  - Log with `logEvent("warn", "api", "csp report-only violation", { directive, blocked, page })`
    where `blocked` is the **origin only** (or the keyword like `inline` / `eval`) and `page` is the
    **pathname only** — never a query string (a `?share=` token lives there) and never the
    `script-sample`.
  - Always return `new Response(null, { status: 204 })`; malformed JSON ⇒ 204, no log.
- No change to `next.config.ts` and no `report-to` header in this wave.

### H5 — wrapped-primitive ratchet

- New `scripts/check-mui-wrapped.ts` + `scripts/check-mui-wrapped.test.ts` + baseline
  `scripts/mui-wrapped-baseline.json`; `"test:mui-wrapped": "tsx scripts/check-mui-wrapped.ts"`.
  Pattern: copy the shape of `scripts/check-style-literals.ts` (per-file baseline, `--update` flag
  writes the baseline, exit 1 on regression, no `process.exit` at import time).
- Scanned: `src/**/*.ts(x)`, minus tests, `.d.ts`, and every file under `src/components/Modern*/`
  (the wrappers themselves).
- Counted per file: names in `{ Button, Chip, TextField, Switch, Dialog, Table, Tabs, Alert,
Snackbar, Tooltip }` imported from `"@mui/material"` — **including multi-line import blocks and
  `X as Y` aliases** — plus default imports from `"@mui/material/<Name>"` for those names. Type-only
  imports (`import type`, `type X` inside braces) do not count.
- Regression = a file not in the baseline with a count > 0, or a count above its baseline. A count
  below baseline is fine (the message suggests `--update`).
- The baseline is generated once on the current tree and committed. Add one line to
  `.claude/skills/component-reuse/SKILL.md` and its `.agents/skills/` mirror under "Before you
  finish": `npm run test:mui-wrapped` passes.

## 5. Acceptance

- H1/H2/H3/H5: each new test is red before its fix, or fails when the fix is reverted (controller
  mutation check).
- H1 roles: `ExternalEmbed` is the same component for learner, guest `?share=`, teacher preview and
  admin; one test on the component covers all of them. Live-session links: one test per component
  with a `javascript:` URL ⇒ `href="#"`.
- H4: unit tests for `buildScriptPolicy`, `createNonce`, the proxy header pair (request + response
  carry the same nonce; redirects carry none; two requests get different nonces) and the report
  route (both shapes, oversize, malformed, rate-limited, query string never logged).
  **Plus the controller's browser check** on a production build (`npm run build && npm run start`):
  every `<script>` in `/`, `/terms` and a `?share=` player page has a `nonce` attribute equal to the
  header's, and the console shows no Report-Only violation from our own scripts. Paste the result
  into the Decision Log.
- Gates: `npm run lint`, `npm run typecheck`, `npm run test:i18n`, `npm run test:input-labels`,
  `npm test` (no new red vs. baseline), `npm run build`, `npm run test:new-files`,
  `npm run test:style-literals`, `npm run test:fk-indexes`, `npm run test:mui-wrapped`.
- `src/proxy.ts` is not in `scripts/check-layout-guard.ts`; if any task touches a listed file, stop.

## 6. Owner checks (read-only SQL, for wave 3 enums)

```sql
SELECT 'orders.status' col, status v, count(*) FROM littlehouse.orders GROUP BY status
UNION ALL SELECT 'discounts.kind', kind, count(*) FROM littlehouse.discounts GROUP BY kind
UNION ALL SELECT 'discounts.type', type, count(*) FROM littlehouse.discounts GROUP BY type;
```

Run the same for `subscription_events.type`, `cert_revocation_requests.status`,
`device_login_requests.status` (table names checked against `@@map` on 2026-11-17). Any value outside the
comment in `schema.prisma` blocks the enum cast.

## 7. Risks

| Risk                                                                | Handling                                                                         |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `httpUrl` rejects a stored value the editor re-sends (e.g. `data:`) | Upload flows produce `https` URLs; backup tests stay green; 400 is the fail mode |
| In-memory limiter lost on restart / wrong with 2+ instances         | Documented in `env-requirements`; Upstash still wins when configured             |
| Report endpoint floods `error.log`                                  | 30/min per IP, 8 KB cap, constant message so fingerprints group                  |
| Report-Only policy hides a real break                               | It cannot block; enforcing is a separate owner decision after reading reports    |
| A static-prerendered page gets no nonce                             | Root layout is dynamic; the browser check on `/terms` proves it                  |
| Baseline JSON goes stale                                            | It only allows counts to fall; `--update` after a migration batch                |
