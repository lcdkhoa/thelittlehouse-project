# F-054 Subscription Lifecycle

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

Admins grant or reset a user's subscription tier via `PATCH /api/admin/users/{id}/tier` (`grantTierByAdmin`), which enforces a mandatory duration (`1 | 3 | 6 | 12` months × 30 days) for paid tiers so every admin grant expires like a purchase (`D-184`), records an `ADMIN` `SubscriptionEvent` (distinct from `PATCH /api/admin/users/{id}` in F-047/F-048 which excludes `tier`; the unwrapped Better Auth `/api/auth/admin/update-user` perpetual-tier bypass is tracked in `#114`, see F-049), and refreshes the Redis-only Better Auth session cache (`refreshUserSessionCache`, F-042). Daily cron `GET /api/cron/subscriptions` (guarded by `isCronAuthorized` and wrapped in `withCronRun`) runs `expireDueSubscriptions` (downgrading non-demo users after the 7-day Vietnam-time grace period and demo users immediately at `tierExpiresAt`, recording `EXPIRE` events and refreshing session caches) and `sendExpiryReminders` (sending staged `T7`/`T3`/`T1`/`GRACE_START`/`GRACE_LAST` in-app `TRANSACTIONAL` notifications and Vietnamese reminder emails). Teachers and admins view their current plan, expiry/grace status, and `PlanBenefits` on `/account/subscription` (`AccountSubscriptionPage`, hidden on `flags.billing: false` brands).

## Roles

