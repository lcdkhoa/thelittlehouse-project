# F-047 Admin User Directory, Edit & Delete

Domain: Identity & auth
Status: as-is (verified 2026-12-14)

## Summary

Admins browse and filter users on `/admin/users` (`AdminUsersPage`, an RSC guarded by `requireAdminPage`, using `buildUsersWhere`, `UsersToolbar`, and `UsersTable`) and inspect/edit/delete individual accounts on `/admin/users/[id]` (`AdminUserDetailPage` mounting `UserActionsPanel`). By default, the directory excludes demo accounts (`isDemo: false`) unless `?filter=demoOnly` is selected (`D-343`). `PATCH /api/admin/users/{id}` updates `name` and/or `email` via `auth.api.adminUpdateUser` (keeping `emailVerified` untouched per `D-474`, and deliberately excluding `tier`, which belongs to `PATCH /api/admin/users/{id}/tier` in domain 8) and logs `user.update` in `AdminAuditLog`. `DELETE /api/admin/users/{id}` blocks self-deletion with `400` (allowing deletion of another admin), delegates to `auth.api.removeUser`, and logs `user.delete` in `AdminAuditLog`; Postgres `onDelete: Cascade` removes `Order`, `BankQuestion`, `CommentTemplate`, `OwnerUsage`, and learner/auth rows while leaving `ClassMembership` (no FK) and setting `Course.ownerId` (leaving courses ownerless), `DiscussionMessage.userId`, and `CourseEditLog` actor FKs to `null`, without cleaning R2/Cloudinary/Bunny objects (`R-07`).

## Roles

| Role          | Access                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-047-4, S-047-8 (403 on `PATCH`/`DELETE /api/admin/users/{id}`; redirected from `/admin/users*`)                                             |
| teacher-owner | not applicable — course ownership grants no admin user-directory access; see teacher                                                              |
| co-teacher    | not applicable — co-teacher status grants no admin user-directory access; see teacher                                                             |
| admin         | see S-047-1, S-047-2, S-047-3, S-047-5, S-047-6, S-047-7, S-047-9, S-047-10, S-047-11, S-047-12, S-047-13, S-047-14, S-047-15, S-047-16, S-047-17 |
| teacher       | see S-047-4, S-047-8 (403 on `PATCH`/`DELETE /api/admin/users/{id}`; redirected from `/admin/users*`)                                             |
| anonymous     | see S-047-4, S-047-8 (401 on `PATCH`/`DELETE /api/admin/users/{id}`; redirected from `/admin/users*`)                                             |

## Rules

- **BR-047-1:** `AdminUsersPage` (`/admin/users`) calls `requireAdminPage()`, parses `q`, `role`, `status`, `tier`, `filter`, `page`, `pageSize`, computes `overSeatIds = await listOverSeatOwnerIds()` before pagination when `isOverSeatsFilter(filter)` is true, builds `where` via `buildUsersWhere` (which sets `isDemo: demoOnly` so demo accounts are hidden by default, treats `tier: "free"` as `tier IN (...) OR tier IS NULL`, treats `status: "active"` as `banned = false OR banned IS NULL`, ignores unknown closed-set values, and combines `q` + `status` + `tier` under `AND`), and passes paginated rows to `UsersTable`.
  Evidence:
  - decision: D-301
  - decision: D-311
  - decision: D-343
  - code: src/app/admin/users/page.tsx#AdminUsersPage
  - code: src/app/admin/users/build-where.ts#buildUsersWhere
  - test: src/app/admin/users/build-where.test.ts › buildUsersWhere › lọc 'free' phải bắt cả tier NULL
  - test: src/app/admin/users/build-where.test.ts › buildUsersWhere — demoOnly › excludes demo accounts by default (demoOnly: false)
