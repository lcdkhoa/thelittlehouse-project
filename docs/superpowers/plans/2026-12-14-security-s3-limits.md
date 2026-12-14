# Security S3 — rate limits, bounds, client IP, order 404, IPN off, realtime aud — implementation plan

Owner decision 2026-12-14 (security triage, option a): S1 → S2 → **S3**, one PR each. S1 = PR #150
(D-495), S2 = PR #151 (D-496), both merged. Decision Log: **D-497**. Skills: `rbac`, `auth`,
`entitlements` (IPN), `legal-compliance` (IP in logs) — agents: `.agents/skills/`.

Issues: #99 #104 #108 #91 (rate limits), #101 #97 (`.max()`), #98 #141 (`clientIp`), #123 (order
404), #125 (MoMo/VNPay IPN off), #77 (realtime `aud`).

## Why (measured on `master` `977a2d81`)

- **#99** `POST /api/account/password` calls no `enforceRateLimit`; the in-process
  `auth.api.changePassword` skips Better Auth's router limiter. A stolen cookie can guess
  `currentPassword` without limit.
- **#104** `GET /api/device-link/{requestId}` is public, hits `prisma.deviceLoginRequest.findUnique`
  on every call, no limit. The QR screen polls every 2 s (30/min per device).
- **#108** `POST /api/account/avatar` uploads to Cloudinary on every call, no limit.
- **#91** `/verify/[code]` (`src/app/verify/[code]/page.tsx`, a Server Component) queries
  `prisma.certificate.findUnique` on every request, no limit.
- **#101** `changePasswordSchema` (`src/lib/validation.ts:103`) has `.min()` only.
- **#97** `verifyEmailSchema` (`src/app/api/account/verify-email/route.ts:14`) has `.min(1)` only;
  `next` is unbounded.
- **#98** `src/proxy.ts:137-141` logs `cf-connecting-ip || request.ip || first x-forwarded-for`.
  The first XFF entry is client-typed; `request.ip` no longer exists on `NextRequest` (Next 15+).
- **#141** `src/lib/observability/request-meta.ts:105-116` (`firstForwardedFor`) takes the first XFF
  entry when `cf-connecting-ip` is absent. `clientIp` (`src/lib/client-ip.ts`) takes the **last**.
- **#123** `GET /api/payments/orders/{orderCode}/status` and `…/by-id/{orderId}` return 404 for a
  missing order and 403 for another user's order ⇒ existence oracle (rbac rule 6). `status` has no
  admin bypass, `by-id` has one. Clients (`OrderView`, `ResultView`, `admin/orders/page.tsx`) only
  test `res.ok`, so 403→404 changes no UI.
- **#125** `GET|POST /api/payments/{provider}/ipn` checks no freshness and no rate limit. MoMo/VNPay
  are hidden in the UI (D-114) but `checkoutSchema` (`validation.ts:1617`) still accepts them and the
  IPN route is live. Owner decision: **switch the gateways off** until they are onboarded.
- **#77** `mintSupabaseToken` (`src/lib/supabase-token.ts`) signs `{ sub, role, iat, exp }`, no `aud`.
  Read-only prod check 2026-12-14: no other app's schema in the DB; the token reaches only
  `littlehouse.notifications` + `notification_receipts` (RLS own/broadcast). Risk not present today;
  add the standard Supabase claim `aud: "authenticated"` as hygiene.

## Scope

- **In:** the eleven issues above, exactly as the tasks say.
- **Out:** freshness/rate limit inside the IPN handler (moot while off — record as debt for the
  gateway onboarding), #92 #107 #111 #112 #137 #139 #140 (legal decisions), #94, avatar orphan object
  on `updateUser` failure (#108 side note). Do not touch them.

## Tasks

### Task 1 — one client-IP parser (#98 #141)

Files: `src/lib/client-ip.ts`, `src/proxy.ts`, `src/lib/observability/request-meta.ts`.

- In `client-ip.ts` add `export function pickClientIp(cfConnectingIp: string | null | undefined,
forwardedFor: string | null | undefined): string | undefined` holding today's logic (trimmed `cf`
  wins; else the **last** non-empty XFF entry; else `undefined`). `clientIp(req)` becomes
  `pickClientIp(req.headers.get("cf-connecting-ip"), req.headers.get("x-forwarded-for")) ??
"anonymous"` — no behaviour change. Add `export function clientIpFromHeaders(h: Headers): string`
  with the same `?? "anonymous"` (for Server Components, Task 4). The file must stay free of
  `server-only` (the proxy imports it).
