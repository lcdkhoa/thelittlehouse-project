# F-048 Admin Account Controls (Ban, Login Warning, Role, Sessions, Passwords)

Domain: Identity & auth
Status: as-is (verified 2026-12-14)

## Summary

Admins manage account security and status on `/admin/users` (`UsersTable` row menu) and `/admin/users/[id]` (`UserActionsPanel`, `TempPasswordDialog`, `useAdminUserActions`) through nine endpoints. Banning (`POST/DELETE /api/admin/users/{id}/ban`) delegates to Better Auth (`banUser` revoking all sessions; `unbanUser` lifting the ban), blocking self-ban (`403`) while allowing banning another admin (`docs/auth.md:85`). Role updates (`PATCH /api/admin/users/{id}/role`) allow `"student" | "teacher"` only, blocking self-change (`403`) and carrying a practically unreachable last-admin guard. Session controls (`POST .../sessions/revoke` and `.../revoke-all`) revoke one session by `sessionId` (verified against `{id}`'s `listUserSessions` list so foreign sessions return `404` without auditing, while `AdminUserDetailPage` strips `token` via `toClientSessions`, `D-495`, `#113`) or all Redis sessions (blocking self on `revoke-all` with `403`). Password controls either send a standard reset email (`POST .../reset-password`, F-041, blocking another admin with `403 CANNOT_RESET_ADMIN_PASSWORD` while allowing self, `D-495`, `#110`) or issue a 7-day temporary password (`POST .../set-password`, `D-474`, blocking `role === "admin"` with `403 CANNOT_SET_ADMIN_PASSWORD`, forcing password change + revoking sessions for real users, and skipping flags/revocation for demo users; the sign-in gate is in F-041). Security monitoring (`GET .../logins`, `POST .../login-warning`) exposes 30-day `LoginEvent` history and sends a 24h-throttled over-limit warning email + notification.

## Roles

| Role          | Access                                                                                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-048-3, S-048-12 (403 on all `/api/admin/users/{id}/*` endpoints)                                                                                                                                                |
| teacher-owner | not applicable — course ownership grants no admin account-control access; see teacher                                                                                                                                 |
| co-teacher    | not applicable — co-teacher status grants no admin account-control access; see teacher                                                                                                                                |
| admin         | see S-048-1, S-048-2, S-048-3, S-048-4, S-048-5, S-048-6, S-048-7, S-048-8, S-048-9, S-048-10, S-048-11, S-048-13, S-048-14, S-048-15, S-048-16, S-048-17, S-048-18, S-048-19, S-048-20, S-048-21, S-048-22, S-048-23 |
| teacher       | see S-048-3, S-048-12 (403 on all `/api/admin/users/{id}/*` endpoints)                                                                                                                                                |
| anonymous     | see S-048-3, S-048-12 (401 on all `/api/admin/users/{id}/*` endpoints)                                                                                                                                                |

## Rules

- **BR-048-1:** `POST /api/admin/users/{id}/ban` runs `requireAdmin(req)` (`401`/`403`) → `id === admin.id` (`403`) → `adminBanSchema.parse` (`reason` 1..500 optional, `banExpiresIn` positive int optional) → `findUnique` (`404`) → `auth.api.banUser` (which sets `banned: true`, `banReason`, `banExpires` and deletes all target sessions in Redis) → `logAdminAction("user.ban")`. `DELETE /api/admin/users/{id}/ban` runs `requireAdmin` → `findUnique` (`404`) → `auth.api.unbanUser` → `logAdminAction("user.unban")`. Both are idempotent and neither blocks targeting another admin (`docs/auth.md:85`).
  Evidence:
  - endpoint: POST /api/admin/users/{id}/ban
  - endpoint: DELETE /api/admin/users/{id}/ban
  - code: src/app/api/admin/users/[id]/ban/route.ts#POST
  - code: src/app/api/admin/users/[id]/ban/route.ts#DELETE
  - code: src/lib/validation.ts#adminBanSchema
  - test: src/app/api/admin/users/[id]/ban/route.test.ts › POST /api/admin/users/[id]/ban › refuses to ban yourself (403)
  - test: src/app/api/admin/users/[id]/ban/route.test.ts › DELETE /api/admin/users/[id]/ban › lifts the ban
- **BR-048-2:** `PATCH /api/admin/users/{id}/role` runs `requireAdmin(req)` (`401`/`403`) → `adminSetRoleSchema.parse` (`"student" | "teacher"`, so `"admin"` cannot be assigned) → `id === admin.id` (`403`) → `findUnique` (`404`) → if `target.role === "admin"` and `adminCount <= 1` (`403` `"Cannot demote the last admin"` — practically unreachable because self-change is blocked first, so targeting another admin implies `adminCount >= 2`) → `auth.api.setRole` (updates DB + Redis session cache, without stamping `roleChosenAt`) → `logAdminAction("role.set", detail: { from, to })`. Setting the same role twice is idempotent.
  Evidence:
  - endpoint: PATCH /api/admin/users/{id}/role
  - code: src/app/api/admin/users/[id]/role/route.ts#PATCH
  - code: src/lib/validation.ts#adminSetRoleSchema
  - test: src/app/api/admin/users/[id]/role/route.test.ts › PATCH /api/admin/users/[id]/role › refuses changing your own role (403)
  - test: src/app/api/admin/users/[id]/role/route.test.ts › PATCH /api/admin/users/[id]/role › refuses demoting the last admin (403)
- **BR-048-3:** `POST /api/admin/users/{id}/sessions/revoke` runs `requireAdmin(req)` (`401`/`403`) → `revokeSessionBodySchema.parse` (`sessionId` min 1, max 200) → `findUnique` (`404`) → `auth.api.listUserSessions({ body: { userId: id } })` → finds `s.id === sessionId` (not found ⇒ `404` `"Session not found"`, no audit row) → `auth.api.revokeUserSession({ body: { sessionToken: found.token } })` → `logAdminAction("sessions.revoke", detail: { sessionId })` (`D-495`, `#113`). `AdminUserDetailPage` strips `token` before passing sessions to the client via `toClientSessions`. `POST /api/admin/users/{id}/sessions/revoke-all` runs `requireAdmin` → `id === admin.id` (`403`) → `findUnique` (`404`) → `auth.api.revokeUserSessions({ body: { userId: id } })` → `logAdminAction("sessions.revoke_all")`. Sessions live in Redis (`F-042`).
  Evidence:
  - endpoint: POST /api/admin/users/{id}/sessions/revoke
  - endpoint: POST /api/admin/users/{id}/sessions/revoke-all
  - code: src/app/api/admin/users/[id]/sessions/revoke/route.ts#POST
  - code: src/app/api/admin/users/[id]/sessions/revoke-all/route.ts#POST
  - code: src/app/admin/users/[id]/client-sessions.ts#toClientSessions
  - test: src/app/api/admin/users/[id]/sessions/revoke/route.test.ts › POST /api/admin/users/[id]/sessions/revoke › revokes the session matching sessionId for the target user and audits
  - test: src/app/api/admin/users/[id]/sessions/revoke/route.test.ts › POST /api/admin/users/[id]/sessions/revoke › returns 404 and revokes nothing when sessionId does not belong to {id}
  - test: src/app/admin/users/[id]/client-sessions.test.ts › toClientSessions (#113) › strips token, ipAddress, userId and keeps only id, userAgent, createdAt
  - test: src/app/api/admin/users/[id]/sessions/revoke-all/route.test.ts › POST /api/admin/users/[id]/sessions/revoke-all › refuses to revoke own sessions (403 guard matching ban route)
- **BR-048-4:** `POST /api/admin/users/{id}/reset-password` runs `requireAdmin(req)` (`401`/`403`) → `findUnique` (`404`, selecting `email` and `role`) → blocks another admin (`target.role === "admin" && id !== admin.id` throws `DomainError("CANNOT_RESET_ADMIN_PASSWORD", 403)`, `D-495`, `#110`; own account and non-admin targets remain allowed) → `auth.api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } })` (see F-041 BR-041-3) → `logAdminAction("password.reset")`. `UserActionsPanel` disables the Send password reset button when `user.role === "admin" && !isSelf`.
  Evidence:
  - decision: D-474
  - endpoint: POST /api/admin/users/{id}/reset-password
  - code: src/app/api/admin/users/[id]/reset-password/route.ts#POST
  - test: src/app/api/admin/users/[id]/reset-password/route.test.ts › POST /api/admin/users/[id]/reset-password › requests a reset email for the target
  - test: src/app/api/admin/users/[id]/reset-password/route.test.ts › POST /api/admin/users/[id]/reset-password › blocks sending a reset link for another admin with 403 CANNOT_RESET_ADMIN_PASSWORD
  - test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › disables email field and password reset button for another admin
- **BR-048-5:** `POST /api/admin/users/{id}/set-password` runs `requireAdmin(req)` (`401`/`403`) → `findUnique` (`404`) → if `target.role === "admin"` throws `DomainError("CANNOT_SET_ADMIN_PASSWORD", 403)` → generates 12-char `base64url` password (`generateDemoPassword`) → `auth.api.setUserPassword` (never touches `emailVerified`). If `!target.isDemo`, sets `mustChangePassword = true` and `tempPasswordExpiresAt = now + 7 days` (`tempPasswordExpiry`) and revokes all sessions via `auth.api.revokeUserSessions`; if `target.isDemo`, skips flags, expiry, and revocation. Logs `user.set_password` (`detail: { forcedChange, expiresAt, emailVerified }`, never logging the password) and returns `{ id, password, expiresAt }` once. Sign-in enforcement is in F-041 BR-041-4.
  Evidence:
  - decision: D-474
  - endpoint: POST /api/admin/users/{id}/set-password
  - code: src/app/api/admin/users/[id]/set-password/route.ts#POST
  - code: src/lib/temp-password.ts#tempPasswordExpiry
  - test: src/app/api/admin/users/[id]/set-password/route.test.ts › POST /api/admin/users/[id]/set-password › returns 403 CANNOT_SET_ADMIN_PASSWORD when target is an admin (including self)
  - test: src/app/api/admin/users/[id]/set-password/route.test.ts › POST /api/admin/users/[id]/set-password › for demo users, changes password without setting flags, expiry, or revoking sessions
  - test: src/app/api/admin/users/[id]/set-password/route.test.ts › POST /api/admin/users/[id]/set-password › logs audit detail without ever including the temporary password
- **BR-048-6:** `GET /api/admin/users/{id}/logins` runs `requireAdmin(req)` (`401`/`403`) → `findUnique` (`404`) → returns `stats` (`getUserDeviceStats`: 24h distinct `deviceCount24h`, `ipCount24h`, `limit` via `getLimitForTier(effTier, FEATURES.DEVICE_LIMIT)`, `tier`, `lastWarningAt`) and up to 200 `LoginEvent` rows from the last 30 days with `deviceShort` (`deviceId.slice(0, 6)`) and raw `ip`.
  Evidence:
  - endpoint: GET /api/admin/users/{id}/logins
  - code: src/app/api/admin/users/[id]/logins/route.ts#GET
  - code: src/lib/device-signal.ts#getUserDeviceStats
  - test: src/app/api/admin/users/[id]/logins/route.test.ts › GET /api/admin/users/[id]/logins › returns stats and 30-day login events on success with deviceShort instead of full deviceId
- **BR-048-7:** `POST /api/admin/users/{id}/login-warning` runs `requireAdmin(req)` (`401`/`403`) → `findUnique` (`404`) → `target.role === "admin"` (`409 admin.loginWarning.adminTarget`) → recent `AdminAuditLog` (`action: "user.login_warning"` within 24h → `409 admin.loginWarning.tooSoon`) → `getUserDeviceStats` (`deviceCount24h <= limit` → `409 admin.loginWarning.notOverLimit`) → `logAdminAction("user.login_warning")` → `sendEmail(loginWarningEmail(...))` → best-effort `createTransactionalNotification` (`reportError` on failure).
  Evidence:
  - endpoint: POST /api/admin/users/{id}/login-warning
  - code: src/app/api/admin/users/[id]/login-warning/route.ts#POST
  - test: src/app/api/admin/users/[id]/login-warning/route.test.ts › POST /api/admin/users/[id]/login-warning › returns 409 when a warning was already sent within 24 hours
  - test: src/app/api/admin/users/[id]/login-warning/route.test.ts › POST /api/admin/users/[id]/login-warning › still returns 200 and keeps the audit row when the in-app notification fails

## Scenarios

### S-048-1 Admin bans a user with optional reason and revokes their sessions

Role: admin
Given an `admin` on `/admin/users` (`UsersTable`) or `/admin/users/[id]` (`UserActionsPanel`, `!isSelf`)
When confirming ban (with or without a reason)
Then `POST /api/admin/users/{id}/ban` calls `auth.api.banUser` (marking `banned: true` and deleting Redis sessions), logs `user.ban`, and returns `200 { id, banned: true }` (repeated bans are idempotent)
Evidence:

- code: src/app/api/admin/users/[id]/ban/route.ts#POST
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/api/admin/users/[id]/ban/route.test.ts › POST /api/admin/users/[id]/ban › bans the target user
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › bans a user through the confirm dialog with a reason

### S-048-2 Admin unbans a user via DELETE /api/admin/users/{id}/ban

Role: admin
Given an `admin` clicking Unban on a banned user in `UsersTable` or `UserActionsPanel`
When `DELETE /api/admin/users/{id}/ban` runs
Then it calls `auth.api.unbanUser`, logs `user.unban`, and returns `200 { id, banned: false }`
Evidence:

- code: src/app/api/admin/users/[id]/ban/route.ts#DELETE
- test: src/app/api/admin/users/[id]/ban/route.test.ts › DELETE /api/admin/users/[id]/ban › lifts the ban
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › unbans a banned user

### S-048-3 Admin cannot ban self (403); non-admins/anonymous get 403/401; unknown id gets 404

Role: anonymous, student, teacher, admin
Given `POST /api/admin/users/{id}/ban` or `DELETE /api/admin/users/{id}/ban`
When called by `anonymous` (`401`), `student`/`teacher` (`403`), by an `admin` targeting self (`403` on `POST`), or with an unknown `id` (`404`)
Then the corresponding error status is returned without calling Better Auth
Evidence:

- code: src/app/api/admin/users/[id]/ban/route.ts#POST
- code: src/app/api/admin/users/[id]/ban/route.ts#DELETE
- test: src/app/api/admin/users/[id]/ban/route.test.ts › POST /api/admin/users/[id]/ban › refuses to ban yourself (403)
- test: src/app/api/admin/users/[id]/ban/route.test.ts › POST /api/admin/users/[id]/ban › maps a 403 from requireAdmin
- test: src/app/api/admin/users/[id]/ban/route.test.ts › POST /api/admin/users/[id]/ban › returns 404 when the target is missing

### S-048-4 Admin changes another user's role between student and teacher

Role: admin
Given an `admin` in `UserActionsPanel` (`!isSelf`) or calling `PATCH /api/admin/users/{id}/role`
When setting `role` to `"teacher"` or `"student"`
Then `PATCH /api/admin/users/{id}/role` calls `auth.api.setRole`, logs `role.set` with `{ from, to }`, and returns `200 { id, role }`
Evidence:

- code: src/app/api/admin/users/[id]/role/route.ts#PATCH
- test: src/app/api/admin/users/[id]/role/route.test.ts › PATCH /api/admin/users/[id]/role › promotes a student to teacher
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › promotes a student to teacher

### S-048-5 Admin cannot change own role, demote the last admin, or assign "admin"

Role: admin
Given an `admin` calling `PATCH /api/admin/users/{id}/role`
When `id === admin.id` (`403`), target is the last remaining `admin` (`403`), `role` is `"admin"` (`400`), or `id` does not exist (`404`)
Then the route rejects the request before calling `auth.api.setRole`
Evidence:

- code: src/app/api/admin/users/[id]/role/route.ts#PATCH
- code: src/lib/validation.ts#adminSetRoleSchema
- test: src/app/api/admin/users/[id]/role/route.test.ts › PATCH /api/admin/users/[id]/role › refuses changing your own role (403)
- test: src/app/api/admin/users/[id]/role/route.test.ts › PATCH /api/admin/users/[id]/role › refuses demoting the last admin (403)
- test: src/app/api/admin/users/[id]/role/route.test.ts › PATCH /api/admin/users/[id]/role › returns 400 on an invalid role (zod)

### S-048-6 Admin revokes a single session via POST /api/admin/users/{id}/sessions/revoke

Role: admin
Given an `admin` on `UserActionsPanel` (`devices` tab) or calling `POST /api/admin/users/{id}/sessions/revoke`
When submitting `{ sessionId }`
Then the route checks `requireAdmin`, validates `sessionId` (1..200 chars, `400` otherwise), verifies target user exists (`404` if missing), resolves `sessionId` against `auth.api.listUserSessions({ userId: id })`, calls `auth.api.revokeUserSession({ body: { sessionToken: found.token } })`, logs `sessions.revoke` with `detail: { sessionId }`, and returns `200 { id, revoked: true }` (`D-495`, `#113`)
Evidence:

- code: src/app/api/admin/users/[id]/sessions/revoke/route.ts#POST
- test: src/app/api/admin/users/[id]/sessions/revoke/route.test.ts › POST /api/admin/users/[id]/sessions/revoke › revokes the session matching sessionId for the target user and audits
- test: src/app/api/admin/users/[id]/sessions/revoke/route.test.ts › POST /api/admin/users/[id]/sessions/revoke › returns 400 when sessionId is missing or over 200 chars (zod)
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › revokes a session

### S-048-7 Admin revokes all sessions for another user (self blocked with 403)

Role: admin
Given an `admin` clicking Sign out all devices in `UserActionsPanel` (`devices` tab) or calling `POST /api/admin/users/{id}/sessions/revoke-all`
When the admin confirms revoking all sessions for another user (`id !== admin.id`) or targets self (`id === admin.id`)
Then for `id !== admin.id` it calls `auth.api.revokeUserSessions`, logs `sessions.revoke_all`, and returns `200 { id, revokedAll: true }`; for `id === admin.id`, the button is disabled and the API returns `403`
Evidence:

- code: src/app/api/admin/users/[id]/sessions/revoke-all/route.ts#POST
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/api/admin/users/[id]/sessions/revoke-all/route.test.ts › POST /api/admin/users/[id]/sessions/revoke-all › revokes all user sessions and logs admin action on success
- test: src/app/api/admin/users/[id]/sessions/revoke-all/route.test.ts › POST /api/admin/users/[id]/sessions/revoke-all › refuses to revoke own sessions (403 guard matching ban route)
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › devices and sign-ins tab (Task 12) › disables sign out all devices when isSelf

### S-048-8 Admin sends a password-reset email via POST /api/admin/users/{id}/reset-password (blocked for another admin)

Role: admin
Given an `admin` in `UsersTable` or `UserActionsPanel`
When clicking Send password reset for self or a non-admin user, or targeting another `admin` (`!isSelf`)
Then for self/non-admin `POST /api/admin/users/{id}/reset-password` calls `auth.api.requestPasswordReset` (F-041), logs `password.reset`, and returns `200 { id, sent: true }` (`404` when missing); for another `admin`, `UserActionsPanel` disables the button and the route rejects with `403 CANNOT_RESET_ADMIN_PASSWORD` (`D-495`, `#110`)
Evidence:

- code: src/app/api/admin/users/[id]/reset-password/route.ts#POST
- test: src/app/api/admin/users/[id]/reset-password/route.test.ts › POST /api/admin/users/[id]/reset-password › requests a reset email for the target
- test: src/app/api/admin/users/[id]/reset-password/route.test.ts › POST /api/admin/users/[id]/reset-password › blocks sending a reset link for another admin with 403 CANNOT_RESET_ADMIN_PASSWORD
- test: src/app/api/admin/users/[id]/reset-password/route.test.ts › POST /api/admin/users/[id]/reset-password › allows an admin to send a reset link for their own account
- test: src/app/api/admin/users/[id]/reset-password/route.test.ts › POST /api/admin/users/[id]/reset-password › returns 404 when the target is missing
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › sends a password reset email

### S-048-9 Admin issues a 7-day temporary password for a non-demo student or teacher

Role: admin
Given an `admin` on `UserActionsPanel` (`role !== "admin"`) opening `TempPasswordDialog`
When `emailVerified` is `true` (1-step confirm) or `false` (2-step confirm) and the admin confirms
Then `POST /api/admin/users/{id}/set-password` sets a 12-char password via `auth.api.setUserPassword` (without changing `emailVerified`), sets `mustChangePassword = true` and `tempPasswordExpiresAt = now + 7 days`, revokes all sessions, logs `user.set_password` without the password, and `TempPasswordDialog` displays the password once (sign-in gate in F-041)
Evidence:

- decision: D-474
- code: src/app/api/admin/users/[id]/set-password/route.ts#POST
- code: src/app/admin/users/[id]/TempPasswordDialog.tsx#TempPasswordDialog
- test: src/app/api/admin/users/[id]/set-password/route.test.ts › POST /api/admin/users/[id]/set-password › logs audit detail without ever including the temporary password
- test: src/app/admin/users/[id]/TempPasswordDialog.test.tsx › TempPasswordDialog › emailVerified=false: requires 2 warning steps before calling onConfirm, and Cancel never calls onConfirm
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › issues temporary password through the dialog and displays the password once

### S-048-10 Admin resets a demo account password without forced-change flags or session revocation

Role: admin
Given an `admin` calling `POST /api/admin/users/{id}/set-password` for a demo user (`isDemo: true`, `role !== "admin"`)
When the request runs
Then `auth.api.setUserPassword` updates the password, `mustChangePassword` and `tempPasswordExpiresAt` remain unset, existing sessions are not revoked, and `expiresAt: null` is returned
Evidence:

- decision: D-474
- code: src/app/api/admin/users/[id]/set-password/route.ts#POST
- test: src/app/api/admin/users/[id]/set-password/route.test.ts › POST /api/admin/users/[id]/set-password › for demo users, changes password without setting flags, expiry, or revoking sessions

### S-048-11 Setting a temporary password for an admin target returns 403 CANNOT_SET_ADMIN_PASSWORD

Role: admin
Given an `admin` calling `POST /api/admin/users/{id}/set-password` where `target.role === "admin"` (including self)
When the route checks `target.role`
Then it throws `403 CANNOT_SET_ADMIN_PASSWORD` (and `UserActionsPanel` hides the button when `user.role === "admin"`)
Evidence:

- decision: D-474
- code: src/app/api/admin/users/[id]/set-password/route.ts#POST
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/api/admin/users/[id]/set-password/route.test.ts › POST /api/admin/users/[id]/set-password › returns 403 CANNOT_SET_ADMIN_PASSWORD when target is an admin (including self)
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › renders Issue temporary password button for student/teacher, hides it for admin

### S-048-12 Non-admin or unauthenticated callers receive 403/401 on all account-control routes

Role: anonymous, student, teacher
Given an unauthenticated or non-admin caller requesting `/ban`, `/role`, `/sessions/revoke`, `/sessions/revoke-all`, `/reset-password`, `/set-password`, `/logins`, or `/login-warning`
When `requireAdmin(req)` runs first
Then every route returns `401` (anonymous) or `403` (`student`/`teacher`)
Evidence:

- code: src/app/api/admin/users/[id]/logins/route.ts#GET
- code: src/app/api/admin/users/[id]/login-warning/route.ts#POST
- code: src/app/api/admin/users/[id]/set-password/route.ts#POST
- test: src/app/api/admin/users/[id]/logins/route.test.ts › GET /api/admin/users/[id]/logins › rejects non-admin roles (403)
- test: src/app/api/admin/users/[id]/login-warning/route.test.ts › POST /api/admin/users/[id]/login-warning › rejects unauthenticated requests (401)
- test: src/app/api/admin/users/[id]/set-password/route.test.ts › POST /api/admin/users/[id]/set-password › maps a 401 and 403 from requireAdmin

### S-048-13 Admin views 30-day login history and 24h device stats on the devices tab

Role: admin
Given an `admin` opening `/admin/users/[id]?tab=devices` (`UserActionsPanel`)
When `GET /api/admin/users/{id}/logins` responds
Then the panel displays 24h device/IP counts against the user's tier `device_limit`, renders `LoginEvent` rows with `deviceShort` (6-char prefix), `formatIp` (`/64` for IPv6), and login method chips, and shows an over-limit warning box when `deviceCount24h > limit` (hiding Send warning for `admin` targets)
Evidence:

- code: src/app/api/admin/users/[id]/logins/route.ts#GET
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/api/admin/users/[id]/logins/route.test.ts › GET /api/admin/users/[id]/logins › returns stats and 30-day login events on success with deviceShort instead of full deviceId
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › devices and sign-ins tab (Task 12) › renders warning box and 2 buttons when deviceCount24h exceeds limit
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › devices and sign-ins tab (Task 12) › renders IPv6 with /64 and login method chips with correct labels

### S-048-14 Admin sends a login warning email and notification when user exceeds 24h device limit

Role: admin
Given a non-admin user with `deviceCount24h > limit` and no `user.login_warning` audit row in the last 24 hours
When the admin confirms Send warning in `UserActionsPanel`
Then `POST /api/admin/users/{id}/login-warning` logs `user.login_warning`, sends `loginWarningEmail`, creates a best-effort transactional notification (returning `200` even if notification creation fails), and reloads `/logins`
Evidence:

- code: src/app/api/admin/users/[id]/login-warning/route.ts#POST
- test: src/app/api/admin/users/[id]/login-warning/route.test.ts › POST /api/admin/users/[id]/login-warning › sends 1 email, 1 notification, and 1 audit log on success
- test: src/app/api/admin/users/[id]/login-warning/route.test.ts › POST /api/admin/users/[id]/login-warning › still returns 200 and keeps the audit row when the in-app notification fails

### S-048-15 Login warning returns 409 for admin target, 24h cooldown, or not over limit

Role: admin
Given an `admin` calling `POST /api/admin/users/{id}/login-warning`
When `target.role === "admin"`, a `user.login_warning` audit row exists within 24h, or `deviceCount24h <= limit`
Then the route returns `409` (`admin.loginWarning.adminTarget`, `admin.loginWarning.tooSoon`, or `admin.loginWarning.notOverLimit`), and `UserActionsPanel` renders the error inside the confirmation dialog
Evidence:

- code: src/app/api/admin/users/[id]/login-warning/route.ts#POST
- test: src/app/api/admin/users/[id]/login-warning/route.test.ts › POST /api/admin/users/[id]/login-warning › returns 409 when the target is an admin
- test: src/app/api/admin/users/[id]/login-warning/route.test.ts › POST /api/admin/users/[id]/login-warning › returns 409 when a warning was already sent within 24 hours
- test: src/app/api/admin/users/[id]/login-warning/route.test.ts › POST /api/admin/users/[id]/login-warning › returns 409 when deviceCount24h <= limit
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › devices and sign-ins tab (Task 12) › shows 409 error inside confirmation dialog and not as a toast

### S-048-16 Devices tab handles /logins 500 error with single-fetch retry

Role: admin
Given `GET /api/admin/users/{id}/logins` returning `500` when opening `?tab=devices`
When `UserActionsPanel` loads
Then it fetches once, renders an error state with a Retry button, and re-fetches on click
Evidence:

- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › devices and sign-ins tab (Task 12) › handles /logins 500 error: fetches only once, shows error and retry button, retries on click

### S-048-17 Admin demotes another admin via PATCH /api/admin/users/{id}/role

Role: admin
Given an `admin` viewing another `admin` (`!isSelf`) on `UserActionsPanel` or calling `PATCH /api/admin/users/{id}/role`
When clicking Make teacher or Make student (`UserActionsPanel` enables both buttons for non-self admin targets)
Then `PATCH /api/admin/users/{id}/role` sees `adminCount >= 2`, calls `auth.api.setRole`, logs `role.set`, and demotes the target admin
Evidence:

- code: src/app/api/admin/users/[id]/role/route.ts#PATCH
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel

### S-048-18 Expiring ban (banExpiresIn) auto-unbans on next sign-in

Role: admin
Given an `admin` calling `POST /api/admin/users/{id}/ban` with `banExpiresIn` (never sent by `UsersTable` or `UserActionsPanel`, which only issue permanent bans)
When the user next signs in after `banExpires < now`
Then Better Auth's `admin` plugin `session.create.before` (`node_modules/better-auth/dist/plugins/admin/admin.mjs:37-43`) clears `banned`, `banReason`, and `banExpires` and allows the sign-in
Evidence:

- code: src/app/api/admin/users/[id]/ban/route.ts#POST
- code: node_modules/better-auth/dist/plugins/admin/admin.mjs#admin

### S-048-19 Issuing a temporary password for a Google-only user creates a credential account

Role: admin
Given an `admin` calling `POST /api/admin/users/{id}/set-password` for a non-demo user with no `"credential"` `Account`
When `auth.api.setUserPassword` runs (`node_modules/better-auth/dist/plugins/admin/routes.mjs:846-852`)
Then Better Auth creates a `"credential"` `Account` with the hashed temporary password, sets `mustChangePassword = true` and `tempPasswordExpiresAt`, and revokes all sessions
Evidence:

- decision: D-474
- code: src/app/api/admin/users/[id]/set-password/route.ts#POST
- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#setUserPassword

### S-048-20 Login warning writes the 24h audit lock before sendEmail; failed send leaves lock active

Role: admin
Given an `admin` calling `POST /api/admin/users/{id}/login-warning` when `sendEmail` throws (`src/lib/email/index.ts` rethrows)
When the route executes `logAdminAction("user.login_warning")` before `await sendEmail(emailMsg)`
Then the route returns `500` with no email sent, while the `AdminAuditLog` row remains and triggers `409 admin.loginWarning.tooSoon` for the next 24 hours
Evidence:

- code: src/app/api/admin/users/[id]/login-warning/route.ts#POST
- code: src/lib/email/index.ts#sendEmail

### S-048-21 Unbanning an unbanned user is idempotent

Role: admin
Given an `admin` calling `DELETE /api/admin/users/{id}/ban` for a user with `banned: false`
When the route runs
Then `auth.api.unbanUser` succeeds, `user.unban` is logged, and `200 { id, banned: false }` is returned
Evidence:

- code: src/app/api/admin/users/[id]/ban/route.ts#DELETE

### S-048-22 Revoking a foreign sessionId returns 404 without revoking or auditing

Role: admin
Given an `admin` calling `POST /api/admin/users/{id}/sessions/revoke` with a `sessionId` belonging to another user (absent from `listUserSessions({ userId: id })`)
When the route checks `{id}`'s session list (`D-495`, `#113`)
Then it returns `404` (`"Session not found"`) without calling `auth.api.revokeUserSession` or `logAdminAction`
Evidence:

- code: src/app/api/admin/users/[id]/sessions/revoke/route.ts#POST
- test: src/app/api/admin/users/[id]/sessions/revoke/route.test.ts › POST /api/admin/users/[id]/sessions/revoke › returns 404 and revokes nothing when sessionId does not belong to {id}

### S-048-23 Active impersonation sessions appear in the devices tab

Role: admin
Given a user currently being impersonated (`Session.impersonatedBy` set)
When an `admin` opens `/admin/users/[id]` (`AdminUserDetailPage`)
Then `auth.api.listUserSessions` (`node_modules/better-auth/dist/plugins/admin/routes.mjs:433-443`) returns all sessions without filtering `impersonatedBy`, so impersonation sessions appear in the `devices` tab
Evidence:

- code: src/app/admin/users/[id]/page.tsx#AdminUserDetailPage
- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#listUserSessions

## Endpoints

| Method & Path                                  | Purpose                                                                |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| POST /api/admin/users/{id}/ban                 | Ban user (optional reason/expiry), revoke sessions, and audit          |
| DELETE /api/admin/users/{id}/ban               | Lift user ban and audit                                                |
| GET /api/admin/users/{id}/logins               | Read 24h device/IP stats and up to 200 `LoginEvent` rows (30 days)     |
| POST /api/admin/users/{id}/login-warning       | Send over-limit login warning email + notification (24h cooldown)      |
| POST /api/admin/users/{id}/reset-password      | Trigger Better Auth password-reset email (self or non-admin) and audit |
| POST /api/admin/users/{id}/set-password        | Issue 7-day temporary password (non-admin only) and audit              |
| PATCH /api/admin/users/{id}/role               | Set `student` \| `teacher` role (no self-change, no last-admin demote) |
| POST /api/admin/users/{id}/sessions/revoke     | Revoke one session by `sessionId` (verified against `{id}`) and audit  |
| POST /api/admin/users/{id}/sessions/revoke-all | Revoke all target user sessions (no self-revoke) and audit             |

## UI surfaces

- **admin:** `/admin/users` (`UsersTable` row menu: Save tier [domain 8], Send password reset [shown even for `isSelf`], Ban/Unban [hidden only for `isSelf`, shown for other admin targets]) and `/admin/users/[id]` (`UserActionsPanel`: role buttons disabled on `isSelf`/current role, Send password reset disabled when `user.role === "admin" && !isSelf`, Issue temporary password button hidden for `user.role === "admin"` opening `TempPasswordDialog`, `devices` tab showing active sessions + `LoginEvent` table + Send warning / Sign out all devices, `audit` tab showing latest 25 `AdminAuditLog` entries, and `Danger zone` Ban/Unban).
  Evidence:
  - code: src/app/admin/users/UsersTable.tsx#UsersTable
  - code: src/app/admin/users/useAdminUserActions.ts#useAdminUserActions
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
  - code: src/app/admin/users/[id]/TempPasswordDialog.tsx#TempPasswordDialog

## Data

- `User` (`role`, `banned`, `banReason`, `banExpires`, `mustChangePassword`, `tempPasswordExpiresAt`, `isDemo`, `emailVerified`)
- `Session` (Redis-only; linked via Better Auth session revocation, see F-042)
- `LoginEvent` (read here, owned by 7a F-040)
- `AdminAuditLog` (written here for `user.ban`, `user.unban`, `user.login_warning`, `password.reset`, `user.set_password`, `role.set`, `sessions.revoke`, `sessions.revoke_all`; owned by Platform ops)

## Open questions

None.