- **BR-047-2:** `PATCH /api/admin/users/{id}` runs `requireAdmin(req)` (`401`/`403`) → `adminUpdateUserSchema.parse` (`400`, accepting only optional `name` 1..120 and lowercased `email` ≤ 254 chars; unknown keys including `tier` are stripped, because paid tiers require `tierExpiresAt` via `PATCH /api/admin/users/{id}/tier` in domain 8, `D-184`; note the stale `name / email / tier` comment in `route.ts`) → `prisma.user.findUnique` (`404`) → admin-on-admin email guard (`BR-047-3`) → `auth.api.adminUpdateUser({ body: { userId: id, data } })` (which throws `400 NO_DATA_TO_UPDATE` when `data` is `{}` at `routes.mjs:258`, throws `400 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` on duplicate email at `routes.mjs:301-302` — mapped by `handleApiError` to `400` with no `field`, while `409 P2002` occurs only in a concurrent race — and does not reset `emailVerified`, `D-474`) → `logAdminAction` (`action: "user.update"`, `resource: "user"`, `targetLabel: target.email`, `detail: { changed: data }`).
  Evidence:
  - decision: D-184
  - decision: D-474
  - endpoint: PATCH /api/admin/users/{id}
  - code: src/app/api/admin/users/[id]/route.ts#PATCH
  - code: src/lib/validation.ts#adminUpdateUserSchema
  - code: src/lib/api-helpers.ts#handleApiError
  - code: node_modules/better-auth/dist/plugins/admin/routes.mjs#adminUpdateUser
  - test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › updates the target user and audits
  - test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › returns 400 on an invalid email (zod)
  - test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › returns 400 when email exceeds 254 characters
- **BR-047-3:** `PATCH /api/admin/users/{id}` blocks changing another admin's email (`D-495`, `#110`): when `target.role === "admin" && target.id !== admin.id && data.email !== undefined && data.email !== target.email.toLowerCase()`, it throws `DomainError("CANNOT_CHANGE_ADMIN_EMAIL", 403, "email")` before calling `adminUpdateUser` or auditing. Sending the same email (case-insensitive, as the profile form submits `name` + `email` together) and editing one's own email remain allowed. In `UserActionsPanel`, when `user.role === "admin" && !isSelf`, the email `ModernTextField` is disabled with `admin.detail.adminEmailLocked` helper text. (`POST /api/admin/users/{id}/reset-password` also blocks targeting another admin with `403 CANNOT_RESET_ADMIN_PASSWORD`, F-048 BR-048-4.)
  Evidence:
  - code: src/app/api/admin/users/[id]/route.ts#PATCH
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
  - test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › blocks changing another admin's email with 403 CANNOT_CHANGE_ADMIN_EMAIL
  - test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › allows renaming another admin when email is unchanged (case-insensitive)
  - test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › allows an admin to change their own email
  - test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › disables email field and password reset button for another admin
- **BR-047-4:** `DELETE /api/admin/users/{id}` runs `requireAdmin(req)` (`401`/`403`) → `id === admin.id` check (`400` `"Cannot delete your own admin account"`, before row lookup) → `prisma.user.findUnique` (`404`) → `auth.api.removeUser({ body: { userId: id } })` → `logAdminAction` (`action: "user.delete"`, `resource: "user"`, `targetLabel: target.email`, `detail: { email, name }`). Deleting another `admin` is allowed (`docs/auth.md:85` forbids only self role-change/ban, demoting the last admin, and impersonating an admin).
  Evidence:
  - endpoint: DELETE /api/admin/users/{id}
  - code: src/app/api/admin/users/[id]/route.ts#DELETE
  - test: src/app/api/admin/users/[id]/route.test.ts › DELETE /api/admin/users/[id] › deletes the target user and audits
  - test: src/app/api/admin/users/[id]/route.test.ts › DELETE /api/admin/users/[id] › refuses self-deletion (400)
- **BR-047-5:** Deleting a user cascades Postgres child tables configured with `onDelete: Cascade` (`Order` and `SubscriptionEvent` — deleting billing records, `OQ-047-3` — `BankQuestion`, `CommentTemplate`, `OwnerUsage`, `Account`, `Session`, `LoginEvent`, `Enrollment`, `LessonProgress`, `QuizAttempt`, `Submission`, `Certificate`, `Notification`), sets `null` on `SetNull` relations (`Course.ownerId` — leaving courses ownerless and admin-only on `ownerId`-scoped routes per `docs/auth.md` §3 — `DiscussionMessage.userId`, `CourseEditLog`, `Lesson.lastEditedById`), leaves `ClassMembership` and `AdminAuditLog` intact (`no FK` / plain string IDs), and does not delete R2, Cloudinary (including user avatars), or Bunny objects (`OQ-047-2`, `docs/legal-compliance.md` R-07).
  Evidence:
  - code: src/app/api/admin/users/[id]/route.ts#DELETE