- `proxy.ts`: `const ip = pickClientIp(headers.get("cf-connecting-ip"),
headers.get("x-forwarded-for")) ?? "unknown";` — drop `request.ip`.
- `request-meta.ts`: delete `firstForwardedFor`; `rawIp = pickClientIp(headerValue(h,
"cf-connecting-ip"), headerValue(h, "x-forwarded-for"))`. Masking/hashing unchanged.
- Tests: `client-ip.test.ts` — `pickClientIp` (cf wins and is trimmed; blank cf falls to XFF; XFF
  `"1.1.1.1, 2.2.2.2"` ⇒ `2.2.2.2`; `" , "` ⇒ `undefined`; both missing ⇒ `undefined`);
  `clientIpFromHeaders` ⇒ `"anonymous"` when empty. `request-meta.test.ts` — no cf, XFF
  `"6.6.6.6, 203.0.113.9"` ⇒ `ip` is the mask of `203.0.113.9` and `ipHash` equals the hash of
  `203.0.113.9` (not of `6.6.6.6`). `proxy.test.ts` — visit log with no cf and XFF
  `"6.6.6.6, 203.0.113.9"` logs `203.0.113.9`. RED first.

### Task 2 — rate limits on signed-in routes (#99 #108)

- `account/password/route.ts`: right after `requireAuth`, before `req.json()`:
  `await enforceRateLimit(user.id, { name: "account-password", limit: 10, windowSec: 900 });`
- `account/avatar/route.ts`: right after `requireAuth`, before `req.formData()`:
  `await enforceRateLimit(authUser.id, { name: "account-avatar", limit: 10, windowSec: 3600 });`
- Tests (mock `@/lib/rate-limit` the way `src/app/api/courses/[id]/certificate/revoke-request/route.test.ts`
  does): limiter throws `RateLimitError` ⇒ 429 and **no** `auth.api.changePassword` / **no** Cloudinary
  upload / **no** `updateUser`; the limiter is keyed on the user id with the names above; signed out ⇒
  401 and the limiter is not called. RED first.

### Task 3 — rate limit on the device-link poll (#104)

- `device-link/[requestId]/route.ts`: first line inside `try`, before `getAuthContext` and the query:
  `await enforceRateLimit("device-link-poll:" + clientIp(req), { name: "device-link-poll", limit: 120,
windowSec: 60 });` (2 s poll = 30/min/device; 120 lets four devices share one school NAT).
- Tests: 429 ⇒ no `findUnique`; key uses `clientIp` (send XFF `"6.6.6.6, 203.0.113.9"` ⇒ key ends
  with `203.0.113.9`); signed-in and signed-out payloads unchanged. RED first.

### Task 4 — rate limit on the public verify page (#91)

Files: `src/app/verify/[code]/page.tsx`, i18n `vi.ts` + `en.ts`.

- Before the query: `const ip = clientIpFromHeaders(await headers())` (`next/headers`), then
  `enforceRateLimit("verify-cert:" + ip, { name: "verify-cert", limit: 60, windowSec: 60 })` in a
  `try`. On `RateLimitError` render, in place of the result, the same "not found" block shape with
  `t("verify.rateLimited")` / `t("verify.rateLimitedDesc")` and **no** DB query. Any other error
  rethrows. `generateMetadata` unchanged.
- i18n (both files, next to `verify.notFoundDesc`): en `rateLimited: "Too many checks"`,
  `rateLimitedDesc: "Wait a minute, then try again."`; vi `rateLimited: "Kiểm tra quá nhiều lần"`,
  `rateLimitedDesc: "Hãy đợi một phút rồi thử lại."`.
- Test `src/app/verify/[code]/page.test.tsx` (render the async component the way other page tests
  in `src/app/**` do — find one first): limiter throws ⇒ rate-limited text shown, `findUnique` not
  called; limiter passes ⇒ valid / revoked / not-found unchanged. RED first.

### Task 5 — `.max()` bounds (#101 #97)

- `changePasswordSchema`: `currentPassword` `.max(128, "errors.field.passwordMax")`, `newPassword`
  `.max(128, "errors.field.passwordMax")` (Better Auth's default `maxPasswordLength` is 128; the
  repo sets none). If `errors.field.passwordMax` is missing, add it in **both** locales (en
  "Password must be 128 characters or fewer", vi "Mật khẩu tối đa 128 ký tự").
