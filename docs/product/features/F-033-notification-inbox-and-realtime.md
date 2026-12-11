# F-033 Notification Inbox & Realtime

Domain: Communication
Status: as-is (verified 2026-12-12)

## Summary

The in-app notification system uses a fan-out-on-read architecture (`Notification` + per-user `NotificationReceipt`) across three `NotificationType` values (`TRANSACTIONAL`, `MARKETING`, `SYSTEM`) and three `NotificationAudience` values (`USER`, `ALL`, `COURSE`). Signed-in users read their cursor-paginated inbox (`GET /api/notifications`), mark individual items read or dismissed (`PATCH /api/notifications/{id}`), mark all visible items read (`POST /api/notifications/read-all`), and mint a 1-hour Supabase Realtime JWT (`GET /api/notifications/realtime-token`) while `HeaderNotificationBell` always runs a 90-second tab-visible poll and `visibilitychange` reload and adds Supabase Realtime `postgres_changes` pushes when configured (`USER` and `ALL` rows only; `COURSE` rows arrive on bell open, 90-second poll, `visibilitychange`, or reloads triggered by other Realtime events). Admins broadcast `ALL`-audience `MARKETING` or `SYSTEM` campaigns via `POST /api/notifications` (with optional `idempotencyKey`, without `AdminAuditLog`); `GET /api/cron/notifications-cleanup` (authenticated via `CRON_SECRET`, scheduled daily at 03:00 UTC) deletes expired notifications (`expiresAt < now`, cascading receipts) — purging only admin broadcasts with `expiresAt`. `USER` rows and the caller's receipts stay until the recipient's account is deleted (cascade); `COURSE` rows stay until their course, class, or live session is deleted (cascade) or `deleteLiveSessionReminder` runs; `ALL` broadcasts without `expiresAt` are never purged. Server-side features produce `USER`/`COURSE` notifications via `createTransactionalNotification` (owned by F-002, F-005, F-007, F-010, F-016, F-018, F-019, F-029, and future Certificates/Identity/Media specs), direct `tx.notification.create` in `src/lib/subscription.ts` and `src/lib/subscription-reminders.ts` (future Commercial spec), `createCourseAnnouncement` (F-005, F-032), and `upsertLiveSessionReminder` / `deleteLiveSessionReminder` (F-006).

## Roles

| Role          | Access                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-033-1, S-033-2, S-033-5, S-033-6, S-033-7, S-033-8, S-033-11, S-033-12, S-033-14, S-033-15 (403 broadcast)              |
| teacher-owner | see S-033-1, S-033-2, S-033-5, S-033-6, S-033-7, S-033-8, S-033-11, S-033-12, S-033-14, S-033-15 (403 broadcast)              |
| co-teacher    | see S-033-1, S-033-2, S-033-5, S-033-6, S-033-7, S-033-8, S-033-11, S-033-12, S-033-14, S-033-15 (403 broadcast)              |
| admin         | see S-033-1, S-033-3, S-033-4, S-033-5, S-033-6, S-033-7, S-033-8, S-033-11, S-033-12, S-033-13, S-033-14, S-033-15, S-033-16 |
| teacher       | see S-033-1, S-033-2, S-033-5, S-033-6, S-033-7, S-033-8, S-033-11, S-033-12, S-033-14, S-033-15 (403 broadcast)              |
| anonymous     | see S-033-9, S-033-10 (401 on all notification APIs and unauthorized cron calls; bell hidden in UI)                           |

## Rules

- **BR-033-1:** `GET /api/notifications` requires `requireAuth(req)` (401), enforces `enforceRateLimit(user.id, { name: "notif-read", limit: 120, windowSec: 60 })`, parses `notificationQuerySchema` (`cursor?`, `limit` 1–50 default 20, `unreadOnly?` — note `z.coerce.boolean()` coerces `?unreadOnly=false` to `true`), and delegates to `getInbox` — returning published (`publishAt <= now`), unexpired (`expiresAt === null || expiresAt > now`), non-dismissed items ordered by `[{ publishAt: "desc" }, { id: "desc" }]`, `unreadCount`, and `nextCursor`.
  Evidence:
  - decision: D-43
  - code: src/app/api/notifications/route.ts#GET
  - code: src/lib/notifications.ts#getInbox
  - code: src/lib/validation.ts#notificationQuerySchema
  - test: src/app/api/notifications/route.test.ts › GET /api/notifications › returns the caller's inbox
  - test: src/lib/notifications.test.ts › getInbox › sets nextCursor and trims to limit when hasMore
  - test: src/lib/notifications.test.ts › getInbox › adds unread-only clause when unreadOnly is set
