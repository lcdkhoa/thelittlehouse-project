# F-043 Device Link (QR Sign-In)

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

QR device link lets an unauthenticated desktop browser sign in by having an already-authenticated mobile device scan a QR code and approve the request. On `/login` in QR mode (`QrLogin`), the desktop calls `POST /api/device-link` (unauthenticated, rate-limited 20/60s by `clientIp(req)`), which purges expired rows, creates a 3-minute `PENDING` `DeviceLoginRequest` (`requestId`, `pollSecret`, `userAgent`, `ipAddress`), sets an `httpOnly` `dl_poll_{requestId}` cookie scoped to `/api/auth/device-link`, and returns `{ requestId, expiresAt }`. The desktop renders `/link-device?req={requestId}` as a QR code and polls `GET /api/device-link/{requestId}` every 2 seconds; per `D-486`, anonymous callers receive only `{ status }` (computing `"EXPIRED"` when `PENDING`/`APPROVED` and `expiresAt < now`), while any signed-in caller receives `{ status, userAgent, ipAddress, createdAt }` (raw IP and UA, never a token). An authenticated phone opening `/link-device?req={requestId}` (`LinkDevicePage`) inspects the requesting device's UA/IP and posts `{}` to `POST /api/device-link/{requestId}/approve`, which blocks impersonated sessions (`403 DEVICE_LINK_IMPERSONATION_FORBIDDEN`) and atomically transitions `PENDING` → `APPROVED` with `approvedById = user.id`. Once polling sees `APPROVED`, the desktop posts `{ requestId }` to Better Auth's `deviceLinkClaim` plugin (`/api/auth/device-link/claim`), which verifies `dl_poll_{requestId}` in constant time (`matchesPollSecret`), atomically transitions `APPROVED` → `CONSUMED` (`token: null`), mints a **new** session for `approvedById` (triggering `device_limit` eviction and `LoginEvent` recording), clears the poll cookie, and navigates to `/`.

## Roles

| Role          | Access                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| student       | see S-043-2, S-043-3, S-043-4, S-043-5, S-043-6, S-043-8, S-043-9, S-043-10, S-043-11, S-043-12          |
| teacher-owner | not applicable — course ownership does not alter QR device login; see teacher                            |
| co-teacher    | not applicable — co-teacher status does not alter QR device login; see teacher                           |
| admin         | see S-043-2, S-043-3, S-043-4, S-043-5, S-043-6, S-043-7, S-043-8, S-043-9, S-043-10, S-043-11, S-043-12 |
| teacher       | see S-043-2, S-043-3, S-043-4, S-043-5, S-043-6, S-043-8, S-043-9, S-043-10, S-043-11, S-043-12          |
| anonymous     | see S-043-1, S-043-5, S-043-6, S-043-7, S-043-9, S-043-10 (401 on `/approve`)                            |

## Rules

- **BR-043-1:** `POST /api/device-link` is unauthenticated, rate-limits by `clientIp(req)` (`20 / 60s` → `429`; missing IP headers share the `"anonymous"` bucket), opportunistically deletes expired `DeviceLoginRequest` rows (`expiresAt < now`), generates 24-byte `base64url` `requestId` and `pollSecret` with `TTL_MS = 180000` (3 minutes), stores `userAgent` and `ipAddress` (`null` when `clientIp` is `"anonymous"`), sets `httpOnly` cookie `dl_poll_{requestId}` (`path: "/api/auth/device-link"`, `sameSite: "lax"`, `maxAge: 180`), and returns `201 { requestId, expiresAt }`.
  Evidence:
  - endpoint: POST /api/device-link
  - code: src/app/api/device-link/route.ts#POST
  - code: src/lib/device-link.ts#pollCookieName
  - test: src/app/api/device-link/route.test.ts › POST /api/device-link › creates a pending request and sets the poll cookie
  - test: src/app/api/device-link/route.test.ts › POST /api/device-link › enforces rate limit and purges expired requests
  - test: src/app/api/device-link/route.test.ts › POST /api/device-link › returns 429 when rate limit is exceeded
  - test: src/app/api/device-link/route.test.ts › POST /api/device-link — caller IP (D-455 F4) › stores ipAddress null and rate-limits under 'anonymous' when no IP header exists
