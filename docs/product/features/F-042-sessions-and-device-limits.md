# F-042 Sessions & Device Limits

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Better Auth manages sessions with a 7-day `expiresIn` (604,800s), 24-hour `updateAge` (86,400s), and `cookieCache.enabled: false`. When Upstash Redis `secondaryStorage` is configured, `getSession` serves a `{ session, user }` snapshot from Redis rather than Postgres, so any direct Prisma write to session-visible `User` fields (`tier`, `tierExpiresAt`, `role`, `roleChosenAt`, `mustChangePassword`, etc.) must call `refreshUserSessionCache(userId)` (`src/lib/session-cache.ts`) after commit. On every session creation, `databaseHooks.session.create.after` enforces the per-tier `FEATURES.DEVICE_LIMIT` (via `effectiveTier` + `getLimitForTier`) by listing active sessions in `internalAdapter.listSessions` and deleting the oldest sessions (`createdAt` ascending) beyond the limit. Signed-in users view and revoke their own active sessions on `/account/security` via `DevicesSection` (`authClient.listSessions` / `authClient.revokeSession`), which displays parsed browser/OS, masked IP (`maskIp`), and `formatLastActive(updatedAt)` while hiding the Sign out button on the current session. On the client, `SessionSentinel` (mounted by `AuthGuard` and `OnboardingLayout`) redirects to `/login` when a session disappears mid-page (e.g., evicted by device limit or revoked from another tab) unless loading, network error, or an intentional sign-out (`isIntentionalSignOut`) is active.

## Roles

| Role          | Access                                                                                                                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-042-1, S-042-2, S-042-3, S-042-4, S-042-5                                                                                                                            |
| teacher-owner | not applicable — course ownership does not alter personal sessions or device limits; see teacher                                                                           |
| co-teacher    | not applicable — co-teacher status does not alter personal sessions or device limits; see teacher                                                                          |
| admin         | see S-042-1, S-042-2, S-042-3, S-042-4, S-042-5 (note: `session.create.after` has no admin bypass for `device_limit`, while `computeOverLimit` skips `admin` and `isDemo`) |
| teacher       | see S-042-1, S-042-2, S-042-3, S-042-4, S-042-5                                                                                                                            |
| anonymous     | not applicable — sessions require authentication; `src/proxy.ts` redirects `/account/security` to `/login`                                                                 |

## Rules

- **BR-042-1:** `auth` configures `session.expiresIn = 604800` (7 days), `session.updateAge = 86400` (24 hours), `session.cookieCache.enabled = false`, `advanced.ipAddress.ipAddressHeaders = ["cf-connecting-ip", "x-forwarded-for"]`, and Upstash Redis `secondaryStorage` (`get`, atomic `getAndDelete`, atomic Lua `increment`, `set`, `delete`) when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set.
  Evidence:
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › configures advanced.ipAddress.ipAddressHeaders with cf-connecting-ip and x-forwarded-for
  - test: src/lib/auth-server.test.ts › env-driven optional providers (Upstash + social) › wires Upstash secondary storage + the Google provider when their env is present
  - test: src/lib/auth-server.test.ts › env-driven optional providers (Upstash + social) › exposes the atomic getAndDelete + increment that Better Auth 1.7 requires
- **BR-042-2:** `refreshUserSessionCache(userId)` fetches the committed `User` row from Postgres and calls `ctx.internalAdapter.refreshUserSessions(user)`, catching and logging errors best-effort so callers never fail after DB commit.
  Evidence:
  - decision: D-122
  - code: src/lib/session-cache.ts#refreshUserSessionCache
- **BR-042-3:** `databaseHooks.session.create.after` resolves `tier = effectiveTier(user.tier, user.tierExpiresAt, now)` (default `"free"`), reads `limit = getLimitForTier(tier, FEATURES.DEVICE_LIMIT)`, lists sessions via `internalAdapter.listSessions(session.userId)`, and if `sessions.length > limit`, sorts ascending by `createdAt` and deletes the oldest `sessions.length - limit` tokens via `internalAdapter.deleteSessions`; if `internalAdapter` is absent on `ctx`, it logs a warning and returns without throwing.
  Evidence:
  - decision: D-466
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not evict anything when session count is within the limit
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does nothing when the internal adapter is not reachable on the context
- **BR-042-4:** `DevicesSection` (`/account/security`) calls `authClient.listSessions()` and `authClient.revokeSession({ token })`, hides the Sign out button on the current session (`s.token === current?.session?.token`, showing a `"This device"` chip instead), masks IPs via `maskIp` (`a.b.x.x` for IPv4, `g0:g1:…` for IPv6), and formats `updatedAt` via `formatLastActive`.
  Evidence:
  - code: src/components/Auth/DevicesSection.tsx#DevicesSection
  - code: src/lib/device-display.ts#maskIp
  - code: src/lib/device-display.ts#formatLastActive
  - test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — session list › marks the current session with a 'This device' chip and no sign-out button
  - test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — revoke flow › revokes a session, reloads the list, and shows a success toast
