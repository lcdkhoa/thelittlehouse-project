# F-040 Sign-in & Routing After Auth

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Users sign in on `/login` (`LoginPage` + `LoginForm`) via email+password (Better Auth `/api/auth/sign-in/email`, rate-limited 5/60s), Google OAuth (`SocialButtons`, gated by `flags.socialLogin` and `NEXT_PUBLIC_AUTH_GOOGLE === "true"`), magic link (`magicLink({ disableSignUp: true })`, 300s default token TTL), or QR device link (F-043). In email+password sign-in, wrong passwords return `401 INVALID_EMAIL_OR_PASSWORD` before `emailVerified` (`403 EMAIL_NOT_VERIFIED`, no resend because `sendOnSignIn` is unset) or ban status (`403 BANNED_USER` from Better Auth's admin plugin `session.create.before`, unless `banExpires < now` which auto-unbans) is checked. In magic-link mode, requesting a link sends an email and returns `{ status: true }` for **any** email address (including strangers' mailboxes); `new_user_signup_disabled` is triggered only when an unknown user clicks the link. On non-impersonated session creation, `databaseHooks.session.create.after` records a `LoginEvent` (`ip`, `userAgent`, `deviceId` from `lh_did`, `method` via `loginMethodFromPath`) — purged after 30 days by `runHealthCheck` — and grants 14-day Ultra on a demo teacher's first real login (`demoTeacherTierPatch`). Post-auth navigation lands on `/` (`Home`) or a validated `?next=` (`safeNextPath`), where `Home` redirects signed-in users via `homeFor(role)`. Route protection uses two layers: `src/proxy.ts` and `AuthGuard` (plus `SessionSentinel`). Sign-out goes through `useAuth().signOut()` (`beginIntentionalSignOut`) followed by navigation.

## Roles

| Role          | Access                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-040-1, S-040-5, S-040-6, S-040-10, S-040-11, S-040-12, S-040-13, S-040-16, S-040-19, S-040-20                                     |
| teacher-owner | not applicable — course ownership does not alter sign-in or home routing; see teacher                                                   |
| co-teacher    | see S-040-11 (`homeFor("teacher")` routes both owners and co-teachers to `/teach`)                                                      |
| admin         | see S-040-1, S-040-9, S-040-11, S-040-12, S-040-13, S-040-19, S-040-20                                                                  |
| teacher       | see S-040-1, S-040-8, S-040-9, S-040-10, S-040-11, S-040-12, S-040-13, S-040-16, S-040-19, S-040-20                                     |
| anonymous     | see S-040-1, S-040-2, S-040-3, S-040-4, S-040-5, S-040-6, S-040-7, S-040-10, S-040-12, S-040-14, S-040-15, S-040-17, S-040-18, S-040-19 |

## Rules

- **BR-040-1:** `auth` configures `rateLimit` (default 60/60s, `/sign-in/email` 5/60s, `/sign-in/social` 3/10s via Better Auth default special rule in `node_modules/better-auth/dist/api/rate-limiter/index.mjs:307-311`, and `5 / 60s` on `/sign-in/magic-link` and `/magic-link/verify` via the magic-link plugin overriding `/sign-in` per `node_modules/better-auth/dist/plugins/magic-link/index.mjs:214-220` and `rate-limiter/index.mjs:249-262`) backed by Upstash Redis secondary storage when configured (in-memory otherwise), `trustedOrigins` built from `appUrl` and all `BRANDS` hostnames plus `www.` counterparts (`withWwwCounterparts`), and `emailBrandContext` so auth emails use the validated request host's brand and origin.
  Evidence:
  - decision: D-154
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › trustedOrigins — www ↔ apex counterpart › trusts www.<apex> when the base URL is the apex domain
  - test: src/lib/auth-server.test.ts › trustedOrigins — www ↔ apex counterpart › trusts the www counterpart of every brand hostname, port preserved
  - test: src/lib/auth-server.test.ts › emailAndPassword.sendResetPassword / emailVerification.sendVerificationEmail / magicLink.sendMagicLink › sends the reset-password email on the resolved brand's origin