- **BR-043-2:** `GET /api/device-link/{requestId}` resolves `getAuthContext(req)`, looks up `requestId` (`404` if missing for both anonymous and signed-in callers), computes `"EXPIRED"` when `status` is `"PENDING"` or `"APPROVED"` and `expiresAt < now`, and returns `{ status }` to anonymous callers or `{ status, userAgent, ipAddress, createdAt }` to any signed-in caller — never a `token` and with no rate limit (`OQ-043-1`).
  Evidence:
  - decision: D-486
  - endpoint: GET /api/device-link/{requestId}
  - code: src/app/api/device-link/[requestId]/route.ts#GET
  - test: src/app/api/device-link/[requestId]/route.test.ts › GET /api/device-link/[requestId] › returns 404 when the request is unknown for both anonymous and signed-in callers
  - test: src/app/api/device-link/[requestId]/route.test.ts › GET /api/device-link/[requestId] › returns only status (no userAgent, ipAddress, createdAt) to an anonymous caller
  - test: src/app/api/device-link/[requestId]/route.test.ts › GET /api/device-link/[requestId] › returns status, userAgent, ipAddress and createdAt to a signed-in caller
  - test: src/app/api/device-link/[requestId]/route.test.ts › GET /api/device-link/[requestId] › poll never returns a token field (even when signed in and APPROVED)
- **BR-043-3:** `POST /api/device-link/{requestId}/approve` calls `requireAuth(req)` (`401`), rejects impersonated sessions (`session.impersonatedBy` truthy → `403 DEVICE_LINK_IMPERSONATION_FORBIDDEN`), returns `404` if `requestId` is missing, `400 DEVICE_LINK_ALREADY_HANDLED` if `status !== "PENDING"`, `400 DEVICE_LINK_EXPIRED` if `expiresAt < now`, and atomically updates `status: "PENDING", expiresAt: { gt: now }` → `status: "APPROVED", approvedById: user.id` (`count === 0` → `400 DEVICE_LINK_ALREADY_HANDLED`), ignoring any `token` in the body.
  Evidence:
  - decision: D-464
  - endpoint: POST /api/device-link/{requestId}/approve
  - code: src/app/api/device-link/[requestId]/approve/route.ts#POST
  - test: src/app/api/device-link/[requestId]/approve/route.test.ts › POST /api/device-link/[requestId]/approve › rejects approval from an impersonated session with 403 and never updates request
  - test: src/app/api/device-link/[requestId]/approve/route.test.ts › POST /api/device-link/[requestId]/approve › a token in the body is ignored and never stored
  - test: src/app/api/device-link/[requestId]/approve/route.test.ts › POST /api/device-link/[requestId]/approve › two concurrent approvals: the second gets 400
  - test: src/app/api/device-link/[requestId]/approve/route.test.ts › POST /api/device-link/[requestId]/approve › returns 404 when the request is unknown
- **BR-043-4:** Better Auth plugin `deviceLinkClaim` (`/api/auth/device-link/claim`, body `requestId` 1..200 chars → `400` if exceeded) verifies the `dl_poll_{requestId}` cookie with `timingSafeEqual` (`matchesPollSecret`), checks `status === "APPROVED"`, `approvedById` present, and `expiresAt > now`, atomically updates `APPROVED → CONSUMED` (`token: null`), creates a **new** session via `internalAdapter.createSession` (`500 Failed to create session` if `createSession` returns `null`, or `403 BANNED_USER` if the approver was banned after approval — after the row is already `CONSUMED`), calls `setSessionCookie`, clears the poll cookie, and returns `{ ok: true }`, throwing `400 device_link_invalid` on any validation/race failure.
  Evidence:
  - decision: D-464
  - code: src/lib/auth-plugins/device-link-claim.ts#handleDeviceLinkClaim
  - code: src/lib/auth-plugins/device-link-claim.ts#claimDeviceLink
  - code: src/lib/device-link.ts#matchesPollSecret
  - test: src/lib/auth-plugins/device-link-claim.test.ts › handleDeviceLinkClaim endpoint handler › with the right poll cookie ⇒ internalAdapter.createSession called once, setSessionCookie called, poll cookie cleared, returns { ok: true }
  - test: src/lib/auth-plugins/device-link-claim.test.ts › handleDeviceLinkClaim endpoint handler › createSession returning null ⇒ error, no cookie
  - test: src/lib/auth-plugins/device-link-claim.test.ts › claimDeviceLink core logic › two concurrent claims ⇒ exactly one ok
  - test: src/lib/auth-plugins/device-link-claim.test.ts › claimDeviceLink core logic › wrong secret ⇒ invalid, nothing consumed