- **BR-047-6:** `AdminUserDetailPage` (`/admin/users/[id]`) enforces `requireAdminPage()`, returns `notFound()` when the user is missing, loads active sessions via `auth.api.listUserSessions` and maps them through `toClientSessions` (`{ id, userAgent, createdAt }`, stripping `token`, `D-495`, `#113`), loads the 25 latest `AdminAuditLog` rows where `targetId === id`, and renders `UserActionsPanel` with `isSelf={me?.id === user.id}`.
  Evidence:
  - decision: D-462
  - code: src/app/admin/users/[id]/page.tsx#AdminUserDetailPage
  - code: src/app/admin/users/[id]/client-sessions.ts#toClientSessions
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
  - test: src/app/admin/users/[id]/client-sessions.test.ts › toClientSessions (#113) › strips token, ipAddress, userId and keeps only id, userAgent, createdAt

## Scenarios

### S-047-1 Admin searches, filters, and paginates the user directory on /admin/users

Role: admin
Given an `admin` on `/admin/users` (`AdminUsersPage` + `UsersToolbar` + `UsersTable`)
When the admin searches `q` or applies closed-set filters (`role`, `status`, `tier`, `filter=overSeats` / `demoOnly`)
Then `UsersToolbar` pushes params to the URL, `buildUsersWhere` hides demo accounts by default (`isDemo: false` unless `demoOnly`), matches `tier: null` under `"free"`, ignores unknown filter tokens, and `UsersTable` preserves active filters in pagination links
Evidence:

- decision: D-301
- decision: D-343
- code: src/app/admin/users/page.tsx#AdminUsersPage
- code: src/app/admin/users/UsersToolbar.tsx#UsersToolbar
- code: src/app/admin/users/UsersTable.tsx#UsersTable
- code: src/app/admin/users/build-where.ts#buildUsersWhere
- test: src/app/admin/users/build-where.test.ts › buildUsersWhere — giá trị lạ trong URL › role lạ → không sinh khoá role
- test: src/app/admin/users/UsersTable.test.tsx › UsersTable — paging keeps the active filters › carries query, role and status into the pager links

### S-047-2 Admin updates a user's name and email via PATCH /api/admin/users/{id}

Role: admin
Given an `admin` on `/admin/users/[id]` (`UserActionsPanel`) or calling `PATCH /api/admin/users/{id}`
When submitting valid `{ name, email }`
Then `PATCH /api/admin/users/{id}` calls `auth.api.adminUpdateUser` (without resetting `emailVerified`), records `AdminAuditLog` (`action: "user.update"`), and returns `200 { id, name, email }`; if `tier` is included in the body, `adminUpdateUserSchema` strips it (tier grants belong to `PATCH /api/admin/users/{id}/tier` in domain 8)
Evidence:

- decision: D-184
- decision: D-474
- code: src/app/api/admin/users/[id]/route.ts#PATCH
- code: src/lib/validation.ts#adminUpdateUserSchema
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › updates the target user and audits
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › saves profile edits via PATCH /api/admin/users/[id]

### S-047-3 Invalid email, empty name, or duplicate email handling in PATCH /api/admin/users/{id} and UserActionsPanel

Role: admin
Given an `admin` editing profile fields in `UserActionsPanel` or calling `PATCH /api/admin/users/{id}`
When `name` is empty (`400`), `email` is invalid (`400`), or `email` already exists (`auth.api.adminUpdateUser` throws `400 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` with no `field`, while `409 P2002` occurs only in a concurrent race)
Then `UserActionsPanel` paints `name`/`email` validation errors inline, displays the `400` duplicate-email error as a tier-2 banner (note `UserActionsPanel.test.tsx` mocks a `409` that the server does not normally return, and no test pins the `400` tier-2 banner path), and preserves profile errors when other panel actions run
Evidence:

- decision: D-317
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- code: src/lib/validation.ts#adminUpdateUserSchema
- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#adminUpdateUser
- test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › returns 400 on an invalid email (zod)
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › profile field errors (tier 1) › keeps the profile field error when an unrelated action runs

### S-047-4 Non-admin or unauthenticated caller receives 403/401 on PATCH /api/admin/users/{id}

Role: anonymous, student, teacher
Given a non-admin or unauthenticated caller requesting `PATCH /api/admin/users/{id}` (even with an unknown `id`)
When `requireAdmin(req)` runs before row lookup
Then the route returns `401` (anonymous) or `403` (`student`/`teacher`) without querying or updating `User`
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#PATCH
- test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › maps a 403 from requireAdmin

### S-047-5 Unknown target user id returns 404 on PATCH and DELETE /api/admin/users/{id}

Role: admin
Given an `admin` calling `PATCH /api/admin/users/{id}` or `DELETE /api/admin/users/{id}` with a non-existent `id` (not equal to `admin.id`)
When `prisma.user.findUnique` returns `null`
Then the route returns `404` without calling Better Auth or logging an audit entry
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#PATCH
- code: src/app/api/admin/users/[id]/route.ts#DELETE
- test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › returns 404 when the target is missing
- test: src/app/api/admin/users/[id]/route.test.ts › DELETE /api/admin/users/[id] › returns 404 when the target is missing

### S-047-6 Admin deletes another user account via DELETE /api/admin/users/{id}

Role: admin
Given an `admin` on `/admin/users/[id]` (`UserActionsPanel`, danger zone, `!isSelf`)
When the admin confirms deletion in the dialog
Then `DELETE /api/admin/users/{id}` calls `auth.api.removeUser`, logs `AdminAuditLog` (`action: "user.delete"`), returns `200 { id, deleted: true }`, and `UserActionsPanel` redirects to `/admin/users`
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#DELETE
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/api/admin/users/[id]/route.test.ts › DELETE /api/admin/users/[id] › deletes the target user and audits
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › deletes the user after confirming

### S-047-7 Admin cannot delete their own account (400; UI button disabled)

Role: admin
Given an `admin` viewing their own detail page (`isSelf: true`) or calling `DELETE /api/admin/users/{id}` with `id === admin.id`
When `DELETE` runs or `UserActionsPanel` renders
Then `UserActionsPanel` disables the Delete button, and direct API calls return `400` (`"Cannot delete your own admin account"`) before row lookup
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#DELETE
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/api/admin/users/[id]/route.test.ts › DELETE /api/admin/users/[id] › refuses self-deletion (400)
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › shows a self chip and disables self-affecting actions when isSelf

### S-047-8 Non-admin or unauthenticated caller receives 403/401 on DELETE /api/admin/users/{id}

Role: anonymous, student, teacher
Given a non-admin or unauthenticated caller requesting `DELETE /api/admin/users/{id}`
When `requireAdmin(req)` runs first
Then the route returns `401` (anonymous) or `403` (`student`/`teacher`)
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#DELETE

### S-047-9 AdminUsersPage and UsersTable show status, role, tier, and Demo chips

Role: admin
Given `UsersTable` on `/admin/users`
When rendering active, unverified, banned, and demo rows
Then `UsersTable` renders `success` / `warning` / `error` status chips, a `Demo` chip when `isDemo` is true, tier labels with expiry dates (defaulting missing tier to Free), and navigates to `/admin/users/{id}` on row click
Evidence:

- code: src/app/admin/users/UsersTable.tsx#UsersTable
- test: src/app/admin/users/UsersTable.test.tsx › UsersTable — status › applies status chip tones (success for active, warning for unverified, error for banned)
- test: src/app/admin/users/UsersTable.test.tsx › UsersTable — demo badge › shows a Demo chip for a demo account
- test: src/app/admin/users/UsersTable.test.tsx › UsersTable — rows › opens a user's detail page when their row is clicked

### S-047-10 UsersToolbar preserves search query across filter changes and clears chips

Role: admin
Given `UsersToolbar` on `/admin/users`
When the admin enters a search query, applies `ModernFilter` options, or removes an `ActiveFilterChips` chip
Then `UsersToolbar` trims `q`, updates URL search params (resetting to page 1), and clears filters on Reset
Evidence:

- code: src/app/admin/users/UsersToolbar.tsx#UsersToolbar
- test: src/app/admin/users/UsersToolbar.test.tsx › UsersToolbar — ModernFilter › giữ nguyên từ khoá tìm kiếm khi đổi filter
- test: src/app/admin/users/UsersToolbar.test.tsx › UsersToolbar — ActiveFilterChips › filter chip removes role filter

### S-047-11 AdminUserDetailPage renders 404 for unknown user id and supports URL ?tab= deep-links

Role: admin
Given an `admin` visiting `/admin/users/[id]`
When `id` does not exist or `id` exists with `?tab=plan|devices|audit`
Then `AdminUserDetailPage` calls `notFound()` for a missing `id`, and for an existing `id` `UserActionsPanel` opens the matching tab (falling back to `profile` for unknown values) and updates URL query params on tab switch
Evidence:

- code: src/app/admin/users/[id]/page.tsx#AdminUserDetailPage
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › template B layout and tab handling (5c-1) › opens the devices tab when ?tab=devices is in searchParams
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › template B layout and tab handling (5c-1) › falls back to the profile tab when ?tab= carries an unknown value

### S-047-12 Unwrapped Better Auth admin directory/delete endpoints return 404 over HTTP

Role: admin
Given Better Auth's `/api/auth/admin/list-users`, `/api/auth/admin/get-user`, `/api/auth/admin/update-user`, and `/api/auth/admin/remove-user` are in `DISABLED_AUTH_PATHS` (`D-495`, `#114`)
When called directly over HTTP by an admin
Then Better Auth's router returns `404` (see F-049 BR-049-6)
Evidence:

- code: src/lib/auth-server.ts#DISABLED_AUTH_PATHS
- test: src/lib/auth-server.test.ts › DISABLED_AUTH_PATHS (#114, #100, #109) › pins DISABLED_AUTH_PATHS to 15 unique paths

### S-047-13 Empty or tier-only body to PATCH /api/admin/users/{id} returns 400 NO_DATA_TO_UPDATE

Role: admin
Given an `admin` calling `PATCH /api/admin/users/{id}` with `{}` or `{ tier: "ultra" }`
When `adminUpdateUserSchema.parse` strips `tier` to `{}` and `target` exists (`404` if missing)
Then `auth.api.adminUpdateUser` throws `400 NO_DATA_TO_UPDATE` (`node_modules/better-auth/dist/plugins/admin/routes.mjs:258`)
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#PATCH
- code: src/lib/validation.ts#adminUpdateUserSchema
- code: node_modules/better-auth/dist/plugins/admin/routes.mjs#adminUpdateUser

### S-047-14 Email change via PATCH /api/admin/users/{id} refreshes the target's Redis sessions

Role: admin
Given an `admin` updating a user's `email` via `PATCH /api/admin/users/{id}`
When `auth.api.adminUpdateUser` calls `internalAdapter.updateUser` (`node_modules/better-auth/dist/db/internal-adapter.mjs`)
Then Better Auth runs `refreshUserSessions` to update the target's Redis session snapshots while keeping `emailVerified` unchanged (`D-474`)
Evidence:

- decision: D-474
- code: src/app/api/admin/users/[id]/route.ts#PATCH
- code: node_modules/better-auth/dist/db/internal-adapter.mjs#createInternalAdapter

### S-047-15 Deleting a course owner leaves their courses ownerless (SetNull)

Role: admin
Given an `admin` deleting a `teacher` who owns courses via `DELETE /api/admin/users/{id}`
When `auth.api.removeUser` deletes the `User` row
Then `Course.ownerId` and `DiscussionMessage.userId` are set to `null` (`onDelete: SetNull`, leaving owned courses ownerless and admin-only on `ownerId`-scoped routes), while `BankQuestion`, `CommentTemplate`, and `OwnerUsage` cascade-delete
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#DELETE

### S-047-16 Deleting a user with Orders and SubscriptionEvents cascade-deletes their billing records

Role: admin
Given an `admin` deleting a user who has `Order` and `SubscriptionEvent` rows via `DELETE /api/admin/users/{id}`
When Postgres executes `onDelete: Cascade` on `Order.user` and `SubscriptionEvent.user`
Then all `Order` and `SubscriptionEvent` records for that user are permanently deleted (`OQ-047-3`)
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#DELETE

### S-047-17 Admin cannot change another admin's email or trigger their password reset

Role: admin
Given admin A viewing admin B (`target.role === "admin"`, `!isSelf`) on `UserActionsPanel` or calling `PATCH /api/admin/users/{id}` / `POST /api/admin/users/{id}/reset-password` (`D-495`, `#110`)
When admin A attempts to change admin B's `email` or send a password reset link
Then `UserActionsPanel` disables both controls, `PATCH` rejects with `403 CANNOT_CHANGE_ADMIN_EMAIL` (`field: "email"`, without calling `adminUpdateUser` or auditing), and `reset-password` rejects with `403 CANNOT_RESET_ADMIN_PASSWORD` (renaming admin B with the same email and editing own email remain allowed)
Evidence:

- code: src/app/api/admin/users/[id]/route.ts#PATCH
- code: src/app/api/admin/users/[id]/reset-password/route.ts#POST
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- test: src/app/api/admin/users/[id]/route.test.ts › PATCH /api/admin/users/[id] › blocks changing another admin's email with 403 CANNOT_CHANGE_ADMIN_EMAIL
- test: src/app/api/admin/users/[id]/reset-password/route.test.ts › POST /api/admin/users/[id]/reset-password › blocks sending a reset link for another admin with 403 CANNOT_RESET_ADMIN_PASSWORD
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › disables email field and password reset button for another admin

## Endpoints

| Method & Path                | Purpose                                                       |
| ---------------------------- | ------------------------------------------------------------- |
| PATCH /api/admin/users/{id}  | Update user `name` and/or `email` (`tier` stripped; domain 8) |
| DELETE /api/admin/users/{id} | Delete another user account (`id === admin.id` returns 400)   |

## UI surfaces

- **admin:** `/admin/users` (`AdminUsersPage` inside `AdminShell`, mounting `CreateDemoAccountsButton`, `UsersToolbar`, and `UsersTable` backed by `useAdminUserActions`) and `/admin/users/[id]` (`AdminUserDetailPage` mounting `UserActionsPanel` with `Profile` tab and `Danger zone` delete action, disabled when `isSelf`).
  Evidence:
  - code: src/app/admin/users/page.tsx#AdminUsersPage
  - code: src/app/admin/users/UsersToolbar.tsx#UsersToolbar
  - code: src/app/admin/users/UsersTable.tsx#UsersTable
  - code: src/app/admin/users/useAdminUserActions.ts#useAdminUserActions
  - code: src/app/admin/users/[id]/page.tsx#AdminUserDetailPage
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel

## Data

- `User` (`id`, `name`, `email`, `emailVerified`, `role`, `tier`, `tierStartedAt`, `tierExpiresAt`, `bonusSeats`, `bonusSeatsExpiresAt`, `banned`, `banReason`, `isDemo`, `createdAt`)
- `AdminAuditLog` (written here for `user.update` and `user.delete`; owned by Platform ops)

## Open questions

- **OQ-047-2:** Deleting a user via `DELETE /api/admin/users/{id}` does not clean up their Cloudinary avatar, R2 files, or Bunny videos, leaving `docs/legal-compliance.md` R-07 open (Luật 91/2025 Đ.13–15). Tracked in #111.
- **OQ-047-3:** `docs/legal-compliance.md` R-12 calls for a retention period set by accounting/tax law; `Order` and `SubscriptionEvent` cascade on user delete (`prisma/schema.prisma`), so no minimum retention exists. Tracked in #112.
