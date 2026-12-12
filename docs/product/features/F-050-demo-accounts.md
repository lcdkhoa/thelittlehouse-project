# F-050 Demo Accounts

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Admins batch-create demo/marketing accounts (`teacher` or `student`, 1..50 per batch, capped at 99 per role) on `/admin/users` via `CreateDemoAccountsButton` and `CreateDemoAccountsDialog` (`POST /api/admin/demo-accounts`, `D-343`, `D-470`). Accounts are generated sequentially (`giaovien01@ngoinhanho.com.vn` / `hocsinh01@ngoinhanho.com.vn`) with random 12-character `base64url` passwords returned once in the response and never stored in `AdminAuditLog`. Because `POST /api/admin/demo-accounts` passes `role` without `intendedRole` and `databaseHooks.user.create.before` (`src/lib/auth-server.ts`) derives `role` from `intendedRole` (spreading it after `...user`), demo teacher accounts are actually persisted with `role: "student"`, `roleChosenAt: null`, `termsAcceptedAt: null`, and an initial 14-day `ultra` tier (confirmed on production data by the controller, 2026-12-12; `OQ-050-1`). On first non-impersonated login (`demoFirstLoginAt: null`), `demoFirstLoginAt` is stamped, `demoTeacherTierPatch` returns `null` because `role !== "teacher"` (no Ultra re-anchor happens), and `AuthGuard` routes the user to `/onboarding/role`; note that F-040 `S-040-8` carries the same wrong assumption. Demo accounts are excluded from `/admin/users` unless `?filter=demoOnly` is active (F-047), and `POST /api/admin/users/{id}/set-password` skips forced password change (F-048 BR-048-5, F-041 BR-041-4).

## Roles

| Role          | Access                                                                                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-050-4, S-050-5, S-050-7, S-050-8 (403 on `POST /api/admin/demo-accounts`; demo accounts are persisted as `student` and hit `/onboarding/role`) |
| teacher-owner | not applicable — course ownership grants no demo-account creation access; see teacher                                                                |
| co-teacher    | not applicable — co-teacher status grants no demo-account creation access; see teacher                                                               |
| admin         | see S-050-1, S-050-2, S-050-3, S-050-6, S-050-9, S-050-10                                                                                            |
| teacher       | see S-050-4 (403 on `POST /api/admin/demo-accounts`)                                                                                                 |
| anonymous     | see S-050-4 (401 on `POST /api/admin/demo-accounts`)                                                                                                 |

## Rules

- **BR-050-1:** `POST /api/admin/demo-accounts` runs `requireAdmin(req)` (`401`/`403`) → `adminCreateDemoAccountsSchema.parse` (`role: "teacher" | "student"`, `count: 1..50` integer) → scans existing `User.email` matching `${prefix}*@ngoinhanho.com.vn` and computes sequential numbers via `nextDemoNumbers` (continuing from the highest existing number for that role, padded to 2 digits). If the batch would exceed `DEMO_ACCOUNT_MAX_PER_ROLE` (`99`), it returns `400` without creating any user.
  Evidence:
  - decision: D-343
  - endpoint: POST /api/admin/demo-accounts
  - code: src/app/api/admin/demo-accounts/route.ts#POST
  - code: src/lib/demo-accounts.ts#nextDemoNumbers
  - code: src/lib/validation.ts#adminCreateDemoAccountsSchema
  - test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › continues numbering after existing demo accounts for the same role
  - test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › rejects a batch that would push past the 99-account cap
