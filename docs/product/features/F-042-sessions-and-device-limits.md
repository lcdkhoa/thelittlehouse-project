# F-042 Sessions & Device Limits

Domain: Identity & auth
Status: as-is (verified 2026-12-14)

## Summary

Better Auth manages sessions with a 7-day `expiresIn` (604,800s), 24-hour `updateAge` (86,400s, sliding expiry on `/api/auth/get-session` when `expiresAt - expiresIn + updateAge <= now`), and `cookieCache.enabled: false`. When Upstash Redis `secondaryStorage` is configured and `storeSessionInDatabase` is unset, `internalAdapter.createSession` writes sessions **only** to Redis (`node_modules/better-auth/dist/db/internal-adapter.mjs:322-330`; Postgres is used only when `secondaryStorage` is absent), contradicting `docs/auth.md:16` ("DB sessions") (`OQ-042-2`). Any direct Prisma write to session-visible `User` fields must call `refreshUserSessionCache(userId)` (`src/lib/session-cache.ts`) after commit. On every non-impersonated session creation, `databaseHooks.session.create.after` delegates to `sessionsToEvict` (`src/lib/device-limit.ts`), which enforces the per-tier `FEATURES.DEVICE_LIMIT` (`free` 1, `premium` 3, `ultra` 3 per `prisma/seed-content/plans.ts` and `D-269`) with `admin` exempt, a floor of `1` on non-finite or `< 1` limits, protection so `currentToken` is never evicted, and impersonation sessions (`impersonatedBy`) neither counted nor evicting (`D-500`, `#102`); Better Auth's admin plugin still hides impersonated sessions from `/api/auth/list-sessions`. Signed-in users view and revoke sessions on `/account/security` via `DevicesSection`. On the client, `SessionSentinel` redirects to `/login` when a session disappears mid-page.

## Roles

| Role          | Access                                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-042-1, S-042-2, S-042-3, S-042-4, S-042-5, S-042-6, S-042-8, S-042-9, S-042-10, S-042-11, S-042-12, S-042-13                                              |
| teacher-owner | not applicable — course ownership does not alter personal sessions or device limits; see teacher                                                                |
| co-teacher    | not applicable — co-teacher status does not alter personal sessions or device limits; see teacher                                                               |
| admin         | see S-042-1, S-042-2, S-042-3, S-042-4, S-042-5, S-042-6, S-042-7, S-042-8, S-042-9, S-042-10, S-042-11, S-042-12, S-042-13 (exempt from device-limit eviction) |
| teacher       | see S-042-1, S-042-2, S-042-3, S-042-4, S-042-5, S-042-6, S-042-8, S-042-9, S-042-10, S-042-11, S-042-12, S-042-13                                              |
| anonymous     | not applicable — sessions require authentication; `src/proxy.ts` redirects `/account/security` to `/login`                                                      |

## Rules

- **BR-042-1:** `auth` configures `session.expiresIn = 604800` (7 days), `session.updateAge = 86400` (24 hours, sliding refresh in `node_modules/better-auth/dist/api/routes/session.mjs:180-210`), `session.cookieCache.enabled = false`, `advanced.ipAddress.ipAddressHeaders = ["cf-connecting-ip", "x-forwarded-for"]`, and Upstash Redis `secondaryStorage` (`get`, atomic `getAndDelete`, atomic Lua `increment`, `set`, `delete`) when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set. Because `storeSessionInDatabase` is unset, sessions (and `Verification` tokens) are written **only** to Redis when Upstash is configured (`node_modules/better-auth/dist/db/internal-adapter.mjs:322-330,781-796`).
  Evidence:
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › configures advanced.ipAddress.ipAddressHeaders with cf-connecting-ip and x-forwarded-for
  - test: src/lib/auth-server.test.ts › env-driven optional providers (Upstash + social) › wires Upstash secondary storage + the Google provider when their env is present
  - test: src/lib/auth-server.test.ts › env-driven optional providers (Upstash + social) › exposes the atomic getAndDelete + increment that Better Auth 1.7 requires
