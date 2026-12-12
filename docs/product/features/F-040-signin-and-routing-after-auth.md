# F-040 Sign-in & Routing After Auth

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Users sign in on `/login` (`LoginPage` + `LoginForm`) via email+password (Better Auth `/sign-in/email`, rate-limited 5/60s), Google OAuth (`SocialButtons`, gated by `flags.socialLogin` and `NEXT_PUBLIC_AUTH_GOOGLE === "true"`), magic link (`magicLink({ disableSignUp: true })`, 300s default token TTL), or QR device link (F-043). Unverified email+password sign-ins fail with `EMAIL_NOT_VERIFIED` and redirect to `/verify-email?email=…`; banned users are blocked by Better Auth's admin plugin (`403 BANNED_USER` unless `banExpires < now`, which auto-unbans) and dropped by `getAuthContext`/`getCurrentUser`; expired temporary passwords fail with `403 TEMP_PASSWORD_EXPIRED` (F-041). On non-impersonated session creation, `databaseHooks.session.create.after` records a `LoginEvent` (`ip`, `userAgent`, `deviceId` from `lh_did` cookie, `method` via `loginMethodFromPath`) — purged after 30 days by `runHealthCheck` — and grants 14-day Ultra on a demo teacher's first real login (`demoTeacherTierPatch`). Post-auth navigation lands on `/` (`Home`) or a validated `?next=` (`safeNextPath`), where `Home` redirects signed-in users via `homeFor(role)`. Route protection uses two layers: `src/proxy.ts` (redirects `www.` to apex with `308`, sets `lh_did`, checks `PUBLIC_PATHS`/`isPublicPath` + session cookie presence for `307 /login?next=…`, forwards `x-pathname` and `x-brand`) and `AuthGuard` (validates session, enforces `needsPasswordChange` then `needsRoleChoice` then `roles`, and mounts `SessionSentinel`). Sign-out goes through `useAuth().signOut()` (`beginIntentionalSignOut`) followed by navigation.

## Roles

| Role          | Access                                                                                |
| ------------- | ------------------------------------------------------------------------------------- |
| student       | see S-040-1, S-040-5, S-040-6, S-040-8, S-040-9, S-040-10, S-040-11, S-040-12         |
| teacher-owner | not applicable — course ownership does not alter sign-in or home routing; see teacher |
| co-teacher    | see S-040-10 (`homeFor("teacher")` routes both owners and co-teachers to `/teach`)    |
| admin         | see S-040-1, S-040-8, S-040-9, S-040-10, S-040-11, S-040-12                           |
| teacher       | see S-040-1, S-040-8, S-040-9, S-040-10, S-040-11, S-040-12                           |
| anonymous     | see S-040-1, S-040-2, S-040-3, S-040-4, S-040-5, S-040-6, S-040-7, S-040-11           |

## Rules

- **BR-040-1:** `authServer` configures `rateLimit` (default 60/60s, `/sign-in/email` 5/60s) backed by Upstash Redis secondary storage when configured (in-memory otherwise), `trustedOrigins` built from `appUrl` and all `BRANDS` hostnames plus `www.` counterparts (`withWwwCounterparts`), and `emailBrandContext` so auth emails use the validated request host's brand and origin.
  Evidence:
  - decision: D-154
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › trustedOrigins — www ↔ apex counterpart › trusts www.<apex> when the base URL is the apex domain
  - test: src/lib/auth-server.test.ts › trustedOrigins — www ↔ apex counterpart › trusts the www counterpart of every brand hostname, port preserved
  - test: src/lib/auth-server.test.ts › emailAndPassword.sendResetPassword / emailVerification.sendVerificationEmail / magicLink.sendMagicLink › sends the reset-password email on the resolved brand's origin
