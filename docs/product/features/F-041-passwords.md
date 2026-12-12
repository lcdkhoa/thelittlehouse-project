# F-041 Passwords (Change, Reset & Temporary Password Gate)

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Password management covers three flows: self-service change, email password reset, and the forced temporary-password gate. Signed-in users with a `"credential"` `Account` change their password on `/account/security` (`AccountSecurityPage` + `ChangePasswordSection`) via `POST /api/account/password`, which rejects `newPassword === currentPassword` (`400 PASSWORD_UNCHANGED`), delegates to `auth.api.changePassword({ revokeOtherSessions: true })` (minting a fresh unflagged session), maps Better Auth error codes to form fields (`INVALID_PASSWORD` → `currentPassword`, `PASSWORD_TOO_SHORT`/`PASSWORD_TOO_LONG` → `newPassword`, `CREDENTIAL_ACCOUNT_NOT_FOUND` → banner), and clears `User.mustChangePassword` and `tempPasswordExpiresAt` with `refreshUserSessionCache`. Password reset on `/forgot-password` (`ForgotPasswordPage`, Better Auth `/forget-password` rate-limited 3/60s, 3600s default token TTL) and `/reset-password` (`ResetPasswordPage`) revokes all sessions (`revokeSessionsOnPasswordReset: true`) and runs `onPasswordReset` to set `emailVerified = true` and clear `mustChangePassword`/`tempPasswordExpiresAt`. When an admin issues a 7-day temporary password (`POST /api/admin/users/{id}/set-password`, domain 7b), `databaseHooks.session.create.before` (`decideTempPasswordSession`) checks `mustChangePassword` and `tempPasswordExpiresAt` on password-proven paths (`/sign-in/email` and `/verify-email`, skipping impersonation and `isDemo`), throwing `403 TEMP_PASSWORD_EXPIRED` if expired or flagging `Session.forcePasswordChange = true` so `AuthGuard` redirects to `/onboarding/password?next=…` (`OnboardingPasswordPage` + `ForcedPasswordForm`) until changed.

## Roles

| Role          | Access                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------- |
| student       | see S-041-1, S-041-2, S-041-3, S-041-4, S-041-5, S-041-6, S-041-7, S-041-8, S-041-9, S-041-10   |
| teacher-owner | not applicable — course ownership does not alter password flows; see teacher                    |
| co-teacher    | not applicable — co-teacher status does not alter password flows; see teacher                   |
| admin         | see S-041-1, S-041-2, S-041-3, S-041-4, S-041-5, S-041-6, S-041-7 (admin set-password is in 7b) |
| teacher       | see S-041-1, S-041-2, S-041-3, S-041-4, S-041-5, S-041-6, S-041-7, S-041-8, S-041-9, S-041-10   |
| anonymous     | see S-041-4, S-041-5, S-041-6, S-041-7, S-041-8, S-041-9 (401 on `POST /api/account/password`)  |

## Rules

- **BR-041-1:** `POST /api/account/password` calls `requireAuth(req)` (`401`), validates `changePasswordSchema` (`currentPassword` non-empty, `newPassword` min 8 chars → `400`), rejects `newPassword === currentPassword` with `400 PASSWORD_UNCHANGED` (`field: "newPassword"`), delegates to `auth.api.changePassword({ revokeOtherSessions: true })`, maps `INVALID_PASSWORD` (`currentPassword`), `PASSWORD_TOO_SHORT`/`PASSWORD_TOO_LONG` (`newPassword`), and `CREDENTIAL_ACCOUNT_NOT_FOUND` (no field) via `rethrowWithErrorCode`, and clears `mustChangePassword = false` / `tempPasswordExpiresAt = null` + `refreshUserSessionCache(user.id)` when `count > 0`.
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
- **BR-041-3:** Better Auth `emailAndPassword` rate-limits `/forget-password` at `3 / 60s`, issues reset tokens with Better Auth's 3600s default TTL (`node_modules/better-auth/dist/api/routes/password.mjs`), sets `revokeSessionsOnPasswordReset: true`, and `onPasswordReset` sets `emailVerified = true` (if false) and clears `mustChangePassword` and `tempPasswordExpiresAt`.
  Evidence:
  - decision: D-464
  - decision: D-474
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › hardening wave 4 (W1/W2) › revokes other sessions on password reset
  - test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset verifies an unverified email
  - test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset clears mustChangePassword and tempPasswordExpiresAt via updateMany
- **BR-041-4:** `databaseHooks.session.create.before` (`decideTempPasswordSession`) applies only on `isPasswordSessionPath` (`/sign-in/email` and `/verify-email`) when `impersonatedBy` is absent and `user.isDemo` is `false` and `user.mustChangePassword` is `true`: if `tempPasswordExpiresAt <= now` it throws `403 TEMP_PASSWORD_EXPIRED`; otherwise it sets `Session.forcePasswordChange = true`.
  Evidence:
  - decision: D-474
  - code: src/lib/auth-server.ts#auth
  - code: src/lib/temp-password.ts#decideTempPasswordSession
  - test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'flag' on /sign-in/email when mustChangePassword is true and expiry is in the future
  - test: src/lib/temp-password.test.ts › decideTempPasswordSession › returns 'expired' on the exact expiry instant (tempPasswordExpiresAt === now)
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

### S-041-1 User changes password on /account/security

Role: student, teacher, admin
Given a signed-in user with a `"credential"` `Account` on `/account/security`
When they submit `currentPassword`, `newPassword` (≥8 chars, different from `currentPassword`), and matching `confirm` in `ChangePasswordSection`
Then `POST /api/account/password` calls `auth.api.changePassword({ revokeOtherSessions: true })`, clears any temp-password flags, refreshes the session cache, returns `200`, and `ChangePasswordSection` clears the inputs and shows a success toast
Evidence:

- code: src/app/account/security/page.tsx#AccountSecurityPage
- code: src/components/Auth/ChangePasswordSection.tsx#ChangePasswordSection
- code: src/app/api/account/password/route.ts#POST
- test: src/app/api/account/password/route.test.ts › POST /api/account/password › changes the password via Better Auth
- test: src/components/Auth/ChangePasswordSection.test.tsx › ChangePasswordSection — a successful change › posts only the current and new password — never the confirmation

### S-041-2 Wrong current password, unchanged password, or short new password paints the offending field

Role: student, teacher, admin
Given `POST /api/account/password` or `ChangePasswordSection`
When `currentPassword` is wrong (`INVALID_PASSWORD`), `newPassword === currentPassword` (`PASSWORD_UNCHANGED`), or `newPassword` is under 8 chars (`errors.validation` / `PASSWORD_TOO_SHORT`)
Then the server returns `400` with `field` (`currentPassword` or `newPassword`), leaving `mustChangePassword` untouched, and `ChangePasswordSection` paints and focuses that field inline
Evidence:

- code: src/app/api/account/password/route.ts#POST
- code: src/components/Auth/ChangePasswordSection.tsx#ChangePasswordSection
- test: src/app/api/account/password/route.test.ts › POST /api/account/password — Better Auth error codes › routes a wrong current password onto the currentPassword field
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

### S-041-5 User requests a password reset link on /forgot-password

Role: anonymous, student, teacher, admin
Given `ForgotPasswordPage` (`/forgot-password`)
When the user enters an email and submits
Then `authClient.requestPasswordReset({ email, redirectTo: "/reset-password" })` is called (subject to Better Auth's `3 / 60s` `/forget-password` rate limit) and, on success, renders the confirmation alert and `SpamFolderNotice`
Evidence:

- code: src/app/forgot-password/page.tsx#ForgotPasswordPage
- code: src/lib/auth-server.ts#auth
- test: src/app/forgot-password/page.test.tsx › ForgotPasswordPage › requests a reset link and confirms it was sent
- test: src/app/forgot-password/page.test.tsx › ForgotPasswordPage › reports a failure instead of pretending the mail was sent

### S-041-6 User completes password reset on /reset-password, verifying email and revoking sessions

Role: anonymous, student, teacher, admin
Given `/reset-password?token=…` (`ResetPasswordPage`) with matching `password` and `confirm`
When the user submits
Then `authClient.resetPassword` updates the password, revokes all existing sessions, triggers `onPasswordReset` (setting `emailVerified = true` if false and clearing `mustChangePassword`/`tempPasswordExpiresAt`), and navigates to `/login?reset=1`
Evidence:

- code: src/app/reset-password/page.tsx#ResetPasswordPage
- code: src/lib/auth-server.ts#auth
- test: src/app/reset-password/page.test.tsx › ResetPasswordPage › resets the password and sends the user to sign in
- test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset verifies an unverified email
- test: src/lib/auth-server.test.ts › emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464) › onPasswordReset clears mustChangePassword and tempPasswordExpiresAt via updateMany

### S-041-7 Invalid or missing reset token or mismatched confirmation is rejected on /reset-password

Role: anonymous, student, teacher, admin
Given `/reset-password` with missing `?token=`, `?error=…`, or mismatched `password !== confirm`
When the page renders or the form is submitted
Then missing/`?error=` renders the invalid-link screen with a link to `/forgot-password`, and a local mismatch shows `auth.reset.mismatch` without calling `authClient.resetPassword`
Evidence:

- code: src/app/reset-password/page.tsx#ResetPasswordPage
- test: src/app/reset-password/page.test.tsx › ResetPasswordPage › shows the invalid-link screen when the token is missing
- test: src/app/reset-password/page.test.tsx › ResetPasswordPage › refuses a mismatch locally without calling the API

### S-041-8 User signing in with an active temporary password is forced to /onboarding/password

Role: student, teacher
Given a non-demo user with `mustChangePassword: true` and `tempPasswordExpiresAt > now` signing in via `/sign-in/email` or `/verify-email`
When `session.create.before` runs and the user visits any `AuthGuard`-protected route
Then the created `Session` carries `forcePasswordChange: true`, `AuthGuard` redirects to `/onboarding/password?next=…` (before `needsRoleChoice`), and changing the password via `ForcedPasswordForm` issues a fresh unflagged session, clears the DB flags, refreshes the cache, and redirects to safe `next` or `/`
Evidence:

- decision: D-474
- code: src/lib/auth-server.ts#auth
- code: src/app/onboarding/password/ForcedPasswordForm.tsx#ForcedPasswordForm
- test: src/lib/temp-password.integration.test.ts › temp password integration with real Better Auth › (a) active temp password sign-in returns 200 and session.forcePasswordChange === true
- test: src/lib/temp-password.integration.test.ts › temp password integration with real Better Auth › (d) changePassword({ revokeOtherSessions: true }) from flagged session issues unflagged session and revokes old one
- test: src/app/onboarding/password/ForcedPasswordForm.test.tsx › ForcedPasswordForm › redirects with router.replace to a safe ?next= path and refreshes after password change

### S-041-9 Expired temporary password blocks sign-in with 403 TEMP_PASSWORD_EXPIRED

Role: anonymous, student, teacher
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
- `Session` (`forcePasswordChange`)
- `Verification`

## Open questions

None.
