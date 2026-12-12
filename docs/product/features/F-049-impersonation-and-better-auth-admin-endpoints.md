# F-049 Impersonation & Unwrapped Better Auth Admin Endpoints

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

Better Auth's `admin()` plugin exposes `/api/auth/admin/impersonate-user` and `/api/auth/admin/stop-impersonating` directly through `/api/auth/[...all]` (`node_modules/better-auth/dist/plugins/admin/routes.mjs`). Admins start impersonation from `/admin/users/[id]` (`UserActionsPanel`, disabled for `isSelf` or `user.role === "admin"`, calling `authClient.admin.impersonateUser` and navigating to `/courses`), and stop via the global `ImpersonationBanner` (mounted in `Providers`, calling `authClient.admin.stopImpersonating` and navigating to `/admin/users`). Server-side `hooks.after` in `src/lib/auth-server.ts` calls `recordImpersonationAudit` (`src/lib/impersonation-audit.ts`, `D-466` / `R-13`) to write `impersonate.start` and `impersonate.stop` (`targetInferred: true`) into `AdminAuditLog`. `getAuthContext` and `getCurrentUser` expose `impersonatedBy`, force `forcePasswordChange: false`, course-tree/content writes log `impersonatorId` via `recordCourseEdit`, QR device-link approval blocks impersonated sessions (`403`), and `session.create.after` still runs device-limit eviction (F-042 S-042-7). Additionally, Better Auth's `admin()` plugin mounts 15 `/api/auth/admin/*` endpoints; any endpoint called directly bypasses our `/api/admin/users/*` wrappers' extra rules (`OQ-049-1`).

## Roles

| Role          | Access                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------- |
| student       | see S-049-5, S-049-6 (may be impersonated; cannot start impersonation or call `/api/auth/admin/*`) |
| teacher-owner | see S-049-7 (when impersonated, `CourseEditLog` records `impersonatorId`)                          |
| co-teacher    | see S-049-7 (when impersonated, `CourseEditLog` records `impersonatorId`)                          |
| admin         | see S-049-1, S-049-2, S-049-3, S-049-4, S-049-8, S-049-9                                           |
| teacher       | see S-049-5, S-049-6 (may be impersonated; cannot start impersonation or call `/api/auth/admin/*`) |
| anonymous     | see S-049-8 (401 on `/api/auth/admin/*`)                                                           |

## Rules

- **BR-049-1:** The Better Auth impersonate endpoint (`/api/auth/admin/impersonate-user`, `node_modules/better-auth/dist/plugins/admin/routes.mjs:570-625`) requires an `admin` session (`adminMiddleware` + `user: ["impersonate"]`), returns `404` when target is missing, blocks impersonating an admin (`403 YOU_CANNOT_IMPERSONATE_ADMINS` unless `allowImpersonatingAdmins` is set — unset here), creates a 1-hour (`3600s`) session with `impersonatedBy = admin.id`, saves the original admin token in a signed `admin_session` cookie, and sets the impersonation session cookie. Device-limit eviction still runs on this session creation (see F-042 S-042-7), while `decideTempPasswordSession`, `recordLoginEvent`, and `demoTeacherTierPatch` skip when `impersonatedBy` is set.
  Evidence:
  - decision: D-466
  - decision: D-470
  - decision: D-474
  - code: node_modules/better-auth/dist/plugins/admin/routes.mjs#impersonateUser
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not record LoginEvent or log sign-in for admin-impersonated session
  - test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not stamp an impersonated demo teacher session
- **BR-049-2:** The Better Auth stop-impersonating endpoint (`/api/auth/admin/stop-impersonating`, `node_modules/better-auth/dist/plugins/admin/routes.mjs:641-663`) requires an active session with `impersonatedBy` (`400` otherwise), validates the signed `admin_session` cookie, deletes the impersonation session, restores the admin session cookie, and expires `admin_session`.
  Evidence:
  - code: node_modules/better-auth/dist/plugins/admin/routes.mjs#stopImpersonating
  - code: src/components/ImpersonationBanner/index.tsx#ImpersonationBanner