- `verifyEmailSchema`: `token` `.max(4096)`, `password` `.max(128)`, `next` `.max(2048)`.
- Tests: 129-char password ⇒ 400 with `field` and no Better Auth call (password route); 4097-char
  token ⇒ 400 and no `enforceRateLimit` side effects needed (verify-email route parses first —
  assert no `auth.$context` / `jwtVerify` work). RED first.

### Task 6 — order routes: 404 for foreign orders, admin bypass on status (#123)

- `orders/[orderCode]/status/route.ts`: `if (!order || (order.userId !== user.id && user.role !==
"admin")) return jsonError(404, "Order not found");`
- `orders/by-id/[orderId]/route.ts`: same single 404 branch (it already bypasses admin).
- Tests (D-213, both routes): owner ⇒ 200 payload; another student ⇒ **404 with the same body as a
  missing order**; admin on someone else's order ⇒ 200 (status route: new); missing ⇒ 404; signed
  out ⇒ 401. One test asserting the foreign and missing responses are byte-identical. RED first.

### Task 7 — MoMo/VNPay switched off (#125)

Files: `src/lib/payments/config.ts`, `src/app/api/payments/[provider]/ipn/route.ts`,
`src/app/api/payments/checkout/route.ts`, `.env.sample`, i18n.

- `config.ts`: `export function isGatewayEnabled(name: "MOMO" | "VNPAY"): boolean` ⇒ true only when
  `process.env.PAYMENT_GATEWAYS_ENABLED` (comma list, case-insensitive, trimmed) contains it. Unset ⇒
  both off. VietQR is not a gateway and is unaffected.
- IPN route: in `processIpn`, after the provider-name check and **before** reading query/body or any
  DB call: not enabled ⇒ `jsonError(404, "Not found")` (plain 404 for both providers, no VNPay ack,
  no `logEvent` with params).
- Checkout: after `checkoutSchema.parse`, `provider` is `MOMO`/`VNPAY` and not enabled ⇒ `throw new
DomainError("PAYMENT_PROVIDER_DISABLED", 400, "provider")` before any order is created.
- i18n `PAYMENT_PROVIDER_DISABLED` in both locales next to the other domain error codes (en "This
  payment method is not available.", vi "Phương thức thanh toán này chưa được hỗ trợ.").
- `.env.sample` PAYMENTS section: `PAYMENT_GATEWAYS_ENABLED=` with a Vietnamese comment ("để trống
  = tắt MoMo/VNPay; bật bằng MOMO,VNPAY khi đã ký hợp đồng cổng").
- Tests: `config.test.ts` (unset, `"vnpay"`, `" MOMO , VNPAY "`, `"VIETQR"` ⇒ neither); IPN route —
  disabled ⇒ 404 for GET (VNPay) and POST (MoMo) with **no** `verifyIpn`, **no** `order.findUnique`;
  enabled ⇒ existing tests stay green (set the env in their `beforeEach`); checkout — disabled MOMO
  ⇒ 400 `PAYMENT_PROVIDER_DISABLED` field `provider` and **no** `order.create`; VIETQR unaffected.
  RED first.

### Task 8 — realtime token `aud` (#77)

- `supabase-token.ts`: payload gains `aud: "authenticated"`.
- Test `supabase-token.test.ts`: decode the payload ⇒ `aud === "authenticated"`, `role`, `sub`,
  `exp - iat === ttl`; signature verifies with the secret. RED first.

## Gates (implementer runs, controller re-runs)

`npx vitest run <changed test files>`, `npx tsc --noEmit`, `npm run lint`, `npm run test:i18n`,
`npm run test:new-files`, `npx prettier --write <changed files>` only. Controller: mutation per new
test, full vitest, `npm run build`, `npm run docs:check` (regenerate `docs/api` with
`npm run docs:api` when `openapi.json` moves); specs F-033, F-037, F-039, F-040, F-041, F-043, F-045,
F-056, F-057, F-069: close OQ-033-1, OQ-037-2, OQ-039-2, OQ-040-1, OQ-041-1, OQ-041-3, OQ-043-1,
OQ-045-4, OQ-056-1, OQ-057-1, OQ-069-2. `src/proxy.ts` is not in `scripts/check-layout-guard.ts`
(controller verifies before merge).

## Release notes

- Production env: leave `PAYMENT_GATEWAYS_ENABLED` unset (gateways off). No migration.
- A limiter without Upstash counts per process (D-457 H3).