- **BR-033-2:** `getInbox` fans out on read: a user sees `audience = "USER"` rows matching `userId`, `audience = "ALL"` rows with `type = "SYSTEM"` (plus `"MARKETING"` only when `NotificationPreference.marketingOptIn` is `true` — a legal control under `docs/legal-compliance.md` Luật 91 Đ.28, though no unit test currently pins this broadcast-type filter), and `audience = "COURSE"` rows per `getNotificationScope` (team courses see all; active `MANAGED` class memberships see all; former `MANAGED` class memberships see `liveSessionId === null`; enrolled learners see legacy `classId === null`). Absence of a `NotificationReceipt` means unread and not dismissed.
  Evidence:
  - decision: D-43
  - code: src/lib/notifications.ts#getInbox
  - test: src/lib/notifications.test.ts › getInbox › P3-9: lớp ĐANG ở ⇒ thấy mọi thông báo lớp; lớp ĐÃ rời ⇒ không thấy hàng nhắc buổi live
- **BR-033-3:** `POST /api/notifications` requires `requireAdmin(req)` (401/403; does not call `logAdminAction`, see `OQ-033-2`), enforces `enforceRateLimit(admin.id, { name: "notif-broadcast", limit: 10, windowSec: 60 })`, validates `notificationBroadcastSchema` (`type` in `["MARKETING", "SYSTEM"]`, `title` 1–140 chars, `body` 1–2000 chars, optional `internalPath` `ctaUrl`, optional `icon`, optional `publishAt`/`expiresAt`, optional `idempotencyKey` 8–128 chars), rejects duplicate `idempotencyKey` via `claimIdempotencyKey` (24-hour TTL `86_400`s) with 409, and creates a single `Notification` with `audience = "ALL"` and `createdBy = admin.id` (201).
  Evidence:
  - decision: D-43
  - code: src/app/api/notifications/route.ts#POST
  - code: src/lib/rate-limit.ts#claimIdempotencyKey
  - code: src/lib/validation.ts#notificationBroadcastSchema
  - test: src/app/api/notifications/route.test.ts › POST /api/notifications › creates a broadcast as admin (201)
  - test: src/app/api/notifications/route.test.ts › POST /api/notifications › returns 409 on a duplicate idempotency key
  - test: src/app/api/notifications/route.test.ts › POST /api/notifications › maps a 403 from requireAdmin (non-admin)
- **BR-033-4:** `PATCH /api/notifications/{id}` requires `requireAuth(req)` (401), enforces `enforceRateLimit(user.id, { name: "notif-write", limit: 120, windowSec: 60 })`, validates `{ action: "read" | "dismiss" }` (400 otherwise), and upserts `NotificationReceipt` strictly for `(notificationId: id, userId: user.id)` (`dismiss` sets both `dismissedAt` and `readAt`, `read` sets `readAt`) without pre-checking `Notification` existence or audience visibility: targeting another user's `USER` notification returns 200 `{ id, action }` and writes a receipt for the caller only (no state change for the other user, no content leak), whereas an unknown `id` fails the FK constraint (`P2003`), which `handleApiError` (mapping only `P2025` and `P2002`) turns into 500 `"errors.generic"` + `reportError` (`OQ-033-3`).
  Evidence:
  - decision: D-43
  - code: src/app/api/notifications/[id]/route.ts#PATCH
  - code: src/lib/notifications.ts#markRead
  - code: src/lib/notifications.ts#dismiss
  - code: src/lib/api-helpers.ts#handleApiError
  - test: src/app/api/notifications/[id]/route.test.ts › PATCH /api/notifications/[id] › marks a notification read
  - test: src/app/api/notifications/[id]/route.test.ts › PATCH /api/notifications/[id] › dismisses a notification