- **BR-049-3:** `src/lib/auth-server.ts` `hooks.after` calls `recordImpersonationAudit(ctx)` (`src/lib/impersonation-audit.ts`, `D-466` / `R-13`), which best-effort writes `AdminAuditLog` rows on `/admin/impersonate-user` (`action: "impersonate.start"`, `targetId`, `targetLabel`) and `/admin/stop-impersonating` (`action: "impersonate.stop"`, inferring target from the admin's latest `impersonate.start` row with `detail: { targetInferred: true }`), swallowing and reporting errors via `reportError`.
  Evidence:
  - decision: D-466
  - code: src/lib/impersonation-audit.ts#recordImpersonationAudit
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records impersonate.start from the impersonate-user result
  - test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records impersonate.stop using the admin's latest start row
- **BR-049-4:** `getAuthContext` and `getCurrentUser` (`src/lib/auth.ts`) populate `user.impersonatedBy` from `session.session.impersonatedBy` (`string | null`) and force `forcePasswordChange: false` when `impersonatedBy` is non-null (so an admin impersonating a user with an active temp-password flag is never trapped in `/onboarding/password`).
  Evidence:
  - decision: D-474
  - code: src/lib/auth.ts#getAuthContext
  - code: src/lib/auth.ts#getCurrentUser
  - test: src/lib/auth.test.ts › getAuthContext › sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true
  - test: src/lib/auth.test.ts › getAuthContext › populates impersonatedBy from session when impersonated
- **BR-049-5:** During impersonation: `POST /api/device-link/{requestId}/approve` rejects with `403` (F-043 BR-043-3); `recordCourseEdit` (`src/lib/course-edit-log.ts`, F-024) records `impersonatorId: actor.impersonatedBy ?? null` across course, module, section, lesson, quiz, assignment, attachment, certificate, proctor, share, and backup-restore routes (hidden from co-teachers, visible to owners/admins per `D-476`); and `access.log` records `impBy` (`D-462`).
  Evidence:
  - decision: D-462
  - decision: D-464
  - decision: D-476
  - code: src/lib/course-edit-log.ts#recordCourseEdit
  - code: src/app/api/device-link/[requestId]/approve/route.ts#POST
- **BR-049-6:** Better Auth's `admin()` plugin (`node_modules/better-auth/dist/plugins/admin/routes.mjs`) exposes 15 `/api/auth/admin/*` endpoints directly on `/api/auth/[...all]`: 5 unwrapped (`/admin/list-users`, `/admin/get-user`, `/admin/create-user`, `/admin/list-user-sessions`, `/admin/has-permission`), 8 wrapped by `/api/admin/users/*` yet still directly reachable (`/admin/set-role`, `/admin/update-user`, `/admin/ban-user`, `/admin/unban-user`, `/admin/revoke-user-session`, `/admin/revoke-user-sessions`, `/admin/remove-user`, `/admin/set-user-password`), plus `/admin/impersonate-user` and `/admin/stop-impersonating`. Calling any of the 8 wrapped endpoints directly via `/api/auth/admin/*` bypasses our `AdminAuditLog` writes, and additionally bypasses `adminSetRoleSchema` + last-admin demotion guard (`/admin/set-role` allows setting `"admin"` or demoting the last admin), `adminUpdateUserSchema` (`/admin/update-user`), and `CANNOT_SET_ADMIN_PASSWORD` + `mustChangePassword` + session revocation (`/admin/set-user-password`) (`OQ-049-1`).
  Evidence:
  - code: node_modules/better-auth/dist/plugins/admin/routes.mjs#setRole
  - code: node_modules/better-auth/dist/plugins/admin/routes.mjs#setUserPassword
  - code: src/lib/auth-server.ts#auth

## Scenarios

### S-049-1 Admin starts impersonation from UserActionsPanel and navigates to /courses

Role: admin
Given an `admin` viewing a non-admin user (`!isSelf && user.role !== "admin"`) on `/admin/users/[id]` (`UserActionsPanel`)
When the admin clicks Impersonate and confirms in the dialog
Then `authClient.admin.impersonateUser({ userId: user.id })` creates the impersonation session, `recordImpersonationAudit` writes `impersonate.start` in `AdminAuditLog`, and `UserActionsPanel` navigates to `/courses` (on error, surfaces the error without navigating)
Evidence:

- decision: D-466
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- code: src/lib/impersonation-audit.ts#recordImpersonationAudit
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › impersonates the user after confirming, then navigates (audit is server-side)
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › surfaces a resolved impersonation error instead of navigating
- test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records impersonate.start from the impersonate-user result

### S-049-2 Admin cannot impersonate self or another admin

Role: admin
Given an `admin` viewing self (`isSelf`) or another `admin` (`user.role === "admin"`) in `UserActionsPanel`, or calling `/api/auth/admin/impersonate-user` for an admin target
When `UserActionsPanel` renders or Better Auth's `impersonateUser` runs
Then the Impersonate button is disabled in `UserActionsPanel`, and Better Auth returns `403 YOU_CANNOT_IMPERSONATE_ADMINS`
Evidence:

- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#impersonateUser

### S-049-3 Global ImpersonationBanner appears while impersonating and stops impersonation

Role: admin
Given an `admin` holding an active impersonation session (`session.impersonatedBy` set)
When `Providers` renders `ImpersonationBanner` and the admin clicks Stop
Then `ImpersonationBanner` disables the button (staying disabled after resolution while navigating), calls `authClient.admin.stopImpersonating()`, `recordImpersonationAudit` logs `impersonate.stop` (`detail: { targetInferred: true }`), and the browser navigates to `/admin/users`
Evidence:

- decision: D-347
- decision: D-466
- code: src/app/Providers.tsx#Providers
- code: src/components/ImpersonationBanner/index.tsx#ImpersonationBanner
- code: src/lib/impersonation-audit.ts#recordImpersonationAudit
- test: src/components/ImpersonationBanner/index.test.tsx › ImpersonationBanner › stops impersonating and returns to the admin console
- test: src/components/ImpersonationBanner/index.test.tsx › ImpersonationBanner › stays disabled after the request resolves, because navigation is still pending
- test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records impersonate.stop using the admin's latest start row

### S-049-4 ImpersonationBanner renders nothing for normal sessions and recovers on stop failure

Role: admin
Given a non-impersonated session, or an impersonated session where `stopImpersonating()` rejects
When `ImpersonationBanner` renders or fails to stop
Then it renders `null` when `impersonatedBy` is absent, and re-enables Stop if `stopImpersonating()` throws
Evidence:

- code: src/components/ImpersonationBanner/index.tsx#ImpersonationBanner
- test: src/components/ImpersonationBanner/index.test.tsx › ImpersonationBanner › renders nothing when not impersonating

### S-049-5 Impersonation skips LoginEvent, demo first-login Ultra clock, and forced password change

Role: student, teacher
Given an impersonated session created for a `student` or `teacher` (including a `demo` teacher or a user with `mustChangePassword: true`)
When `session.create.after`, `getAuthContext`, or `AuthGuard` runs
Then `LoginEvent` is not recorded, `demoFirstLoginAt` / `demoTeacherTierPatch` are not triggered, `forcePasswordChange` is forced `false`, and device-limit eviction still runs per F-042 S-042-7
Evidence:

- decision: D-470
- decision: D-474
- code: src/lib/auth-server.ts#auth
- code: src/lib/auth.ts#getAuthContext
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not record LoginEvent or log sign-in for admin-impersonated session
- test: src/lib/auth-server.test.ts › databaseHooks.session.create.after — per-tier device-session eviction › does not stamp an impersonated demo teacher session
- test: src/lib/auth.test.ts › getAuthContext › sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true

### S-049-6 Impersonated session cannot approve a QR device-link request

Role: student, teacher
Given an impersonated session (`impersonatedBy` set)
When calling `POST /api/device-link/{requestId}/approve`
Then the route rejects with `403` (see F-043 S-043-9)
Evidence:

- decision: D-464
- code: src/app/api/device-link/[requestId]/approve/route.ts#POST

### S-049-7 Course-tree edits made while impersonating record impersonatorId in CourseEditLog

Role: teacher-owner, co-teacher
Given an admin impersonating a `teacher-owner` or `co-teacher` (`user.impersonatedBy` set)
When a course, module, section, lesson, quiz, assignment, attachment, certificate, proctor, share, or restore write runs
Then `recordCourseEdit` persists `impersonatorId = actor.impersonatedBy` in `CourseEditLog` (F-024)
Evidence:

- decision: D-476
- code: src/lib/course-edit-log.ts#recordCourseEdit
- code: src/app/api/courses/[id]/route.ts#PATCH

### S-049-8 Non-admin and anonymous callers are rejected on /api/auth/admin/*

Role: anonymous
Given an unauthenticated caller requesting `/api/auth/admin/impersonate-user` (or any `/api/auth/admin/*` endpoint)
When Better Auth's `adminMiddleware` runs
Then it rejects with `401` (and `403` for non-admin roles)
Evidence:

- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#impersonateUser

### S-049-9 Unwrapped Better Auth /api/auth/admin/* endpoints bypass app audit and guardrails

Role: admin
Given an `admin` calling `/api/auth/admin/set-role`, `/api/auth/admin/set-user-password`, `/api/auth/admin/ban-user`, `/api/auth/admin/remove-user`, or `/api/auth/admin/update-user` directly
When Better Auth handles the request
Then it executes without writing `AdminAuditLog`, without `CANNOT_SET_ADMIN_PASSWORD` / `mustChangePassword` / session revocation, and without the `adminSetRoleSchema` / last-admin demotion guard (`OQ-049-1`)
Evidence:

- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#setRole
- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#setUserPassword

## Endpoints

None — uses Better Auth's `/api/auth/admin/*` routes mounted via `/api/auth/[...all]` (outside `docs/api/permission-matrix.json`).

## UI surfaces

- **admin:** `UserActionsPanel` on `/admin/users/[id]` renders the Impersonate button (disabled when `isSelf || user.role === "admin"`) and confirmation dialog; `ImpersonationBanner` mounted globally in `Providers` (`src/app/Providers.tsx`) renders a warning bar with Stop whenever `session.impersonatedBy` is set.
  Evidence:
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
  - code: src/app/Providers.tsx#Providers
  - code: src/components/ImpersonationBanner/index.tsx#ImpersonationBanner

## Data

- `Session` (Redis-only, `impersonatedBy`; owned by 7a F-042)
- `AdminAuditLog` (written here for `impersonate.start` and `impersonate.stop`; owned by Platform ops)
- `CourseEditLog` (`impersonatorId`; owned by Catalog & content F-024)

## Open questions

- **OQ-049-1:** Better Auth's `admin()` plugin mounts all 15 `/api/auth/admin/*` endpoints directly on `/api/auth/[...all]`, so an admin calling `/api/auth/admin/set-role`, `/set-user-password`, `/ban-user`, `/unban-user`, `/remove-user`, `/update-user`, `/revoke-user-session`, `/revoke-user-sessions`, `/create-user`, or `/list-users` directly bypasses `AdminAuditLog`, the last-admin demotion guard, `adminSetRoleSchema`, `CANNOT_SET_ADMIN_PASSWORD` + `mustChangePassword`, and `adminUpdateUserSchema` (`docs/auth.md` §3).