- **BR-040-2:** Magic link is configured with `disableSignUp: true` and Better Auth's 300s default `expiresIn` (`node_modules/better-auth/dist/plugins/magic-link/index.mjs:99`). `/api/auth/sign-in/magic-link` creates a `Verification` value and calls `sendMagicLink` for **any** email address, returning `{ status: true }` (`magic-link/index.mjs:88-115`); only when the link is clicked (`/api/auth/magic-link/verify`) does Better Auth check whether the user exists (`redirectWithError("new_user_signup_disabled")` at `:176-192`) or run `revokeUnprovenAccountAccess` if `!user.emailVerified` (`:194-195`).
  Evidence:
  - decision: D-464
  - code: src/lib/auth-server.ts#auth
  - code: src/components/Auth/LoginForm.tsx#LoginForm
  - test: src/lib/auth-server.test.ts › emailAndPassword.sendResetPassword / emailVerification.sendVerificationEmail / magicLink.sendMagicLink › magicLink is configured with disableSignUp: true
  - test: src/components/Auth/LoginForm.test.tsx › LoginForm › ?error=new_user_signup_disabled shows the no-account notice with a link to /signup
- **BR-040-3:** In `/api/auth/sign-in/email`, Better Auth checks password validity (`401 INVALID_EMAIL_OR_PASSWORD`) before `emailVerified` (`403 EMAIL_NOT_VERIFIED`, no resend as `sendOnSignIn` is unset) and before `createSession` (`node_modules/better-auth/dist/api/routes/sign-in.mjs:334-355`). Better Auth's `admin` plugin `session.create.before` (`node_modules/better-auth/dist/plugins/admin/admin.mjs:33-52`) blocks `banned: true` users with `403 BANNED_USER` unless `banExpires < now` (which clears the ban and proceeds), and `getAuthContext`/`getCurrentUser` return `null` for any `banned` user, normalize unknown roles to `"student"`, and force `forcePasswordChange: false` when `impersonatedBy` is set.
  Evidence:
  - code: node_modules/better-auth/dist/plugins/admin/admin.mjs#admin
  - code: src/lib/auth.ts#getAuthContext
  - code: src/lib/auth.ts#getCurrentUser
  - test: src/lib/auth.test.ts › getAuthContext › returns a null user when the user is banned
  - test: src/lib/auth.test.ts › getAuthContext › normalizes an unrecognized/missing role down to student
  - test: src/lib/auth.test.ts › getAuthContext › sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true
- **BR-040-4:** On non-impersonated session creation, `databaseHooks.session.create.after` records a `LoginEvent` (`userId`, trimmed `ip` resolved by Better Auth `getIP` which truncates IPv6 to `/64` in `node_modules/@better-auth/core/dist/utils/ip.mjs:119` and returns `null` in production without a trusted single-value header, `userAgent`, validated UUID `deviceId` from `lh_did`, `method` from `loginMethodFromPath`) without throwing on DB failure; `runHealthCheck` purges `LoginEvent` rows older than 30 days in up to 10 batches of 1000.
  Evidence:
  - code: src/lib/auth-server.ts#auth
  - code: src/lib/login-events.ts#recordLoginEvent
  - code: src/lib/login-events.ts#loginMethodFromPath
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
  - decision: D-299
  - decision: D-154
  - code: src/proxy.ts#proxy
  - test: src/proxy.test.ts › proxy middleware › optimistic auth gate › redirects a protected route with no session cookie to /login?next=
  - test: src/proxy.test.ts › proxy middleware › canonical host (www → apex) › 308-redirects a www host to the apex, preserving path and query