- **BR-033-5:** `POST /api/notifications/read-all` requires `requireAuth(req)` (401), enforces `enforceRateLimit(user.id, { name: "notif-write", limit: 120, windowSec: 60 })`, and calls `markAllRead(user.id)` to upsert `readAt` in one `prisma.$transaction` for every currently unread visible notification (no-op when none).
  Evidence:
  - code: src/app/api/notifications/read-all/route.ts#POST
  - code: src/lib/notifications.ts#markAllRead
  - test: src/app/api/notifications/read-all/route.test.ts › POST /api/notifications/read-all › marks everything read for the caller
  - test: src/lib/notifications.test.ts › markRead / dismiss / markAllRead › markAllRead upserts a receipt per unread notification in a transaction
- **BR-033-6:** `GET /api/notifications/realtime-token` requires `requireAuth(req)` (401), enforces `enforceRateLimit(user.id, { name: "notif-rt-token", limit: 30, windowSec: 60 })`, and calls `mintSupabaseToken(user.id)` (HS256 JWT with `sub: userId`, `role: "authenticated"`, no `aud` claim, `iat`, `exp = iat + 3600` signed by `SUPABASE_JWT_SECRET`), returning 200 `{ token }` or 503 `"Realtime not configured"` when `SUPABASE_JWT_SECRET` is unset. In `HeaderNotificationBell`, the 90-second tab-visible poll (`POLL_MS`) and `visibilitychange` reload always run, while Realtime adds instant reloads when configured and refreshes its JWT every 50 minutes (`TOKEN_REFRESH_MS`).
  Evidence:
  - decision: D-44
  - code: src/app/api/notifications/realtime-token/route.ts#GET
  - code: src/lib/supabase-token.ts#mintSupabaseToken
  - code: src/lib/supabase-browser.ts#getSupabaseBrowser
  - test: src/app/api/notifications/realtime-token/route.test.ts › GET /api/notifications/realtime-token › returns a minted token
  - test: src/app/api/notifications/realtime-token/route.test.ts › GET /api/notifications/realtime-token › returns 503 when Realtime is not configured
  - test: src/lib/supabase-token.test.ts › mintSupabaseToken › encodes sub, role=authenticated, iat, and exp in the payload
- **BR-033-7:** `GET /api/cron/notifications-cleanup` authorizes strictly via `isCronAuthorized(req)` (`Authorization: Bearer ${CRON_SECRET}` with timing-safe SHA-256 comparison, returning 401 when `CRON_SECRET` is unset or mismatched — not an admin user route), runs daily at 03:00 UTC (`deploy/crontab.oracle`) inside `withCronRun("notifications-cleanup", ...)`, and deletes only `Notification` rows where `expiresAt` is non-null and `< now` (cascading `NotificationReceipt` rows via FK). Because `createTransactionalNotification`, `createCourseAnnouncement`, `upsertLiveSessionReminder`, `courseAnnouncementSchema`, and direct `tx.notification.create` writes in `src/lib/subscription.ts` and `src/lib/subscription-reminders.ts` never set `expiresAt`, the cron purges admin broadcasts with `expiresAt` only: `USER` rows (whose bodies may include user emails or names, e.g. `quiz/submit` and `enroll`) and the caller's receipts stay until the recipient's account is deleted (cascade); `COURSE` rows (`userId` is `null`) stay until their course, class, or live session is deleted (cascade on `courseId`/`classId`/`liveSessionId` in `prisma/schema.prisma`) or `deleteLiveSessionReminder` runs; and `ALL` broadcasts without `expiresAt` are never purged (`OQ-033-4`).
  Evidence:
  - decision: D-455
  - code: src/app/api/cron/notifications-cleanup/route.ts#GET
  - code: src/lib/cron/cron-auth.ts#isCronAuthorized
  - code: src/lib/notifications.ts#cleanupExpiredNotifications
  - test: src/app/api/cron/notifications-cleanup/route.test.ts › GET /api/cron/notifications-cleanup › deletes expired notifications when authorized
  - test: src/app/api/cron/notifications-cleanup/route.test.ts › GET /api/cron/notifications-cleanup › rejects a wrong secret (401)
  - test: src/app/api/cron/notifications-cleanup/route.test.ts › GET /api/cron/notifications-cleanup › rejects when CRON_SECRET is unset (401)