| Role          | Access                                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-054-5, S-054-13 (403 on `PATCH /api/admin/users/{id}/tier`; `/account/subscription` renders student stub pointing to `/courses`)                    |
| teacher-owner | not applicable — course ownership grants no extra subscription-lifecycle access; see teacher                                                              |
| co-teacher    | not applicable — co-teacher status grants no extra subscription-lifecycle access; see teacher                                                             |
| admin         | see S-054-1, S-054-2, S-054-3, S-054-4, S-054-6, S-054-11, S-054-14 (grants/resets any user's tier incl. self/admin; `/account/subscription` no benefits) |
| teacher       | see S-054-5, S-054-8, S-054-9, S-054-10, S-054-12, S-054-15 (403 on admin tier endpoint; receives reminders; views `/account/subscription`)               |
| anonymous     | see S-054-5, S-054-7, S-054-15 (401 on admin tier endpoint and cron without `CRON_SECRET`; `/account/subscription` renders header only)                   |

## Rules

- **BR-054-1:** `PATCH /api/admin/users/{id}/tier` runs `requireAdmin(req)` (`401`/`403`) → `adminSetTierSchema.parse` (`400`; `tier: "free" | "premium" | "ultra"`, `months?: 1 | 3 | 6 | 12`) → `prisma.user.findUnique` (`404`) → `grantTierByAdmin(id, tier, months)` (`400` `ADMIN_GRANT_MONTHS_REQUIRED` if `tier !== "free"` without `months`) → `logAdminAction` (`action: "user.tier"`, `resource: "user"`). There is no self-target or admin-on-admin block; an admin may target themself or another admin.
  Evidence:
  - decision: D-184
  - endpoint: PATCH /api/admin/users/{id}/tier
  - code: src/app/api/admin/users/[id]/tier/route.ts#PATCH
  - code: src/lib/validation.ts#adminSetTierSchema
  - test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › grants the tier for the requested number of months
  - test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › returns 400 when a paid tier is granted with no duration
- **BR-054-2:** `grantTierByAdmin` (`src/lib/subscription.ts`) resets `"free"` by clearing `tierExpiresAt` and `tierStartedAt` to `null` (forfeiting remaining time). For a paid tier (`termDays = months * 30`), downgrading below the user's current effective rank sets `expiresAt = addDays(now, termDays)` and `tierStartedAt = now` with no proration, whereas granting the same tier or upgrading reuses `computeGrant` (so calling `PATCH /api/admin/users/{id}/tier` twice with the same paid tier is **not** idempotent — it stacks another `months * 30` days as a `RENEW` while preserving `tierStartedAt`). Every call clears `expiryReminderFor`/`expiryReminderStage`, writes an `ADMIN` `SubscriptionEvent`, cancels lower-ranked `VIETQR` `PENDING` orders, calls `invalidateEntitlements()`, and calls `refreshUserSessionCache(userId)` after the transaction commits (`F-042`).
  Evidence:
  - decision: D-184
  - code: src/lib/subscription.ts#grantTierByAdmin
  - code: src/lib/session-cache.ts#refreshUserSessionCache
  - test: src/lib/subscription.test.ts › grantTierByAdmin › keeps the original start date when re-granting the same live tier (RENEW)
  - test: src/lib/subscription.test.ts › grantTierByAdmin — downgrading to a lower paid tier › grants exactly the chosen term and does NOT carry the pricier plan's leftover days
- **BR-054-3:** `SubscriptionEvent.type` is constrained by DB `CHECK` (`subscription_events_type_check`) to `SUBSCRIPTION_EVENT_TYPES` (`GRANT`, `RENEW`, `UPGRADE`, `DOWNGRADE`, `EXPIRE`, `ADMIN`).
  Evidence:
  - decision: D-460
  - code: src/lib/status-values.ts#SUBSCRIPTION_EVENT_TYPES
- **BR-054-4:** `GET /api/cron/subscriptions` checks `isCronAuthorized(req)` (`Authorization: Bearer <CRON_SECRET>` via SHA-256 + `timingSafeEqual`; `401` when missing, wrong, or `CRON_SECRET` is unset) before entering `withCronRun("subscriptions", ...)`. It invokes `expireDueSubscriptions(now)` and `sendExpiryReminders(now)` with one shared `Date`, catches errors independently so a failure in one still runs the other, and returns `500` if either failed or `200` with `{ expiredCount, expiredEmailCount, reminderCount, reminderEmailCount }`.
  Evidence:
  - decision: D-455
  - endpoint: GET /api/cron/subscriptions
  - code: src/app/api/cron/subscriptions/route.ts#GET
  - code: src/lib/cron/cron-auth.ts#isCronAuthorized
  - code: src/lib/cron/with-cron-run.ts#withCronRun
  - test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › runs both expiry and reminder helpers with one shared Date and returns all counts
  - test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › runs sendExpiryReminders even when expireDueSubscriptions throws, and returns 500 with reminder counts
- **BR-054-5:** `expireDueSubscriptions` (`src/lib/subscription.ts`) selects paid users past `graceCutoff(now)` (plus `isDemo: true` users past `now`), guards each update with a conditional `tx.user.updateMany({ where: { id, tier: { not: "free" }, OR: dueOr } })` so re-running the cron or racing with an IPN renewal is idempotent (`count === 0` skips), resets `tier: "free"`, nulls dates and reminder markers, inserts an `EXPIRE` `SubscriptionEvent`, calls `refreshUserSessionCache(u.id)`, and sends `EXPIRED` in-app `TRANSACTIONAL` notification + email (except for `isDemo`, `banned`, `admin`, or `flags.billing: false` brands).
  Evidence:
  - decision: D-470
  - decision: D-472
  - code: src/lib/subscription.ts#expireDueSubscriptions
  - test: src/lib/subscription.test.ts › expireDueSubscriptions › skips a user whose paid tier was renewed between read and write (count 0)
  - test: src/lib/subscription.test.ts › expireDueSubscriptions › demo user expired 1h ago is downgraded with EXPIRE event, no EXPIRED notification or email
  - test: src/lib/subscription.test.ts › expireDueSubscriptions › downgrades admin, banned, and billing-off brand users in DB without sending EXPIRED notification or email
- **BR-054-6:** `sendExpiryReminders` (`src/lib/subscription-reminders.ts`) evaluates stages `T7` (>3d..≤7d), `T3` (>1d..≤3d), `T1` (>0..≤1d), `GRACE_START` (in grace, >1d left), and `GRACE_LAST` (≤1d left in grace), skipping `GRACE_START`/`GRACE_LAST` for `isDemo` and skipping `banned`, `admin`, and `flags.billing: false` users (`shouldNotifyExpiry`). Idempotency per `(tierExpiresAt, stage)` is enforced via `shouldSendReminder` and a compare-and-set `tx.user.updateMany`. `deliverExpiryEmail` sends only to `!user.isDemo && user.emailVerified && shouldNotifyExpiry(user)`, uses `brand.hostnames[0]` (`https://${brand.hostnames[0]}`) or `NEXT_PUBLIC_APP_URL` fallback, sends hardcoded Vietnamese copy (`subscriptionExpiryEmail` using `vi.notifications.expiry`, whereas in-app `buildExpiryNotification` is bilingual `vi / en`), and ignores `NotificationPreference` (`F-034`) with no unsubscribe link because expiry notices are `TRANSACTIONAL`.
  Evidence:
  - decision: D-471
  - decision: D-472
  - code: src/lib/subscription-reminders.ts#sendExpiryReminders
  - code: src/lib/subscription-reminders.ts#deliverExpiryEmail
  - code: src/lib/email/templates.ts#subscriptionExpiryEmail
  - code: src/lib/subscription-reminder-copy.ts#buildExpiryNotification
- **BR-054-7:** `/account/subscription` (`AccountSubscriptionPage`) redirects to `/courses` when `brand.flags.billing` is `false` (`AccountNav` also hides the subscription tab), renders a student notice pointing to `/courses` when `user.role === "student"`, and for `teacher`/`admin` renders `PlanTicket` (`getAccountTicketData`), `PlanBenefits` (hidden for `admin`; resolves `FEATURE_REGISTRY` on `data.planKey` with `isAdmin: false`, `D-184`, never showing grant provenance), `PlanSummaryStrip`, and `PaymentSection` (orders belong to 8b).
  Evidence:
  - decision: D-154
  - decision: D-184
  - code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
  - code: src/app/account/components/PlanTicket.tsx#PlanTicket
  - code: src/components/Auth/PlanBenefits.tsx#PlanBenefits
  - code: src/app/account/components/AccountNav.tsx#AccountNav
  - test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › teacher sees ticket, benefits, strip with currentKey=premium, and payment history
  - test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › admin sees ticket and history, but NO benefits and strip currentKey is empty string

## Scenarios

### S-054-1 Admin grants a paid tier with fixed months on PATCH /api/admin/users/{id}/tier

Role: admin
Given an authenticated `admin` and an existing target user (including self or another admin)
When calling `PATCH /api/admin/users/{id}/tier` with `{ tier: "ultra", months: 3 }`
Then `grantTierByAdmin` sets `tier`, `tierExpiresAt` (`months * 30` days, prorating/stacking via `computeGrant` when upgrading or renewing), `tierStartedAt`, writes an `ADMIN` `SubscriptionEvent`, cancels lower `VIETQR` `PENDING` orders, calls `invalidateEntitlements()` and `refreshUserSessionCache(id)`, logs `user.tier` to `AdminAuditLog`, and returns `200`
Evidence:

- decision: D-184
- code: src/app/api/admin/users/[id]/tier/route.ts#PATCH
- code: src/lib/subscription.ts#grantTierByAdmin
- test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › grants the tier for the requested number of months
- test: src/lib/subscription.test.ts › grantTierByAdmin › grants a paid tier with an expiry and a start date, and logs an ADMIN event

### S-054-2 Re-granting the same live paid tier stacks time (non-idempotent RENEW)

Role: admin
Given a user on a live `"premium"` subscription with `tierStartedAt` and `tierExpiresAt`
When an `admin` calls `PATCH /api/admin/users/{id}/tier` twice with `{ tier: "premium", months: 1 }`
Then each call stacks `+30` days onto `tierExpiresAt`, preserves the original `tierStartedAt`, and writes an `ADMIN` `SubscriptionEvent`
Evidence:

- code: src/lib/subscription.ts#grantTierByAdmin
- test: src/lib/subscription.test.ts › grantTierByAdmin › keeps the original start date when re-granting the same live tier (RENEW)

### S-054-3 Admin downgrades a user to a lower paid tier without proration, or resets to free

Role: admin
Given a user on a live `"ultra"` subscription
When an `admin` grants `{ tier: "premium", months: 1 }` (downgrade) or `{ tier: "free" }` (reset)
Then downgrading sets `tierExpiresAt = now + 30d` and `tierStartedAt = now` without carrying leftover Ultra value, while resetting to `"free"` nulls both dates (forfeiting remaining time)
Evidence:

- code: src/lib/subscription.ts#grantTierByAdmin
- test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › resets to free without a duration
- test: src/lib/subscription.test.ts › grantTierByAdmin › resets to free by nulling both dates
- test: src/lib/subscription.test.ts › grantTierByAdmin — downgrading to a lower paid tier › grants exactly the chosen term and does NOT carry the pricier plan's leftover days

### S-054-4 Admin tier grant validation and missing user (400 / 404)

Role: admin
Given an authenticated `admin` calling `PATCH /api/admin/users/{id}/tier`
When `months` is invalid (e.g. `5`, `400` zod), `id` is missing (`404`), or a paid tier omits `months` (`400 ADMIN_GRANT_MONTHS_REQUIRED`)
Then the route rejects without mutating `User` or `SubscriptionEvent`
Evidence:

- code: src/app/api/admin/users/[id]/tier/route.ts#PATCH
- test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › returns 400 when a paid tier is granted with no duration
- test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › returns 400 on an unknown duration (zod)
- test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › returns 404 for an unknown user

### S-054-5 Non-admin or unauthenticated caller rejected on PATCH /api/admin/users/{id}/tier (401 / 403)

Role: anonymous, student, teacher
Given an unauthenticated caller or a `student`/`teacher` requesting `PATCH /api/admin/users/{id}/tier`
When `requireAdmin(req)` runs before validation or DB lookup
Then the route returns `401` (anonymous) or `403` (`student`/`teacher`)
Evidence:

- code: src/app/api/admin/users/[id]/tier/route.ts#PATCH
- test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › returns 403 for a non-admin

### S-054-6 Daily cron expires due subscriptions and sends staged reminders on GET /api/cron/subscriptions

Role: admin
Given a valid `Authorization: Bearer <CRON_SECRET>` header
When `GET /api/cron/subscriptions` runs
Then `withCronRun("subscriptions", ...)` records a `CronRun`, calls `expireDueSubscriptions(now)` and `sendExpiryReminders(now)` with one shared `Date`, and returns `200` with `{ success: true, expiredCount, expiredEmailCount, reminderCount, reminderEmailCount }`
Evidence:

- code: src/app/api/cron/subscriptions/route.ts#GET
- test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › runs both expiry and reminder helpers with one shared Date and returns all counts

### S-054-7 Cron rejects missing, wrong, or unset CRON_SECRET (401)

Role: anonymous
Given a request to `GET /api/cron/subscriptions` with a missing/invalid bearer token or an empty/unset `CRON_SECRET` env var
When `isCronAuthorized(req)` checks the header via SHA-256 + `timingSafeEqual`
Then the route returns `401` without creating a `CronRun` or running expiry/reminders
Evidence:

- code: src/app/api/cron/subscriptions/route.ts#GET
- code: src/lib/cron/cron-auth.ts#isCronAuthorized
- test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › rejects a wrong secret (401)
- test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › rejects when CRON_SECRET is unset (401)

### S-054-8 Re-running cron or racing with IPN renewal is idempotent for expiry and reminders

Role: teacher
Given `GET /api/cron/subscriptions` running twice on the same day or racing with a concurrent renewal
When `expireDueSubscriptions` runs conditional `updateMany` (`tier: { not: "free" }`) and `sendExpiryReminders` runs compare-and-set `updateMany` on `(tierExpiresAt, expiryReminderFor, expiryReminderStage)`
Then already-expired or just-renewed users yield `count === 0` and receive no duplicate `EXPIRE` event, notification, or email
Evidence:

- code: src/lib/subscription.ts#expireDueSubscriptions
- code: src/lib/subscription-reminders.ts#sendExpiryReminders
- test: src/lib/subscription.test.ts › expireDueSubscriptions › skips a user whose paid tier was renewed between read and write (count 0)

### S-054-9 Cron expires demo teachers immediately without grace or expiry notifications

Role: teacher
Given an `isDemo: true` user whose `tierExpiresAt < now`
When `expireDueSubscriptions(now)` runs
Then the demo user is downgraded to `"free"` with an `EXPIRE` `SubscriptionEvent` immediately (no 7-day grace window), and receives no `EXPIRED` notification or email
Evidence:

- decision: D-470
- code: src/lib/subscription.ts#expireDueSubscriptions
- test: src/lib/subscription.test.ts › expireDueSubscriptions › demo user expired 1h ago is downgraded with EXPIRE event, no EXPIRED notification or email

### S-054-10 Staged expiry and grace reminder emails use brand host and omit unverified/banned/billing-off users

Role: teacher
Given paid users entering `T7`, `T3`, `T1`, `GRACE_START`, or `GRACE_LAST`
When `sendExpiryReminders(now)` runs
Then verified non-demo, non-banned, non-admin teachers on `flags.billing: true` brands receive bilingual in-app `TRANSACTIONAL` notifications and Vietnamese `subscriptionExpiryEmail`s linking to `https://${brand.hostnames[0]}${renewPath}` (ignoring `NotificationPreference`, with no unsubscribe link), while `admin`, `banned`, and `flags.billing: false` users are skipped
Evidence:

- decision: D-471
- code: src/lib/subscription-reminders.ts#sendExpiryReminders
- code: src/lib/subscription-reminders.ts#deliverExpiryEmail
- code: src/lib/email/templates.ts#subscriptionExpiryEmail
- test: src/lib/subscription.test.ts › expireDueSubscriptions › downgrades admin, banned, and billing-off brand users in DB without sending EXPIRED notification or email

### S-054-11 Partial cron failure logs error and still executes the remaining phase (500)

Role: admin
Given `expireDueSubscriptions` throws during `GET /api/cron/subscriptions`
When the route catches the failure and logs via `reportError`
Then `sendExpiryReminders(now)` still executes and the route returns `500` with partial counts
Evidence:

- code: src/app/api/cron/subscriptions/route.ts#GET
- test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › runs sendExpiryReminders even when expireDueSubscriptions throws, and returns 500 with reminder counts

### S-054-12 Teacher views subscription status, grace alert, and plan benefits on /account/subscription

Role: teacher
Given an authenticated `teacher` on `/account/subscription` (`AccountSubscriptionPage`) on a billing-enabled brand
When the page loads `getAccountTicketData`, `getCatalog`, and recent orders
Then it renders `PlanTicket` (showing active expiry or grace warning + renew/change CTAs, never showing grant provenance), `PlanBenefits` (all `FEATURE_REGISTRY` items resolved on the teacher's plan), `PlanSummaryStrip`, and `PaymentSection`
Evidence:

- decision: D-184
- code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
- code: src/app/account/components/PlanTicket.tsx#PlanTicket
- code: src/components/Auth/PlanBenefits.tsx#PlanBenefits
- test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › teacher sees ticket, benefits, strip with currentKey=premium, and payment history

### S-054-13 Student sees friendly notice on /account/subscription

Role: student
Given an authenticated `student` visiting `/account/subscription`
When `AccountSubscriptionPage` checks `user.role === "student"`
Then it renders a `StubCard` notice pointing to `/courses` without `PlanTicket`, `PlanBenefits`, `PlanSummaryStrip`, or `PaymentSection`
Evidence:

- code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
- test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › student sees student stub, and NO ticket, benefits, strip, or history

### S-054-14 Admin sees PlanTicket and PlanSummaryStrip without PlanBenefits on /account/subscription

Role: admin
Given an authenticated `admin` visiting `/account/subscription`
When `AccountSubscriptionPage` renders
Then it shows `PlanTicket` (`admin` variant), `PlanSummaryStrip` with `currentKey=""`, and `PaymentSection`, while omitting `PlanBenefits`
Evidence:

- code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
- test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › admin sees ticket and history, but NO benefits and strip currentKey is empty string

### S-054-15 Brand with flags.billing: false redirects /account/subscription to /courses and hides tab

Role: anonymous, teacher
Given a brand with `flags.billing: false` (`D-154`)
When a user visits `/account/subscription` or renders `AccountNav`
Then `AccountSubscriptionPage` redirects to `/courses` and `AccountNav` omits the subscription tab
Evidence:

- decision: D-154
- code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
- code: src/app/account/components/AccountNav.tsx#AccountNav
- test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › redirects to /courses when billing is disabled on the brand
- test: src/app/account/components/AccountNav.test.tsx › AccountNav › hides the billing tab for a white-label brand

## Endpoints

| Method & Path                    | Purpose                                                         |
| -------------------------------- | --------------------------------------------------------------- |
| PATCH /api/admin/users/{id}/tier | Admin tier grant/downgrade/reset with mandatory expiry on paid  |
| GET /api/cron/subscriptions      | Daily cron for subscription expiry, grace, and reminder notices |

## UI surfaces

- **teacher / admin:** `/account/subscription` (`AccountSubscriptionPage` → `PlanTicket`, `PlanBenefits` for non-admin, `PlanSummaryStrip`, `PaymentSection`), linked from `AccountNav` when `flags.billing` is `true` and redirected to `/courses` when `false`.
  Evidence:
  - code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
  - code: src/app/account/components/PlanTicket.tsx#PlanTicket
  - code: src/components/Auth/PlanBenefits.tsx#PlanBenefits
  - code: src/app/account/components/AccountNav.tsx#AccountNav
- **student:** `/account/subscription` renders a student-only `StubCard` directing back to `/courses`.
  Evidence:
  - code: src/app/account/subscription/page.tsx#AccountSubscriptionPage

## Data

- `SubscriptionEvent`
- `User` (`tier`, `tierStartedAt`, `tierExpiresAt`, `expiryReminderFor`, `expiryReminderStage`, `isDemo` — owned by Identity & auth, F-047)
- `CronRun` (owned by Platform ops)
- `Notification` (owned by Communication, F-033)

## Open questions

None.
