# F-041 Passwords (Change, Reset & Temporary Password Gate)

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Password management covers three flows: self-service change, email password reset, and the forced temporary-password gate. Signed-in users with a `"credential"` `Account` change their password on `/account/security` (`AccountSecurityPage` + `ChangePasswordSection`) via `POST /api/account/password`, which rejects `newPassword === currentPassword` (`400 PASSWORD_UNCHANGED`), delegates to `auth.api.changePassword({ revokeOtherSessions: true })` (minting a fresh unflagged session), maps Better Auth error codes to form fields, and clears `User.mustChangePassword` and `tempPasswordExpiresAt` with `refreshUserSessionCache`. However, `POST /api/account/password` has no `enforceRateLimit` (and in-process `auth.api.changePassword` bypasses Better Auth's router limiter), and Better Auth's direct `/api/auth/change-password` endpoint remains reachable without checking `PASSWORD_UNCHANGED` or clearing `mustChangePassword` (`OQ-041-1`, `OQ-041-2`). Password reset on `/forgot-password` (`ForgotPasswordPage`, Better Auth `/api/auth/request-password-reset` — note the custom `"/forget-password"` rule in `auth-server.ts` is dead because the actual endpoint path is `/request-password-reset`, so Better Auth's default 3/60s special rule applies — with a 3600s default `Verification` token TTL) and `/reset-password` (`ResetPasswordPage`, via `/api/auth/reset-password/:token` and `/api/auth/reset-password`) revokes all sessions (`revokeSessionsOnPasswordReset: true`), creates a `"credential"` `Account` if the user only had Google (`node_modules/better-auth/dist/utils/password.mjs:35-43`), and runs `onPasswordReset` to set `emailVerified = true` and clear `mustChangePassword`/`tempPasswordExpiresAt`. When an admin issues a 7-day temporary password (`POST /api/admin/users/{id}/set-password`, domain 7b), `databaseHooks.session.create.before` (`decideTempPasswordSession`) checks `mustChangePassword` and `tempPasswordExpiresAt` on `/sign-in/email` and `/verify-email` (skipping impersonation and `isDemo`), throwing `403 TEMP_PASSWORD_EXPIRED` if expired or flagging `Session.forcePasswordChange = true` so `AuthGuard` redirects to `/onboarding/password?next=…` (`OnboardingPasswordPage` + `ForcedPasswordForm`) until changed.

## Roles

| Role          | Access                                                                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-041-1, S-041-2, S-041-3, S-041-5, S-041-6, S-041-7, S-041-8, S-041-10, S-041-12, S-041-13, S-041-14, S-041-15, S-041-16, S-041-17, S-041-18, S-041-19 |
| teacher-owner | not applicable — course ownership does not alter password flows; see teacher                                                                                |
| co-teacher    | not applicable — co-teacher status does not alter password flows; see teacher                                                                               |
| admin         | see S-041-1, S-041-2, S-041-3, S-041-5, S-041-6, S-041-7, S-041-13, S-041-14, S-041-15, S-041-16, S-041-18 (admin set-password is in 7b)                    |
| teacher       | see S-041-1, S-041-2, S-041-3, S-041-5, S-041-6, S-041-7, S-041-8, S-041-10, S-041-12, S-041-13, S-041-14, S-041-15, S-041-16, S-041-17, S-041-18, S-041-19 |
| anonymous     | see S-041-4, S-041-5, S-041-6, S-041-7, S-041-9, S-041-11, S-041-12 (401 on `POST /api/account/password`)                                                   |

## Rules

- **BR-041-1:** `POST /api/account/password` calls `requireAuth(req)` (`401`), has no `enforceRateLimit` (`OQ-041-1`), validates `changePasswordSchema` (`currentPassword` min 1, `newPassword` min 8, no `.max()` — `OQ-041-3`), rejects `newPassword === currentPassword` with `400 PASSWORD_UNCHANGED` (`field: "newPassword"`), delegates to `auth.api.changePassword({ revokeOtherSessions: true })` (bypassing Better Auth's router limiter per `node_modules/better-auth/dist/api/index.mjs:168-176`), maps `INVALID_PASSWORD` (`currentPassword`), `PASSWORD_TOO_SHORT`/`PASSWORD_TOO_LONG` (`newPassword`), and `CREDENTIAL_ACCOUNT_NOT_FOUND` (no field) via `rethrowWithErrorCode`, and clears `mustChangePassword = false` / `tempPasswordExpiresAt = null` + `refreshUserSessionCache(user.id)` when `count > 0`.
  Evidence:
  - decision: D-474
  - endpoint: POST /api/account/password
  - code: src/app/api/account/password/route.ts#POST
  - code: src/lib/validation.ts#changePasswordSchema
  - test: src/app/api/account/password/route.test.ts › POST /api/account/password › changes the password via Better Auth
  - test: src/app/api/account/password/route.test.ts › POST /api/account/password › rejects newPassword === currentPassword with 400 PASSWORD_UNCHANGED on newPassword without calling changePassword
  - test: src/app/api/account/password/route.test.ts › POST /api/account/password › clears mustChangePassword + tempPasswordExpiresAt and refreshes session cache when user had temp password flag
- **BR-041-2:** `AccountSecurityPage` (`/account/security`) checks `prisma.account.count({ where: { userId: user.id, providerId: "credential" } }) > 0`; when `false` (OAuth-only account), `ChangePasswordSection` renders the `account.password.oauthOnly` notice instead of the form.
  Evidence:
  - decision: D-326
  - code: src/app/account/security/page.tsx#AccountSecurityPage
  - code: src/components/Auth/ChangePasswordSection.tsx#ChangePasswordSection
  - test: src/app/account/security/page.test.tsx › AccountSecurityPage › passes hasPassword=false for a Google-only account
  - test: src/components/Auth/ChangePasswordSection.test.tsx › ChangePasswordSection — accounts without a password › without a password renders no input
- **BR-041-3:** Better Auth's reset request endpoint is `/api/auth/request-password-reset` (`node_modules/better-auth/dist/api/routes/password.mjs:20`), so the custom `"/forget-password": { window: 60, max: 3 }` rule in `src/lib/auth-server.ts` is dead and Better Auth's default special rule (`3 / 60s` on `/request-password-reset` in `node_modules/better-auth/dist/api/rate-limiter/index.mjs:313-317`) applies instead. Reset tokens use Better Auth's 3600s default TTL (`password.mjs:73`), `revokeSessionsOnPasswordReset: true` revokes all sessions, `resetCredentialPassword` (`node_modules/better-auth/dist/utils/password.mjs:35-43`) creates a `"credential"` `Account` if none exists, and `onPasswordReset` sets `emailVerified = true` (if false) and clears `mustChangePassword` and `tempPasswordExpiresAt`.
  Evidence:
  - decision: D-464
  - decision: D-474
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › hardening wave 4 (W1/W2) › revokes other sessions on password reset
  - test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset verifies an unverified email
  - test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset clears mustChangePassword and tempPasswordExpiresAt via updateMany
- **BR-041-4:** `databaseHooks.session.create.before` (`decideTempPasswordSession`) applies only on `isPasswordSessionPath` (`/sign-in/email` and `/verify-email`) when `impersonatedBy` is absent and `user.isDemo` is `false` and `user.mustChangePassword` is `true`: if `tempPasswordExpiresAt` is non-null and `<= now` it throws `403 TEMP_PASSWORD_EXPIRED` (if `null`, it never expires); otherwise it sets `Session.forcePasswordChange = true`.
  Evidence:
  - decision: D-474
  - code: src/lib/auth-server.ts#auth
  - code: src/lib/temp-password.ts#decideTempPasswordSession
  - test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'flag' on /sign-in/email when mustChangePassword is true and expiry is in the future
  - test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'expired' on the exact expiry instant (tempPasswordExpiresAt === now)
  - test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'flag' when mustChangePassword is true and tempPasswordExpiresAt is null
  - test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'allow' for demo accounts even if flags are set
- **BR-041-5:** `AuthGuard` evaluates `needsPasswordChange(user)` (`user.forcePasswordChange === true`, already `false` when `impersonatedBy` is set) before `needsRoleChoice` and `roles`, redirecting to `/onboarding/password?next=<x-pathname>`; `OnboardingPasswordPage` redirects unauthenticated visitors to `/login` and unflagged users to `/`.
  Evidence:
  - decision: D-474
  - code: src/components/AuthGuard/index.tsx#AuthGuard
  - code: src/components/AuthGuard/needsPasswordChange.ts#needsPasswordChange
  - code: src/app/onboarding/password/page.tsx#OnboardingPasswordPage
  - test: src/components/AuthGuard/index.test.tsx › AuthGuard › ưu tiên /onboarding/password TRƯỚC /onboarding/role khi vừa forcePasswordChange vừa roleChosenAt=null
  - test: src/app/onboarding/password/page.test.tsx › OnboardingPasswordPage › redirects signed-in users without forcePasswordChange to HOME ('/')

## Scenarios

### S-041-1 User changes password on /account/security (mints new session and LoginEvent)

Role: student, teacher, admin
Given a signed-in user with a `"credential"` `Account` on `/account/security`
When they submit `currentPassword`, `newPassword` (≥8 chars, different from `currentPassword`), and matching `confirm` in `ChangePasswordSection`
Then `POST /api/account/password` calls `auth.api.changePassword({ revokeOtherSessions: true })` (which revokes all existing sessions, creates a fresh unflagged session triggering `LoginEvent`, and sets the new session cookie), clears any temp-password flags, refreshes the session cache, returns `200`, and `ChangePasswordSection` clears the inputs and shows a success toast
Evidence:

- code: src/app/account/security/page.tsx#AccountSecurityPage
- code: src/components/Auth/ChangePasswordSection.tsx#ChangePasswordSection
- code: src/app/api/account/password/route.ts#POST
- test: src/app/api/account/password/route.test.ts › POST /api/account/password › changes the password via Better Auth
- test: src/components/Auth/ChangePasswordSection.test.tsx › ChangePasswordSection — a successful change › posts only the current and new password — never the confirmation

### S-041-2 Wrong current password, unchanged password, short/long new password paints the offending field

Role: student, teacher, admin
Given `POST /api/account/password` or `ChangePasswordSection`
When `currentPassword` is wrong (`INVALID_PASSWORD`), `newPassword === currentPassword` (`PASSWORD_UNCHANGED`), or `newPassword` fails length bounds (`errors.validation` / `PASSWORD_TOO_SHORT` / `PASSWORD_TOO_LONG`)
Then the server returns `400` with `field` (`currentPassword` or `newPassword`), leaving `mustChangePassword` untouched, and `ChangePasswordSection` paints and focuses that field inline
Evidence:

- code: src/app/api/account/password/route.ts#POST
- code: src/components/Auth/ChangePasswordSection.tsx#ChangePasswordSection
- test: src/app/api/account/password/route.test.ts › POST /api/account/password — Better Auth error codes › routes a wrong current password onto the currentPassword field
- test: src/app/api/account/password/route.test.ts › POST /api/account/password — Better Auth error codes › routes a too-short/too-long password onto the newPassword field
- test: src/app/api/account/password/route.test.ts › POST /api/account/password › rejects newPassword === currentPassword with 400 PASSWORD_UNCHANGED on newPassword without calling changePassword
- test: src/components/Auth/ChangePasswordSection.test.tsx › ChangePasswordSection — tier 1 (a box is at fault) › paints the current-password box for a wrong password, with no toast

### S-041-3 OAuth-only user sees notice instead of change-password form (and API returns 400 if called directly)

Role: student, teacher, admin
Given a signed-in user with zero `"credential"` `Account` rows
When they visit `/account/security` or call `POST /api/account/password`
Then `AccountSecurityPage` passes `hasPassword={false}` so `ChangePasswordSection` renders `account.password.oauthOnly` with no inputs, and direct API calls map `CREDENTIAL_ACCOUNT_NOT_FOUND` to `400` without a field
Evidence:

- code: src/app/account/security/page.tsx#AccountSecurityPage
- code: src/app/api/account/password/route.ts#POST
- test: src/app/account/security/page.test.tsx › AccountSecurityPage › passes hasPassword=false for a Google-only account
- test: src/app/api/account/password/route.test.ts › POST /api/account/password — Better Auth error codes › keeps an account-level code at tier 2 — no field to blame

### S-041-4 Unauthenticated caller receives 401 on POST /api/account/password

Role: anonymous
Given an unauthenticated request to `POST /api/account/password`
When `requireAuth` runs
Then the route returns `401` without calling `auth.api.changePassword`
Evidence:

- code: src/app/api/account/password/route.ts#POST
- test: src/app/api/account/password/route.test.ts › POST /api/account/password › maps a 401 from requireAuth

### S-041-5 User requests a password reset link on /forgot-password (unknown email returns generic 200)

Role: anonymous, student, teacher, admin
Given `ForgotPasswordPage` (`/forgot-password`)
When the user submits an email (known or unknown)
Then `/api/auth/request-password-reset` (rate-limited at `3 / 60s` by Better Auth's default special rule) returns `200 { status: true, message: ... }` without sending mail for unknown addresses (`node_modules/better-auth/dist/api/routes/password.mjs:60-71`), and `ForgotPasswordPage` renders the confirmation alert and `SpamFolderNotice`
Evidence:

- code: src/app/forgot-password/page.tsx#ForgotPasswordPage
- code: src/lib/auth-server.ts#auth
- test: src/app/forgot-password/page.test.tsx › ForgotPasswordPage › requests a reset link and confirms it was sent
- test: src/app/forgot-password/page.test.tsx › ForgotPasswordPage › reports a failure instead of pretending the mail was sent

### S-041-6 User completes password reset on /reset-password, verifying email and revoking sessions

Role: anonymous, student, teacher, admin
Given `/reset-password?token=…` (`ResetPasswordPage`) with matching `password` and `confirm`
When the user submits
Then `/api/auth/reset-password` updates the password, revokes all existing sessions, triggers `onPasswordReset` (setting `emailVerified = true` if false and clearing `mustChangePassword`/`tempPasswordExpiresAt`), and navigates to `/login?reset=1`
Evidence:

- code: src/app/reset-password/page.tsx#ResetPasswordPage
- code: src/lib/auth-server.ts#auth
- test: src/app/reset-password/page.test.tsx › ResetPasswordPage › resets the password and sends the user to sign in
- test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset verifies an unverified email
- test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset clears mustChangePassword and tempPasswordExpiresAt via updateMany

### S-041-7 Invalid, expired, or consumed reset token or mismatched confirmation is rejected on /reset-password

Role: anonymous, student, teacher, admin
Given `/reset-password` with missing `?token=`, `?error=INVALID_TOKEN` (from `/api/auth/reset-password/:token` redirect on expired/invalid token), an expired/consumed token submitted to `/api/auth/reset-password`, or mismatched `password !== confirm`
When the page renders or the form is submitted
Then missing/`?error=` renders the invalid-link screen with a link to `/forgot-password`, local mismatch shows `auth.reset.mismatch` without calling the API, and expired/consumed or too-short/too-long passwords return `400 INVALID_TOKEN` / `PASSWORD_TOO_SHORT` / `PASSWORD_TOO_LONG` (rendered as raw Better Auth message)
Evidence:

- code: src/app/reset-password/page.tsx#ResetPasswordPage
- test: src/app/reset-password/page.test.tsx › ResetPasswordPage › shows the invalid-link screen when the token is missing
- test: src/app/reset-password/page.test.tsx › ResetPasswordPage › refuses a mismatch locally without calling the API

### S-041-8 User signing in with an active temporary password is forced to /onboarding/password

Role: student, teacher
Given a non-demo user with `mustChangePassword: true` and `tempPasswordExpiresAt > now` signing in via `/sign-in/email` or `/verify-email`
When production `databaseHooks.session.create.before` (`src/lib/auth-server.ts` via `decideTempPasswordSession`) runs and the user visits any `AuthGuard`-protected route
Then the created `Session` carries `forcePasswordChange: true` (`temp-password.integration.test.ts` duplicates this hook body against an in-memory Better Auth instance), `AuthGuard` redirects to `/onboarding/password?next=…` (before `needsRoleChoice`), and changing the password via `ForcedPasswordForm` issues a fresh unflagged session, clears the DB flags, refreshes the cache, and redirects to safe `next` or `/`
Evidence:

- decision: D-474
- code: src/lib/auth-server.ts#auth
- code: src/lib/temp-password.ts#decideTempPasswordSession
- code: src/app/onboarding/password/ForcedPasswordForm.tsx#ForcedPasswordForm
- test: src/lib/temp-password.integration.test.ts › temp password integration with real Better Auth › (a) active temp password sign-in returns 200 and session.forcePasswordChange === true
- test: src/lib/temp-password.integration.test.ts › temp password integration with real Better Auth › (d) changePassword({ revokeOtherSessions: true }) from flagged session issues unflagged session and revokes old one
- test: src/app/onboarding/password/ForcedPasswordForm.test.tsx › ForcedPasswordForm › redirects with router.replace to a safe ?next= path and refreshes after password change

### S-041-9 Expired temporary password blocks sign-in with 403 TEMP_PASSWORD_EXPIRED

Role: anonymous
Given a non-demo user with `mustChangePassword: true` and `tempPasswordExpiresAt <= now`
When they submit the correct temporary password on `/sign-in/email` or `POST /api/account/verify-email`
Then `session.create.before` throws `403 TEMP_PASSWORD_EXPIRED` with no session cookie (`POST /api/account/verify-email` propagates `403 TEMP_PASSWORD_EXPIRED`); an incorrect password still returns `401 INVALID_EMAIL_OR_PASSWORD`
Evidence:

- decision: D-474
- code: src/lib/auth-server.ts#auth
- code: src/app/api/account/verify-email/route.ts#POST
- test: src/lib/temp-password.integration.test.ts › temp password integration with real Better Auth › (b) expired temp password + correct password returns 403 TEMP_PASSWORD_EXPIRED with no session cookie
- test: src/app/api/account/verify-email/route.test.ts › POST /api/account/verify-email › propagates 403 TEMP_PASSWORD_EXPIRED when Better Auth rejects session creation due to expired temp password

### S-041-10 Forced password gate offers forgot-password and sign-out exits

Role: student, teacher
Given a user on `/onboarding/password` (`ForcedPasswordForm`)
When they click the forgot-password link or the Sign out button
Then the link navigates to `/forgot-password`, and Sign out calls `useAuth().signOut()` and navigates to `/`
Evidence:

- code: src/app/onboarding/password/ForcedPasswordForm.tsx#ForcedPasswordForm
- test: src/app/onboarding/password/ForcedPasswordForm.test.tsx › ForcedPasswordForm › renders title, intro description, forgot-password link, and sign-out button
- test: src/app/onboarding/password/ForcedPasswordForm.test.tsx › ForcedPasswordForm › calls useAuth().signOut() and navigates to '/' when Sign out is clicked

### S-041-11 Password reset on a Google-only account creates a credential Account

Role: anonymous
Given a Google-only user with no `"credential"` `Account` row
When they complete password reset via `/forgot-password` and `/reset-password`
Then `resetCredentialPassword` (`node_modules/better-auth/dist/utils/password.mjs:35-43`) inserts a new `"credential"` `Account` row so the user can subsequently sign in with email+password and change password on `/account/security` (no unit test pins this)
Evidence:

- code: src/lib/auth-server.ts#auth

### S-041-12 Password reset on a squatted unverified account preserves squatter role and consent

Role: anonymous, student, teacher
Given an unverified account created by someone else with squatter-chosen `name`, `role` (clamped to `student` or `teacher` at sign-up), and `termsAcceptedAt`/`termsVersion`
When the true mailbox owner completes password reset
Then `onPasswordReset` sets `emailVerified = true` without clearing `termsAcceptedAt`, `termsVersion`, `name`, or `role` (`docs/legal-compliance.md` `R-24`; see F-039 `OQ-039-1`)
Evidence:

- decision: D-466
- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset verifies an unverified email

### S-041-13 POST /api/account/password has no rate limit (unlimited guessing risk)

Role: student, teacher, admin
Given `POST /api/account/password` has no `enforceRateLimit` and calls `auth.api.changePassword` in-process (bypassing Better Auth's router limiter at `node_modules/better-auth/dist/api/index.mjs:168-176`)
When a caller with a stolen session cookie repeatedly guesses `currentPassword`
Then requests are not throttled (`OQ-041-1`), and a successful guess with `revokeOtherSessions: true` signs out the real owner (no unit test pins this)
Evidence:

- code: src/app/api/account/password/route.ts#POST

### S-041-14 Direct Better Auth /api/auth/change-password bypasses PASSWORD_UNCHANGED and flag clearing

Role: student, teacher, admin
Given Better Auth's `/api/auth/change-password` endpoint is not in `disabledPaths`
When a signed-in user calls `/api/auth/change-password` directly (`node_modules/better-auth/dist/api/routes/update-user.mjs:160-192`)
Then Better Auth accepts `newPassword === currentPassword` and does not clear `User.mustChangePassword` or `tempPasswordExpiresAt` (`OQ-041-2`; no unit test pins this)
Evidence:

- code: src/lib/auth-server.ts#auth

### S-041-15 Flagged session retains API access (including QR device-link approve)

Role: student, teacher, admin
Given a session with `forcePasswordChange: true`
When the user calls `/api/*` endpoints (including `POST /api/device-link/{requestId}/approve`, which mints an unflagged desktop session)
Then API guards (`requireAuth`, `requirePermission`) do not block `forcePasswordChange: true` sessions (`D-474` accepted risk; `AuthGuard` gates pages only)
Evidence:

- decision: D-474
- code: src/lib/auth.ts#requireAuth
- code: src/components/AuthGuard/index.tsx#AuthGuard

### S-041-16 Temporary password with null tempPasswordExpiresAt never expires; demo account is never flagged

Role: student, teacher, admin
Given a user with `mustChangePassword: true` and `tempPasswordExpiresAt: null`, or a demo account (`isDemo: true`) with `mustChangePassword: true`
When `decideTempPasswordSession` runs on `/sign-in/email` or `/verify-email`
Then `tempPasswordExpiresAt: null` returns `"flag"` (never `"expired"`), and `isDemo: true` returns `"allow"` (never flagged or expired)
Evidence:

- code: src/lib/temp-password.ts#decideTempPasswordSession
- test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'flag' when mustChangePassword is true and tempPasswordExpiresAt is null
- test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'allow' for demo accounts even if flags are set

### S-041-17 ChangePasswordSection routes 500 and network errors to snackbar toast

Role: student, teacher
Given `ChangePasswordSection` mounted on `/account/security` or `/onboarding/password`
When `POST /api/account/password` returns `500` or fails at the network layer
Then `useFormErrors` triggers `snackbar.error` without clearing the typed form values so the user can retry
Evidence:

- code: src/components/Auth/ChangePasswordSection.tsx#ChangePasswordSection
- test: src/components/Auth/ChangePasswordSection.test.tsx › ChangePasswordSection — tier 2 & 3 › sends a 500 to the toast, not to a box
- test: src/components/Auth/ChangePasswordSection.test.tsx › ChangePasswordSection — tier 2 & 3 › reports a network failure
- test: src/components/Auth/ChangePasswordSection.test.tsx › ChangePasswordSection — tier 2 & 3 › keeps the typed values after a failure so the user can retry

### S-041-18 Direct Better Auth password-reset callback (/api/auth/reset-password/:token)

Role: student, teacher, admin
Given the reset link in `resetPasswordEmail` pointing to `/api/auth/reset-password/:token?callbackURL=/reset-password`
When clicked in the browser
Then Better Auth validates the `Verification` token (`reset-password:{token}`): if valid and unexpired it redirects to `/reset-password?token=…`; otherwise it redirects to `/reset-password?error=INVALID_TOKEN` (`node_modules/better-auth/dist/api/routes/password.mjs:127-134`)
Evidence:

- code: src/lib/auth-server.ts#auth

### S-041-19 Returning User.mustChangePassword and tempPasswordExpiresAt in get-session

Role: student, teacher
Given `user.additionalFields` in `src/lib/auth-server.ts` declares `mustChangePassword` and `tempPasswordExpiresAt` without `returned: false`
When the client calls `/api/auth/get-session`
Then both fields are returned in `user` alongside `session.forcePasswordChange`
Evidence:

- code: src/lib/auth-server.ts#auth

## Endpoints

| Method & Path              | Purpose                                                               |
| -------------------------- | --------------------------------------------------------------------- |
| POST /api/account/password | Self-service password change and clearing of temporary-password flags |

## UI surfaces

- **student, teacher, admin:** `/account/security` (`AccountSecurityPage`) mounts `ChangePasswordSection` (showing the form when `hasPassword` is `true`, or `account.password.oauthOnly` when `false`).
  Evidence:
  - code: src/app/account/security/page.tsx#AccountSecurityPage
  - code: src/components/Auth/ChangePasswordSection.tsx#ChangePasswordSection
- **student, teacher:** `/onboarding/password` (`OnboardingPasswordPage` + `ForcedPasswordForm`, mounted when `needsPasswordChange(user)` is `true`).
  Evidence:
  - code: src/app/onboarding/password/page.tsx#OnboardingPasswordPage
  - code: src/app/onboarding/password/ForcedPasswordForm.tsx#ForcedPasswordForm
- **anonymous, student, teacher, admin:** `/forgot-password` (`ForgotPasswordPage`) and `/reset-password` (`ResetPasswordPage`).
  Evidence:
  - code: src/app/forgot-password/page.tsx#ForgotPasswordPage
  - code: src/app/reset-password/page.tsx#ResetPasswordPage
- **teacher-owner, co-teacher:** None (course role does not add separate password UI).

## Data

- `User` (`mustChangePassword`, `tempPasswordExpiresAt`, `emailVerified`)
- `Account`
- `Session` (`forcePasswordChange`; _Redis-only when Upstash `secondaryStorage` is configured_)
- `Verification` _(password-reset tokens; Redis-only when Upstash `secondaryStorage` is configured)_

## Open questions

- **OQ-041-1:** `POST /api/account/password` has no `enforceRateLimit`, and its in-process `auth.api.changePassword` call skips Better Auth's router rate limiter (`node_modules/better-auth/dist/api/index.mjs:168-176`), contradicting `.agents/skills/rbac/SKILL.md` rule 8 (note: rule 8 covers new abusable endpoints; this existing route allows unlimited `currentPassword` guessing with a stolen session cookie, after which `revokeOtherSessions: true` signs out the owner). Tracked in #99.
  Evidence:
  - code: src/app/api/account/password/route.ts#POST
- **OQ-041-2:** Better Auth's direct `/api/auth/change-password` endpoint is still reachable (`disabledPaths` is unset in `src/lib/auth-server.ts`), and `node_modules/better-auth/dist/api/routes/update-user.mjs:161-177` neither rejects `newPassword === currentPassword` (`PASSWORD_UNCHANGED`) nor clears `User.mustChangePassword` / `tempPasswordExpiresAt`, contradicting `D-474`. Tracked in #100.
  Evidence:
  - decision: D-474
  - code: src/lib/auth-server.ts#auth
- **OQ-041-3:** `changePasswordSchema` in `src/lib/validation.ts` bounds `currentPassword` and `newPassword` only with `.min()`, with no `.max()` bound, contradicting `.agents/skills/rbac/SKILL.md` ("Zod bounds every string and array (`.max()`)"). Tracked in #101.
  Evidence:
  - code: src/lib/validation.ts#changePasswordSchema
