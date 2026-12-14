# F-039 Sign-up & Email Verification

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Account registration supports email+password sign-up on `/signup` (`SignupPage`, via Better Auth `/api/auth/sign-up/email`) and Google OAuth (`SocialButtons`, gated by `flags.socialLogin` and `NEXT_PUBLIC_AUTH_GOOGLE === "true"`). Email+password sign-up requires an explicit `acceptTerms: true` tick enforced in Better Auth `hooks.before` (`400 TERMS_NOT_ACCEPTED` before user lookup so duplicate emails return the same error) and `databaseHooks.user.create.before` (stamping `termsAcceptedAt` and `termsVersion = LEGAL_EFFECTIVE_DATE`), clamps `intendedRole` to `"teacher"` or `"student"` (never `"admin"`), stamps `roleChosenAt`, captures `brandId` from the request host (`x-forwarded-host` preferred over `host`, `DEFAULT_BRAND_ID` stored as `null`), and triggers `emailVerification.sendVerificationEmail` without creating a session (`emailAndPassword.requireEmailVerification: true`). Duplicate sign-ups return the same success response while `onExistingUserSignUp` notifies the existing owner by email (best-effort). Because Better Auth's direct `/api/auth/verify-email` GET route is blocked in `hooks.before` (`302` to `/verify-email/confirm` with a token, or `400 VERIFY_LINK_MOVED` without), the user confirms on `/verify-email/confirm` (`ConfirmVerifyForm`) by entering their sign-up password, which posts to `POST /api/account/verify-email` to verify the credential password and invoke `auth.api.verifyEmail` in-process (auto-signing in; resends use `/api/auth/send-verification-email`, rate-limited at 3/60s by Better Auth's default special rule). Google OAuth sign-ups leave `roleChosenAt` and `termsAcceptedAt` `null` and are routed by `newUserCallbackURL` / `AuthGuard` to `/onboarding/role` (`OnboardingRolePage`, wrapped by `OnboardingLayout`), where they accept terms and choose `student` or `teacher` via `POST /api/account/role` (domain 7b).

## Roles

| Role          | Access                                                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-039-1, S-039-2, S-039-4, S-039-5, S-039-6, S-039-10, S-039-12, S-039-15, S-039-16, S-039-19, S-039-20, S-039-22, S-039-23                                               |
| teacher-owner | not applicable — course ownership does not change sign-up or email verification; see teacher                                                                                  |
| co-teacher    | not applicable — co-teacher status does not change sign-up or email verification; see teacher                                                                                 |
| admin         | see S-039-12, S-039-22, S-039-23 (`needsRoleChoice` exempts `admin` to prevent lock-out; cannot self-assign at sign-up)                                                       |
| teacher       | see S-039-1, S-039-2, S-039-4, S-039-5, S-039-12, S-039-19, S-039-20, S-039-22, S-039-23                                                                                      |
| anonymous     | see S-039-1, S-039-2, S-039-3, S-039-4, S-039-5, S-039-6, S-039-7, S-039-8, S-039-9, S-039-10, S-039-11, S-039-13, S-039-14, S-039-15, S-039-16, S-039-17, S-039-18, S-039-21 |

## Rules

