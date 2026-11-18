# 🔔 Notifications (Phase 8)

> **Rà 2026-11-16 (D-455):** cron không còn chạy bằng Vercel Cron. Máy chủ Oracle gọi các endpoint `/api/cron/*` qua crontab (`deploy/crontab.oracle` → `deploy/run-cron.sh <tên>`, kèm `Authorization: Bearer $CRON_SECRET`). Mọi chỗ ghi "Vercel Cron (`vercel.json`)" bên dưới đọc là crontab đó.

In-app notification system: a header bell that carries **course invites** (transactional),
**ads / sale campaigns** (marketing) and **operational announcements** (system). See Decision Log
**D-43** in `learning-platform-redesign.md` for the authoritative decision record.

## Model

Three kinds (`NotificationType`):

| Type            | Cardinality | Consent    | Created by                                       |
| --------------- | ----------- | ---------- | ------------------------------------------------ |
| `TRANSACTIONAL` | 1→1 (user)  | none       | server-side app events only (e.g. course invite) |
| `MARKETING`     | 1→N (all)   | **opt-in** | admin broadcast                                  |
| `SYSTEM`        | 1→N (all)   | none       | admin broadcast                                  |

**Fan-out-on-read.** A broadcast is a **single** `Notification` row (`audience = ALL`, `userId`
null). Per-user read/dismiss state lives in `NotificationReceipt` (`@@unique([notificationId,
userId])`; a row exists only once the user interacts — absence means unread & not dismissed). A
campaign to N users therefore never writes N notification rows.

**Consent.** `NotificationPreference.marketingOptIn` defaults to **false**. MARKETING notifications
are filtered out at read time for users who haven't opted in; SYSTEM is always shown.

Tables (Postgres schema `littlehouse`): `notifications`, `notification_receipts`,
`notification_preferences`. Migration `20260623133845_add_notifications` (additive).

## Service & API

`src/lib/notifications.ts` (`"server-only"`) is the single data-access point:
`getInbox` · `markRead` · `dismiss` · `markAllRead` · `createTransactionalNotification` ·
`getPreference` / `setPreference`.

| Route                                      | Guard              | Purpose                                       |
| ------------------------------------------ | ------------------ | --------------------------------------------- |
| `GET /api/notifications`                   | `requireAuth`      | own inbox + `unreadCount` (cursor-paged)      |
| `PATCH /api/notifications/[id]`            | `requireAuth`      | `{action: "read" \| "dismiss"}` (own receipt) |
| `POST /api/notifications/read-all`         | `requireAuth`      | mark all visible unread read                  |
| `GET/PATCH /api/notifications/preferences` | `requireAuth`      | marketing consent toggle                      |
| `POST /api/notifications`                  | **`requireAdmin`** | create a broadcast (MARKETING/SYSTEM)         |

Standard contract: `jsonOk`/`jsonError`/`handleApiError`, zod validation
(`notificationBroadcastSchema`, `notificationPreferenceSchema`, `notificationQuerySchema`),
`runtime="nodejs"` + `dynamic="force-dynamic"`. Teachers cannot broadcast — they only trigger
transactional notifications indirectly (the invite route drops one for an already-registered
invitee).

## UI / surfaces

- **Bell:** `src/components/Header/components/HeaderNotificationBell.tsx` — Badge + dropdown, mounted
  before `HeaderAuth`, signed-in only, hydration-guarded. Nhà Nhỏ tokens only (`theme.palette.*`).
- **Admin broadcast:** `/admin/notifications` (`BroadcastForm` + `BroadcastList`) — compose a
  MARKETING/SYSTEM campaign + review recent broadcasts. Guarded by the admin-layout `AuthGuard`.
- **Consent:** `NotificationPreferencesSection` on `/account` (under the **Communication Preferences** tab) — marketing opt-in Switch. Course-level and lesson-level notification controls (planned) are also scoped to this tab.
- **Invite → notification:** the invites route creates one for an existing invitee; the Better Auth
  `user.create.after` hook backfills pending `CourseInvite`s into notifications at signup.

## Delivery / timeliness

**Supabase Realtime (slice 3, implemented) with a polling safety net.** The bell subscribes to
`postgres_changes` on `littlehouse.notifications` + `notification_receipts` and refreshes the inbox on
any change — instant, over a Supabase-hosted WebSocket, no Upstash quota, no long-lived connection on
Vercel. Polling (`GET /api/notifications`, 90s, tab-visible only) stays as a fallback for a dropped
socket or unconfigured Realtime.

