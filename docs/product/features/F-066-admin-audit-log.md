# F-066 Admin Audit Log

Domain: Platform ops
Status: as-is (verified 2026-12-13)

## Summary

`AdminAuditLog` is an append-only, denormalized audit trail (`actorId`, `actorEmail`, `resource`, `targetId`, `targetLabel`, `action`, `detail`, `createdAt`) with no Prisma foreign-key relations so entries survive deletion of the actor, target user, or course (`D-42`, `D-156`, `docs/legal-compliance.md` §2.2). Thirty-two non-test source files write to it: 30 call `logAdminAction` (29 route files plus `src/lib/impersonation-audit.ts`; best-effort — logs an `info` event to `app.log`, swallows DB write failures via `reportError` so the underlying mutation stays committed, and types `action`/`resource` against `ADMIN_AUDIT_ACTIONS`/`ADMIN_AUDIT_RESOURCES`), and 2 (`PATCH /api/admin/certificates/{code}/revoke` via `prisma.adminAuditLog.create` inside an array `prisma.$transaction([...])`, and `acceptOwnerTransfer` in `src/lib/owner-transfer.ts` via `tx.adminAuditLog.create`) write transactionally. The mutating `/api/auth/admin/*` endpoints listed in `OQ-049-1` (`set-role`, `set-user-password`, `ban-user`, `unban-user`, `remove-user`, `update-user`, `revoke-user-session(s)`, `create-user`) skip `AdminAuditLog` (#114, see `F-049`); `impersonate-user` / `stop-impersonating` are audited by the after-hook below. Server-side Better Auth after-hooks (`recordImpersonationAudit`, `D-466`, closing `R-13`) record `impersonate.start` and `impersonate.stop` (inferring the stop target from the admin's latest start row with `detail: { targetInferred: true }`). Admins query the trail via `GET /api/admin/audit-logs` and view it on `/admin/audits`, `/admin` (top 5 recent actions), and `/admin/users/[id]` (top 25 rows where `targetId = id`).

## Roles

| Role          | Access                                                                                                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-066-3 (`403` on `GET /api/admin/audit-logs`; redirected by `<AuthGuard roles={["admin"]}>` on `/admin/audits`)                                                                               |
| teacher-owner | see S-066-3, S-066-12 (`403` on `GET /api/admin/audit-logs`; course share/transfer/backup/class-reset actions write audit rows)                                                                    |
| co-teacher    | see S-066-3, S-066-12 (`403` on `GET /api/admin/audit-logs`; class progress reset writes `class.progress.reset` via `logAdminAction`)                                                              |
| admin         | see S-066-1, S-066-2, S-066-3, S-066-4, S-066-5, S-066-6, S-066-7, S-066-8, S-066-9, S-066-10, S-066-11, S-066-12, S-066-14, S-066-15, S-066-16 (`403` while impersonating a non-admin in S-066-3) |
| teacher       | see S-066-3 (`403` on `GET /api/admin/audit-logs`; redirected by `<AuthGuard roles={["admin"]}>` on `/admin/audits`)                                                                               |
| anonymous     | see S-066-3, S-066-13 (`401` on `GET /api/admin/audit-logs`; VietQR webhook writes `order.auto-activate` with `vietqr-webhook@system`)                                                             |

## Rules

- **BR-066-1:** `GET /api/admin/audit-logs` calls `requireAdmin(req)` (`401` when unauthenticated/banned, `403` when `user.role !== "admin"` — including while an admin is impersonating a non-admin user), parses query params via `adminAuditLogsQuerySchema` (`page >= 1` default `1`, `pageSize` `1..100` default `10`, `action` CSV filtered against `ADMIN_AUDIT_ACTIONS`, `resource` CSV filtered against `ADMIN_AUDIT_RESOURCES`, `actor` case-insensitive substring on `actorEmail`, `from`/`to` ISO bounds on `createdAt`), and returns `200 { logs, total }` ordered by `createdAt DESC`.
  Evidence:
  - decision: D-156
  - decision: D-300
  - endpoint: GET /api/admin/audit-logs
  - code: src/app/api/admin/audit-logs/route.ts#GET
  - code: src/lib/auth.ts#requireAdmin
  - code: src/lib/validation.ts#adminAuditLogsQuerySchema
  - test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs › returns { logs, total } for an admin
- **BR-066-2:** `logAdminAction` is best-effort: it emits `logEvent("info", "admin", params.action, { resource, targetId? })` to `app.log`, writes `AdminAuditLog` (`Prisma.JsonNull` when `detail` is omitted), and catches any DB error via `reportError` so a failed audit write never rolls back or fails the caller's response.
  Evidence:
  - decision: D-42
  - code: src/lib/admin-audit.ts#logAdminAction
  - test: src/lib/admin-audit.test.ts › logAdminAction › swallows a write failure and reports it via reportError instead of throwing
  - test: src/lib/admin-audit.test.ts › logAdminAction › emits logEvent to app.log with action, resource, and targetId
- **BR-066-3:** `ADMIN_AUDIT_ACTIONS` (46 actions) and `ADMIN_AUDIT_RESOURCES` (13 resources) are the compile-time catalog for `logAdminAction` and the `/admin/audits` filter dropdown; transactional writers call `prisma.adminAuditLog.create` inside array `prisma.$transaction([...])` (`PATCH /api/admin/certificates/{code}/revoke`) or `tx.adminAuditLog.create` (`acceptOwnerTransfer` in `src/lib/owner-transfer.ts`). The mutating `/api/auth/admin/*` endpoints listed in `OQ-049-1` skip `AdminAuditLog` (#114); `impersonate-user` / `stop-impersonating` are audited by `recordImpersonationAudit`.
  Evidence:
  - decision: D-156
  - code: src/configs/admin-audit-actions.ts#ADMIN_AUDIT_ACTIONS
  - code: src/configs/admin-audit-actions.ts#ADMIN_AUDIT_RESOURCES
  - code: src/app/api/admin/certificates/[code]/revoke/route.ts#PATCH
  - code: src/lib/owner-transfer.ts#acceptOwnerTransfer
- **BR-066-4:** `recordImpersonationAudit` runs in Better Auth's after-hook for `/admin/impersonate-user` (reading `session.impersonatedBy`, looking up the admin row, and writing `impersonate.start`) and `/admin/stop-impersonating` (inferring `targetId`/`targetLabel` from the admin's latest `impersonate.start` row and writing `impersonate.stop` with `detail: { targetInferred: true }`), ignoring `APIError` returns and never throwing.
  Evidence:
  - decision: D-466
  - code: src/lib/impersonation-audit.ts#recordImpersonationAudit
  - test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records impersonate.start from the impersonate-user result
  - test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records impersonate.stop using the admin's latest start row
- **BR-066-5:** `AdminAuditLog` has no foreign keys (`User`, `Course`, etc. deletions leave `actorEmail` and `targetLabel` intact) and no retention purge (`adminAuditLog.delete` / `deleteMany` is absent across `src/`, `scripts/`, `prisma/`, and `deploy/crontab.oracle`); `AuditLogsTable` renders `detail` via `JSON.stringify(..., null, 2)` inside a `<pre>` element (React text escaping, no `dangerouslySetInnerHTML`).
  Evidence:
  - decision: D-42
  - code: src/app/admin/audits/AuditLogsTable.tsx#AuditLogsTable
  - test: src/app/admin/audits/AuditLogsTable.test.tsx › AuditLogsTable › opens a detail dialog with pretty-printed JSON when a row is clicked

## Scenarios

### S-066-1 Admin lists paginated audit logs with default parameters

Role: admin
Given an authenticated `admin` requesting `GET /api/admin/audit-logs` with no query params
When `requireAdmin(req)` succeeds and `adminAuditLogsQuerySchema` applies defaults (`page = 1`, `pageSize = 10`)
Then the route queries `prisma.adminAuditLog.findMany` (`orderBy: { createdAt: "desc" }`, `skip: 0`, `take: 10`) and `count` in parallel, returning `200 { logs, total }`
Evidence:

- endpoint: GET /api/admin/audit-logs
- code: src/app/api/admin/audit-logs/route.ts#GET
- test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs › returns { logs, total } for an admin

### S-066-2 Admin filters audit logs by CSV action, CSV resource, actor substring, and date range

Role: admin
Given an authenticated `admin` passing `?action=order.activate,order.cancel&resource=user,order&actor=admin@x&from=...&to=...`
When `adminAuditLogsQuerySchema` parses the parameters
Then `where.action` uses `{ in: [...] }`, `where.resource` uses `{ in: [...] }`, `where.actorEmail` uses `{ contains: "admin@x", mode: "insensitive" }`, and `where.createdAt` sets `gte`/`lte` (empty or unrecognized `action` values are dropped without error)
Evidence:

- decision: D-300
- code: src/app/api/admin/audit-logs/route.ts#GET
- test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs › filters by action + actor from the query
- test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs — lọc nhiều giá trị › action CSV → { in: [...] }
- test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs — lọc nhiều giá trị › lọc theo resource — cột đã có index nhưng trước đây UI không dùng được
- test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs — lọc nhiều giá trị › action lạ bị lọc bỏ, vẫn 200

### S-066-3 Unauthenticated, non-admin, or impersonating caller is rejected on GET /api/admin/audit-logs

Role: anonymous, student, teacher, teacher-owner, co-teacher, admin
Given an unauthenticated visitor (`401`), a `student` or `teacher` (`403`), or an `admin` currently impersonating a non-admin user (Better Auth's intended behaviour: `getAuthContext`/`requireAdmin` read `session.user` = the impersonated user, so the admin returns to admin access via `/api/auth/admin/stop-impersonating`)
When calling `GET /api/admin/audit-logs`
Then `requireAdmin(req)` throws `AuthError(401)` or `AuthError(403)` and `handleApiError` returns `401` or `403` without querying `AdminAuditLog` (`401` and impersonation are enforced by `requireAdmin` + `getAuthContext`, not pinned in `audit-logs/route.test.ts`)
Evidence:

- code: src/app/api/admin/audit-logs/route.ts#GET
- code: src/lib/auth.ts#requireAdmin
- code: src/lib/auth.ts#getAuthContext
- test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs › maps a 403 from requireAdmin

### S-066-4 Invalid pagination bounds return 400 from handleApiError

Role: admin
Given an authenticated `admin` requesting `GET /api/admin/audit-logs` with `?page=0` or `?pageSize=101`
When `adminAuditLogsQuerySchema.parse` throws a `ZodError`
Then `handleApiError` catches it and returns `400 { success: false, error: "errors.validation", fields }` (enforced by `adminAuditLogsQuerySchema` + `handleApiError`; unpinned by `audit-logs/route.test.ts`)
Evidence:

- code: src/app/api/admin/audit-logs/route.ts#GET
- code: src/lib/validation.ts#adminAuditLogsQuerySchema
- code: src/lib/api-helpers.ts#handleApiError

### S-066-5 Single-sided date bounds (from alone or to alone) filter createdAt

Role: admin
Given an authenticated `admin` passing only `?from=...` or only `?to=...`
When `GET /api/admin/audit-logs` constructs `where.createdAt`
Then only `gte` (for `from`) or only `lte` (for `to`) is set on `where.createdAt`
Evidence:

- code: src/app/api/admin/audit-logs/route.ts#GET
- test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs › builds a createdAt lower bound from `from` alone
- test: src/app/api/admin/audit-logs/route.test.ts › GET /api/admin/audit-logs › builds a createdAt upper bound from `to` alone

### S-066-6 logAdminAction writes AdminAuditLog and app.log with optional target and detail

Role: admin
Given a caller invoking `logAdminAction({ actor, action, resource, targetId, targetLabel, detail })`
When the write succeeds
Then `prisma.adminAuditLog.create` stores `actorId`, `actorEmail`, `resource`, `action`, nullable `targetId`/`targetLabel`, and `detail` (or `Prisma.JsonNull`), and `logEvent("info", "admin", action, { resource, targetId? })` writes one line to `app.log`
Evidence:

- code: src/lib/admin-audit.ts#logAdminAction
- test: src/lib/admin-audit.test.ts › logAdminAction › writes a row with the actor, resource, action and defaults for optional fields
- test: src/lib/admin-audit.test.ts › logAdminAction › passes through targetId/targetLabel/detail when given
- test: src/lib/admin-audit.test.ts › logAdminAction › emits logEvent to app.log with action, resource, and targetId

### S-066-7 logAdminAction failure is swallowed and reported without failing the admin action

Role: admin
Given `prisma.adminAuditLog.create` rejecting (e.g., DB outage) after a mutation has already committed
When `logAdminAction` catches the error
Then it resolves `undefined` without throwing and reports the error via `reportError(err, { source: "admin", fields: { action, resource } })`
Evidence:

- code: src/lib/admin-audit.ts#logAdminAction
- test: src/lib/admin-audit.test.ts › logAdminAction › swallows a write failure and reports it via reportError instead of throwing

### S-066-8 Server-side Better Auth hook records impersonate.start and infers target on impersonate.stop

Role: admin
Given an `admin` starting or stopping user impersonation via Better Auth (`/admin/impersonate-user` or `/admin/stop-impersonating`)
When `recordImpersonationAudit` runs in the after-hook with a non-`APIError` result
Then start looks up the admin by `session.impersonatedBy` and logs `impersonate.start` with `targetId`/`targetLabel`, while stop looks up the admin's latest `impersonate.start` row and logs `impersonate.stop` with `detail: { targetInferred: true }` (or `null` targets if none exists)
Evidence:

- decision: D-466
- code: src/lib/impersonation-audit.ts#recordImpersonationAudit
- test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records impersonate.start from the impersonate-user result
- test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records impersonate.stop using the admin's latest start row
- test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › records a stop with null targets when no prior start row exists

### S-066-9 Impersonation audit skips APIError results and never throws on DB errors

Role: admin
Given Better Auth returning an `APIError` or `undefined`, or `prisma.user.findUnique` throwing during `recordImpersonationAudit`
When `recordImpersonationAudit` executes
Then `APIError` / empty results are ignored without writing `AdminAuditLog`, and unexpected DB errors are caught and sent to `reportError`
Evidence:

- decision: D-466
- code: src/lib/impersonation-audit.ts#recordImpersonationAudit
- test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › does not audit an APIError returned from %s
- test: src/lib/impersonation-audit.test.ts › recordImpersonationAudit › never throws and reports unexpected errors

### S-066-10 /admin/audits filters, resets to page 1 on filter change, and preserves filters across pages

Role: admin
Given an `admin` on `/admin/audits`
When they type in the actor search (350ms debounce) or apply `ModernFilter` (`action`, `resource`, `created` date range)
Then changing a filter while on page > 1 replaces URL `page=1`, active chips allow removing individual filters, and `ModernPagination` preserves active filter params (omitting the UI-only `created` group key)
Evidence:

- decision: D-300
- decision: D-301
- code: src/app/admin/audits/page.tsx#AdminAuditsPage
- test: src/app/admin/audits/page.test.tsx › /admin/audits — filter → query param › lọc theo nhiều đối tượng dưới dạng CSV
- test: src/app/admin/audits/page.test.tsx › /admin/audits — phân trang giữ filter › link trang sau mang theo resource nhưng KHÔNG mang 'created'
- test: src/app/admin/audits/page.test.tsx › /admin/audits — đổi filter thì về trang 1 › đang ở trang 2, áp bộ lọc mới ⇒ nhảy về trang 1

### S-066-11 AuditLogsTable renders pretty-printed detail JSON safely in a modal

Role: admin
Given an `admin` clicking a row or its `RowActionsMenu` ("view detail") in `AuditLogsTable`
When the `ModernDialog` opens
Then `actorEmail`, `resource`, `action`, `targetLabel`, `targetId`, and `JSON.stringify(selected.detail, null, 2)` (or an empty-detail placeholder when `null`) render as React text nodes inside `<pre>` without `dangerouslySetInnerHTML`
Evidence:

- code: src/app/admin/audits/AuditLogsTable.tsx#AuditLogsTable
- test: src/app/admin/audits/AuditLogsTable.test.tsx › AuditLogsTable › opens a detail dialog with pretty-printed JSON when a row is clicked
- test: src/app/admin/audits/AuditLogsTable.test.tsx › AuditLogsTable › shows the empty-detail placeholder when detail is null

### S-066-12 Non-admin actors (course owners, co-teachers) also write to AdminAuditLog

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, or `admin` resetting class progress (`POST /api/classes/{id}/reset-progress`), or a `teacher-owner` managing share links, owner transfers, or course backups
When the action succeeds
Then `logAdminAction` (or `tx.adminAuditLog.create` in `owner-transfer.ts`) records the actor's `id` and `email` in `AdminAuditLog` (F-005, F-025, F-030)
Evidence:

- code: src/app/api/classes/[id]/reset-progress/route.ts#POST
- code: src/lib/owner-transfer.ts#acceptOwnerTransfer
- test: src/app/api/classes/[id]/reset-progress/route.test.ts › POST /api/classes/[id]/reset-progress — 4 vai (D-213) › CHỦ KHÓA đặt lại được + ghi audit đúng action/resource

### S-066-13 System actor records VietQR auto-activation in AdminAuditLog

Role: anonymous
Given a valid signed VietQR bank notification arriving at `POST /api/payments/vietqr/webhook` (F-057)
When an order transitions atomically from `PENDING` to `PAID`
Then `logAdminAction` writes an `order.auto-activate` row with `actor: { id: "system:vietqr-webhook", email: "vietqr-webhook@system" }` and `resource: "order"` (unpinned by `vietqr/webhook/route.test.ts`, which mocks `logAdminAction` and never asserts it)
Evidence:

- decision: D-134
- code: src/app/api/payments/vietqr/webhook/route.ts#POST

### S-066-14 Admin overview and user-detail page display recent AdminAuditLog slices

Role: admin
Given an `admin` loading `/admin` or `/admin/users/[id]?tab=audit`
When `AdminIndexPage` calls `getAdminOverview` and the user detail page queries `prisma.adminAuditLog.findMany`
Then `/admin` displays the 5 most recent `AdminAuditLog` rows (and counts 24h `impersonate.start` events in `signals`), while `/admin/users/[id]` displays up to 25 rows matching `targetId = id` (preserved even if the actor was deleted)
Evidence:

- code: src/lib/admin-overview.ts#getAdminOverview
- code: src/app/admin/page.tsx#AdminIndexPage
- code: src/app/admin/components/AdminOverviewView.tsx#AdminOverviewView
- code: src/app/admin/users/[id]/page.tsx#AdminUserDetailPage
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel

### S-066-15 Server-rendered admin pages enforce requireAdminPage, while client-only /admin/audits relies on AdminLayout

Role: admin
Given the structural test suite `admin-pages-guarded.test.ts` scanning `src/app/admin/**/page.tsx`
When it inspects server-rendered pages vs `"use client"` pages
Then every server-rendered admin page (`src/app/admin/page.tsx`, `src/app/admin/users/[id]/page.tsx`, `src/app/admin/health/page.tsx`, etc.) is pinned to await `requireAdminPage()`, while `"use client"` `/admin/audits/page.tsx` is skipped by the structural test and relies on `AdminLayout` (`<AuthGuard roles={["admin"]}>`) plus `requireAdmin` on `GET /api/admin/audit-logs`
Evidence:

- decision: D-462
- code: src/app/admin/layout.tsx#AdminLayout
- test: src/app/admin/admin-pages-guarded.test.ts › admin server pages guard themselves › %s imports requireAdminPage and awaits it

### S-066-16 Invalid from or to date query string returns 500 from Prisma validation error

Role: admin
Given an authenticated `admin` requesting `GET /api/admin/audit-logs` with an invalid date string (e.g., `from=abc`)
When `adminAuditLogsQuerySchema` accepts any `z.string().optional()` and the handler passes `new Date("abc")` to `prisma.adminAuditLog.findMany`
Then Prisma throws a `PrismaClientValidationError` (not `PrismaClientKnownRequestError`), which `handleApiError` maps to `500` (`errors.generic`) and logs via `reportError` (contrast `GET /api/admin/health/logs`, which guards with `parseIsoDate`)
Evidence:

- code: src/app/api/admin/audit-logs/route.ts#GET
- code: src/lib/validation.ts#adminAuditLogsQuerySchema
- code: src/lib/api-helpers.ts#handleApiError

## Endpoints

| Method & Path             | Purpose                                             |
| ------------------------- | --------------------------------------------------- |
| GET /api/admin/audit-logs | Filtered, paginated list of `AdminAuditLog` entries |

## UI surfaces

- **admin:** `/admin/audits` (`AdminAuditsPage` `"use client"` inside `AdminShell` `<AuthGuard roles={["admin"]}>`) renders actor search, `ModernFilter` (`action`, `resource`, `created`), `ActiveFilterChips`, and `AuditLogsTable` with a detail `ModernDialog` (`JSON.stringify` in `<pre>`).
  Evidence:
  - code: src/app/admin/audits/page.tsx#AdminAuditsPage
  - code: src/app/admin/audits/AuditLogsTable.tsx#AuditLogsTable
  - code: src/app/admin/layout.tsx#AdminLayout
- **admin:** `/admin` (`AdminIndexPage` → `AdminOverviewView`) renders the 5 latest `recentAdminActions` and the 24h `impersonation24h` signal from `getAdminOverview`.
  Evidence:
  - code: src/app/admin/page.tsx#AdminIndexPage
  - code: src/app/admin/components/AdminOverviewView.tsx#AdminOverviewView
  - code: src/lib/admin-overview.ts#getAdminOverview
- **admin:** `/admin/users/[id]` (`AdminUserDetailPage` → `UserActionsPanel`, `tab="audit"`) renders up to 25 `AdminAuditLog` entries where `targetId = id`.
  Evidence:
  - code: src/app/admin/users/[id]/page.tsx#AdminUserDetailPage
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel

## Data

- `AdminAuditLog`

## Open questions

- **OQ-066-1:** Open product decision (no `R-xx` row in `docs/legal-compliance.md` covers it): `AdminAuditLog` has no retention limit or purge (`adminAuditLog.delete` / `deleteMany` is absent across `src/`, `scripts/`, `prisma/`, and `deploy/crontab.oracle`), as recorded in `docs/legal-compliance.md` §2.2 ("Giữ email + tên người bị xoá, không hạn") and §5 ("Thời hạn lưu: 🟡 ... Thiếu: `Order`, `Session`, `AdminAuditLog`, tài khoản không hoạt động"). Tracked in #139.