- **BR-040-7:** `Home` (`/`) redirects signed-in users via `homeFor(role)` (`student` → `/my-learning`, `teacher` → `/teach`, `admin` → `/admin`, unknown → `/courses`), while `safeNextPath` and `authCallbackNext` reject off-origin, protocol-relative (`//`), backslash, and whitespace/control-character `next` values; `AuthGuard` enforces session (`allowAnonymous` skips only the `!user` redirect) → `needsPasswordChange` → `needsRoleChoice` → `roles` (redirecting unauthorized roles to `/courses`) and mounts `SessionSentinel`.
  Evidence:
  - decision: D-437
  - decision: D-443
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

### S-040-2 Unverified user signing in with correct password receives 403 EMAIL_NOT_VERIFIED (no resend)

Role: anonymous
Given an unverified user submitting their **correct** password on `/login`
When Better Auth checks `emailAndPassword.requireEmailVerification` (`node_modules/better-auth/dist/api/routes/sign-in.mjs:341-354`)
Then Better Auth returns `403 EMAIL_NOT_VERIFIED` without sending a verification email (`sendOnSignIn` is unset) and `LoginForm` redirects to `/verify-email?email=<email>` without creating a session
Evidence:

- code: src/components/Auth/LoginForm.tsx#LoginForm
- code: src/lib/auth-server.ts#auth
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › redirects to verify-email when EMAIL_NOT_VERIFIED

### S-040-3 Wrong password or expired temporary password shows an error alert

Role: anonymous
Given invalid credentials or a user with an expired temporary password signing in on `/login`
When Better Auth returns `401 INVALID_EMAIL_OR_PASSWORD` (checked first, even if unverified or banned) or `403 TEMP_PASSWORD_EXPIRED` (thrown by production `databaseHooks.session.create.before` in `src/lib/auth-server.ts` via `decideTempPasswordSession`)
Then no session cookie is issued and `LoginForm` displays an error alert (`errors.domain.TEMP_PASSWORD_EXPIRED` for expired temp password); note that `temp-password.integration.test.ts` duplicates the hook body against an in-memory Better Auth instance
Evidence:

- code: src/components/Auth/LoginForm.tsx#LoginForm
- code: src/lib/auth-server.ts#auth
- code: src/lib/temp-password.ts#decideTempPasswordSession
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › shows an error alert when sign-in fails
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › shows localized TEMP_PASSWORD_EXPIRED message when sign-in fails with expired temp password
- test: src/lib/temp-password.integration.test.ts › temp password integration with real Better Auth › (c) expired temp password + wrong password returns 401 INVALID_EMAIL_OR_PASSWORD (never leaks expiry)

### S-040-4 Banned user sign-in paths (wrong password, active ban, expired ban auto-unban, existing session)

Role: anonymous
Given a user with `banned: true`
When they attempt password sign-in with a wrong password, password sign-in with the right password while banned, sign-in after `banExpires < now`, or present an existing session to `getAuthContext`/`getCurrentUser`
Then wrong password returns `401 INVALID_EMAIL_OR_PASSWORD` first; right password while actively banned returns `403 BANNED_USER` (rendered as raw English Better Auth text in `LoginForm`); expired `banExpires < now` auto-unbans and succeeds; and `getAuthContext`/`getCurrentUser` return `null` for any banned session
Evidence:

- code: node_modules/better-auth/dist/plugins/admin/admin.mjs#admin
- code: src/lib/auth.ts#getAuthContext
- code: src/lib/auth.ts#getCurrentUser
- test: src/lib/auth.test.ts › getAuthContext › returns a null user when the user is banned

### S-040-5 Magic link emails any address on request and enforces disableSignUp / token validity on click