## Scenarios

### S-043-1 Desktop initiates QR login and polls status

Role: anonymous
Given `QrLogin` mounted inside `LoginForm` when `mode === "qr"`
When `QrLogin` mounts
Then it posts to `POST /api/device-link`, receives `201 { requestId, expiresAt }` with the `dl_poll_{requestId}` cookie, renders a QR code for `${origin}/link-device?req=${requestId}`, and polls `GET /api/device-link/{requestId}` every 2000ms (receiving only `{ status }`)
Evidence:

- code: src/components/Auth/QrLogin.tsx#QrLogin
- code: src/app/api/device-link/route.ts#POST
- test: src/components/Auth/QrLogin.test.tsx › QrLogin › creates a device-link request and renders the QR code
- test: src/app/api/device-link/[requestId]/route.test.ts › GET /api/device-link/[requestId] › returns only status (no userAgent, ipAddress, createdAt) to an anonymous caller

### S-043-2 Signed-in phone inspects device metadata and approves the request

Role: student, teacher, admin
Given a signed-in user opening `/link-device?req={requestId}` (`LinkDevicePage`) for a `PENDING`, non-expired request
When `LinkDevicePage` fetches `GET /api/device-link/{requestId}` and the user clicks Approve
Then `LinkDevicePage` displays raw `userAgent`, raw `ipAddress`, and a security warning (`auth.link.approveWarning`); clicking Approve sends `POST /api/device-link/{requestId}/approve` (`{}`), atomically setting `APPROVED` and `approvedById`, and only when `phase === "done"` renders `auth.link.approvedMaySignOut` ("If your plan allows only one device…") for every tier
Evidence:

- code: src/app/link-device/page.tsx#LinkDevicePage
- code: src/app/api/device-link/[requestId]/approve/route.ts#POST
- test: src/app/link-device/page.test.tsx › LinkDevicePage › approve sends POST with body '{}' and never calls oneTimeToken.generate

### S-043-3 Desktop claims approved request and receives a new session