**Identity bridge (Better Auth ↔ Supabase).** The app uses Better Auth, not Supabase Auth, so the
Realtime socket has no identity by default. `GET /api/notifications/realtime-token` mints a
short-lived **HS256 JWT** (`sub = userId`, `role = authenticated`) signed with `SUPABASE_JWT_SECRET`
(`src/lib/supabase-token.ts`); the client calls `supabase.realtime.setAuth(token)` before subscribing
and re-auths every ~50 min. RLS then filters the stream per user — no client-side filter needed.

**RLS** (migration `20260623140000_notifications_rls`): RLS enabled on both tables; SELECT policies
for the `authenticated` role — `notifications`: `"userId" = auth.jwt()->>'sub' OR audience = 'ALL'`;
`notification_receipts`: `"userId" = auth.jwt()->>'sub'`. Uses `auth.jwt()->>'sub'` (text), not
`auth.uid()` (which casts to uuid and would fail on cuid ids). The migration also `GRANT`s the role
schema/table access and adds both tables to the `supabase_realtime` publication. The Prisma
connection uses the table-owner role → **bypasses RLS**, so the API is unaffected; `littlehouse` is
not a PostgREST-exposed schema, so the grant opens no REST read path.

**Config** (all three needed for Realtime; absent → silent fallback to polling): `@supabase/supabase-js`
dependency, env `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`.
See `docs/ENV_SETUP.md` §5. Client: `src/lib/supabase-browser.ts` (Realtime-only client, session
persistence off).

## Security

- Every read is per-user (`requireAuth` + filter by `session.user.id`); no endpoint returns another
  user's notifications.
- Broadcast creation is **admin-only**.
- `title`/`body` rendered as **plain text** — never `dangerouslySetInnerHTML`.
- `ctaUrl` constrained to internal paths (`/…`) by `notificationBroadcastSchema` to block
  open-redirects.
- **Rate limiting** (`src/lib/rate-limit.ts`, `@upstash/ratelimit`): every route is limited per user
  id (read/write 120/min, realtime-token 30/min, broadcast 10/min). `RateLimitError` → 429. No-op
  when Upstash isn't configured.
- **Idempotency**: broadcast accepts an optional `idempotencyKey` (the admin form sends a
  `crypto.randomUUID()`); a repeated key is rejected 409 (`claimIdempotencyKey`, Redis `SET NX`).

## Scaling notes

- **Fan-out-on-read** keeps `notifications` flat regardless of user count — do not switch to
  per-user rows for broadcasts.
- **Background / scheduled campaigns** (`publishAt`): move fan-out work off the request path with
  **Upstash QStash** (serverless queue) or **Vercel Cron** (`vercel.json`). Not needed yet.
- **Redis (Upstash free)**: use only for an unread-count cache (short TTL) + rate limiting — never
  poll Redis (it burns the free command quota fast). Upstash REST is not a true pub/sub.
- **Cleanup** (implemented): Vercel Cron (`vercel.json`, daily 03:00 UTC) → `GET
/api/cron/notifications-cleanup` (auth `Bearer CRON_SECRET`) → `cleanupExpiredNotifications`
  deletes rows past `expiresAt` (receipts cascade). Keeps the table bounded.
- **Realtime at scale**: watch Supabase concurrent-connection limits per plan; escalate to a
  dedicated service (Ably/Pusher) only if exceeded.
- **Future segments**: an `audience = COURSE` value would let a teacher notify a course's enrolled
  learners (join via `Enrollment`); deferred.

## 📝 TODO: Course-level Notifications (Announcements, Reminders, Discussions)

To fully implement the Coursera-style course-specific settings shown under the "Course communications" settings tab (allowing learners to toggle Announcements, Reminders, and Discussion Forums notifications per course):

1. **Database Schema**:
   - Add columns directly to the `Enrollment` model or create a new `CourseNotificationPreference` model:
     - `announcementsEnabled` (Boolean, default: true)
     - `remindersEnabled` (Boolean, default: true)
     - `forumEnabled` (Boolean, default: true)
2. **API Layer**:
   - Create a `PATCH /api/account/courses/[id]/notifications` endpoint to persist settings when toggled in the UI.
3. **Notification Dispatch Logic**:
   - Update `src/lib/notifications.ts` (specifically during transactional or fanned-out notification generation).
   - Before delivering a course announcement, check the user's `announcementsEnabled` flag for that specific course enrollment to decide whether to create/display the notification.