- **BR-039-1:** Better Auth `hooks.before` rejects `/api/auth/sign-up/email` with `400 TERMS_NOT_ACCEPTED` unless `body.acceptTerms === true`, running before email lookup so new and duplicate addresses return the same 400.
  Evidence:
  - decision: D-464
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › sign-up hook rejects /sign-up/email without acceptTerms
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › sign-up hook rejects acceptTerms: "true" (string)
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › sign-up hook passes with acceptTerms: true
- **BR-039-2:** `databaseHooks.user.create.before` clamps `intendedRole` to `"teacher"` or `"student"` (never `"admin"`), stamps `roleChosenAt` whenever `intendedRole` is present (and `null` for OAuth/admin-created accounts), stamps `termsAcceptedAt` and `termsVersion = LEGAL_EFFECTIVE_DATE` only on `/sign-up/email` with `acceptTerms === true`, sets `brandId` from `x-forwarded-host` (preferred) or `host` via `resolveBrandIdFromHost` (`null` for `DEFAULT_BRAND_ID`), and validates `image` via `assertHttpImage`.
  Evidence:
  - decision: D-154
  - decision: D-326
  - decision: D-464
  - code: src/lib/auth-server.ts#auth
  - code: src/lib/auth-server.ts#assertHttpImage
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › never allows intendedRole=admin to self-assign
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › reads host from x-forwarded-host in preference to host
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › captures brandId from a known brand host, and nulls it for the default brand
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › KHÔNG đóng dấu khi không có intendedRole (luồng OAuth) — đây là thứ cổng vai trò bắt
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › create.before stamps consent on /sign-up/email with acceptTerms true
- **BR-039-3:** `databaseHooks.user.create.after` best-effort converts any existing `CourseInvite` rows matching `user.email` into transactional notifications (`ctaUrl: "/courses/{slug}"`), logging errors without failing sign-up.
  Evidence:
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.after — invite→notification backfill › turns pending course invites into notifications for the new user
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.after — invite→notification backfill › never throws when the invite lookup fails (best-effort, logs instead)
- **BR-039-4:** Email+password sign-up (`rateLimit` 5 requests per 60s on `/sign-up/email`) requires email verification (`emailAndPassword.requireEmailVerification: true`, `emailVerification.sendOnSignUp: true`, `expiresIn: EMAIL_VERIFICATION_TTL_SEC` = 3600s) and returns no session; duplicate sign-ups return the same success response while `onExistingUserSignUp` sends `accountExistsEmail` best-effort.
  Evidence:
  - code: src/lib/auth-server.ts#auth
  - code: src/configs/auth-ttl.ts#EMAIL_VERIFICATION_TTL_SEC
  - test: src/lib/auth-server.test.ts › emailAndPassword.onExistingUserSignUp — duplicate-signup notification › notifies the existing account instead of staying silent (the bug: no email on duplicate)
  - test: src/lib/auth-server.test.ts › emailAndPassword.onExistingUserSignUp — duplicate-signup notification › never throws when sending fails — anti-enumeration response must stay identical
- **BR-039-5:** `sendVerificationEmail` rewrites the link to `/verify-email/confirm?token=…[&next=…]` (keeping only a safe non-root `next` via `safeNextPath`) on the resolved brand origin, includes `requestedAt` and coarse `device` (`describeKnownUserAgent`) only on `/sign-up/email` (omitted on resends), and passes `unverifiedTtlHours: UNVERIFIED_TTL_HOURS` (72h). Resend via `/api/auth/send-verification-email` is rate-limited at 3 requests per 60s by Better Auth's default special rule (`node_modules/better-auth/dist/api/rate-limiter/index.mjs:313-317`) and returns `{ status: true }` with no mail (after a 500ms floor) for unknown or already-verified addresses (`node_modules/better-auth/dist/api/routes/email-verification.mjs:105-119`).
  Evidence:
  - decision: D-466
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › emailAndPassword.sendResetPassword / emailVerification.sendVerificationEmail / magicLink.sendMagicLink › sends the sign-up verification link to the confirm page on the caller's brand origin
  - test: src/lib/auth-server.test.ts › emailAndPassword.sendResetPassword / emailVerification.sendVerificationEmail / magicLink.sendMagicLink › sends a resend verification link with no request time or device data
- **BR-039-6:** Better Auth `hooks.before` blocks direct HTTP requests to `/api/auth/verify-email`: requests with a `token` query parameter receive a `302` redirect to `/verify-email/confirm?token=…` (preserving a safe non-root `callbackURL` as `next`), and requests without a token receive `400 VERIFY_LINK_MOVED`; in-process `auth.api.verifyEmail` calls (no `ctx.request`) pass through.
  Evidence:
  - decision: D-466
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › verify-email direct GET moved to the confirm page (S1b / D-466) › redirects an HTTP call carrying a token to the confirm page
  - test: src/lib/auth-server.test.ts › verify-email direct GET moved to the confirm page (S1b / D-466) › blocks an HTTP call without a token with VERIFY_LINK_MOVED
  - test: src/lib/auth-server.test.ts › verify-email direct GET moved to the confirm page (S1b / D-466) › lets an in-process verifyEmail call (no ctx.request) through
