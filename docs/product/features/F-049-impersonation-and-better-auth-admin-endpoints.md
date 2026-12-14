# F-049 Impersonation & Unwrapped Better Auth Admin Endpoints

Domain: Identity & auth
Status: as-is (verified 2026-12-14)

## Summary

Better Auth's `admin()` plugin exposes `/api/auth/admin/impersonate-user` and `/api/auth/admin/stop-impersonating` directly through `/api/auth/[...all]` (`node_modules/better-auth/dist/plugins/admin/routes.mjs`). Admins start impersonation from `/admin/users/[id]` (`UserActionsPanel`, disabled for `isSelf` or `user.role === "admin"`, calling `authClient.admin.impersonateUser` and navigating to `/courses`), and stop via the global `ImpersonationBanner` (mounted in `Providers`, calling `authClient.admin.stopImpersonating` and navigating to `/admin/users`). Server-side `hooks.after` in `src/lib/auth-server.ts` calls `recordImpersonationAudit` (`src/lib/impersonation-audit.ts`, `D-466` / `R-13`) to write `impersonate.start` and `impersonate.stop` (`targetInferred: true`) into `AdminAuditLog`. `getAuthContext` and `getCurrentUser` expose `impersonatedBy`, force `forcePasswordChange: false`, course-tree/content writes log `impersonatorId` via `recordCourseEdit`, QR device-link approval blocks impersonated sessions (`403`), and `session.create.after` still runs device-limit eviction (F-042 S-042-7). The other 13 `/api/auth/admin/*` endpoints mounted by `admin()` are disabled over HTTP via `DISABLED_AUTH_PATHS` (`404`, `D-495`, `#114`), while our audited `/api/admin/users/*` routes and RSCs continue to call `auth.api.*` in process.

## Roles

| Role          | Access                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| student       | see S-049-5, S-049-6, S-049-15 (may be impersonated; cannot start impersonation or use admin mutations) |
| teacher-owner | see S-049-7 (when impersonated, `CourseEditLog` records `impersonatorId`)                               |
| co-teacher    | see S-049-7 (when impersonated, `CourseEditLog` records `impersonatorId`)                               |
| admin         | see S-049-1, S-049-2, S-049-3, S-049-4, S-049-9, S-049-10, S-049-11, S-049-12, S-049-13, S-049-14       |
| teacher       | see S-049-5, S-049-6, S-049-15 (may be impersonated; cannot start impersonation or use admin mutations) |
| anonymous     | see S-049-8 (401 on `/api/auth/admin/impersonate-user` and `/api/auth/admin/stop-impersonating`)        |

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
- **BR-049-5:** During impersonation: `POST /api/device-link/{requestId}/approve` rejects with `403` (F-043 BR-043-3); `recordCourseEdit` (`src/lib/course-edit-log.ts`, F-024) records `impersonatorId: actor.impersonatedBy ?? null` across course, module, section, lesson, quiz, assignment, attachment, certificate, proctor, share, and backup-restore routes (per F-024 BR-024-3, `impersonator: { id, name }` is returned only when `viewerIsAdmin` is `true`, `teacher-owner` sees only `impersonated: true`, and `co-teacher` receives `403`, `D-476`); and `access.log` records `impBy` (`D-462`).
  Evidence:
  - decision: D-462
  - decision: D-464
  - decision: D-476
  - code: src/lib/course-edit-log.ts#recordCourseEdit
  - code: src/lib/course-edit-log.ts#listCourseEditLog
  - code: src/app/api/device-link/[requestId]/approve/route.ts#POST