- **BR-050-2:** Each demo account is created in a sequential `for` loop (non-atomic, with no transaction or advisory lock) via `auth.api.createUser` with `isDemo: true`, `emailVerified: true`, a 12-char `generateDemoPassword()` password, and (when `role === "teacher"`) `tier: "ultra"` + `tierExpiresAt = now + 14 days` (`DEMO_TIER_DAYS`). However, `databaseHooks.user.create.before` (`src/lib/auth-server.ts:370-380`) runs for `auth.api.createUser`, computes `role = requested === "teacher" ? "teacher" : "student"` from `ctx.body.intendedRole` (which the route never sends), and spreads `role`, `roleChosenAt: null`, and `termsAcceptedAt: null` after `...user`, so demo teacher accounts are persisted with `role: "student"` (`OQ-050-1`; no test passes `role: "teacher"` into `create.before`; the overwrite rests on the spread order in `src/lib/auth-server.ts`). One `AdminAuditLog` row (`action: "user.create_demo_batch"`, `detail: { role, count, emails }`) is written for the batch with no passwords logged; plaintext passwords are returned once in `{ accounts: [{ email, password, name }] }`.
  Evidence:
  - decision: D-343
  - decision: D-470
  - code: src/app/api/admin/demo-accounts/route.ts#POST
  - code: src/lib/auth-server.ts#auth
  - code: src/lib/demo-accounts.ts#generateDemoPassword
  - test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › grants ultra tier with a 14-day expiry for teacher accounts, no tier for student
  - test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › audits the batch once, without leaking any password
  - test: src/lib/auth-server.test.ts › sign-up terms consent (R-04 / D-464) › create.before leaves consent null for admin createUser (demo accounts)
  - test: src/lib/auth-server.test.ts › databaseHooks.user.create.before — role clamping + brand capture › defaults role to student when intendedRole is missing/invalid
- **BR-050-3:** On a demo user's first non-impersonated session creation (`demoFirstLoginAt: null`), `databaseHooks.session.create.after` stamps `demoFirstLoginAt` and calls `demoTeacherTierPatch` (F-040 S-040-8, which assumes `role === "teacher"`). Because created demo teacher accounts actually carry `role: "student"`, `demoTeacherTierPatch` returns `null` (`OQ-050-1`), no Ultra re-anchor occurs, and `AuthGuard` sends the user to `/onboarding/role`. Demo accounts are never auto-banned when 14 days expire (`D-470`, reversing `D-343` auto-lock); the `subscriptions` cron downgrades them to `free` with no grace period (`D-472`).
  Evidence:
  - decision: D-470
  - decision: D-472
  - code: src/lib/demo-accounts.ts#demoTeacherTierPatch
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/demo-accounts.test.ts › demoTeacherTierPatch › returns null for non-teacher roles (rule 1)
- **BR-050-4:** `CreateDemoAccountsButton` (mounted in `AdminUsersPage` `actions` prop; `UsersToolbar` sets `showDemoButton={false}`) opens `CreateDemoAccountsDialog`, which validates `count` in `1..50` client-side, displays the one-time credential table with a Copy All action, and resets results on close.
  Evidence:
  - decision: D-343
  - code: src/app/admin/users/page.tsx#AdminUsersPage
  - code: src/app/admin/users/UsersToolbar.tsx#CreateDemoAccountsButton
  - code: src/app/admin/users/CreateDemoAccountsDialog.tsx#CreateDemoAccountsDialog
  - test: src/app/admin/users/CreateDemoAccountsDialog.test.tsx › CreateDemoAccountsDialog › submits role + count, then shows the one-time credential table

## Scenarios

### S-050-1 Admin batch-creates demo teacher or student accounts

Role: admin
Given an `admin` on `/admin/users` opening `CreateDemoAccountsDialog` via `CreateDemoAccountsButton`
When selecting `role` (`"teacher"` or `"student"`) and `count` (`1..50`) and clicking Create
Then `POST /api/admin/demo-accounts` creates sequential `giaovien<NN>@ngoinhanho.com.vn` (with 14-day `ultra`, but persisted as `role: "student"`, `roleChosenAt: null`, `termsAcceptedAt: null` by `user.create.before` due to missing `intendedRole`, `OQ-050-1`) or `hocsinh<NN>@ngoinhanho.com.vn` (default `free`) accounts with `isDemo: true` and `emailVerified: true`, writes one `user.create_demo_batch` audit row without passwords, and `CreateDemoAccountsDialog` displays the one-time email/password table
Evidence:

- decision: D-343
- decision: D-470
- code: src/app/api/admin/demo-accounts/route.ts#POST
- code: src/app/admin/users/CreateDemoAccountsDialog.tsx#CreateDemoAccountsDialog
- test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › creates the requested number of teacher accounts starting at 01
- test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › grants ultra tier with a 14-day expiry for teacher accounts, no tier for student
- test: src/app/admin/users/CreateDemoAccountsDialog.test.tsx › CreateDemoAccountsDialog › submits role + count, then shows the one-time credential table

### S-050-2 Sequential numbering continues from existing demo accounts per role

Role: admin
Given existing demo accounts (e.g. `giaovien01`..`05` and `hocsinh01`..`10`)
When an admin creates 3 more `teacher` demo accounts
Then `nextDemoNumbers` ignores `hocsinh*` and non-demo emails and generates `giaovien06`, `giaovien07`, `giaovien08`
Evidence:

- code: src/lib/demo-accounts.ts#nextDemoNumbers
- test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › continues numbering after existing demo accounts for the same role
- test: src/lib/demo-accounts.test.ts › nextDemoNumbers › continues after the highest existing number, ignoring the other role

### S-050-3 Batch exceeding count 50 or the 99-account-per-role cap returns 400

Role: admin
Given `CreateDemoAccountsDialog` or `POST /api/admin/demo-accounts`
When `count > 50` (client or zod `400`) or `existingMax + count > 99` (`400`)
Then `CreateDemoAccountsDialog` blocks invalid counts before calling the API, and `POST /api/admin/demo-accounts` returns `400` without creating any accounts
Evidence:

- code: src/app/api/admin/demo-accounts/route.ts#POST
- code: src/app/admin/users/CreateDemoAccountsDialog.tsx#CreateDemoAccountsDialog
- test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › rejects count above 50 (validation)
- test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › rejects a batch that would push past the 99-account cap
- test: src/app/admin/users/CreateDemoAccountsDialog.test.tsx › CreateDemoAccountsDialog › rejects a count outside 1-50 without calling the API

### S-050-4 Non-admin or unauthenticated caller receives 403/401 on POST /api/admin/demo-accounts

Role: anonymous, student, teacher
Given a non-admin or unauthenticated caller requesting `POST /api/admin/demo-accounts`
When `requireAdmin(req)` runs first
Then the route returns `401` (anonymous) or `403` (`student`/`teacher`)
Evidence:

- code: src/app/api/admin/demo-accounts/route.ts#POST
- test: src/app/api/admin/demo-accounts/route.test.ts › POST /api/admin/demo-accounts › rejects a non-admin caller (403)

### S-050-5 Demo "teacher" account first real login stamps demoFirstLoginAt without re-anchoring Ultra

Role: student
Given a created demo teacher account (`isDemo: true`, `demoFirstLoginAt: null`, persisted with `role: "student"` by `user.create.before`) signing in with its own session (not impersonated)
When `databaseHooks.session.create.after` runs `demoTeacherTierPatch`
Then `demoFirstLoginAt` is stamped once, `demoTeacherTierPatch` returns `null` because `user.role !== "teacher"` (`OQ-050-1`; F-040 S-040-8 carries the same wrong assumption), and no Ultra re-anchor happens
Evidence:

- decision: D-470
- code: src/lib/demo-accounts.ts#demoTeacherTierPatch
- code: src/lib/auth-server.ts#auth
- test: src/lib/demo-accounts.test.ts › demoTeacherTierPatch › returns null for non-teacher roles (rule 1)

### S-050-6 Closing CreateDemoAccountsDialog clears results without re-submitting

Role: admin
Given `CreateDemoAccountsDialog` showing created credentials
When the admin closes the dialog
Then `results` and form errors are reset and no extra API call is made
Evidence:

- code: src/app/admin/users/CreateDemoAccountsDialog.tsx#CreateDemoAccountsDialog
- test: src/app/admin/users/CreateDemoAccountsDialog.test.tsx › CreateDemoAccountsDialog › closing after results does not call the API again

### S-050-7 First sign-in of a demo account hits /onboarding/role with TermsConsent