- **BR-040-2:** Magic link is configured with `disableSignUp: true` (and Better Auth default 300s `expiresIn` in `node_modules/better-auth/dist/plugins/magic-link/index.mjs`), so unknown emails are redirected to `/login?error=new_user_signup_disabled` rather than creating an unconsented account.
  Evidence:
  - decision: D-464
  - code: src/lib/auth-server.ts#auth
  - code: src/components/Auth/LoginForm.tsx#LoginForm
  - test: src/lib/auth-server.test.ts › emailAndPassword.sendResetPassword / emailVerification.sendVerificationEmail / magicLink.sendMagicLink › magicLink is configured with disableSignUp: true
  - test: src/components/Auth/LoginForm.test.tsx › LoginForm › ?error=new_user_signup_disabled shows the no-account notice with a link to /signup
- **BR-040-3:** Better Auth's `admin` plugin `databaseHooks.session.create.before` blocks sign-in for `banned = true` users with `403 BANNED_USER` (unless `banExpires < now`, in which case it clears the ban), and `getAuthContext` / `getCurrentUser` return `null` for any `banned` user; `getAuthContext` and `getCurrentUser` also normalize unknown roles to `"student"` and force `forcePasswordChange = false` when `impersonatedBy` is present.
  Evidence:
  - code: src/lib/auth.ts#getAuthContext
  - code: src/lib/auth.ts#getCurrentUser
  - test: src/lib/auth.test.ts › getAuthContext › returns a null user when the user is banned
  - test: src/lib/auth.test.ts › getAuthContext › normalizes an unrecognized/missing role down to student
  - test: src/lib/auth.test.ts › getAuthContext › sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true
- **BR-040-4:** On non-impersonated session creation, `databaseHooks.session.create.after` records a `LoginEvent` (`userId`, trimmed `ip`, `userAgent`, validated UUID `deviceId` from `lh_did`, `method` from `loginMethodFromPath`) without throwing on DB failure, and `runHealthCheck` purges `LoginEvent` rows older than 30 days in up to 10 batches of 1000.
  Evidence:
  - code: src/lib/auth-server.ts#auth
  - code: src/lib/login-events.ts#recordLoginEvent
  - code: src/lib/health/run-health-check.ts#runHealthCheck
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › records a LoginEvent and logs sign-in info when not impersonated
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not record LoginEvent or log sign-in for admin-impersonated session
  - test: src/lib/login-events.test.ts › recordLoginEvent › creates a LoginEvent row in Prisma with normalized IP, resolved method, and parsed deviceId
- **BR-040-5:** On a demo user's (`isDemo: true`) first non-impersonated session creation (`demoFirstLoginAt: null`), `session.create.after` atomically stamps `demoFirstLoginAt` and, for demo teachers (`demoTeacherTierPatch`), grants 14-day `ultra` (`SubscriptionEvent` `GRANT`) and calls `refreshUserSessionCache`.
  Evidence:
  - decision: D-470
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not stamp an impersonated demo teacher session
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › grants Ultra to a demo teacher who has already been downgraded
- **BR-040-6:** `src/proxy.ts` redirects `www.` to the apex host (`308`), sets an `httpOnly` `lh_did` UUID cookie (400-day `maxAge`), allows `PUBLIC_PATHS` and `isPublicPath` regexes without a session cookie, redirects unauthenticated requests on protected routes to `/login?next=<pathname+search>` (`307`), and sets `x-pathname` and `x-brand` request headers (while `/api/*` is excluded from the proxy matcher).
  Evidence:
  - decision: D-147
  - decision: D-154
  - code: src/proxy.ts#proxy
  - test: src/proxy.test.ts › proxy middleware › optimistic auth gate › redirects a protected route with no session cookie to /login?next=
  - test: src/proxy.test.ts › proxy middleware › canonical host (www → apex) › 308-redirects a www host to the apex, preserving path and query