- **BR-039-7:** `POST /api/account/verify-email` is unauthenticated, validates `verifyEmailSchema` (`token` 1–4096 chars, `password` 1–128 chars, optional `next` ≤ 2048 chars → 400 `errors.validation` before rate-limiting or JWT work; `D-497`, #97), rate-limits by `clientIp(req)` (`30 / 900s`) and then by token-decoded `email` (`5 / 900s`), verifies the stateless HS256 JWT (rejecting expired, invalid, email-less, or `updateTo` change-email tokens with `400 VERIFY_LINK_INVALID`), rejects already-verified users with `409 ALREADY_VERIFIED`, verifies the credential password (`400 VERIFY_PASSWORD_WRONG` on `password`), forwards only `user-agent`, `cf-connecting-ip`, `x-forwarded-for`, and `lh_did` cookie (never caller session cookies) to `auth.api.verifyEmail` (`autoSignInAfterVerification: true`), propagates `403 TEMP_PASSWORD_EXPIRED` if thrown by `session.create.before`, and returns `200 { next }` (via `safeNextPath`, defaulting to `/`) with the `set-cookie` headers.
  Evidence:
  - endpoint: POST /api/account/verify-email
  - decision: D-466
  - decision: D-474
  - code: src/app/api/account/verify-email/route.ts#POST
  - code: src/lib/verify-token-email.ts#inspectVerifyToken
  - test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › verifies the email, returns next and copies the session cookie
  - test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › rejects a wrong password without verifying the email
  - test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › reports an already verified email without verifying again
  - test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › propagates 403 TEMP_PASSWORD_EXPIRED when Better Auth rejects session creation due to expired temp password
  - test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › rejects oversized token (>4096), password (>128), or next (>2048) with 400 before rate-limit or JWT work

## Scenarios

### S-039-1 Visitor signs up with email, password, role, and terms acceptance

Role: anonymous, student, teacher
Given `SignupPage` (`/signup`) with `name`, `email`, `password`, `role` (`student` or `teacher`), and `TermsConsent` checked
When the user submits the form
Then `authClient.signUp.email` is called with `intendedRole`, `acceptTerms: true`, and `callbackURL` from `authCallbackNext(next)`, creating the `User` (clamped role, `roleChosenAt` set, `termsAcceptedAt` and `termsVersion` set, `brandId` captured from `x-forwarded-host` or `host`) without a session, sending the verification email, and navigating to `/verify-email?email=…`
Evidence:

- code: src/app/signup/page.tsx#SignupPage
- code: src/lib/auth-server.ts#auth
- test: src/app/signup/page.test.tsx › SignupPage — vai trò gửi kèm khi đăng ký › email sign-up sends acceptTerms: true with intendedRole
- test: src/app/signup/page.test.tsx › SignupPage — vai trò gửi kèm khi đăng ký › đăng ký xong thì đưa sang trang xác minh email, không tự đăng nhập

### S-039-2 Sign-up without accepting terms is blocked on client and server

Role: anonymous, student, teacher
Given `SignupPage` (`/signup`) or a direct `/api/auth/sign-up/email` call without `acceptTerms: true`
When the form is submitted or the endpoint is called
Then the submit button stays enabled on `/signup` while `TermsConsent` highlights and focuses on the client, and the server `hooks.before` rejects missing/non-boolean `acceptTerms` with `400 TERMS_NOT_ACCEPTED`
Evidence:

- code: src/app/signup/page.tsx#SignupPage
- code: src/lib/auth-server.ts#auth
- test: src/app/signup/page.test.tsx › SignupPage — cổng chấp nhận điều khoản (D-389) › không tạo tài khoản khi chưa tick, và nói rõ vì sao
- test: src/app/signup/page.test.tsx › SignupPage — cổng chấp nhận điều khoản (D-389) › server TERMS_NOT_ACCEPTED shows the consent field error
- test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › sign-up hook rejects /sign-up/email without acceptTerms

### S-039-3 Duplicate email sign-up preserves anti-enumeration response and notifies owner

Role: anonymous
Given an email address that already has a `User` row
When someone submits `/api/auth/sign-up/email` with `acceptTerms: true`
Then Better Auth returns the same success response without creating a duplicate account, and `onExistingUserSignUp` sends `accountExistsEmail` to the existing owner (never throwing on mail failure)
Evidence:

- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › emailAndPassword.onExistingUserSignUp — duplicate-signup notification › notifies the existing account instead of staying silent (the bug: no email on duplicate)
- test: src/lib/auth-server.test.ts › emailAndPassword.onExistingUserSignUp — duplicate-signup notification › never throws when sending fails — anti-enumeration response must stay identical

### S-039-4 Visitor starts Google OAuth sign-up and lands on the role-choice and consent gate

Role: anonymous, student, teacher
Given `SocialButtons` mounted on `/signup` (or `/login`) when `flags.socialLogin` is `true` and `NEXT_PUBLIC_AUTH_GOOGLE === "true"`
When a new user clicks Continue with Google without ticking `TermsConsent`
Then `SocialButtons` invokes `authClient.signIn.social` with `newUserCallbackURL: "/onboarding/role[?next=…]"` (preserving safe `next`); `user.create.before` leaves `roleChosenAt` and `termsAcceptedAt` `null`, and `OnboardingRolePage` (`/onboarding/role`) renders `TermsConsent` (`needsConsent = true`) alongside `student`/`teacher` cards
Evidence:

- code: src/components/Auth/SocialButtons.tsx#SocialButtons
- code: src/app/onboarding/layout.tsx#OnboardingLayout
- code: src/app/onboarding/role/page.tsx#OnboardingRolePage
- test: src/app/signup/page.test.tsx › SignupPage — cổng chấp nhận điều khoản (D-389) › Google button starts OAuth without ticking the box
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › consent tại cổng (R-04 / D-464) › needsConsent: tick rồi chọn thì gửi kèm acceptTerms: true

### S-039-5 User confirms email verification with sign-up password and is signed in

Role: anonymous, student, teacher
Given a valid verification link `/verify-email/confirm?token=…` (`inspectVerifyToken` returns `status: "valid"` with the token's `email`) for a `student` or `teacher` account
When the user enters their sign-up password and submits `ConfirmVerifyForm`
Then `POST /api/account/verify-email` verifies the JWT and credential password, calls `auth.api.verifyEmail` with only audit headers and `lh_did`, copies the new session cookie, and returns `200 { next }` (`ConfirmVerifyForm` navigates via `window.location.assign`)
Evidence:

- code: src/app/verify-email/confirm/page.tsx#Page
- code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- code: src/app/api/account/verify-email/route.ts#POST
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › verifies the email, returns next and copies the session cookie
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › forwards only the audit headers, and only the device cookie

### S-039-6 Wrong password or missing credential account on verify-email is rejected

Role: anonymous, student
Given `POST /api/account/verify-email` called with a valid token and either an incorrect password or an OAuth-only account lacking a `"credential"` `Account`
When the handler checks the credential account
Then it returns `400 VERIFY_PASSWORD_WRONG` with `field: "password"` without calling `auth.api.verifyEmail` or setting a session cookie, and `ConfirmVerifyForm` highlights and focuses the password input
Evidence:

- code: src/app/api/account/verify-email/route.ts#POST
- code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › rejects a wrong password without verifying the email
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › rejects an account that has no credential password
- test: src/app/verify-email/confirm/page.test.tsx › VerifyEmailConfirmPage › shows a field error for a wrong password

### S-039-7 Expired, forged, change-email, or missing verification token is rejected

Role: anonymous
Given a missing token, an expired HS256 token, a forged token, a token without `email`, or a change-email token (`updateTo` set)
When the user opens `/verify-email/confirm` or posts to `POST /api/account/verify-email`
Then `inspectVerifyToken` returns `expired` (keeping `email` for resend) or `invalid`, `ConfirmVerifyForm` shows the error/resend UI without the password form, and `POST /api/account/verify-email` returns `400 VERIFY_LINK_INVALID` (or `400 errors.validation` when `token` or `password` is empty, or when `token` > 4096, `password` > 128, or `next` > 2048 chars before rate-limiting or JWT work; `D-497`, #97)
Evidence:

- code: src/lib/verify-token-email.ts#inspectVerifyToken
- code: src/app/api/account/verify-email/route.ts#POST
- code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- test: src/lib/verify-token-email.test.ts › inspectVerifyToken › reports an expired token together with its address
- test: src/lib/verify-token-email.test.ts › inspectVerifyToken › returns invalid when the token verifies a NEW address (updateTo)
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › rejects expired, forged, email-less and change-email tokens
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › rejects oversized token (>4096), password (>128), or next (>2048) with 400 before rate-limit or JWT work
- test: src/app/verify-email/confirm/page.test.tsx › VerifyEmailConfirmPage › shows the missing-token alert instead of the form

### S-039-8 Already-verified account or deleted user receives 409 or 400 on verify-email

Role: anonymous
Given a valid verification token for a `User` whose `emailVerified` is already `true`, or whose row was deleted by the unverified-accounts cron
When `POST /api/account/verify-email` is called
Then an already-verified user receives `409 ALREADY_VERIFIED` (`ConfirmVerifyForm` redirects to `/login[?next=…]`) and a missing user receives `400 VERIFY_LINK_INVALID`, both with no `set-cookie` header
Evidence:

- code: src/app/api/account/verify-email/route.ts#POST
- code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › reports an already verified email without verifying again
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › rejects a token that matches no user

### S-039-9 Verification endpoint enforces IP and per-email rate limits (429)

Role: anonymous
Given `POST /api/account/verify-email` exceeding 30 requests per 900s from one `clientIp(req)` or 5 requests per 900s for one decoded `email`
When the request is processed
Then `enforceRateLimit` throws `RateLimitError`, returning `429` before token lookup (IP bucket) or before password verification (email bucket)
Evidence:

- code: src/app/api/account/verify-email/route.ts#POST
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › 429s on the IP bucket before any token work
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › 429s on the email bucket before checking the password

### S-039-10 User resends verification email (or hits resend throttle / verified silent no-op)

Role: anonymous, student
Given `/verify-email?email=…` (`VerifyEmailPage`) or the invalid/expired resend block in `ConfirmVerifyForm`
When the user clicks Resend
Then `/api/auth/send-verification-email` (rate-limited at 3/60s by Better Auth's default special rule) sends a verification email without request time or device label for unverified users, returns `{ status: true }` with no mail (500ms floor) for unknown or already-verified addresses, and `VerifyEmailPage` hides the resend button when `?email=` is absent
Evidence:

- code: src/app/verify-email/page.tsx#VerifyEmailPage
- code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- test: src/app/verify-email/page.test.tsx › VerifyEmailPage › resends the verification email for the address in the query with callbackURL as HOME (/)
- test: src/app/verify-email/page.test.tsx › VerifyEmailPage › shows no resend button when the query carries no address
- test: src/app/verify-email/confirm/page.test.tsx › VerifyEmailConfirmPage › shows the invalid-link alert and lets the learner resend the email

### S-039-11 Direct HTTP request to /api/auth/verify-email is redirected or rejected

Role: anonymous
Given an HTTP caller requesting Better Auth's `/api/auth/verify-email` endpoint directly
When `hooks.before` runs
Then requests with `?token=…` receive a `302` redirect to `/verify-email/confirm?token=…` (carrying safe non-root `callbackURL` as `next`), and requests without `token` receive `400 VERIFY_LINK_MOVED`
Evidence:

- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › verify-email direct GET moved to the confirm page (S1b / D-466) › redirects an HTTP call carrying a token to the confirm page
- test: src/lib/auth-server.test.ts › verify-email direct GET moved to the confirm page (S1b / D-466) › blocks an HTTP call without a token with VERIFY_LINK_MOVED

### S-039-12 AuthGuard enforces role-choice gate for OAuth users while exempting admin

Role: student, teacher, admin
Given a signed-in user with `roleChosenAt === null` (e.g., new Google OAuth user) navigating to a page guarded by `AuthGuard`
When `AuthGuard` evaluates `needsRoleChoice(user)` before checking `roles`
Then non-admin users are redirected to `/onboarding/role?next=<x-pathname>`, while `admin` users are exempt so they are not locked out
Evidence:

- code: src/components/AuthGuard/index.tsx#AuthGuard
- code: src/components/AuthGuard/needsRoleChoice.ts#needsRoleChoice
- test: src/components/AuthGuard/index.test.tsx › AuthGuard › đá sang cổng chọn vai trò khi chưa được hỏi — TRƯỚC cả khối roles
- test: src/components/AuthGuard/index.test.tsx › AuthGuard › mang đường đang đứng vào ?next= khi đá về cổng chọn vai trò

### S-039-13 Sign-up rate limit (5/60s) and Better Auth validation errors show raw text on /signup

Role: anonymous
Given `SignupPage` (`/signup`) or `/api/auth/sign-up/email` receiving more than 5 requests in 60s from one IP, or invalid input (`PASSWORD_TOO_SHORT`, `PASSWORD_TOO_LONG`, `INVALID_EMAIL`)
When Better Auth rejects the request (`429` or `400`)
Then `SignupPage` displays `error.message` verbatim in the top `ModernAlert` banner without navigating
Evidence:

- code: src/app/signup/page.tsx#SignupPage
- code: src/lib/auth-server.ts#auth
- test: src/app/signup/page.test.tsx › SignupPage — vai trò gửi kèm khi đăng ký › server báo lỗi thì hiện banner và KHÔNG điều hướng

### S-039-14 ConfirmVerifyForm offers forgot-password exit when user did not set the password

Role: anonymous
Given `ConfirmVerifyForm` (`/verify-email/confirm`) rendered for a valid token
When the user does not recognize or know the sign-up password
Then the form displays the `auth.verifyConfirm.notYouPrefix` notice with a link to `/forgot-password`
Evidence:

- decision: D-466
- code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- test: src/app/verify-email/confirm/page.test.tsx › VerifyEmailConfirmPage › links a learner who did not set the password to /forgot-password

### S-039-15 Expired temporary password during email verification verifies email then fails 403

Role: anonymous, student
Given a user with an active verification token and an expired temporary password (`mustChangePassword: true`, `tempPasswordExpiresAt <= now`)
When they submit the temporary password on `/verify-email/confirm` (`POST /api/account/verify-email`)
Then `auth.api.verifyEmail` sets `emailVerified = true` before `session.create.before` throws `403 TEMP_PASSWORD_EXPIRED` (`node_modules/better-auth/dist/api/routes/email-verification.mjs:287-293`), so `POST /api/account/verify-email` returns `403 TEMP_PASSWORD_EXPIRED` with no session cookie and a retry returns `409 ALREADY_VERIFIED`
Evidence:

- decision: D-474
- code: src/app/api/account/verify-email/route.ts#POST
- code: src/lib/auth-server.ts#auth
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › propagates 403 TEMP_PASSWORD_EXPIRED when Better Auth rejects session creation due to expired temp password

### S-039-16 Banned unverified user cannot auto-sign-in on verify-email

Role: anonymous, student
Given an unverified user with `banned: true` (and `banExpires` null or in the future)
When they submit `POST /api/account/verify-email` with the valid token and password
Then Better Auth's `verifyEmail` sets `emailVerified = true` and calls `createSession`, which Better Auth's admin plugin `session.create.before` blocks with `403 BANNED_USER`; `POST /api/account/verify-email` maps the non-`TEMP_PASSWORD_EXPIRED` failure to `400 VERIFY_LINK_INVALID` with no session cookie (no unit test pins this)
Evidence:

- code: src/app/api/account/verify-email/route.ts#POST
- code: node_modules/better-auth/dist/plugins/admin/admin.mjs#admin

### S-039-17 Double-submit on verify-email yields one session

Role: anonymous
Given two `POST /api/account/verify-email` requests with the same valid token and password
When the first completes `emailVerified = true`
Then a sequential second request gets `409 ALREADY_VERIFIED`, whereas a concurrent second request that already passed the `emailVerified` check gets `200 { next }` with no session cookie because Better Auth sees the user already verified, returns `{ status: true, user: null }`, and does not call `createSession` (`node_modules/better-auth/dist/api/routes/email-verification.mjs:279-285`; `src/app/api/account/verify-email/route.ts:111-128`; D-466 notes measured a double-click as 200, 200 with one session) (if both requests also pass Better Auth's own `emailVerified` lookup before either commits, both create a session; no unit test pins this)
Evidence:

- decision: D-466
- code: src/app/api/account/verify-email/route.ts#POST

### S-039-18 Google OAuth sign-in on an existing email links if verified, or fails account_not_linked if unverified

Role: anonymous
Given a user signing in with Google whose email already exists in `User` without a `"google"` `Account`
When Better Auth's `handleOAuthUserInfo` (`node_modules/better-auth/dist/oauth2/link-account.mjs:168-193`, default `requireLocalEmailVerified: true`) runs
Then if the existing `User` has `emailVerified: true`, Google is implicitly linked (creating a `"google"` `Account`); if `emailVerified: false`, Better Auth rejects linking and redirects to `/login?error=account_not_linked` (no unit test pins implicit linking)
Evidence:

- decision: D-326
- code: src/lib/auth-server.ts#auth
- test: src/components/Auth/LoginForm.test.tsx › LoginForm › hiện banner tử tế khi Google trả account_not_linked

### S-039-19 OAuth user who skips /onboarding/role retains API access (page-only gate)

Role: student, teacher
Given a signed-in Google OAuth user with `roleChosenAt === null`
When they call `/api/*` routes directly without completing `/onboarding/role`
Then API guards (`requireAuth`, `requirePermission`) do not check `roleChosenAt` and allow requests under the default `"student"` role (`AuthGuard` enforces the gate on pages only)
Evidence:

- decision: D-326
- code: src/lib/auth.ts#requireAuth
- code: src/components/AuthGuard/index.tsx#AuthGuard

### S-039-20 Verification email states 72h deletion while cron deletes only empty unverified accounts

Role: student, teacher
Given a verification email sent with `unverifiedTtlHours: UNVERIFIED_TTL_HOURS` (72h)
When the 72-hour window elapses
Then `GET /api/cron/unverified-accounts` deletes the account only if `role !== "admin"` and all six activity relations (`courses`, `enrollments`, `orders`, `progress`, `submissions`, `quizAttempts`) are empty, leaving legacy unverified accounts with data intact (F-044)
Evidence:

- decision: D-466
- code: src/lib/auth-server.ts#auth
- code: src/app/api/cron/unverified-accounts/route.ts#GET
- test: src/app/api/cron/unverified-accounts/route.test.ts › GET /api/cron/unverified-accounts › deletes only unverified non-admin users older than 72 hours

### S-039-21 White-label sign-up prefers x-forwarded-host over host for User.brandId

Role: anonymous
Given a sign-up request carrying both `x-forwarded-host` (for a registered non-default brand) and a different `host` header
When `databaseHooks.user.create.before` resolves `brandId`
Then `x-forwarded-host` wins over `host` and is stored on `User.brandId` (`null` for `DEFAULT_BRAND_ID`)
Evidence:

- decision: D-154
- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › reads host from x-forwarded-host in preference to host

### S-039-22 Account linking endpoints (/list-accounts, /link-social, /unlink-account)

Role: student, teacher, admin
Given Better Auth's built-in `/api/auth/list-accounts`, `/api/auth/link-social`, and `/api/auth/unlink-account` endpoints (`node_modules/better-auth/dist/api/routes/account.mjs:24-296`, enabled by default, no UI mount in domain 7a)
When called by a signed-in user
Then `/list-accounts` returns `Account` metadata (`id`, `providerId`, `accountId`, `userId`, `scopes`, timestamps — never `accessToken`/`refreshToken`/`password`), `/link-social` initiates OAuth linking, and `/unlink-account` deletes an `Account` while refusing to unlink the user's last remaining account (`FAILED_TO_UNLINK_LAST_ACCOUNT`)
Evidence:

- code: src/lib/auth-server.ts#auth

### S-039-23 OAuth token and provider-info endpoints (/get-access-token, /refresh-token, /account-info)

Role: student, teacher, admin
Given Better Auth's built-in `/api/auth/get-access-token`, `/api/auth/refresh-token`, and `/api/auth/account-info` endpoints (`node_modules/better-auth/dist/api/index.mjs:142-144`, `account.mjs:409-633`, enabled by default, no UI mount in domain 7a)
When called by a signed-in user with a linked OAuth `Account`
Then `/get-access-token` returns the stored Google `accessToken`, `idToken`, `accessTokenExpiresAt`, and `scopes` to the browser. The `accessToken` is plaintext, because `account.encryptOAuthTokens` is unset (`node_modules/better-auth/dist/oauth2/utils.mjs` ~10-19). It can also be expired: there is no refresh token, so the token is never refreshed (`account.mjs` ~381-382). `/refresh-token` returns `400 REFRESH_TOKEN_NOT_FOUND`. The reason: the Google provider sets no `accessType: "offline"` (`src/lib/auth-server.ts` socialProviders.google; `node_modules/@better-auth/core/dist/social-providers/google.mjs` ~80), so Google issues no refresh token (`account.mjs` ~498-502). `/account-info` returns the provider `user` (`name`, `email`, `image`, `emailVerified`), the decoded Google ID-token claims as `data`, and `account` (`id`, `providerId`, `accountId`). No non-test file in `src/` calls these three endpoints.
Evidence:

- code: src/lib/auth-server.ts#auth

## Endpoints

| Method & Path                  | Purpose                                                                                         |
| ------------------------------ | ----------------------------------------------------------------------------------------------- |
| POST /api/account/verify-email | Public (alternative auth: signed JWT + credential password) email verification and auto sign-in |

## UI surfaces

- **anonymous:** `/signup` (`SignupPage`, mounting `SocialButtons` when `flags.socialLogin` and `NEXT_PUBLIC_AUTH_GOOGLE === "true"`, `RoleChoiceCard` radio group, and `TermsConsent`); `/verify-email` (`VerifyEmailPage`); `/verify-email/confirm` (`Page` + `ConfirmVerifyForm`).
  Evidence:
  - code: src/app/signup/page.tsx#SignupPage
  - code: src/components/Auth/SocialButtons.tsx#SocialButtons
  - code: src/app/verify-email/page.tsx#VerifyEmailPage
  - code: src/app/verify-email/confirm/page.tsx#Page
  - code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- **student, teacher:** `/onboarding/role` (`OnboardingRolePage` inside `OnboardingLayout`, showing `TermsConsent` when `termsAcceptedAt == null && roleChosenAt === null`, `RoleChoiceCard` buttons, and a Sign out button calling `useAuth().signOut()` + navigating to `/`).
  Evidence:
  - code: src/app/onboarding/layout.tsx#OnboardingLayout
  - code: src/app/onboarding/role/page.tsx#OnboardingRolePage
- **teacher-owner, co-teacher, admin:** None (sign-up is pre-course; `AuthGuard` exempts `admin` from `needsRoleChoice`).

## Data

- `User` (`emailVerified`, `role`, `roleChosenAt`, `brandId`, `termsAcceptedAt`, `termsVersion`)
- `Account`

_(Note: sign-up email verification uses a stateless HS256 JWT rather than the `Verification` table.)_

## Open questions

- **OQ-039-1:** If someone registers an unverified credential account with another person's email address and the true mailbox owner later recovers the account via password reset or magic link, the owner inherits the `termsAcceptedAt`/`termsVersion`, `name`, and `role` chosen by the squatter (`docs/legal-compliance.md` `R-24`, Luật 91 Đ.9). (For magic link, Better Auth's `revokeUnprovenAccountAccess` in `node_modules/better-auth/dist/db/revoke-unproven-account-access.mjs` deletes the squatter's `Account` rows and sessions, but keeps `name`, `role`, and consent columns.) Tracked in #5.
  Evidence:
  - code: src/lib/auth-server.ts#auth
