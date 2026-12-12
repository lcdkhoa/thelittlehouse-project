# F-039 Sign-up & Email Verification

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Account registration supports email+password sign-up on `/signup` (`SignupPage`, via Better Auth `/api/auth/sign-up/email`) and Google OAuth (`SocialButtons`, gated by `flags.socialLogin` and `NEXT_PUBLIC_AUTH_GOOGLE === "true"`). Email+password sign-up requires an explicit `acceptTerms: true` tick enforced in Better Auth `hooks.before` (`400 TERMS_NOT_ACCEPTED` before user lookup so duplicate emails return the same error) and `databaseHooks.user.create.before` (stamping `termsAcceptedAt` and `termsVersion = LEGAL_EFFECTIVE_DATE`), clamps `intendedRole` to `"teacher"` or `"student"` (never `"admin"`), stamps `roleChosenAt`, captures `brandId` from the request host (`DEFAULT_BRAND_ID` stored as `null`), and triggers `emailVerification.sendVerificationEmail` without creating a session. Duplicate sign-ups return the same success response while `onExistingUserSignUp` notifies the existing owner by email (best-effort). Because Better Auth's direct `/api/auth/verify-email` GET route is blocked in `hooks.before` (`302` to `/verify-email/confirm` with a token, or `400 VERIFY_LINK_MOVED` without), the user confirms on `/verify-email/confirm` (`ConfirmVerifyForm`) by entering their sign-up password, which posts to `POST /api/account/verify-email` to verify the credential password and invoke `auth.api.verifyEmail` in-process (auto-signing in). Google OAuth sign-ups leave `roleChosenAt` and `termsAcceptedAt` `null` and are routed by `newUserCallbackURL` / `AuthGuard` to `/onboarding/role` (`OnboardingRolePage`, wrapped by `OnboardingLayout`), where they accept terms and choose `student` or `teacher` via `POST /api/account/role` (specified in domain 7b).

## Roles

| Role          | Access                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| student       | see S-039-1, S-039-2, S-039-4, S-039-5, S-039-6, S-039-10, S-039-12 (signed-in/onboarding/verify)       |
| teacher-owner | not applicable — course ownership does not change sign-up or email verification; see teacher            |
| co-teacher    | not applicable — co-teacher status does not change sign-up or email verification; see teacher           |
| admin         | see S-039-12 (`needsRoleChoice` exempts `admin` to prevent lock-out; cannot self-assign at sign-up)     |
| teacher       | see S-039-1, S-039-2, S-039-4, S-039-12                                                                 |
| anonymous     | see S-039-1, S-039-2, S-039-3, S-039-4, S-039-5, S-039-6, S-039-7, S-039-8, S-039-9, S-039-10, S-039-11 |

## Rules

- **BR-039-1:** Better Auth `hooks.before` rejects `/api/auth/sign-up/email` with `400 TERMS_NOT_ACCEPTED` unless `body.acceptTerms === true`, running before email lookup so new and duplicate addresses return the same 400.
  Evidence:
  - decision: D-464
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › sign-up hook rejects /sign-up/email without acceptTerms
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › sign-up hook rejects acceptTerms: "true" (string)
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › sign-up hook passes with acceptTerms: true
- **BR-039-2:** `databaseHooks.user.create.before` clamps `intendedRole` to `"teacher"` or `"student"` (never `"admin"`), stamps `roleChosenAt` whenever `intendedRole` is present (and `null` for OAuth/admin-created accounts), stamps `termsAcceptedAt` and `termsVersion = LEGAL_EFFECTIVE_DATE` only on `/sign-up/email` with `acceptTerms === true`, sets `brandId` from `x-forwarded-host` or `host` via `resolveBrandIdFromHost` (`null` for `DEFAULT_BRAND_ID`), and validates `image` via `assertHttpImage`.
  Evidence:
  - decision: D-154
  - decision: D-326
  - decision: D-464
  - code: src/lib/auth-server.ts#auth
  - code: src/lib/auth-server.ts#assertHttpImage
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › never allows intendedRole=admin to self-assign
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › captures brandId from a known brand host, and nulls it for the default brand
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › KHÔNG đóng dấu khi không có intendedRole (luồng OAuth) — đây là thứ cổng vai trò bắt
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › create.before stamps consent on /sign-up/email with acceptTerms true
- **BR-039-3:** `databaseHooks.user.create.after` best-effort converts any existing `CourseInvite` rows matching `user.email` into transactional notifications (`ctaUrl: "/courses/{slug}"`), logging errors without failing sign-up.
  Evidence:
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.after — invite→notification backfill › turns pending course invites into notifications for the new user
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.after — invite→notification backfill › never throws when the invite lookup fails (best-effort, logs instead)
- **BR-039-4:** Email+password sign-up (`rateLimit` 5 requests per 60s on `/sign-up/email`) requires email verification (`emailVerification.requireEmailVerification = true`, `sendOnSignUp = true`, `expiresIn = EMAIL_VERIFICATION_TTL_SEC` = 3600s) and returns no session; duplicate sign-ups return the same success response while `onExistingUserSignUp` sends `accountExistsEmail` best-effort.
  Evidence:
  - code: src/lib/auth-server.ts#auth
  - code: src/configs/auth-ttl.ts#EMAIL_VERIFICATION_TTL_SEC
  - test: src/lib/auth-server.test.ts › emailAndPassword.onExistingUserSignUp — duplicate-signup notification › notifies the existing account instead of staying silent (the bug: no email on duplicate)
  - test: src/lib/auth-server.test.ts › emailAndPassword.onExistingUserSignUp — duplicate-signup notification › never throws when sending fails — anti-enumeration response must stay identical