Role: student
Given a newly created demo account (`role: "student"`, `roleChosenAt: null`, `termsAcceptedAt: null`) after signing in
When `AuthGuard` evaluates access to any protected page
Then `needsRoleChoice` redirects to `/onboarding/role`, where `OnboardingLayout` sets `needsConsent: true` and requires ticking `TermsConsent` and choosing a role (F-046)
Evidence:

- code: src/lib/auth-server.ts#auth
- code: src/components/AuthGuard/index.tsx#AuthGuard
- code: src/components/AuthGuard/needsRoleChoice.ts#needsRoleChoice
- code: src/app/onboarding/layout.tsx#OnboardingLayout

### S-050-8 Demo accounts can sign in immediately (emailVerified: true)

Role: student
Given a demo account created with `emailVerified: true` and the one-time password
When signing in on `/login` via `/api/auth/sign-in/email`
Then Better Auth accepts the sign-in immediately without email verification
Evidence:

- code: src/app/api/admin/demo-accounts/route.ts#POST

### S-050-9 Invalid count (0, non-integer) or role "admin" returns 400

Role: admin
Given an `admin` calling `POST /api/admin/demo-accounts` with `count: 0`, `count: 1.5`, or `role: "admin"`
When `adminCreateDemoAccountsSchema.parse` validates the body
Then the route returns `400` without creating any accounts
Evidence:

- code: src/lib/validation.ts#adminCreateDemoAccountsSchema
- code: src/app/api/admin/demo-accounts/route.ts#POST

### S-050-10 Non-atomic batch loop collides on concurrent requests

Role: admin
Given `POST /api/admin/demo-accounts` running sequential `auth.api.createUser` calls in a `for` loop with no transaction or advisory lock
When two concurrent requests compute overlapping `nextDemoNumbers` or a mid-loop call fails
Then the second request fails on duplicate email (`400`/`409`), leaves a partial batch without rolling back already-created accounts, and accounts created before a mid-loop throw receive no `user.create_demo_batch` `AdminAuditLog` row and their plaintext passwords are never returned (`logAdminAction` and `jsonOk` run only after the loop)
Evidence:

- code: src/app/api/admin/demo-accounts/route.ts#POST

## Endpoints

| Method & Path                 | Purpose                                                                  |
| ----------------------------- | ------------------------------------------------------------------------ |
| POST /api/admin/demo-accounts | Batch-create up to 50 demo `teacher` or `student` accounts (max 99/role) |

## UI surfaces

- **admin:** `/admin/users` (`AdminUsersPage` mounts `CreateDemoAccountsButton`, which opens `CreateDemoAccountsDialog`; `UsersToolbar` passes `showDemoButton={false}`). `UsersTable` shows a `Demo` chip when `?filter=demoOnly` is active, and `UserActionsPanel` shows a `Demo` chip with no auto-lock line (`D-470`).
  Evidence:
  - code: src/app/admin/users/page.tsx#AdminUsersPage
  - code: src/app/admin/users/UsersToolbar.tsx#CreateDemoAccountsButton
  - code: src/app/admin/users/CreateDemoAccountsDialog.tsx#CreateDemoAccountsDialog
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel

## Data

- `User` (`isDemo`, `demoFirstLoginAt`, `role`, `emailVerified`, `tier`, `tierStartedAt`, `tierExpiresAt`)
- `AdminAuditLog` (written here for `user.create_demo_batch`; owned by Platform ops)

## Open questions

- **OQ-050-1:** `POST /api/admin/demo-accounts` sends `role` without `intendedRole`, so `databaseHooks.user.create.before` (`src/lib/auth-server.ts:370-407`) clamps demo teacher accounts to `role: "student"` with `roleChosenAt: null` and `termsAcceptedAt: null` (confirmed on production data by the controller, 2026-12-12); on first login, `demoTeacherTierPatch` returns `null` (no Ultra re-anchor) and the user is sent to `/onboarding/role`, contradicting `D-343` and `D-470` (and F-040 `S-040-8` carries the same wrong assumption). Tracked in #116.