- **BR-040-7:** `Home` (`/`) redirects signed-in users via `homeFor(role)` (`student` → `/my-learning`, `teacher` → `/teach`, `admin` → `/admin`, unknown → `/courses`), while `safeNextPath` and `authCallbackNext` reject off-origin, protocol-relative (`//`), backslash, and whitespace/control-character `next` values; `AuthGuard` enforces session → `needsPasswordChange` → `needsRoleChoice` → `roles` (redirecting unauthorized roles to `/courses`) and mounts `SessionSentinel`.
  Evidence:
  - decision: D-437
  - code: src/app/page.tsx#Home
  - code: src/lib/home-for.ts#homeFor
  - code: src/lib/safe-next.ts#safeNextPath
  - code: src/components/AuthGuard/index.tsx#AuthGuard
  - test: src/lib/home-for.test.ts › homeFor — lối vào theo vai trò (D-433) › học sinh vào trang học tập cá nhân
  - test: src/lib/safe-next.test.ts › safeNextPath › từ chối %s
  - test: src/components/AuthGuard/index.test.tsx › AuthGuard › redirects a signed-in user who lacks the required role
- **BR-040-8:** Client sign-out must go through `useAuth().signOut()`, which calls `beginIntentionalSignOut()` before `authClient.signOut()`, and callers must navigate afterwards so server layouts re-evaluate.
  Evidence:
  - decision: D-327
  - code: src/contexts/AuthContext.tsx#AuthProvider
  - code: src/lib/signout-intent.ts#beginIntentionalSignOut
  - test: src/components/AuthGuard/SessionSentinel.test.tsx › SessionSentinel › KHÔNG đá khi người dùng CHỦ ĐỘNG đăng xuất — nếu không sẽ giành đường với điều hướng về trang chủ

## Scenarios

### S-040-1 User signs in with email and password

Role: anonymous, student, teacher, admin
Given `LoginForm` mounted on `/login` with a verified user's email and password
When the user submits the form
Then `authClient.signIn.email` signs in, `session.create.after` records a `LoginEvent` (`method: "password"`), and `LoginForm` navigates to safe `?next=` or `/` (where `Home` redirects via `homeFor(role)`)
Evidence:

- code: src/app/login/page.tsx#LoginPage
- code: src/components/Auth/LoginForm.tsx#LoginForm
- code: src/lib/auth-server.ts#auth
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › submits email/password and navigates on success
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › records a LoginEvent and logs sign-in info when not impersonated

### S-040-2 Unverified user signing in with password is redirected to /verify-email

Role: anonymous
Given an unverified user submitting email and password on `/login`
When Better Auth returns `EMAIL_NOT_VERIFIED`
Then `LoginForm` redirects to `/verify-email?email=<email>` without creating a session
Evidence:

- code: src/components/Auth/LoginForm.tsx#LoginForm
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › redirects to verify-email when EMAIL_NOT_VERIFIED

### S-040-3 Wrong password or expired temporary password shows an error alert

Role: anonymous
Given invalid credentials or a user with an expired temporary password signing in on `/login`
When Better Auth returns `INVALID_EMAIL_OR_PASSWORD` (`401`) or `TEMP_PASSWORD_EXPIRED` (`403`)
Then no session cookie is issued and `LoginForm` displays an error alert (localized `errors.domain.TEMP_PASSWORD_EXPIRED` for expired temp password)
Evidence:

- code: src/components/Auth/LoginForm.tsx#LoginForm
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › shows an error alert when sign-in fails
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › shows localized TEMP_PASSWORD_EXPIRED message when sign-in fails with expired temp password
- test: src/lib/temp-password.integration.test.ts › temp password integration with real Better Auth › (c) expired temp password + wrong password returns 401 INVALID_EMAIL_OR_PASSWORD (never leaks expiry)

### S-040-4 Banned user is blocked from signing in and dropped by server guards

Role: anonymous
Given a user with `banned: true` (and `banExpires` null or in the future)
When they attempt to sign in or present an existing session to `getAuthContext` / `getCurrentUser`
Then Better Auth's admin plugin rejects session creation with `403 BANNED_USER` (unless `banExpires < now`, which auto-unbans), and `getAuthContext`/`getCurrentUser` treat any banned session as `null`
Evidence:

- code: src/lib/auth.ts#getAuthContext
- code: src/lib/auth.ts#getCurrentUser
- test: src/lib/auth.test.ts › getAuthContext › returns a null user when the user is banned

### S-040-5 User signs in with magic link (disabled for unknown emails)