- **BR-039-5:** `sendVerificationEmail` rewrites the link to `/verify-email/confirm?token=…[&next=…]` (keeping only a safe non-root `next` via `safeNextPath`) on the resolved brand origin, and includes `requestedAt` and coarse `device` (`describeKnownUserAgent`) only on `/sign-up/email` (omitted on resends).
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
- **BR-039-7:** `POST /api/account/verify-email` is unauthenticated, validates `verifyEmailSchema` (`token`, `password`, optional `next` → 400 `errors.validation`), rate-limits by `clientIp(req)` (`30 / 900s`) and then by token-decoded `email` (`5 / 900s`), verifies the HS256 JWT (rejecting expired, invalid, email-less, or `updateTo` change-email tokens with `400 VERIFY_LINK_INVALID`), rejects already-verified users with `409 ALREADY_VERIFIED`, verifies the credential password (`400 VERIFY_PASSWORD_WRONG` on `password`), forwards only `user-agent`, `cf-connecting-ip`, `x-forwarded-for`, and `lh_did` cookie (never caller session cookies) to `auth.api.verifyEmail` (`autoSignInAfterVerification: true`), propagates `403 TEMP_PASSWORD_EXPIRED` if thrown by `session.create.before`, and returns `200 { next }` (via `safeNextPath`, defaulting to `/`) with the `set-cookie` headers.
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

## Scenarios

### S-039-1 Visitor signs up with email, password, role, and terms acceptance

Role: anonymous, student, teacher
Given `SignupPage` (`/signup`) with `name`, `email`, `password`, `role` (`student` or `teacher`), and `TermsConsent` checked
When the user submits the form
Then `authClient.signUp.email` is called with `intendedRole`, `acceptTerms: true`, and `callbackURL` from `authCallbackNext(next)`, creating the `User` (clamped role, `roleChosenAt` set, `termsAcceptedAt` and `termsVersion` set, `brandId` captured) without a session, sending the verification email, and navigating to `/verify-email?email=…`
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

Role: anonymous, student
Given a valid verification link `/verify-email/confirm?token=…` (`inspectVerifyToken` returns `status: "valid"` with the token's `email`)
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
Then `inspectVerifyToken` returns `expired` (keeping `email` for resend) or `invalid`, `ConfirmVerifyForm` shows the error/resend UI without the password form, and `POST /api/account/verify-email` returns `400 VERIFY_LINK_INVALID` (or `400 errors.validation` when `token` or `password` is empty)
Evidence:

- code: src/lib/verify-token-email.ts#inspectVerifyToken
- code: src/app/api/account/verify-email/route.ts#POST
- code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- test: src/lib/verify-token-email.test.ts › inspectVerifyToken › reports an expired token together with its address
- test: src/lib/verify-token-email.test.ts › inspectVerifyToken › returns invalid when the token verifies a NEW address (updateTo)
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › rejects expired, forged, email-less and change-email tokens
- test: src/app/verify-email/confirm/page.test.tsx › VerifyEmailConfirmPage › shows the missing-token alert instead of the form

### S-039-8 Already-verified account receives 409 ALREADY_VERIFIED

Role: anonymous
Given a valid verification token for a `User` whose `emailVerified` is already `true`
When `POST /api/account/verify-email` is called
Then the handler returns `409 ALREADY_VERIFIED` with no `set-cookie` header, and `ConfirmVerifyForm` redirects to `/login[?next=…]`
Evidence:

- code: src/app/api/account/verify-email/route.ts#POST
- code: src/app/verify-email/confirm/ConfirmVerifyForm.tsx#ConfirmVerifyForm
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › reports an already verified email without verifying again

### S-039-9 Verification endpoint enforces IP and per-email rate limits (429)

Role: anonymous
Given `POST /api/account/verify-email` exceeding 30 requests per 900s from one `clientIp(req)` or 5 requests per 900s for one decoded `email`
When the request is processed
Then `enforceRateLimit` throws `RateLimitError`, returning `429` before token lookup (IP bucket) or before password verification (email bucket)
Evidence:

- code: src/app/api/account/verify-email/route.ts#POST
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › 429s on the IP bucket before any token work
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › 429s on the email bucket before checking the password

### S-039-10 User resends verification email from /verify-email or /verify-email/confirm

Role: anonymous, student
Given `/verify-email?email=…` (`VerifyEmailPage`) or the invalid/expired resend block in `ConfirmVerifyForm`
When the user clicks Resend
Then `authClient.sendVerificationEmail` sends a verification email without request time or device label, and `VerifyEmailPage` hides the resend button when `?email=` is absent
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
- `Verification`

## Open questions

- **OQ-039-1:** If someone registers an unverified credential account with another person's email address and the true mailbox owner later recovers the account via password reset or magic link, the owner inherits the `termsAcceptedAt`/`termsVersion`, `name`, and `role` chosen by the squatter (`docs/legal-compliance.md` `R-24`, Luật 91 Đ.9). Tracked in #5.
  Evidence:
  - decision: D-466
  - code: src/lib/auth-server.ts#auth