- **BR-042-2:** `refreshUserSessionCache(userId)` fetches the committed `User` row from Postgres and calls `ctx.internalAdapter.refreshUserSessions(user)`, no-oping when the user is missing and catching/logging errors best-effort so callers never fail after DB commit.
  Evidence:
  - decision: D-122
  - code: src/lib/session-cache.ts#refreshUserSessionCache
  - test: src/lib/session-cache.test.ts › refreshUserSessionCache › looks up the user and refreshes the Better Auth session cache
  - test: src/lib/session-cache.test.ts › refreshUserSessionCache › no-ops when the user no longer exists
  - test: src/lib/session-cache.test.ts › refreshUserSessionCache › swallows errors from the lookup and logs instead of throwing
  - test: src/lib/session-cache.test.ts › refreshUserSessionCache › swallows errors from refreshUserSessions and logs instead of throwing
- **BR-042-3:** `databaseHooks.session.create.after` skips the device-limit block when `session.impersonatedBy` is set (`D-500`, `#102`); otherwise it resolves `tier = effectiveTier(user.tier, user.tierExpiresAt, now)` (falling back to `"free"` when the user is missing or expired), reads `limit = getLimitForTier(tier, FEATURES.DEVICE_LIMIT)` (`src/lib/entitlements.ts#getLimitForTier`; seeded in `prisma/seed-content/plans.ts` as `free` 1 / `premium` 3 / `ultra` 3 per `D-269`), lists sessions via `internalAdapter.listSessions(session.userId)`, and computes `stale = sessionsToEvict(sessions, { limit, isAdmin: user?.role === "admin", currentToken: session.token })` (`src/lib/device-limit.ts`). `sessionsToEvict` returns `[]` when `isAdmin` is true, floors `effectiveLimit` to `1` when `limit` is non-finite or `< 1` (`Math.floor(limit)` otherwise), filters to real sessions (`!s.impersonatedBy`), sorts ascending by `createdAt`, and selects the oldest `real.length - effectiveLimit` unique tokens excluding `currentToken`; `internalAdapter.deleteSessions(stale)` runs only when `stale.length > 0`. If `internalAdapter` is absent on `ctx`, the hook logs a warning and returns without throwing.
  Evidence:
  - decision: D-99
  - decision: D-269
  - code: src/lib/auth-server.ts#auth
  - code: src/lib/device-limit.ts#sessionsToEvict
  - code: src/lib/entitlements.ts#getLimitForTier
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › evicts the oldest sessions beyond the limit, exactly at the overflow count
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › exempts admin from device-session eviction even when over the free limit
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › treats limit 0 as 1 so only older sessions are deleted and the new token survives
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › skips listSessions and deleteSessions when new session has impersonatedBy
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not count impersonation sessions during target user's real login
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › falls back to the free tier when the user cannot be found
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › resolves effectiveTier using tierExpiresAt (expired premium falls back to free)
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not evict anything when session count is within the limit
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does nothing when the internal adapter is not reachable on the context
  - test: src/lib/device-limit.test.ts › sessionsToEvict › keeps one session when limit is 0 and currentToken is not in the list
- **BR-042-4:** `DevicesSection` (`/account/security`) calls `authClient.listSessions()` (`/api/auth/list-sessions`, which returns raw `ipAddress`, `userAgent`, and each session's `token` to the browser while Better Auth's admin plugin `hooks.after` filters out sessions with `impersonatedBy` at `node_modules/better-auth/dist/plugins/admin/admin.mjs:55-66`) and `authClient.revokeSession({ token })`, hides the Sign out button on the current session (`s.token === current?.session?.token`, showing a `"This device"` chip instead), masks IPs via `maskIp` (`a.b.x.x` for IPv4, `g0:g1:…` for IPv6), and formats `updatedAt` via `formatLastActive`.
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
Given a user whose `effectiveTier` allows `limit` active sessions (`FEATURES.DEVICE_LIMIT`: 1 on `free`, 3 on `premium`/`ultra`) and already holds `limit` sessions
When a new session is created (email+password, Google, magic link, or QR claim)
Then `databaseHooks.session.create.after` sorts `internalAdapter.listSessions` by `createdAt` ascending and deletes the oldest `sessions.length - limit` session tokens (on `free` tier, a QR claim signs out the approving phone)
Evidence:

- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › evicts the oldest sessions beyond the limit, exactly at the overflow count

### S-042-2 Expired paid tier or missing user falls back to free-tier device limit; admin is exempt and limit floors at 1

Role: student, teacher, admin
Given a user with an expired `tierExpiresAt`, a missing `User` row, `role === "admin"`, or a non-numeric / `< 1` resolved `device_limit` (e.g., `0`, `NaN`, `-1`)
When `session.create.after` delegates to `sessionsToEvict`
Then `admin` returns `[]` with no eviction, expired or missing users fall back to `"free"` (limit 1), and non-finite or `< 1` limits floor at `1` while `currentToken` is never evicted even under clock skew (`D-500`, `#102`)
Evidence:

- code: src/lib/auth-server.ts#auth
- code: src/lib/device-limit.ts#sessionsToEvict
- code: src/lib/entitlements.ts#getLimitForTier
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › exempts admin from device-session eviction even when over the free limit
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › treats limit 0 as 1 so only older sessions are deleted and the new token survives
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › keeps the new token even when its createdAt is the oldest in listSessions (clock skew)
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › falls back to the free tier when the user cannot be found
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › resolves effectiveTier using tierExpiresAt (expired premium falls back to free)
- test: src/lib/device-limit.test.ts › sessionsToEvict › keeps one session when limit is 0 and currentToken is not in the list

### S-042-3 User views active sessions on /account/security (raw IP and tokens in API, masked IP in UI)

Role: student, teacher, admin
Given a signed-in user on `/account/security` (`AccountSecurityPage` mounting `DevicesSection`)
When `authClient.listSessions()` calls `/api/auth/list-sessions`
Then the API returns raw `ipAddress`, `userAgent`, and each session's `token` to the browser, while `DevicesSection` renders browser/OS (`Unknown device` when `userAgent` is null), masked IP (`maskIp`), `formatLastActive(updatedAt)`, a `This device` chip on the current session (no Sign out button), and a Sign out button on other sessions
Evidence:

- code: src/app/account/security/page.tsx#AccountSecurityPage
- code: src/components/Auth/DevicesSection.tsx#DevicesSection
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — session list › marks the current session with a 'This device' chip and no sign-out button
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — session list › shows the masked IP address and last-active time when present
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — session list › shows 'Unknown device' when userAgent is missing

### S-042-4 User revokes another session from /account/security

Role: student, teacher, admin
Given `DevicesSection` showing at least one non-current session
When the user clicks Sign out on that session
Then the clicked button disables with a spinner, `authClient.revokeSession({ token })` runs, the list reloads, and a success toast appears (or an inline error alert appears and the button re-enables on failure)
Evidence:

- code: src/components/Auth/DevicesSection.tsx#DevicesSection
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — revoke flow › revokes a session, reloads the list, and shows a success toast
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — revoke flow › disables the clicked device's Sign out button and shows a spinner while revoking
- test: src/components/Auth/DevicesSection.test.tsx › DevicesSection — revoke flow › shows an error and re-enables the button when revoke fails

### S-042-5 Session lost mid-page triggers SessionSentinel redirect to /login (network error and intentional sign-out excluded)

Role: student, teacher, admin
Given a user viewing an `AuthGuard`-protected page (or `/onboarding/*`) whose session disappears while on the page
When `authClient.useSession()` resolves with `data = null`, `isPending = false`, `error = null`, and `!isIntentionalSignOut()`
Then `SessionSentinel` calls `router.replace("/login")` exactly once, while staying idle when `isPending` is true, when `error` is non-null (network failure), or when `isIntentionalSignOut()` is true
Evidence:

- decision: D-327
- code: src/components/AuthGuard/SessionSentinel.tsx#SessionSentinel
- test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › đá về /login khi server trả về KHÔNG có session
- test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › KHÔNG đá khi còn đang tải — lúc mount `data` là null nhưng chưa biết gì
- test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › KHÔNG đá khi fetch lỗi (mất mạng) — đá là đuổi oan người đang đăng nhập
- test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › KHÔNG đá khi người dùng CHỦ ĐỘNG đăng xuất — nếu không sẽ giành đường với điều hướng về trang chủ
- test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › chỉ đá MỘT lần dù render lại nhiều lần

### S-042-6 Direct Prisma user mutation refreshes Redis session cache (no-ops and swallows errors)

Role: student, teacher, admin
Given server code that updates a session-visible `User` field via Prisma directly
When `refreshUserSessionCache(userId)` is called after commit
Then it reads the updated `User` row and calls `ctx.internalAdapter.refreshUserSessions(user)`, no-oping when the user is missing and catching/logging DB or Redis errors
Evidence:

- decision: D-122
- code: src/lib/session-cache.ts#refreshUserSessionCache
- test: src/lib/session-cache.test.ts › refreshUserSessionCache › looks up the user and refreshes the Better Auth session cache
- test: src/lib/session-cache.test.ts › refreshUserSessionCache › no-ops when the user no longer exists
- test: src/lib/session-cache.test.ts › refreshUserSessionCache › swallows errors from the lookup and logs instead of throwing
- test: src/lib/session-cache.test.ts › refreshUserSessionCache › swallows errors from refreshUserSessions and logs instead of throwing

### S-042-7 Admin impersonation skips device-limit eviction, does not count against target, and is hidden from /list-sessions

Role: admin
Given an `admin` impersonating a `free`-tier user with active sessions, or the target user later signing in while an impersonation session exists
When the impersonation session is created (`impersonatedBy` is set) or the target user creates a real session
Then `databaseHooks.session.create.after` skips `listSessions`/`deleteSessions` when `session.impersonatedBy` is set, `sessionsToEvict` ignores sessions with `impersonatedBy` during the target user's real logins, and Better Auth's admin plugin `hooks.after` (`node_modules/better-auth/dist/plugins/admin/admin.mjs:55-66`) strips sessions with `impersonatedBy` from `/api/auth/list-sessions` so the user cannot see or revoke the impersonation session (`D-500`, `#102`)
Evidence:

- code: src/lib/auth-server.ts#auth
- code: src/lib/device-limit.ts#sessionsToEvict
- code: node_modules/better-auth/dist/plugins/admin/admin.mjs#admin
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › skips listSessions and deleteSessions when new session has impersonatedBy
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not count impersonation sessions during target user's real login
- test: src/lib/device-limit.test.ts › sessionsToEvict › never counts or returns impersonation sessions

### S-042-8 Sliding session expiry on /api/auth/get-session

Role: student, teacher, admin
Given an active session with `expiresIn = 604800` and `updateAge = 86400`
When `/api/auth/get-session` is called and `session.expiresAt - expiresIn + updateAge <= Date.now()` (`node_modules/better-auth/dist/api/routes/session.mjs:180-210`)
Then Better Auth resets `expiresAt` to `now + 7 days` and updates `updatedAt` (`node_modules/better-auth/dist/api/routes/session.mjs:201-203`)
Evidence:

- code: src/lib/auth-server.ts#auth

### S-042-9 Direct Better Auth session endpoints (/revoke-session, /revoke-sessions, /revoke-other-sessions, /update-session)

Role: student, teacher, admin
Given Better Auth's built-in session endpoints (`node_modules/better-auth/dist/api/routes/session.mjs:380-487` and `update-session.mjs:9-56`)
When called directly by a signed-in user
Then `/api/auth/revoke-session` deletes only owned sessions (deleting the session cookie if it matches the current token; returning `{ status: true }` without deleting if `token` belongs to another user or is missing, and `{ status: false }` only if deletion fails to remove an owned session), `/api/auth/revoke-sessions` deletes all user sessions and clears the cookie, `/api/auth/revoke-other-sessions` deletes all sessions except the current one, and `/api/auth/update-session` updates writable session fields
Evidence:

- code: src/lib/auth-server.ts#auth