Role: anonymous, student
Given `LoginForm` in magic-link mode (`useMagicLink`)
When anyone submits an email address, `/api/auth/sign-in/magic-link` creates a 300s verification value (Redis-only when Upstash is configured) and emails the link to **any** address (even a stranger's mailbox) returning `{ status: true }`
Then `LoginForm` shows the sent confirmation; when the link is clicked (`/api/auth/magic-link/verify`), unknown emails redirect to `/login?error=new_user_signup_disabled` (showing the info notice + `/signup` link preserving `?next=`), unverified existing accounts run `revokeUnprovenAccountAccess` (deleting squatter `Account`/sessions and marking `emailVerified: true`), and expired/reused tokens redirect with `?error=INVALID_TOKEN` (ignored by `LoginForm`)
Evidence:

- decision: D-464
- code: src/components/Auth/LoginForm.tsx#LoginForm
- code: src/lib/auth-server.ts#auth
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › magic link request passes errorCallbackURL /login
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › ?error=new_user_signup_disabled mang ?next= thì CTA Đăng ký giữ next

### S-040-6 User signs in with Google OAuth (or sees account_not_linked banner; /sign-in/social rate limit)

Role: anonymous, student
Given `SocialButtons` mounted in `LoginForm` (`flags.socialLogin && NEXT_PUBLIC_AUTH_GOOGLE === "true"`)
When a returning user signs in with Google (subject to Better Auth's 3/10s `/sign-in/social` rate limit), they are routed to `callbackURL` (`authCallbackNext(next)`); if Google returns `?error=account_not_linked`
Then `LoginForm` displays the localized `auth.social.accountNotLinked` warning banner
Evidence:

- code: src/components/Auth/SocialButtons.tsx#SocialButtons
- code: src/components/Auth/LoginForm.tsx#LoginForm
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › hiện banner tử tế khi Google trả account_not_linked

### S-040-7 Unsafe ?next= parameters are rejected across password, magic link, and Google paths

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

Role: teacher
Given a demo teacher account (`isDemo: true`, `demoFirstLoginAt: null`)
When the teacher signs in directly (not via admin impersonation)
Then `session.create.after` sets `demoFirstLoginAt`, grants 14-day `ultra` (`SubscriptionEvent` `GRANT`), and refreshes the session cache
Evidence:

- decision: D-470
- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › grants Ultra to a demo teacher who has already been downgraded

### S-040-9 Admin-impersonated session skips LoginEvent, demo first-login, and temp-password flag

Role: admin, teacher
Given an `admin` impersonating another user (e.g. a `teacher` with `isDemo: true` or `mustChangePassword: true`)
When the impersonated session is created and used on guarded pages
Then `session.create.before` skips `decideTempPasswordSession`, `session.create.after` skips `recordLoginEvent` and `demoFirstLoginAt`, and `getAuthContext`/`getCurrentUser` force `forcePasswordChange: false`
Evidence:

- code: src/lib/auth-server.ts#auth
- code: src/lib/auth.ts#getAuthContext
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not record LoginEvent or log sign-in for admin-impersonated session
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not stamp an impersonated demo teacher session
- test: src/lib/auth.test.ts › getAuthContext › sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true

### S-040-10 Magic link, Google OAuth, and QR sign-ins bypass the temporary-password gate

Role: anonymous, student, teacher
Given a non-demo user with `mustChangePassword: true` (never `admin`, as `D-474` refuses admin targets with `CANNOT_SET_ADMIN_PASSWORD`)
When they sign in via magic link (`/magic-link/verify`), Google OAuth (`/callback/google`), or QR device link (`/device-link/claim`)
Then `isPasswordSessionPath` returns `false`, so `session.create.before` allows session creation without `forcePasswordChange` even if `tempPasswordExpiresAt` is in the past
Evidence:

- decision: D-474
- code: src/lib/temp-password.ts#decideTempPasswordSession
- test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'allow' for non-password login path %s even when mustChangePassword is true

### S-040-11 Home (/) and AuthGuard route users by role and block unauthorized roles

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

### S-040-12 Proxy redirects www. to apex and gates protected pages without a session cookie

Role: anonymous, student, teacher, admin
Given a request matching `src/proxy.ts`
When the host starts with `www.`, or the path is not in `PUBLIC_PATHS` / `isPublicPath` and has no session cookie
Then `proxy` issues a `308` redirect to the apex host or a `307` redirect to `/login?next=<pathname+search>`, and sets the `lh_did` cookie
Evidence:

- decision: D-299
- code: src/proxy.ts#proxy
- test: src/proxy.test.ts › proxy middleware › canonical host (www → apex) › 308-redirects a www host to the apex, preserving path and query
- test: src/proxy.test.ts › proxy middleware › optimistic auth gate › redirects a protected route with no session cookie to /login?next=

### S-040-13 User signs out via AuthContext and navigates away

Role: student, teacher, admin
Given a signed-in user clicking Sign out in `HeaderAuth` (mounted in `UtilityControls`), `OnboardingRolePage`, or `ForcedPasswordForm`
When `useAuth().signOut()` runs followed by router navigation to `/`
Then `beginIntentionalSignOut()` prevents `SessionSentinel` from racing to `/login`, `authClient.signOut()` clears the session, and the navigation triggers server re-render
Evidence:

- decision: D-327
- code: src/contexts/AuthContext.tsx#AuthProvider
- code: src/components/Header/components/HeaderAuth.tsx#HeaderAuth
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › đăng xuất rồi ĐIỀU HƯỚNG về trang chủ — chỉ xoá session mà đứng lại là bug đã gặp

### S-040-14 Sign-in rate limit (5/60s) rejects burst attempts with 429

Role: anonymous
Given more than 5 `/api/auth/sign-in/email` requests within 60 seconds from one IP
When Better Auth's rate limiter runs
Then it rejects the excess requests with HTTP `429` (no unit test pins the 429 response end-to-end)
Evidence:

- code: src/lib/auth-server.ts#auth

### S-040-15 LoginEvent records method per auth path (including "other"), truncated IPv6, and null IP without trusted header

Role: anonymous
Given a non-impersonated session creation
When `recordLoginEvent` runs in `session.create.after`
Then `loginMethodFromPath` maps `/sign-in/email` → `"password"`, `/callback/*` → `"google"`, `/magic-link/verify` → `"magic-link"`, `/verify-email` → `"email-verification"`, `/device-link/claim` → `"one-time-token"`, and unknown/missing paths → `"other"`; Better Auth `getIP` (`node_modules/@better-auth/core/dist/utils/ip.mjs:119,217-233`) truncates IPv6 to `/64` and returns `null` in production when no trusted single-value header is present
Evidence:

- code: src/lib/login-events.ts#recordLoginEvent
- code: src/lib/login-events.ts#loginMethodFromPath
- test: src/lib/login-events.test.ts › loginMethodFromPath › resolves known Better Auth endpoint paths to specific login methods
- test: src/lib/login-events.test.ts › loginMethodFromPath › falls back to 'other' for missing or unknown paths

### S-040-16 AuthGuard with allowAnonymous lets visitors pass while still gating signed-in users' onboarding

Role: student, teacher
Given a page wrapping `<AuthGuard allowAnonymous>`
When an anonymous visitor loads the page, they pass through; when a signed-in user with `forcePasswordChange: true` or `roleChosenAt === null` loads the page
Then `AuthGuard` still redirects them to `/onboarding/password` or `/onboarding/role`, and mounts `SessionSentinel` for valid signed-in users
Evidence:

- decision: D-443
- code: src/components/AuthGuard/index.tsx#AuthGuard
- test: src/components/AuthGuard/index.test.tsx › AuthGuard › allowAnonymous › renders children without redirect when viewer is anonymous and allowAnonymous is true
- test: src/components/AuthGuard/index.test.tsx › AuthGuard › allowAnonymous › vẫn đá người ĐÃ ĐĂNG NHẬP chưa chọn vai về cổng chọn vai kể cả khi allowAnonymous: true

### S-040-17 QR sign-in ignores ?next= and navigates to /

Role: anonymous
Given a user opening `/login?next=/courses/abc/learn` and switching to QR mode (`QrLogin`)
When the QR login is approved and claimed
Then `QrLogin` navigates to `/` (`HOME`), ignoring `?next=` (unlike password, magic link, and Google sign-in)
Evidence:

- code: src/components/Auth/QrLogin.tsx#QrLogin
- test: src/components/Auth/QrLogin.test.tsx › QrLogin › APPROVED ⇒ calls /api/auth/device-link/claim with the requestId and navigates home

### S-040-18 Magic-link rate limit (5/60s), raw error text, or ignored query codes on magic link and Google sign-in

Role: anonymous
Given a user hitting the magic-link plugin's `5 / 60s` rate limit (`/sign-in/magic-link` and `/magic-link/verify`), a raw error, or arriving at `/login?error=INVALID_TOKEN`
When `LoginForm` renders or handles the error
Then `LoginForm` ignores `?error=INVALID_TOKEN` (showing no banner) and renders Better Auth's raw English `error.message` for non-mapped errors
Evidence:

- code: src/components/Auth/LoginForm.tsx#LoginForm
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › mã lỗi lạ không làm vỡ trang, cũng không doạ người dùng bằng chuỗi máy móc

### S-040-19 Banned user signing in via magic link, Google, or QR is blocked or redirected with BANNED_USER

Role: anonymous, student, teacher, admin
Given a `banned: true` user with null or future `banExpires`
When they complete magic-link verification, Google OAuth callback, or QR claim
Then magic-link verify and QR claim throw `403 BANNED_USER` at `session.create.before`, whereas the Google OAuth callback catches the `APIError` and redirects to `errorCallbackURL` (`/login?error=BANNED_USER`, `node_modules/better-auth/dist/api/routes/callback.mjs:162-164`), which `LoginForm` ignores so no banner shows (unless `banExpires < now`, which auto-unbans)
Evidence:

- code: node_modules/better-auth/dist/plugins/admin/admin.mjs#admin

### S-040-20 Direct HTTP Better Auth /get-session and sign-in/sign-out/magic-link endpoints

Role: student, teacher, admin
Given Better Auth's `/api/auth/get-session` (alongside `/api/auth/sign-in/email`, `/api/auth/sign-in/social`, `/api/auth/sign-in/magic-link`, `/api/auth/magic-link/verify`, and `/api/auth/sign-out`)
When called by clients
Then `/api/auth/sign-in/*`, `/api/auth/magic-link/verify`, and `/api/auth/sign-out` manage credentials, callbacks, and cookie clearing, while `/api/auth/get-session` returns `{ session, user }` including all `user.additionalFields` without `returned: false` (`phone`, `dateOfBirth`, `gender`, `role`, `roleChosenAt`, `tier`, `tierExpiresAt`, `brandId`, `isDemo`, `demoFirstLoginAt`, `themePreset`, `patternIntensity`, `termsAcceptedAt`, `termsVersion`, `mustChangePassword`, `tempPasswordExpiresAt`), admin-plugin user fields (`banned`, `banReason`, `banExpires` in `node_modules/better-auth/dist/plugins/admin/schema.mjs`), and session fields (`forcePasswordChange`, `ipAddress`, `userAgent`, `token`, `impersonatedBy`)
Evidence:

- code: src/lib/auth-server.ts#auth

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
- `Session` _(Redis-only when Upstash `secondaryStorage` is configured; Postgres fallback otherwise)_
- `Account`
- `Verification` _(magic-link tokens; Redis-only when Upstash `secondaryStorage` is configured)_
- `LoginEvent`

## Open questions

- **OQ-040-1:** Existing debt listed in `.agents/skills/rbac/SKILL.md`: `src/proxy.ts` logs the first `x-forwarded-for` entry (client-controlled) in its stdout visit log instead of using `clientIp` (last entry / `cf-connecting-ip`), contradicting `.agents/skills/rbac/SKILL.md` rule 8; an owner decision is needed on whether to switch or accept the debt. Tracked in #98.
  Evidence:
  - code: src/proxy.ts#proxy
  - code: src/lib/client-ip.ts#clientIp