- **BR-042-5:** `SessionSentinel` (mounted inside `AuthGuard` and `OnboardingLayout`) calls `router.replace("/login")` at most once when `!data && !isPending && !error && !isIntentionalSignOut()`, and resets `clearIntentionalSignOut()` when `data` is truthy again.
  Evidence:
  - decision: D-327
  - code: src/components/AuthGuard/SessionSentinel.tsx#SessionSentinel
  - test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › đá về /login khi server trả về KHÔNG có session
  - test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › KHÔNG đá khi fetch lỗi (mất mạng) — đá là đuổi oan người đang đăng nhập
  - test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › KHÔNG đá khi người dùng CHỦ ĐỘNG đăng xuất — nếu không sẽ giành đường với điều hướng về trang chủ

## Scenarios

### S-042-1 Signing in past the tier device limit evicts the oldest session(s)

Role: student, teacher, admin
Given a user whose `effectiveTier` allows `limit` active sessions (`FEATURES.DEVICE_LIMIT`) and already holds `limit` sessions
When a new session is created (email+password, Google, magic link, or QR claim)
Then `databaseHooks.session.create.after` sorts `internalAdapter.listSessions` by `createdAt` ascending and deletes the oldest `sessions.length - limit` session tokens (no unit test directly asserts the `deleteSessions` call arguments when `sessions.length > limit`, pinned by code)
Evidence:

- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not evict anything when session count is within the limit

### S-042-2 User views active sessions on /account/security with masked IP and device label

Role: student, teacher, admin
Given a signed-in user on `/account/security` (`AccountSecurityPage` mounting `DevicesSection`)
When `authClient.listSessions()` resolves
Then `DevicesSection` renders each session with browser/OS label (`Unknown device` when `userAgent` is null), masked IP (`maskIp`), `formatLastActive(updatedAt)`, a `This device` chip on the current session (no Sign out button), and a Sign out button on other sessions
Evidence:

- code: src/app/account/security/page.tsx#AccountSecurityPage
- code: src/components/Auth/DevicesSection.tsx#DevicesSection
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — session list › marks the current session with a 'This device' chip and no sign-out button
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — session list › shows the masked IP address and last-active time when present
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — session list › shows 'Unknown device' when userAgent is missing

### S-042-3 User revokes another session from /account/security

Role: student, teacher, admin
Given `DevicesSection` showing at least one non-current session
When the user clicks Sign out on that session
Then the clicked button disables with a spinner, `authClient.revokeSession({ token })` runs, the list reloads, and a success toast appears (or an inline error alert appears and the button re-enables on failure)
Evidence:

- code: src/components/Auth/DevicesSection.tsx#DevicesSection
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — revoke flow › revokes a session, reloads the list, and shows a success toast
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — revoke flow › disables the clicked device's Sign out button and shows a spinner while revoking
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — revoke flow › shows an error and re-enables the button when revoke fails

### S-042-4 Session lost mid-page triggers SessionSentinel redirect to /login

Role: student, teacher, admin
Given a user viewing an `AuthGuard`-protected page (or `/onboarding/*`) whose session is revoked or evicted while on the page
When `authClient.useSession()` resolves with `data = null`, `isPending = false`, `error = null`, and `!isIntentionalSignOut()`
Then `SessionSentinel` calls `router.replace("/login")` exactly once (never redirecting while pending or when `error` indicates a network failure)
Evidence:

- decision: D-327
- code: src/components/AuthGuard/SessionSentinel.tsx#SessionSentinel
- test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › đá về /login khi server trả về KHÔNG có session
- test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › KHÔNG đá khi còn đang tải — lúc mount `data` là null nhưng chưa biết gì
- test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › chỉ đá MỘT lần dù render lại nhiều lần

### S-042-5 Direct Prisma user mutation refreshes Redis session cache

Role: student, teacher, admin
Given server code that updates a session-visible `User` field via Prisma directly
When `refreshUserSessionCache(userId)` is called after commit
Then it reads the updated `User` row and calls `ctx.internalAdapter.refreshUserSessions(user)` so active Redis sessions reflect the change (no dedicated unit test pins `refreshUserSessionCache` directly; callers like `POST /api/account/password` and `demoTeacherTierPatch` pin calling it)
Evidence:

- decision: D-122
- code: src/lib/session-cache.ts#refreshUserSessionCache

## Endpoints

None — session listing and revocation use Better Auth's `/api/auth/list-sessions` and `/api/auth/revoke-session` (excluded from `docs/api/permission-matrix.json`).

## UI surfaces

- **student, teacher, admin:** `/account/security` (`AccountSecurityPage`) mounts `DevicesSection`; all `AuthGuard`-wrapped segments and `/onboarding/layout.tsx` mount `SessionSentinel`.
  Evidence:
  - code: src/app/account/security/page.tsx#AccountSecurityPage
  - code: src/components/Auth/DevicesSection.tsx#DevicesSection
  - code: src/components/AuthGuard/SessionSentinel.tsx#SessionSentinel
- **teacher-owner, co-teacher, anonymous:** None.

## Data

- `Session`
- `User` (`tier`, `tierExpiresAt`)
- `LoginEvent`

## Open questions

None.