Role: student, teacher, admin
Given `QrLogin` polling a request that has transitioned to `APPROVED`
When the next poll returns `{ status: "APPROVED" }`
Then `QrLogin` stops polling and posts `{ requestId }` to `/api/auth/device-link/claim` with `dl_poll_{requestId}` cookie; `deviceLinkClaim` marks the row `CONSUMED`, mints a new session (recording `LoginEvent` with `method: "one-time-token"` and enforcing `device_limit` — unflagged even if the approver's session had `forcePasswordChange: true`), clears the poll cookie, and `QrLogin` navigates to `/`
Evidence:

- decision: D-464
- code: src/components/Auth/QrLogin.tsx#QrLogin
- code: src/lib/auth-plugins/device-link-claim.ts#handleDeviceLinkClaim
- test: src/components/Auth/QrLogin.test.tsx › QrLogin › APPROVED ⇒ calls /api/auth/device-link/claim with the requestId and navigates home
- test: src/lib/auth-plugins/device-link-claim.test.ts › handleDeviceLinkClaim endpoint handler › with the right poll cookie ⇒ internalAdapter.createSession called once, setSessionCookie called, poll cookie cleared, returns { ok: true }

### S-043-4 Double-click approve, double-claim, or wrong/missing poll cookie is rejected

Role: student, teacher, admin
Given concurrent `POST /api/device-link/{requestId}/approve` calls, a second `/api/auth/device-link/claim` call, or a claim without a matching `dl_poll_{requestId}` cookie
When the requests execute
Then the losing approve call receives `400 DEVICE_LINK_ALREADY_HANDLED`, and any second or uncookied/mismatched claim receives `400 device_link_invalid` without creating a session
Evidence:

- code: src/app/api/device-link/[requestId]/approve/route.ts#POST
- code: src/lib/auth-plugins/device-link-claim.ts#claimDeviceLink
- test: src/app/api/device-link/[requestId]/approve/route.test.ts › POST /api/device-link/[requestId]/approve › two concurrent approvals: the second gets 400
- test: src/lib/auth-plugins/device-link-claim.test.ts › claimDeviceLink core logic › two concurrent claims ⇒ exactly one ok
- test: src/lib/auth-plugins/device-link-claim.test.ts › claimDeviceLink core logic › missing cookie ⇒ invalid

### S-043-5 Expired, already-handled, or unknown request returns 404, EXPIRED, or 400 (and 404 after purge)

Role: anonymous, student, teacher, admin
Given an unknown `requestId`, an expired `PENDING` request purged by another device's `POST /api/device-link` (`expiresAt < now` in `src/app/api/device-link/route.ts`), or an expired/non-`PENDING` `DeviceLoginRequest`
When polled (`GET`), approved (`POST /approve`), claimed (`/api/auth/device-link/claim`), or opened in `LinkDevicePage`
Then unknown/purged `requestId` returns `404` on GET and POST `/approve`; expired requests report `EXPIRED` on GET (causing `QrLogin` to show a retry button, and `LinkDevicePage` to show `auth.link.alreadyHandled`), `400 DEVICE_LINK_EXPIRED` on `/approve`, and `400 device_link_invalid` on claim (both before approval and after expiry)
Evidence:

- code: src/app/api/device-link/[requestId]/route.ts#GET
- code: src/app/api/device-link/[requestId]/approve/route.ts#POST
- code: src/components/Auth/QrLogin.tsx#QrLogin
- code: src/app/link-device/page.tsx#LinkDevicePage
- test: src/app/api/device-link/[requestId]/route.test.ts › GET /api/device-link/[requestId] › reports EXPIRED for a stale PENDING request to an anonymous caller without device metadata
- test: src/app/api/device-link/[requestId]/approve/route.test.ts › POST /api/device-link/[requestId]/approve › expired request ⇒ 400
- test: src/lib/auth-plugins/device-link-claim.test.ts › claimDeviceLink core logic › PENDING ⇒ invalid
- test: src/lib/auth-plugins/device-link-claim.test.ts › claimDeviceLink core logic › APPROVED but expired ⇒ invalid, nothing consumed
- test: src/components/Auth/QrLogin.test.tsx › QrLogin › shows expired state with a retry button when polling reports EXPIRED

### S-043-6 Rate limit on POST /api/device-link returns 429 (missing IP shares "anonymous" bucket)

Role: anonymous, student, teacher, admin
Given more than 20 `POST /api/device-link` requests within 60s from one `clientIp(req)` (or from requests lacking IP headers, which share `"anonymous"` and store `ipAddress: null`)
When `enforceRateLimit` runs
Then it throws `RateLimitError` and returns `429` without creating a `DeviceLoginRequest`
Evidence:

- code: src/app/api/device-link/route.ts#POST
- test: src/app/api/device-link/route.test.ts › POST /api/device-link › returns 429 when rate limit is exceeded
- test: src/app/api/device-link/route.test.ts › POST /api/device-link — caller IP (D-455 F4) › stores ipAddress null and rate-limits under 'anonymous' when no IP header exists

### S-043-7 Unauthenticated or impersonated approval is rejected (401 / 403; signed-out CTA drops req)

Role: anonymous, admin
Given an unauthenticated caller or an `admin` with an active impersonation session calling `POST /api/device-link/{requestId}/approve` (or an unauthenticated user opening `/link-device?req=…`)
When the handler or `LinkDevicePage` runs
Then unauthenticated API callers receive `401` and `LinkDevicePage` links to `/login` (dropping `?req=`), while impersonated sessions receive `403 DEVICE_LINK_IMPERSONATION_FORBIDDEN`
Evidence:

- code: src/app/api/device-link/[requestId]/approve/route.ts#POST
- code: src/app/link-device/page.tsx#LinkDevicePage
- test: src/app/api/device-link/[requestId]/approve/route.test.ts › POST /api/device-link/[requestId]/approve › maps a 401 from requireAuth
- test: src/app/api/device-link/[requestId]/approve/route.test.ts › POST /api/device-link/[requestId]/approve › rejects approval from an impersonated session with 403 and never updates request

### S-043-8 Signed-in user clicking Cancel on /link-device navigates away without rejecting on server

Role: student, teacher, admin
Given a signed-in user viewing `/link-device?req={requestId}`
When they click Cancel
Then `LinkDevicePage` navigates to `/account` without calling any server endpoint, leaving the `DeviceLoginRequest` `PENDING` until it expires
Evidence:

- code: src/app/link-device/page.tsx#LinkDevicePage

### S-043-9 Approver banned between approve and claim causes 403 BANNED_USER after CONSUMED

Role: anonymous, student, teacher, admin
Given a `DeviceLoginRequest` approved by a user who is then banned before the desktop claims it
When `/api/auth/device-link/claim` runs
Then `consume` atomically sets `status = "CONSUMED"` before `createSession` runs, and Better Auth's admin plugin `session.create.before` throws `403 BANNED_USER` with no session created (no unit test pins this)
Evidence:

- code: src/lib/auth-plugins/device-link-claim.ts#handleDeviceLinkClaim
- code: node_modules/better-auth/dist/plugins/admin/admin.mjs#admin

### S-043-10 Oversized requestId (>200 chars) on claim is rejected with 400

Role: anonymous, student, teacher, admin
Given a `/api/auth/device-link/claim` request with `requestId.length > 200`
When `deviceLinkClaim`'s zod body schema validates `requestId` (`z.string().min(1).max(200)`)
Then Better Auth rejects the request with `400` (no unit test pins the >200 char bound)
Evidence:

- code: src/lib/auth-plugins/device-link-claim.ts#deviceLinkClaim

### S-043-11 Any signed-in user knowing requestId can read requester raw IP and UA via GET

Role: student, teacher, admin
Given any signed-in user (not necessarily the intended approver) who learns a `requestId`
When they call `GET /api/device-link/{requestId}`
Then the route returns the requester's raw `ipAddress`, `userAgent`, and `createdAt` (`D-486`)
Evidence:

- decision: D-486
- code: src/app/api/device-link/[requestId]/route.ts#GET
- test: src/app/api/device-link/[requestId]/route.test.ts › GET /api/device-link/[requestId] › returns status, userAgent, ipAddress and createdAt to a signed-in caller

### S-043-12 QR phishing risk: any approver signs the requester in as themself

Role: student, teacher, admin
Given a QR link `/link-device?req={requestId}` created by an attacker's browser and scanned by a victim's signed-in phone
When the victim clicks Approve (protected only by `auth.link.approveWarning`)
Then `approvedById` is set to the victim's `user.id`, allowing the attacker's browser to claim a session as the victim
Evidence:

- code: src/app/link-device/page.tsx#LinkDevicePage
- code: src/app/api/device-link/[requestId]/approve/route.ts#POST

## Endpoints

| Method & Path                             | Purpose                                                   |
| ----------------------------------------- | --------------------------------------------------------- |
| POST /api/device-link                     | Create a 3-minute QR login request and set `dl_poll_*`    |
| GET /api/device-link/{requestId}          | Poll request status (and device metadata if signed in)    |
| POST /api/device-link/{requestId}/approve | Authenticated non-impersonated device approves QR request |

## UI surfaces

- **anonymous:** `QrLogin` (mounted inside `LoginForm` on `/login` when `mode === "qr"`) renders the QR code and polls until approved or expired; `/link-device` (`LinkDevicePage`) shows a Sign in prompt (`/login`, dropping `req`) when unauthenticated.
  Evidence:
  - code: src/components/Auth/QrLogin.tsx#QrLogin
  - code: src/components/Auth/LoginForm.tsx#LoginForm
  - code: src/app/link-device/page.tsx#LinkDevicePage
- **student, teacher, admin:** `/link-device?req={requestId}` (`LinkDevicePage`) displays requesting `userAgent` and `ipAddress`, a warning alert, Approve/Cancel buttons, and `approvedMaySignOut` ("If your plan allows only one device…") only when `phase === "done"`.
  Evidence:
  - code: src/app/link-device/page.tsx#LinkDevicePage
- **teacher-owner, co-teacher:** None.

## Data

- `DeviceLoginRequest`
- `Session` _(Redis-only when Upstash `secondaryStorage` is configured; Postgres fallback otherwise)_
- `LoginEvent`

## Open questions

- **OQ-043-1:** `GET /api/device-link/{requestId}` is unauthenticated and hits Postgres (`prisma.deviceLoginRequest.findUnique`) on every request without `enforceRateLimit`, contradicting `.agents/skills/rbac/SKILL.md` rule 8 (note: rule 8 applies to new endpoints, and any limit added must accommodate the 2-second poll, i.e., ≥ 30 requests/min per IP). Tracked in #104.
  Evidence:
  - code: src/app/api/device-link/[requestId]/route.ts#GET