Role: anonymous, student
Given `LoginForm` switched to magic-link mode (`useMagicLink`)
When an existing user submits their email, they receive a 300s magic link and see a sent confirmation; when an unknown email is submitted, Better Auth redirects to `/login?error=new_user_signup_disabled`
Then `LoginForm` renders the info notice with a link to `/signup` preserving `?next=`
Evidence:

- code: src/components/Auth/LoginForm.tsx#LoginForm
- code: src/lib/auth-server.ts#auth
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › magic link request passes errorCallbackURL /login
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › ?error=new_user_signup_disabled mang ?next= thì CTA Đăng ký giữ next

### S-040-6 User signs in with Google OAuth (or sees account_not_linked banner)

Role: anonymous, student
Given `SocialButtons` mounted in `LoginForm` (`flags.socialLogin && NEXT_PUBLIC_AUTH_GOOGLE === "true"`)
When a returning user signs in with Google, they are routed to `callbackURL` (`authCallbackNext(next)`); if Google returns `?error=account_not_linked`
Then `LoginForm` displays the localized `auth.social.accountNotLinked` warning banner
Evidence:

- code: src/components/Auth/SocialButtons.tsx#SocialButtons
- code: src/components/Auth/LoginForm.tsx#LoginForm
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › hiện banner tử tế khi Google trả account_not_linked

### S-040-7 Unsafe ?next= parameters are rejected across all sign-in paths

Role: anonymous
Given `/login?next=//evil.com`, `/login?next=/\evil.com`, or `/login?next=https://evil.com`
When a user signs in via password, magic link, or Google OAuth
Then `safeNextPath` / `authCallbackNext` rejects the unsafe value and falls back to `/` (`HOME`)
Evidence:

- code: src/lib/safe-next.ts#safeNextPath
- code: src/lib/safe-next.ts#authCallbackNext
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › falls back to HOME (/) when ?next= is protocol-relative (//)
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › falls back to HOME (/) when ?next= contains a backslash

### S-040-8 Demo teacher receives 14-day Ultra on first real sign-in (impersonation excluded)

Role: teacher, admin
Given a demo teacher account (`isDemo: true`, `demoFirstLoginAt: null`)
When the teacher signs in directly (not via admin impersonation)
Then `session.create.after` sets `demoFirstLoginAt`, grants 14-day `ultra` (`SubscriptionEvent` `GRANT`), and refreshes the session cache; an admin impersonating that account does not trigger `demoFirstLoginAt` or a `LoginEvent`
Evidence:

- decision: D-470
- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › grants Ultra to a demo teacher who has already been downgraded
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not stamp an impersonated demo teacher session

### S-040-9 Admin-impersonated session does not record LoginEvent or trigger temp-password/demo hooks

Role: admin
Given an `admin` impersonating another user (`session.impersonatedBy` set)
When the impersonated session is created and used on guarded pages
Then `session.create.before` skips `decideTempPasswordSession`, `session.create.after` skips `recordLoginEvent` and `demoFirstLoginAt`, and `getAuthContext`/`getCurrentUser` force `forcePasswordChange: false`
Evidence:

- code: src/lib/auth-server.ts#auth
- code: src/lib/auth.ts#getAuthContext
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not record LoginEvent or log sign-in for admin-impersonated session
- test: src/lib/auth.test.ts › getAuthContext › sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true

### S-040-10 Home (/) and AuthGuard route users by role and block unauthorized roles

Role: student, teacher, co-teacher, admin
Given a signed-in user visiting `/` or a role-restricted route wrapped in `<AuthGuard roles={…}>`
When `Home` or `AuthGuard` runs on the server
Then `Home` redirects via `homeFor(role)` (`/my-learning` for `student`, `/teach` for `teacher` including `co-teacher`, `/admin` for `admin`), and `AuthGuard` redirects disallowed roles to `/courses`
Evidence:

- decision: D-437
- code: src/app/page.tsx#Home
- code: src/lib/home-for.ts#homeFor
- code: src/components/AuthGuard/index.tsx#AuthGuard
- test: src/lib/home-for.test.ts › homeFor — lối vào theo vai trò (D-433) › học sinh vào trang học tập cá nhân
- test: src/components/AuthGuard/index.test.tsx › AuthGuard › redirects a signed-in user who lacks the required role

### S-040-11 Proxy redirects www. to apex and gates protected pages without a session cookie

Role: anonymous, student, teacher, admin
Given a request matching `src/proxy.ts`
When the host starts with `www.`, or the path is not in `PUBLIC_PATHS` / `isPublicPath` and has no session cookie
Then `proxy` issues a `308` redirect to the apex host or a `307` redirect to `/login?next=<pathname+search>`, and sets the `lh_did` cookie
Evidence:

- code: src/proxy.ts#proxy
- test: src/proxy.test.ts › proxy middleware › canonical host (www → apex) › 308-redirects a www host to the apex, preserving path and query
- test: src/proxy.test.ts › proxy middleware › optimistic auth gate › redirects a protected route with no session cookie to /login?next=

### S-040-12 User signs out via AuthContext and navigates away

Role: student, teacher, admin
Given a signed-in user clicking Sign out in `HeaderAuth` (mounted in `UtilityControls`), `OnboardingRolePage`, or `ForcedPasswordForm`
When `useAuth().signOut()` runs followed by router navigation to `/`
Then `beginIntentionalSignOut()` prevents `SessionSentinel` from racing to `/login`, `authClient.signOut()` clears the session, and the navigation triggers server re-render
Evidence:

- decision: D-327
- code: src/contexts/AuthContext.tsx#AuthProvider
- code: src/components/Header/components/HeaderAuth.tsx#HeaderAuth
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › đăng xuất rồi ĐIỀU HƯỚNG về trang chủ — chỉ xoá session mà đứng lại là bug đã gặp

## Endpoints

None — sign-in, magic-link, and OAuth callbacks are handled by Better Auth under `/api/auth/*` (excluded from `docs/api/permission-matrix.json`).

## UI surfaces

- **anonymous:** `/login` (`LoginPage` mounting `LoginForm`, which includes `SocialButtons` when `flags.socialLogin && NEXT_PUBLIC_AUTH_GOOGLE === "true"`, email/password, magic-link toggle, and QR mode toggle).
  Evidence:
  - code: src/app/login/page.tsx#LoginPage
  - code: src/components/Auth/LoginForm.tsx#LoginForm
  - code: src/components/Auth/SocialButtons.tsx#SocialButtons
- **student, teacher, co-teacher, admin:** `HeaderAuth` (mounted in `UtilityControls` when `account` is enabled) provides sign-out via `useAuth().signOut()`; `AuthGuard` wraps protected layouts (`/teach`, `/my-learning`, `/admin`, `/account`, `/courses/[slug]/learn`) and mounts `SessionSentinel`.
  Evidence:
  - code: src/components/Header/components/HeaderAuth.tsx#HeaderAuth
  - code: src/components/Header/components/UtilityControls.tsx#UtilityControls
  - code: src/components/AuthGuard/index.tsx#AuthGuard

## Data

- `User` (`role`, `roleChosenAt`, `banned`, `banReason`, `banExpires`, `isDemo`, `demoFirstLoginAt`, `brandId`)
- `Session`
- `Account`
- `LoginEvent`

## Open questions

- **OQ-040-1:** `LoginEvent` rows (raw `ip`, `userAgent`, `deviceId`) are purged after 30 days by `runHealthCheck`, which conflicts with the 12-month security-log retention requirement under NĐ 333/2026 (`docs/legal-compliance.md` `R-10`).
  Evidence:
  - code: src/lib/health/run-health-check.ts#runHealthCheck
- **OQ-040-2:** `src/proxy.ts` logs the first `x-forwarded-for` entry (client-controlled) in its stdout visit log instead of using `clientIp` (last entry / `cf-connecting-ip`), noted as existing debt in `.agents/skills/rbac/SKILL.md`.
  Evidence:
  - code: src/proxy.ts#proxy
  - code: src/lib/client-ip.ts#clientIp