- **BR-033-8:** Notification `title` and `body` render as plain React text in `NotificationListItem` (no HTML rendering), and `ctaUrl` is validated on write (`internalPath` in `notificationBroadcastSchema` / `courseAnnouncementSchema`) and sanitized on click with `safeInternalPath(item.ctaUrl)` before `router.push` (blocking `//`, `/\`, and external URLs).
  Evidence:
  - decision: D-43
  - code: src/components/Notifications/NotificationListItem.tsx#NotificationListItem
  - code: src/components/Notifications/NotificationInbox.tsx#NotificationInbox
  - test: src/components/Notifications/NotificationInbox.test.tsx › NotificationInbox › does not navigate when the item's ctaUrl is protocol-relative
  - test: src/components/Notifications/NotificationInbox.test.tsx › NotificationInbox › does not navigate when the item's ctaUrl starts with a backslash
- **BR-033-9:** Realtime `postgres_changes` events are authorized only by the RLS `SELECT` policies in `prisma/migrations/20260623140000_notifications_rls/migration.sql` (`"userId" = (auth.jwt() ->> 'sub') OR "audience" = 'ALL'` on `littlehouse.notifications`, and `"userId" = (auth.jwt() ->> 'sub')` on `littlehouse.notification_receipts`; no later migration alters them). Therefore: `USER` rows for the caller and every `ALL` broadcast (including `MARKETING` even without `marketingOptIn`) trigger a reload (where `GET /api/notifications` filters out unconsented `MARKETING` rows); `COURSE` rows (`userId = null`) are never pushed by Realtime and arrive when the bell is opened (`HeaderNotificationBell.tsx` calls `load()`), via the 90-second poll or `visibilitychange` reload, or when another Realtime event triggers a reload; and a future-`publishAt` `USER`/`ALL` row triggers a reload at `INSERT` time but appears in the inbox only on a later reload after `publishAt`.
  Evidence:
  - decision: D-44
  - code: src/components/Header/components/HeaderNotificationBell.tsx#HeaderNotificationBell
  - code: src/lib/supabase-token.ts#mintSupabaseToken

## Scenarios

### S-033-1 Authenticated user reads their paginated inbox

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user
When they call `GET /api/notifications` (optionally with `cursor`, `limit`, `unreadOnly`)
Then the server returns 200 `{ items, unreadCount, nextCursor }` containing only published, unexpired, non-dismissed notifications visible to their `userId`, `marketingOptIn`, and course/class scope
Evidence:

- code: src/app/api/notifications/route.ts#GET
- code: src/lib/notifications.ts#getInbox
- test: src/app/api/notifications/route.test.ts › GET /api/notifications › returns the caller's inbox
- test: src/lib/notifications.test.ts › getInbox › passes cursor/skip when a cursor is given

### S-033-2 Non-admin is denied creating ALL broadcasts

Role: student, teacher-owner, co-teacher, teacher
Given a signed-in user whose `User.role` is not `"admin"`
When they call `POST /api/notifications`
Then `requireAdmin` rejects the request with 403
Evidence:

- code: src/app/api/notifications/route.ts#POST
- test: src/app/api/notifications/route.test.ts › POST /api/notifications › maps a 403 from requireAdmin (non-admin)

### S-033-3 Admin creates a global MARKETING or SYSTEM broadcast

Role: admin
Given an authenticated `admin`
When they call `POST /api/notifications` with a valid `notificationBroadcastSchema` payload (optional `idempotencyKey`, `publishAt`, `expiresAt`, `ctaUrl`)
Then the server creates one `Notification` row with `audience = "ALL"` (without writing `AdminAuditLog`) and returns 201 `{ id, type, title, publishAt }`
Evidence:

- code: src/app/api/notifications/route.ts#POST
- test: src/app/api/notifications/route.test.ts › POST /api/notifications › creates a broadcast as admin (201)

### S-033-4 Duplicate idempotencyKey or invalid broadcast payload is rejected

Role: admin
Given an authenticated `admin`
When they call `POST /api/notifications` with an invalid `type`/empty `title` or reuse an `idempotencyKey` already claimed within the 24-hour TTL
Then the server returns 400 on zod validation errors or 409 `"Duplicate broadcast (idempotency key already used)"` on a duplicate key
Evidence:

- code: src/app/api/notifications/route.ts#POST
- test: src/app/api/notifications/route.test.ts › POST /api/notifications › returns 409 on a duplicate idempotency key
- test: src/app/api/notifications/route.test.ts › POST /api/notifications › returns 400 on an invalid broadcast type (zod)

### S-033-5 User marks a notification read or dismissed

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user and an existing `Notification` id
When they call `PATCH /api/notifications/{id}` with `{ action: "read" }` or `{ action: "dismiss" }`
Then the server upserts only the caller's `NotificationReceipt` (`(id, user.id)`) and returns 200 `{ id, action }` (or 400 on an invalid action)
Evidence:

- code: src/app/api/notifications/[id]/route.ts#PATCH
- test: src/app/api/notifications/[id]/route.test.ts › PATCH /api/notifications/[id] › marks a notification read
- test: src/app/api/notifications/[id]/route.test.ts › PATCH /api/notifications/[id] › dismisses a notification
- test: src/app/api/notifications/[id]/route.test.ts › PATCH /api/notifications/[id] › returns 400 on an invalid action (zod)

### S-033-6 User marks all visible unread notifications read

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user with unread visible notifications
When they call `POST /api/notifications/read-all`
Then `markAllRead` upserts `readAt` receipts for all currently unread visible notifications in one transaction and returns 200 `{ ok: true }`
Evidence:

- code: src/app/api/notifications/read-all/route.ts#POST
- test: src/app/api/notifications/read-all/route.test.ts › POST /api/notifications/read-all › marks everything read for the caller
- test: src/lib/notifications.test.ts › markRead / dismiss / markAllRead › markAllRead no-ops when nothing unread

### S-033-7 Authenticated user mints a Supabase Realtime JWT (or gets 503 when unconfigured)

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user
When they call `GET /api/notifications/realtime-token`
Then `mintSupabaseToken` returns 200 `{ token }` (HS256 JWT with `sub = user.id`, `role = "authenticated"`, no `aud`, `ttlSeconds = 3600`) when `SUPABASE_JWT_SECRET` is set, or 503 when unset
Evidence:

- code: src/app/api/notifications/realtime-token/route.ts#GET
- code: src/lib/supabase-token.ts#mintSupabaseToken
- test: src/app/api/notifications/realtime-token/route.test.ts › GET /api/notifications/realtime-token › returns a minted token
- test: src/app/api/notifications/realtime-token/route.test.ts › GET /api/notifications/realtime-token › returns 503 when Realtime is not configured

### S-033-8 HeaderNotificationBell polls continuously, adds Realtime for USER/ALL rows, and opens dropdown

Role: student, teacher-owner, co-teacher, admin, teacher
Given a signed-in user in `Header`, `ShellTopbar`, or `Landing` (where `UtilityControls` mounts `HeaderNotificationBell`)
When the bell mounts and opens
Then it fetches `/api/notifications?limit=20`, always runs a 90s visibility-driven poll + `visibilitychange` reload (`COURSE` rows arrive on bell open, poll, `visibilitychange`, or a reload triggered by another Realtime event), additionally subscribes to `littlehouse.notifications` and `littlehouse.notification_receipts` via `getSupabaseBrowser` + `/api/notifications/realtime-token` when configured (refreshing every 50 minutes; RLS pushes `USER` and `ALL` rows only), displays the unread badge, and lets the user mark items read or click `markAllRead` / `viewAll` (`/notification`)
Evidence:

- code: src/components/Header/components/HeaderNotificationBell.tsx#HeaderNotificationBell
- code: src/components/Header/components/UtilityControls.tsx#UtilityControls
- test: src/components/Header/components/HeaderNotificationBell.test.tsx › HeaderNotificationBell — visibility gating › renders the bell for a signed-in user
- test: src/components/Header/components/HeaderNotificationBell.test.tsx › HeaderNotificationBell — Supabase Realtime subscription › authenticates then subscribes, and a postgres_changes event triggers a reload
- test: src/components/Header/components/HeaderNotificationBell.test.tsx › HeaderNotificationBell — visibility-driven poll safety net › reloads once the tab becomes visible again

### S-033-9 Unauthenticated callers are rejected with 401 and do not see the bell

Role: anonymous
Given an unauthenticated visitor
When they call `GET`/`POST /api/notifications`, `PATCH /api/notifications/{id}`, `POST /api/notifications/read-all`, or `GET /api/notifications/realtime-token`
Then all endpoints reject with 401, and `HeaderNotificationBell` renders `null`
Evidence:

- code: src/components/Header/components/HeaderNotificationBell.tsx#HeaderNotificationBell
- test: src/app/api/notifications/route.test.ts › GET /api/notifications › maps a 401 from requireAuth
- test: src/app/api/notifications/[id]/route.test.ts › PATCH /api/notifications/[id] › maps a 401 from requireAuth
- test: src/app/api/notifications/read-all/route.test.ts › POST /api/notifications/read-all › maps a 401 from requireAuth
- test: src/app/api/notifications/realtime-token/route.test.ts › GET /api/notifications/realtime-token › maps a 401 from requireAuth
- test: src/components/Header/components/HeaderNotificationBell.test.tsx › HeaderNotificationBell — visibility gating › renders nothing for an anonymous (signed-out) visitor

### S-033-10 Cleanup cron deletes expired notifications using CRON_SECRET

Role: anonymous
Given a cron caller (not an interactive user role) calling `GET /api/cron/notifications-cleanup`
When `Authorization: Bearer ${CRON_SECRET}` matches (`isCronAuthorized`)
Then `cleanupExpiredNotifications` deletes `Notification` rows with `expiresAt < now` (cascading receipts; leaving non-expiring `USER`/`COURSE` rows intact) and returns 200 `{ deleted }`; missing/wrong secret or unset `CRON_SECRET` returns 401
Evidence:

- code: src/app/api/cron/notifications-cleanup/route.ts#GET
- code: src/lib/cron/cron-auth.ts#isCronAuthorized
- test: src/app/api/cron/notifications-cleanup/route.test.ts › GET /api/cron/notifications-cleanup › deletes expired notifications when authorized
- test: src/app/api/cron/notifications-cleanup/route.test.ts › GET /api/cron/notifications-cleanup › rejects a wrong secret (401)
- test: src/app/api/cron/notifications-cleanup/route.test.ts › GET /api/cron/notifications-cleanup › rejects when CRON_SECRET is unset (401)

### S-033-11 Full inbox page paginates, dismisses, and rolls back failed mark-all-read

Role: student, teacher-owner, co-teacher, admin, teacher
Given a signed-in user on `/notification` (`NotificationPage` → `NotificationInbox`)
When they scroll/load more (`cursor`), dismiss an item (`PATCH` `dismiss`), or click Mark all as read (`POST /api/notifications/read-all`)
Then `Load more` appends the next cursor page, `dismiss` removes the item optimistically, and a failed `markAllRead` rolls back state and shows a snackbar error
Evidence:

- code: src/app/notification/page.tsx#NotificationPage
- code: src/components/Notifications/NotificationInbox.tsx#NotificationInbox
- test: src/components/Notifications/NotificationInbox.test.tsx › NotificationInbox › shows a Load more button only when a nextCursor is present, and appends the next page
- test: src/components/Notifications/NotificationInbox.test.tsx › NotificationInbox › dismisses an item, removing it from the list and firing the dismiss request
- test: src/components/Notifications/NotificationInbox.test.tsx › NotificationInbox › rolls back and reports when the read-all request fails

### S-033-12 Server-side producers create transactional notifications and course/session notices

Role: student, teacher-owner, co-teacher, admin, teacher
Given domain events across the platform
When those events execute server-side
Then they emit `Notification` rows via `createTransactionalNotification` (F-002 class invites, F-005 co-teacher invites & owner transfers, F-007 enrollment, F-010 video play, F-016 high-risk proctored quiz alerts, F-018 submissions, F-019 grading & reminders, F-029 course invites & signup backfill, plus future Certificates/Identity/Media specs), direct `tx.notification.create` (subscription expiry in `src/lib/subscription.ts` and expiry reminders in `src/lib/subscription-reminders.ts`; future Commercial spec), `createCourseAnnouncement` (F-005 owner transfer notice, F-032 announcements), and `upsertLiveSessionReminder` / `deleteLiveSessionReminder` (F-006 live sessions)
Evidence:

- code: src/lib/notifications.ts#createTransactionalNotification
- code: src/lib/notifications.ts#createCourseAnnouncement
- code: src/lib/notifications.ts#upsertLiveSessionReminder
- test: src/lib/notifications.test.ts › createTransactionalNotification / createCourseAnnouncement › creates a USER/TRANSACTIONAL row with optional fields defaulted
- test: src/lib/notifications.test.ts › upsertLiveSessionReminder / deleteLiveSessionReminder › creates a reminder carrying the session's classId and the liveSessionId column

### S-033-13 Admin composes broadcasts and views recent ALL broadcasts on /admin/notifications

Role: admin
Given an `admin` on `/admin/notifications` (`AdminNotificationsPage`, guarded by `requireAdminPage`)
When they submit `BroadcastForm` (`MARKETING` or `SYSTEM`, validated client-side with `safeInternalPath` and sent with a fresh `crypto.randomUUID()` `idempotencyKey` per click, so two separate clicks are not deduplicated)
Then the form posts to `POST /api/notifications`, refreshes the page, and `BroadcastList` displays the 20 most recent `audience = "ALL"` broadcasts
Evidence:

- code: src/app/admin/notifications/page.tsx#AdminNotificationsPage
- code: src/app/admin/notifications/BroadcastForm.tsx#BroadcastForm
- code: src/app/admin/notifications/BroadcastList.tsx#BroadcastList
- test: src/app/admin/notifications/page.test.tsx › AdminNotificationsPage › renders inside ModernAppPage (single main[data-app-page=list], h1)
- test: src/app/admin/notifications/BroadcastForm.test.tsx › BroadcastForm — sending › posts the trimmed fields with an idempotency key, defaulting to MARKETING
- test: src/app/admin/notifications/BroadcastList.test.tsx › BroadcastList › renders each broadcast with its type chip and title

### S-033-14 PATCH on another user's notification writes caller-only receipt; unknown id returns 500

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated caller calling `PATCH /api/notifications/{id}`
When `id` is another user's `USER` notification or a nonexistent `id`
Then another user's `id` returns 200 `{ id, action }` writing a `NotificationReceipt` only for the caller's `userId` (no state change for the other user, no content leak), whereas a nonexistent `id` triggers FK violation `P2003` and returns 500 `"errors.generic"` (`OQ-033-3`)
Evidence:

- code: src/app/api/notifications/[id]/route.ts#PATCH
- code: src/lib/notifications.ts#markRead
- code: src/lib/api-helpers.ts#handleApiError

### S-033-15 Exceeding notification read, token, or shared write rate limits returns 429

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated caller exceeding `notif-read` (120/60s on `GET /api/notifications`), `notif-rt-token` (30/60s on `GET /api/notifications/realtime-token`), or the shared per-user `notif-write` bucket (`rl:notif-write`, 120/60s shared across `PATCH /api/notifications/{id}`, `POST /api/notifications/read-all`, and `PATCH /api/notifications/preferences`)
When `enforceRateLimit` rejects the request
Then `handleApiError` returns 429
Evidence:

- code: src/app/api/notifications/route.ts#GET
- code: src/app/api/notifications/[id]/route.ts#PATCH
- code: src/app/api/notifications/read-all/route.ts#POST
- code: src/app/api/notifications/realtime-token/route.ts#GET
- code: src/lib/rate-limit.ts#enforceRateLimit
- code: src/lib/api-helpers.ts#handleApiError

### S-033-16 Admin exceeding broadcast rate limit returns 429

Role: admin
Given an authenticated `admin` exceeding `notif-broadcast` (10/60s on `POST /api/notifications`; non-admins receive 403 from `requireAdmin` first)
When `enforceRateLimit` rejects the request
Then `handleApiError` returns 429
Evidence:

- code: src/app/api/notifications/route.ts#POST
- code: src/lib/api-helpers.ts#handleApiError

## Endpoints

| Method & Path                         | Purpose                                                    |
| ------------------------------------- | ---------------------------------------------------------- |
| GET /api/notifications                | Fetch the caller's cursor-paginated inbox + `unreadCount`  |
| POST /api/notifications               | Create an `ALL`-audience broadcast (`MARKETING`/`SYSTEM`)  |
| PATCH /api/notifications/{id}         | Mark one notification `read` or `dismiss` for the caller   |
| POST /api/notifications/read-all      | Mark all currently unread visible notifications as read    |
| GET /api/notifications/realtime-token | Mint a 1-hour Supabase Realtime JWT for the signed-in user |
| GET /api/cron/notifications-cleanup   | Delete expired notifications (`expiresAt < now`) via cron  |

## UI surfaces

- **student, teacher-owner, co-teacher, admin, teacher:** `HeaderNotificationBell` is mounted inside `UtilityControls` (`notifications = true` by default in `Header`, `ShellTopbar`, and `Landing`; explicitly disabled with `notifications={false}` in `ShareEntryShell`) and renders `null` when signed out. Clicking "View all" navigates to `/notification` (`NotificationPage` wrapped in `NotificationLayout` `AuthGuard`), which renders `NotificationInbox` and `NotificationListItem`; legacy `/account/notifications` (`LegacyNotificationsRedirect`) redirects to `/notification`.
  Evidence:
  - code: src/components/Header/components/HeaderNotificationBell.tsx#HeaderNotificationBell
  - code: src/components/Header/components/UtilityControls.tsx#UtilityControls
  - code: src/components/AppShell/ShellTopbar.tsx#ShellTopbar
  - code: src/components/Header/index.tsx#Header
  - code: src/components/Landing/index.tsx#Landing
  - code: src/app/notification/page.tsx#NotificationPage
  - code: src/components/Notifications/NotificationInbox.tsx#NotificationInbox
  - code: src/app/account/notifications/page.tsx#LegacyNotificationsRedirect
- **admin:** `BroadcastForm` and `BroadcastList` on `/admin/notifications` (`AdminNotificationsPage`, guarded by `requireAdminPage`).
  Evidence:
  - code: src/app/admin/notifications/page.tsx#AdminNotificationsPage
  - code: src/app/admin/notifications/BroadcastForm.tsx#BroadcastForm
  - code: src/app/admin/notifications/BroadcastList.tsx#BroadcastList

## Data

- `Notification`
- `NotificationReceipt`
- `NotificationType`
- `NotificationAudience`

## Open questions

- **OQ-033-1:** `mintSupabaseToken` signs an HS256 JWT with `role = "authenticated"` and no `aud` claim (`src/lib/supabase-token.ts#mintSupabaseToken`) against a Supabase database shared with another app (`AGENTS.md`: `"the database is shared with another app"`), while `prisma/migrations/20260623140000_notifications_rls/migration.sql` assumes only that the `littlehouse` schema is not exposed via PostgREST; whether the other app's schemas grant access to `authenticated` is unverified, so the minted token's reach outside `littlehouse` is unknown. Tracked in #77.
  Evidence:
  - code: src/lib/supabase-token.ts#mintSupabaseToken
- **OQ-033-2:** `POST /api/notifications` uses `requireAdmin` without calling `logAdminAction` (`AdminAuditLog` is not written), whereas `.agents/skills/rbac/SKILL.md` specifies `requireAdmin(req) + logAdminAction` for `/api/admin/*` (`POST /api/notifications` sits outside `/api/admin/*` with no decision either way). Tracked in #78.
  Evidence:
  - code: src/app/api/notifications/route.ts#POST
- **OQ-033-3:** `PATCH /api/notifications/{id}` upserts `NotificationReceipt` without checking `Notification` existence first, so an unknown `id` fails the FK constraint (`P2003`) and `handleApiError` returns 500 (`"errors.generic"` + `reportError`) instead of 404, contradicting `.agents/skills/rbac/SKILL.md` rule 6 (`"A row the viewer may not know about returns 404, not 403"`). Tracked in #79.
  Evidence:
  - code: src/app/api/notifications/[id]/route.ts#PATCH
  - code: src/lib/api-helpers.ts#handleApiError
- **OQ-033-4:** Only admin broadcasts can set `expiresAt` (`createTransactionalNotification`, `createCourseAnnouncement`, `upsertLiveSessionReminder`, `courseAnnouncementSchema`, and direct `tx.notification.create` writes in `src/lib/subscription.ts` and `src/lib/subscription-reminders.ts` never set it), so `GET /api/cron/notifications-cleanup` never purges `USER` rows (whose bodies may contain user emails or names, e.g. `quiz/submit` and `enroll`), `COURSE` rows, `ALL` broadcasts without `expiresAt`, or receipts; `docs/legal-compliance.md` has no retention entry for `Notification` / `NotificationReceipt` (Luật 91/2025 minimisation). Tracked in #80.
  Evidence:
  - code: src/app/api/cron/notifications-cleanup/route.ts#GET
  - code: src/lib/notifications.ts#cleanupExpiredNotifications
  - code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
  - code: src/app/api/courses/[id]/enroll/route.ts#DELETE
  - code: src/lib/subscription.ts#expireDueSubscriptions
  - code: src/lib/subscription-reminders.ts#sendExpiryReminders