### S-042-10 Missing internalAdapter on session.create.after logs warning without throwing

Role: student, teacher, admin
Given `databaseHooks.session.create.after` invoked with `ctx` lacking `context.internalAdapter`
When the hook runs
Then it logs a warning via `logEvent("warn", "auth", ...)` and returns without throwing (skipping eviction and `LoginEvent`)
Evidence:

- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does nothing when the internal adapter is not reachable on the context
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › calling the hook with ctx = null logs and does not throw

### S-042-11 Redis-only session storage when Upstash secondaryStorage is configured

Role: student, teacher, admin
Given `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` set and `storeSessionInDatabase` unset
When Better Auth creates or reads sessions (`node_modules/better-auth/dist/db/internal-adapter.mjs:322-330`)
Then sessions are stored and read solely in Upstash Redis (never written to Postgres `Session`, `OQ-042-2`)
Evidence:

- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › env-driven optional providers (Upstash + social) › wires Upstash secondary storage + the Google provider when their env is present

### S-042-12 Returning User and Session fields from /api/auth/get-session

Role: student, teacher, admin
Given `user.additionalFields` and `session.additionalFields` in `src/lib/auth-server.ts`
When `/api/auth/get-session` is called
Then Better Auth returns `session` (including `forcePasswordChange`, `ipAddress`, `userAgent`, `token`, `impersonatedBy`) and `user` (including all `additionalFields` without `returned: false`: `phone`, `dateOfBirth`, `gender`, `role`, `roleChosenAt`, `tier`, `tierExpiresAt`, `brandId`, `isDemo`, `demoFirstLoginAt`, `themePreset`, `patternIntensity`, `termsAcceptedAt`, `termsVersion`, `mustChangePassword`, `tempPasswordExpiresAt`, plus admin-plugin fields `banned`, `banReason`, `banExpires` in `node_modules/better-auth/dist/plugins/admin/schema.mjs`)
Evidence:

- code: src/lib/auth-server.ts#auth

### S-042-13 Free-tier QR claim evicts the approving phone's session

Role: student, teacher, admin
Given a `free`-tier user (`device_limit = 1`) approving a QR login from their phone
When the desktop claims the request (`/api/auth/device-link/claim`), creating a new session
Then `session.create.after` evicts the approving phone's older session (no unit test pins QR-specific eviction; pinned by `session.create.after` eviction test)
Evidence:

- decision: D-464
- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › evicts the oldest sessions beyond the limit, exactly at the overflow count

## Endpoints

None — session listing and revocation use Better Auth's `/api/auth/list-sessions`, `/api/auth/revoke-session`, `/api/auth/revoke-sessions`, `/api/auth/revoke-other-sessions`, `/api/auth/get-session`, and `/api/auth/update-session` (excluded from `docs/api/permission-matrix.json`).

## UI surfaces

- **student, teacher, admin:** `/account/security` (`AccountSecurityPage`) mounts `DevicesSection`; all `AuthGuard`-wrapped segments and `/onboarding/layout.tsx` mount `SessionSentinel`.
  Evidence:
  - code: src/app/account/security/page.tsx#AccountSecurityPage
  - code: src/components/Auth/DevicesSection.tsx#DevicesSection
  - code: src/components/AuthGuard/SessionSentinel.tsx#SessionSentinel
- **teacher-owner, co-teacher, anonymous:** None.

## Data

- `Session` _(Redis-only when Upstash `secondaryStorage` is configured; Postgres fallback otherwise)_
- `User` (`tier`, `tierExpiresAt`)
- `LoginEvent`

## Open questions

- **OQ-042-2:** `docs/auth.md:16` states "DB sessions; Upstash Redis as secondary storage", whereas with `secondaryStorage` configured and `storeSessionInDatabase` unset, Better Auth writes sessions (and `Verification` tokens) **only** to Redis (`node_modules/better-auth/dist/db/internal-adapter.mjs:322-330,781-796`), and nothing in `src/` queries `prisma.session` or `prisma.verification`. Tracked in #103.
  Evidence:
  - code: src/lib/auth-server.ts#auth