- **BR-049-6:** Better Auth's `admin()` plugin (`node_modules/better-auth/dist/plugins/admin/routes.mjs`) defines 15 `/api/auth/admin/*` endpoints, of which 13 (`/admin/ban-user`, `/admin/create-user`, `/admin/get-user`, `/admin/has-permission`, `/admin/list-user-sessions`, `/admin/list-users`, `/admin/remove-user`, `/admin/revoke-user-session`, `/admin/revoke-user-sessions`, `/admin/set-role`, `/admin/set-user-password`, `/admin/unban-user`, `/admin/update-user`) are disabled over HTTP via `DISABLED_AUTH_PATHS` (`404` in Better Auth's `onRequest` router, `D-495`, `#114`), leaving only `/admin/impersonate-user` and `/admin/stop-impersonating` reachable over HTTP. Our audited `/api/admin/users/*` routes and RSCs call `auth.api.*` in process, which does not pass through the HTTP router.
  Evidence:
  - code: src/lib/auth-server.ts#DISABLED_AUTH_PATHS
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › DISABLED_AUTH_PATHS (#114, #100, #109) › pins DISABLED_AUTH_PATHS to 15 unique paths
  - test: src/lib/auth-server.test.ts › DISABLED_AUTH_PATHS (#114, #100, #109) › keeps /admin/impersonate-user and /admin/stop-impersonating enabled (!== 404)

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

### S-049-5 Impersonation skips LoginEvent, demo first-login clock, and forced password change (linked to 7a)

Role: student, teacher
Given an impersonated session created for a `student` or `teacher`
When `session.create.after`, `getAuthContext`, or `AuthGuard` runs
Then `LoginEvent` and `demoFirstLoginAt` are skipped (F-040 S-040-9), `forcePasswordChange` is forced `false` (F-041 BR-041-4), and device-limit eviction still runs (F-042 S-042-7)
Evidence:

- decision: D-470
- decision: D-474
- code: src/lib/auth-server.ts#auth
- code: src/lib/auth.ts#getAuthContext
- test: src/lib/auth.test.ts › getAuthContext › sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true

### S-049-6 Impersonated session cannot approve a QR device-link request

Role: student, teacher
Given an impersonated session (`impersonatedBy` set)
When calling `POST /api/device-link/{requestId}/approve`
Then the route rejects with `403` (see F-043 S-043-7)
Evidence:

- decision: D-464
- code: src/app/api/device-link/[requestId]/approve/route.ts#POST

### S-049-7 Course-tree edits made while impersonating record impersonatorId in CourseEditLog

Role: teacher-owner, co-teacher
Given an admin impersonating a `teacher-owner` or `co-teacher` (`user.impersonatedBy` set)
When a course, module, section, lesson, quiz, assignment, attachment, certificate, proctor, share, or restore write runs
Then `recordCourseEdit` persists `impersonatorId = actor.impersonatedBy` in `CourseEditLog`, visible only to `admin` viewers while `teacher-owner` sees `impersonated: true` and `co-teacher` gets `403` (F-024 BR-024-3)
Evidence:

- decision: D-476
- code: src/lib/course-edit-log.ts#recordCourseEdit
- code: src/lib/course-edit-log.ts#listCourseEditLog
- code: src/app/api/courses/[id]/route.ts#PATCH

### S-049-8 Unauthenticated callers are rejected with 401 on /api/auth/admin/*

Role: anonymous
Given an unauthenticated caller requesting `/api/auth/admin/impersonate-user` or `/api/auth/admin/stop-impersonating`
When Better Auth's `adminMiddleware` or `getSessionFromCtx` runs (`node_modules/better-auth/dist/plugins/admin/routes.mjs:645-647`)
Then it rejects with `401` (note: a signed-in non-admin receives `403` on `adminMiddleware` endpoints, while `/admin/stop-impersonating` returns `400` to any signed-in user who is not impersonating)
Evidence:

- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#impersonateUser
- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#stopImpersonating

### S-049-9 Direct Better Auth /api/auth/admin/* non-impersonation endpoints return 404 over HTTP

Role: admin
Given the 13 non-impersonation `/admin/*` endpoints are in `DISABLED_AUTH_PATHS` (`src/lib/auth-server.ts`, `D-495`, `#114`)
When an `admin` calls `/api/auth/admin/update-user`, `/set-role`, `/set-user-password`, `/ban-user`, `/remove-user`, or any of the other disabled admin endpoints over HTTP
Then Better Auth's router `onRequest` returns `404`, forcing all mutations through our audited `/api/admin/users/*` routes
Evidence:

- code: src/lib/auth-server.ts#DISABLED_AUTH_PATHS
- code: src/lib/auth-server.ts#auth
- test: src/lib/auth-server.test.ts › DISABLED_AUTH_PATHS (#114, #100, #109) › pins DISABLED_AUTH_PATHS to 15 unique paths

### S-049-10 Impersonating a banned user fails with 403 BANNED_USER

Role: admin
Given an `admin` calling `/api/auth/admin/impersonate-user` targeting a user with `banned: true`
When `internalAdapter.createSession` triggers `admin` plugin `session.create.before` (`node_modules/better-auth/dist/plugins/admin/admin.mjs:33-52`)
Then Better Auth throws `403 BANNED_USER` and no impersonation session is created
Evidence:

- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#impersonateUser
- code: node_modules/better-auth/dist/plugins/admin/admin.mjs#admin

### S-049-11 Impersonation session expiring after 1 hour writes no impersonate.stop row

Role: admin
Given an `admin` whose 1-hour (`3600s`) impersonation session expires without clicking Stop
When the session is evicted or expires naturally
Then `recordImpersonationAudit` is never invoked for `/admin/stop-impersonating`, leaving an `impersonate.start` row with no matching `impersonate.stop`
Evidence:

- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#impersonateUser
- code: src/lib/impersonation-audit.ts#recordImpersonationAudit

### S-049-12 Calling stop-impersonating without the admin_session cookie returns 500

Role: admin
Given an impersonated session whose `admin_session` cookie is missing or invalid
When calling `POST` to `/api/auth/admin/stop-impersonating` (`node_modules/better-auth/dist/plugins/admin/routes.mjs:652`)
Then Better Auth throws `500` (`"Failed to find admin session"`)
Evidence:

- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#stopImpersonating

### S-049-13 ImpersonationBanner treats a resolved { error } from stopImpersonating as success

Role: admin
Given `authClient` configured without `throw: true` (`src/lib/auth-client.ts`) and `ImpersonationBanner` clicking Stop
When `authClient.admin.stopImpersonating()` resolves with `{ data: null, error }` instead of rejecting
Then `ImpersonationBanner` does not inspect `error` and navigates to `/admin/users` while still impersonating
Evidence:

- code: src/components/ImpersonationBanner/index.tsx#ImpersonationBanner
- code: src/lib/auth-client.ts#authClient

### S-049-14 /admin/* pages are unreachable while impersonating

Role: admin
Given an `admin` actively impersonating a `student` or `teacher`
When navigating to `/admin/*` (`AdminLayout` wrapping `AuthGuard roles={["admin"]}`)
Then `AuthGuard` evaluates the impersonated user's role (`student` or `teacher`) and redirects to `/courses`
Evidence:

- code: src/app/admin/layout.tsx#AdminLayout
- code: src/components/AuthGuard/index.tsx#AuthGuard

### S-049-15 Writes outside the course tree during impersonation carry no impersonatorId or AdminAuditLog

Role: student, teacher
Given an `admin` impersonating a `student` or `teacher`
When performing writes outside the course tree (profile, avatar, role switch, enrollments, orders)
Then those mutations succeed with no `impersonatorId` and no `AdminAuditLog` row; only the access-log `impBy` field (`D-462`) shows it
Evidence:

- code: src/lib/auth.ts#getAuthContext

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

- **OQ-049-2:** `docs/auth.md:95-98` states that the UI records `impersonate.start` via `POST` to `/api/admin/audit`, whereas no `/api/admin/audit` route exists (`src/app/api/admin/` has only `audit-logs`) and impersonation is audited server-side in `hooks.after` (`src/lib/impersonation-audit.ts`). Tracked in #115.
