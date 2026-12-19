# F-054 Subscription Lifecycle

Domain: Commercial
Status: as-is (verified 2026-12-14)

## Summary

Admins grant or reset a user's subscription tier via `PATCH /api/admin/users/{id}/tier` (`grantTierByAdmin`, surfaced in `UsersTable`, `UserActionsPanel`, and `useAdminUserActions`), which enforces a mandatory duration (`1 | 3 | 6 | 12` months × 30 days) for paid tiers so every admin grant expires like a purchase (`D-184`), records an `ADMIN` `SubscriptionEvent` (distinct from `PATCH /api/admin/users/{id}` in F-047/F-048 which excludes `tier`; the unwrapped Better Auth `/api/auth/admin/update-user` perpetual-tier bypass is tracked in `#114`, see F-049), and refreshes the Redis-only Better Auth session cache (`refreshUserSessionCache`, F-042). Daily cron `GET /api/cron/subscriptions` (`isCronAuthorized` + `withCronRun`) runs `expireDueSubscriptions` (downgrading non-demo users after the 7-day Vietnam-time grace period and demo users at the first cron run after `tierExpiresAt`, recording `EXPIRE` events and refreshing session caches) and `sendExpiryReminders` (sending staged `T7`/`T3`/`T1`/`GRACE_START`/`GRACE_LAST` notifications and Vietnamese reminder emails). Teachers and admins view their plan on `/account/subscription` (`AccountSubscriptionPage`, hidden on `flags.billing: false` brands), and non-admin teachers see expiring-soon/grace alerts via `SubscriptionBanner` on `/teach` (`getSubscriptionStatus`, `D-471`).

## Roles

| Role          | Access                                                                                                                                                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-054-5, S-054-13 (403 on `PATCH /api/admin/users/{id}/tier`; `/account/subscription` renders student stub pointing to `/courses`)                                                                                             |
| teacher-owner | not applicable — course ownership grants no extra subscription-lifecycle access; see teacher                                                                                                                                       |
| co-teacher    | not applicable — co-teacher status grants no extra subscription-lifecycle access; see teacher                                                                                                                                      |
| admin         | see S-054-1, S-054-2, S-054-3, S-054-4, S-054-14, S-054-16, S-054-18, S-054-19, S-054-20, S-054-21 (grants/resets any user incl. self/admin; `/account/subscription` no benefits)                                                  |
| teacher       | see S-054-5, S-054-12, S-054-15, S-054-17 (403 on admin tier endpoint; `/account/subscription` + `/teach` `SubscriptionBanner`)                                                                                                    |
| anonymous     | see S-054-5, S-054-6, S-054-7, S-054-8, S-054-9, S-054-10, S-054-11, S-054-15, S-054-22, S-054-23, S-054-24, S-054-25, S-054-26, S-054-27, S-054-28 (401 unpinned on admin tier; cron caller; `/account/subscription` header only) |

## Rules

- **BR-054-1:** `PATCH /api/admin/users/{id}/tier` runs `requireAdmin(req)` (`401`/`403`) → `adminSetTierSchema.parse` (`400`; hard-coded to `tier: "free" | "premium" | "ultra"`, `months?: 1 | 3 | 6 | 12`, so admin-created plans from `F-051` cannot be granted here — recorded debt, `D-499`) → `prisma.user.findUnique` (`404`) → `grantTierByAdmin(id, tier, months)` (`400` `ADMIN_GRANT_MONTHS_REQUIRED` if `tier !== "free"` without `months`) → `logAdminAction` (`action: "user.tier"`, `resource: "user"`). There is no self-target or admin-on-admin block; an admin may target themself or another admin (whose admin-owned courses resolve requestless `*ForTier` helpers on the admin's own `User.tier`).
  Evidence:
  - decision: D-184
  - endpoint: PATCH /api/admin/users/{id}/tier
  - code: src/app/api/admin/users/[id]/tier/route.ts#PATCH
  - code: src/lib/validation.ts#adminSetTierSchema
  - test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › grants the tier for the requested number of months
  - test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › returns 400 when a paid tier is granted with no duration
- **BR-054-2:** `grantTierByAdmin` (`src/lib/subscription.ts`) resets `"free"` by clearing `tierExpiresAt` and `tierStartedAt` to `null` (forfeiting remaining time). For a paid tier (`termDays = months * 30`), downgrading below the user's current effective rank sets `expiresAt = addDays(now, termDays)` and `tierStartedAt = now` with no proration, whereas granting the same tier or upgrading reuses `computeGrant` (intended stacking per `D-184`: calling twice with the same paid tier stacks another `months * 30` days as `RENEW` while preserving `tierStartedAt`). Every paid grant clears `expiryReminderFor`/`expiryReminderStage`, writes an `ADMIN` `SubscriptionEvent`, cancels lower-ranked `VIETQR` `PENDING` orders (`cancelLowerPendingOrders`, `D-472`), calls `invalidateEntitlements()`, and calls `refreshUserSessionCache(userId)` after commit (`F-042`); the `"free"` reset clears reminder markers, writes the `ADMIN` event, invalidates entitlements, and refreshes the session cache, but cancels nothing (`planRanks` is unset on the free path).
  Evidence:
  - decision: D-184
  - decision: D-472
  - code: src/lib/subscription.ts#grantTierByAdmin
  - code: src/lib/subscription-core.ts#computeGrant
  - code: src/lib/session-cache.ts#refreshUserSessionCache
  - test: src/lib/subscription.test.ts › grantTierByAdmin › keeps the original start date when re-granting the same live tier (RENEW)
  - test: src/lib/subscription-core.test.ts › computeGrant › extends from the existing expiry when granting the same tier (RENEW)
  - test: src/lib/subscription.test.ts › grantTierByAdmin — downgrading to a lower paid tier › grants exactly the chosen term and does NOT carry the pricier plan's leftover days
- **BR-054-3:** `SubscriptionEvent.type` is constrained by DB `CHECK` (`subscription_events_type_check`) to `SUBSCRIPTION_EVENT_TYPES` (`GRANT`, `RENEW`, `UPGRADE`, `DOWNGRADE`, `EXPIRE`, `ADMIN`). Writers: `applySubscriptionForOrder` and `downgradeByCredit` in `src/lib/subscription.ts` write `GRANT`/`RENEW`/`UPGRADE`/`DOWNGRADE` (8b); `grantTierByAdmin` writes `ADMIN`; `src/lib/auth-server.ts` writes `GRANT` for demo teachers (F-050); `expireDueSubscriptions` writes `EXPIRE`. No route or UI reads `SubscriptionEvent`.
  Evidence:
  - decision: D-460
  - code: src/lib/status-values.ts#SUBSCRIPTION_EVENT_TYPES
  - code: src/lib/subscription.ts#applySubscriptionForOrder
  - code: src/lib/subscription.ts#downgradeByCredit
  - code: src/lib/subscription.ts#grantTierByAdmin
  - code: src/lib/subscription.ts#expireDueSubscriptions
- **BR-054-4:** `GET /api/cron/subscriptions` checks `isCronAuthorized(req)` (`Authorization: Bearer <CRON_SECRET>` via SHA-256 + `timingSafeEqual`; `401` when missing, wrong, or `CRON_SECRET` is unset) before entering `withCronRun("subscriptions", ...)`. It invokes `expireDueSubscriptions(now)` and `sendExpiryReminders(now)` with one shared `Date`, catches errors independently so a failure in one still runs the other, and returns `500` if either failed or `200` with `{ expiredCount, expiredEmailCount, reminderCount, reminderEmailCount }`.
  Evidence:
  - decision: D-455
  - endpoint: GET /api/cron/subscriptions
  - code: src/app/api/cron/subscriptions/route.ts#GET
  - code: src/lib/cron/cron-auth.ts#isCronAuthorized
  - code: src/lib/cron/with-cron-run.ts#withCronRun
  - test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › runs both expiry and reminder helpers with one shared Date and returns all counts
  - test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › runs sendExpiryReminders even when expireDueSubscriptions throws, and returns 500 with reminder counts
- **BR-054-5:** `expireDueSubscriptions` (`src/lib/subscription.ts`) selects paid users past `graceCutoff(now)` (plus `isDemo: true` users past `now` — users with `tierExpiresAt: null` are never selected), guards each update with a conditional `tx.user.updateMany({ where: { id, tier: { not: "free" }, OR: dueOr } })` so re-running the cron or racing with an IPN renewal is idempotent (`count === 0` skips), resets `tier: "free"`, nulls dates and reminder markers, inserts an `EXPIRE` `SubscriptionEvent`, calls `refreshUserSessionCache(u.id)`, and sends `EXPIRED` in-app `TRANSACTIONAL` notification (with `ctaUrl: ctx.renewPath`) + `EXPIRED` email (except for `isDemo`, `banned`, `admin`, or `flags.billing: false` brands).
  Evidence:
  - decision: D-470
  - decision: D-472
  - code: src/lib/subscription.ts#expireDueSubscriptions
  - test: src/lib/subscription.test.ts › expireDueSubscriptions › skips a user whose paid tier was renewed between read and write (count 0)
  - test: src/lib/subscription.test.ts › expireDueSubscriptions › demo user expired 1h ago is downgraded with EXPIRE event, no EXPIRED notification or email
  - test: src/lib/subscription.test.ts › expireDueSubscriptions › downgrades admin, banned, and billing-off brand users in DB without sending EXPIRED notification or email
- **BR-054-6:** `sendExpiryReminders` (`src/lib/subscription-reminders.ts`) evaluates stages `T7` (>3d..≤7d), `T3` (>1d..≤3d), `T1` (>0..≤1d), `GRACE_START` (in grace, >1d left), and `GRACE_LAST` (≤1d left in grace). Demo users (`isDemo: true`) still receive `T7`/`T3`/`T1` in-app notifications (while `GRACE_START`/`GRACE_LAST` and all emails are skipped), whereas `banned`, `admin`, and `flags.billing: false` users receive neither notifications nor emails (`shouldNotifyExpiry`). Idempotency per `(tierExpiresAt, stage)` is enforced via `shouldSendReminder` (legacy `expiryReminderStage: null` with matching `expiryReminderFor` counts as `T7` already sent) and a compare-and-set `tx.user.updateMany`. `deliverExpiryEmail` sends only to `!user.isDemo && user.emailVerified && shouldNotifyExpiry(user)`, uses `brand.hostnames[0]` (`https://${brand.hostnames[0]}`) or `NEXT_PUBLIC_APP_URL` fallback, drops renew wording and links `/account/subscription` for `EXPIRED` (`D-472`), renders hardcoded Vietnamese copy (`subscriptionExpiryEmail`), and ignores `NotificationPreference` (`F-034`) with no unsubscribe link.
  Evidence:
  - decision: D-471
  - decision: D-472
  - code: src/lib/subscription-reminders.ts#sendExpiryReminders
  - code: src/lib/subscription-reminders.ts#deliverExpiryEmail
  - code: src/lib/email/templates.ts#subscriptionExpiryEmail
  - code: src/lib/subscription-reminder-copy.ts#expiryEmailCopy
  - test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › creates in-app notification but skips email for demo users
  - test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › skips admin and billing-off brand recipients (no notification, no email)
  - test: src/lib/subscription-reminders.test.ts › deliverExpiryEmail › uses brand hostname when present and points EXPIRED email to /account/subscription
- **BR-054-7:** `/account/subscription` (`AccountSubscriptionPage`) redirects to `/courses` when `brand.flags.billing` is `false` (`AccountNav` also hides the billing tab), renders a student notice pointing to `/courses` when `user.role === "student"`, and for `teacher`/`admin` renders `PlanTicket` (`getAccountTicketData`), `PlanBenefits` (hidden for `admin`; resolves `FEATURE_REGISTRY` on `data.planKey` with `isAdmin: false`, `D-184`, never showing grant provenance), `PlanSummaryStrip`, and `PaymentSection` (orders belong to 8b).
  Evidence:
  - decision: D-154
  - decision: D-184
  - code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
  - code: src/app/account/components/PlanTicket.tsx#PlanTicket
  - code: src/components/Auth/PlanBenefits.tsx#PlanBenefits
  - code: src/app/account/components/AccountNav.tsx#AccountNav
  - test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › teacher sees ticket, benefits, strip with currentKey=premium, and payment history
  - test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › admin sees ticket and history, but NO benefits and strip currentKey is empty string
- **BR-054-8:** `TeachPage` (`/teach`) loads `getSubscriptionStatus(user.id, now)` (`src/lib/subscription.ts`) only when `brand.flags.billing && user.role !== "admin"` and passes it to `TeacherToday` → `SubscriptionBanner` (`D-471`). `getSubscriptionStatus` sets `expiringSoon: phase === "active" && expiresAt - now <= 7 * DAY_MS`, `renewUrl` via `latestRenewIntervals`, and `graceEndsAt: null` when `user.isDemo` is `true`.
  Evidence:
  - decision: D-471
  - code: src/app/teach/page.tsx#TeachPage
  - code: src/lib/subscription.ts#getSubscriptionStatus
  - code: src/app/teach/components/today/SubscriptionBanner.tsx#SubscriptionBanner
  - test: src/lib/subscription.test.ts › getSubscriptionStatus › active within 7d (5d left) returns phase='active' and expiringSoon=true
  - test: src/lib/subscription.test.ts › getSubscriptionStatus › demo user in grace (expired 1h ago) returns phase='grace' and graceEndsAt=null
  - test: src/app/teach/components/today/SubscriptionBanner.test.tsx › SubscriptionBanner › renders warning alert with expiry date and renew link when active expiringSoon

## Scenarios

### S-054-1 Admin grants a paid tier with fixed months on PATCH /api/admin/users/{id}/tier

Role: admin
Given an authenticated `admin` and an existing target user
When calling `PATCH /api/admin/users/{id}/tier` with `{ tier: "ultra", months: 3 }`
Then `grantTierByAdmin` sets `tier`, `tierExpiresAt` (`months * 30` days, prorating/stacking via `computeGrant` when upgrading or renewing), `tierStartedAt`, writes an `ADMIN` `SubscriptionEvent`, cancels lower `VIETQR` `PENDING` orders, calls `invalidateEntitlements()` and `refreshUserSessionCache(id)`, logs `user.tier` to `AdminAuditLog`, and returns `200`
Evidence:

- decision: D-184
- code: src/app/api/admin/users/[id]/tier/route.ts#PATCH
- code: src/lib/subscription.ts#grantTierByAdmin
- test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › grants the tier for the requested number of months
- test: src/lib/subscription.test.ts › grantTierByAdmin › grants a paid tier with an expiry and a start date, and logs an ADMIN event

### S-054-2 Re-granting the same live paid tier stacks time (intended RENEW per D-184)

Role: admin
Given a user on a live `"premium"` subscription with `tierStartedAt` and `tierExpiresAt`
When an `admin` calls `PATCH /api/admin/users/{id}/tier` again with `{ tier: "premium", months: 1 }`
Then `computeGrant` adds `+30` days onto the existing `tierExpiresAt` as `RENEW`, and `grantTierByAdmin` preserves the original `tierStartedAt` (note: stacking is pinned on `computeGrant`, while `grantTierByAdmin` test asserts `tierStartedAt`)
Evidence:

- decision: D-184
- code: src/lib/subscription.ts#grantTierByAdmin
- code: src/lib/subscription-core.ts#computeGrant
- test: src/lib/subscription.test.ts › grantTierByAdmin › keeps the original start date when re-granting the same live tier (RENEW)
- test: src/lib/subscription-core.test.ts › computeGrant › extends from the existing expiry when granting the same tier (RENEW)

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

### S-054-5 Non-admin or unauthenticated caller rejected on PATCH /api/admin/users/{id}/tier (401 unpinned / 403)

Role: anonymous, student, teacher
Given an unauthenticated caller or a `student`/`teacher` requesting `PATCH /api/admin/users/{id}/tier`
When `requireAdmin(req)` runs before validation or DB lookup
Then the route returns `401` (anonymous; unpinned — cited test only mocks `403`) or `403` (`student`/`teacher`)
Evidence:

- code: src/app/api/admin/users/[id]/tier/route.ts#PATCH
- test: src/app/api/admin/users/[id]/tier/route.test.ts › PATCH /api/admin/users/[id]/tier › returns 403 for a non-admin

### S-054-6 Daily cron expires due subscriptions and sends staged reminders on GET /api/cron/subscriptions

Role: anonymous
Given a cron caller with a valid `Authorization: Bearer <CRON_SECRET>` header
When `GET /api/cron/subscriptions` runs
Then `withCronRun("subscriptions", ...)` records a `CronRun`, calls `expireDueSubscriptions(now)` and `sendExpiryReminders(now)` with one shared `Date`, and returns `200` with `{ success: true, expiredCount, expiredEmailCount, reminderCount, reminderEmailCount }`
Evidence:

- code: src/app/api/cron/subscriptions/route.ts#GET
- test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › runs both expiry and reminder helpers with one shared Date and returns all counts

### S-054-7 Cron rejects missing, wrong, or unset CRON_SECRET (401)

Role: anonymous
Given a cron caller to `GET /api/cron/subscriptions` with a missing/invalid bearer token or an empty/unset `CRON_SECRET` env var
When `isCronAuthorized(req)` checks the header via SHA-256 + `timingSafeEqual`
Then the route returns `401` without creating a `CronRun` or running expiry/reminders
Evidence:

- code: src/app/api/cron/subscriptions/route.ts#GET
- code: src/lib/cron/cron-auth.ts#isCronAuthorized
- test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › rejects a wrong secret (401)
- test: src/app/api/cron/subscriptions/route.test.ts › GET /api/cron/subscriptions › rejects when CRON_SECRET is unset (401)

### S-054-8 Re-running cron or racing with IPN renewal is idempotent for expiry and reminders

Role: anonymous
Given `GET /api/cron/subscriptions` running twice on the same day or racing with a concurrent renewal for a paid teacher
When `expireDueSubscriptions` runs conditional `updateMany` (`tier: { not: "free" }`) and `sendExpiryReminders` runs compare-and-set `updateMany` on `(tierExpiresAt, expiryReminderFor, expiryReminderStage)`
Then already-expired, already-reminded, or just-renewed users yield `count === 0` (second run reports `reminderCount: 0`) with no duplicate `EXPIRE` event, notification, or email
Evidence:

- code: src/lib/subscription.ts#expireDueSubscriptions
- code: src/lib/subscription-reminders.ts#sendExpiryReminders
- test: src/lib/subscription.test.ts › expireDueSubscriptions › skips a user whose paid tier was renewed between read and write (count 0)
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › skips notification and email when compare-and-set returns count 0 (concurrent cron)
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › does not duplicate when stage T3 was already sent for same expiry

### S-054-9 Cron expires demo teachers at first run after tierExpiresAt without grace or expiry notifications

Role: anonymous
Given an `isDemo: true` teacher whose `tierExpiresAt < now` (until the cron runs, `effectiveTier` still reads `"grace"` because `subscriptionPhase` has no `isDemo` arm)
When `expireDueSubscriptions(now)` runs on the first cron pass after expiry
Then the demo teacher is downgraded to `"free"` with an `EXPIRE` `SubscriptionEvent` and receives no `EXPIRED` notification or email
Evidence:

- decision: D-470
- decision: D-472
- code: src/lib/subscription.ts#expireDueSubscriptions
- test: src/lib/subscription.test.ts › expireDueSubscriptions › demo user expired 1h ago is downgraded with EXPIRE event, no EXPIRED notification or email

### S-054-10 Staged expiry and grace reminder emails use brand host and filter demo/unverified/banned/billing-off users

Role: anonymous
Given paid users entering `T7`, `T3`, `T1`, `GRACE_START`, or `GRACE_LAST` when the cron runs
When `sendExpiryReminders(now)` and `deliverExpiryEmail` execute
Then verified non-demo, non-banned, non-admin teachers on `flags.billing: true` brands receive bilingual in-app `TRANSACTIONAL` notifications and Vietnamese `subscriptionExpiryEmail`s linking to `https://${brand.hostnames[0]}${renewPath}` (ignoring `NotificationPreference`, with no unsubscribe link; `EXPIRED` email drops renew wording and links `/account/subscription`), demo users get `T7`/`T3`/`T1` in-app only, and `admin`, `banned`, and `flags.billing: false` users are skipped
Evidence:

- decision: D-471
- decision: D-472
- code: src/lib/subscription-reminders.ts#sendExpiryReminders
- code: src/lib/subscription-reminders.ts#deliverExpiryEmail
- code: src/lib/email/templates.ts#subscriptionExpiryEmail
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › creates in-app notification but skips email for demo users
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › creates in-app notification but skips email for unverified email users
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › skips admin and billing-off brand recipients (no notification, no email)
- test: src/lib/subscription-reminders.test.ts › deliverExpiryEmail › uses brand hostname when present and points EXPIRED email to /account/subscription

### S-054-11 Partial cron failure logs error and still executes the remaining phase (500)

Role: anonymous
Given a cron caller when `expireDueSubscriptions` throws during `GET /api/cron/subscriptions`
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
Then it renders a `ModernStubCard` notice pointing to `/courses` without `PlanTicket`, `PlanBenefits`, `PlanSummaryStrip`, or `PaymentSection`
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
Then `AccountSubscriptionPage` redirects to `/courses` and `AccountNav` omits the billing tab
Evidence:

- decision: D-154
- code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
- code: src/app/account/components/AccountNav.tsx#AccountNav
- test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › redirects to /courses when billing is disabled on the brand
- test: src/app/account/components/AccountNav.test.tsx › AccountNav › hides the billing tab for a white-label brand

### S-054-16 Admin grants or resets a user's tier via UsersTable, UserActionsPanel, and useAdminUserActions

Role: admin
Given an `admin` on `/admin/users` (`UsersTable` tier dialog) or `/admin/users/[id]` (`UserActionsPanel` Plan tab)
When selecting a paid tier + `months` (1/3/6/12) or `"free"` (hiding/omitting `months`) and saving
Then `useAdminUserActions.changeTier` calls `PATCH /api/admin/users/{id}/tier`, shows `admin.detail.tierSaved`, and refreshes the router
Evidence:

- code: src/app/admin/users/UsersTable.tsx#UsersTable
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- code: src/app/admin/users/useAdminUserActions.ts#useAdminUserActions
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › grants a tier with months via PATCH /api/admin/users/[id]/tier
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › saves the free tier without a months field in the payload
- test: src/app/admin/users/useAdminUserActions.test.tsx › useAdminUserActions › changeTier calls PATCH /api/admin/users/[id]/tier with tier and months
- test: src/app/admin/users/useAdminUserActions.test.tsx › useAdminUserActions › changeTier with free tier omits months

### S-054-17 Teacher sees SubscriptionBanner on /teach when expiring soon or in grace (hidden for admin and billing-off)

Role: teacher
Given an authenticated `teacher` on `/teach` (`TeachPage` → `TeacherToday` → `SubscriptionBanner`) on a `flags.billing: true` brand
When `getSubscriptionStatus` reports `expiringSoon: true` (≤7d), `phase: "grace"`, or `isDemo` in grace (`graceEndsAt: null`)
Then `SubscriptionBanner` renders a warning or error `ModernAlert` with `renewUrl` (or 24h demo copy without grace promise), while `TeachPage` skips `getSubscriptionStatus` when `flags.billing` is `false` or `user.role === "admin"`
Evidence:

- decision: D-471
- code: src/app/teach/page.tsx#TeachPage
- code: src/lib/subscription.ts#getSubscriptionStatus
- code: src/app/teach/components/today/SubscriptionBanner.tsx#SubscriptionBanner
- test: src/app/teach/components/today/SubscriptionBanner.test.tsx › SubscriptionBanner › renders warning alert with expiry date and renew link when active expiringSoon
- test: src/app/teach/components/today/SubscriptionBanner.test.tsx › SubscriptionBanner › renders error alert with expiry and grace-end dates and renew link in grace
- test: src/app/teach/components/today/SubscriptionBanner.test.tsx › SubscriptionBanner › renders 24h demo expiry message without grace promise when phase='grace' and graceEndsAt=null

### S-054-18 Admin grants same tier during grace (RENEW from old expiry + graceExtendHint)

Role: admin
Given a user in `"grace"` whose `tier` matches the selected tier in `UserActionsPanel`
When `UserActionsPanel` renders after mount and the `admin` submits `PATCH /api/admin/users/{id}/tier`
Then `UserActionsPanel` shows `admin.detail.graceExtendHint` (`isUserInGrace`), and `computeGrant` extends from the old `tierExpiresAt` (`RENEW`)
Evidence:

- decision: D-472
- code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
- code: src/lib/subscription-core.ts#computeGrant
- test: src/app/admin/users/[id]/UserActionsPanel.test.tsx › UserActionsPanel › shows grace continuation hint only when user is in grace and selected tier matches user.tier
- test: src/lib/subscription-core.test.ts › computeGrant — bảng 3.1 › grace + cùng gói ⇒ RENEW từ hạn cũ: 01/12 → 31/12 (trả ngày 04/12)

### S-054-19 Granting a tier on a legacy perpetual row (tierExpiresAt = null) starts fresh from now

Role: admin
Given an `admin` granting a paid tier to a user with a paid `tier` and `tierExpiresAt: null` (legacy or `#114` bypass)
When `grantTierByAdmin` / `computeGrant` computes the new grant
Then `computeGrant` returns `eventType: "GRANT"` with `expiresAt = addDays(now, purchasedDays)` (same-or-higher tier; a lower tier takes the downgrade branch with the same `now + months*30` result; the stored event type is `ADMIN`)
Evidence:

- code: src/lib/subscription-core.ts#computeGrant
- test: src/lib/subscription-core.test.ts › computeGrant — bảng 3.1 › tier trả phí + currentExpiresAt null ⇒ GRANT now + term (giữ hành vi cũ)

### S-054-20 Admin can grant or reset tier on self or another admin

Role: admin
Given an authenticated `admin` calling `PATCH /api/admin/users/{id}/tier` with their own `id` or another `admin`'s `id`
When `PATCH` runs with no self-target or admin-on-admin guard
Then `User.tier`, `tierExpiresAt`, and `tierStartedAt` are updated (affecting requestless `*ForTier` helpers on courses owned by that admin)
Evidence:

- code: src/app/api/admin/users/[id]/tier/route.ts#PATCH
- code: src/lib/subscription.ts#grantTierByAdmin

### S-054-21 Admin grant cancels lower-ranked VIETQR PENDING orders

Role: admin
Given an `admin` granting `"ultra"` to a user with a `PENDING` `VIETQR` order for `"premium"`
When `grantTierByAdmin` runs inside the transaction
Then `cancelLowerPendingOrders` sets the lower-ranked `VIETQR` `PENDING` order to `"CANCELED"`
Evidence:

- decision: D-472
- code: src/lib/subscription.ts#grantTierByAdmin
- test: src/lib/subscription.test.ts › grantTierByAdmin › cancels only VIETQR PENDING lower-ranked orders of the same user in the same transaction

### S-054-22 GRACE_START boundary sends grace reminder after expiry

Role: anonymous
Given a non-demo paid teacher 2 days past `tierExpiresAt`
When `sendExpiryReminders(now)` runs
Then `reminderStageFor` returns `"GRACE_START"` and sends the grace-start notification and email
Evidence:

- code: src/lib/subscription-reminders.ts#sendExpiryReminders
- code: src/lib/subscription-core.ts#reminderStageFor
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › sends GRACE_START copy when expired 2 days ago

### S-054-23 Legacy expiryReminderStage = null treats T7 as already sent

Role: anonymous
Given a user row with `expiryReminderFor` matching `tierExpiresAt` and `expiryReminderStage: null`
When `shouldSendReminder("T7", expiresAt, sent)` runs
Then it treats `T7` as already sent (`prevStage = "T7"`) and returns `false`
Evidence:

- code: src/lib/subscription-core.ts#shouldSendReminder
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › treats legacy expiryReminderFor match with stage=null as T7 already sent

### S-054-24 Renewal changing tierExpiresAt starts a fresh reminder cycle

Role: anonymous
Given a user previously reminded for an earlier `tierExpiresAt` who renewed to a new `tierExpiresAt`
When `sendExpiryReminders(now)` evaluates the user in the new expiry window
Then `shouldSendReminder` sees `sent.for !== expiresAt` and sends the stage for the new window (test: `T7`)
Evidence:

- code: src/lib/subscription-core.ts#shouldSendReminder
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › starts a fresh reminder cycle after renewal changes tierExpiresAt

### S-054-25 Unverified email receives in-app notification only, skipping email

Role: anonymous
Given a paid teacher with `emailVerified: false` inside the reminder window
When `sendExpiryReminders(now)` runs
Then an in-app `TRANSACTIONAL` notification is created (`reminderCount: 1`), while `deliverExpiryEmail` returns `false` (`reminderEmailCount: 0`)
Evidence:

- code: src/lib/subscription-reminders.ts#deliverExpiryEmail
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › creates in-app notification but skips email for unverified email users

### S-054-26 loadExpiryContext failure falls back to empty context map without aborting cron

Role: anonymous
Given a DB error inside `loadExpiryContext` during `sendExpiryReminders`
When `loadExpiryContext` catches and reports the error via `reportError`
Then it returns an empty `Map` so `sendExpiryReminders` still sends reminders with default `renewalPath` and `usage: null`
Evidence:

- code: src/lib/subscription-reminders.ts#loadExpiryContext
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › reports error and falls back to empty context map when loadExpiryContext queries fail

### S-054-27 Paid user with tierExpiresAt = null is never reminded or expired by cron (see #114)

Role: anonymous
Given a user with `tier = "premium"` and `tierExpiresAt = null` (e.g. via `#114`)
When `expireDueSubscriptions` and `sendExpiryReminders` query Postgres
Then `tierExpiresAt: null` matches neither `lt: cutoff` nor `{ gte, lte }`, so the user is never reminded or expired
Evidence:

- code: src/lib/subscription.ts#expireDueSubscriptions
- code: src/lib/subscription-reminders.ts#sendExpiryReminders

### S-054-28 Running cron twice or concurrently yields zero duplicate reminders

Role: anonymous
Given `sendExpiryReminders(now)` called twice at the same stage or concurrently
When the first run claims `(expiryReminderFor, expiryReminderStage)` via `updateMany`
Then the second run skips (`shouldSendReminder` false / `count === 0`), yielding `reminderCount: 0`
Evidence:

- code: src/lib/subscription-reminders.ts#sendExpiryReminders
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › does not duplicate when stage T3 was already sent for same expiry
- test: src/lib/subscription-reminders.test.ts › sendExpiryReminders › skips notification and email when compare-and-set returns count 0 (concurrent cron)

## Endpoints

| Method & Path                    | Purpose                                                         |
| -------------------------------- | --------------------------------------------------------------- |
| PATCH /api/admin/users/{id}/tier | Admin tier grant/downgrade/reset with mandatory expiry on paid  |
| GET /api/cron/subscriptions      | Daily cron for subscription expiry, grace, and reminder notices |

## UI surfaces

- **admin:** Tier-grant controls in `/admin/users` (`UsersTable` row action dialog with `PLAN_KEYS` + `GRANT_MONTHS` selects) and `/admin/users/[id]` (`UserActionsPanel` Plan tab with `isUserInGrace` `graceExtendHint`), wired to `useAdminUserActions.changeTier`.
  Evidence:
  - code: src/app/admin/users/UsersTable.tsx#UsersTable
  - code: src/app/admin/users/[id]/UserActionsPanel.tsx#UserActionsPanel
  - code: src/app/admin/users/useAdminUserActions.ts#useAdminUserActions
- **teacher / admin:** `/account/subscription` (`AccountSubscriptionPage` → `PlanTicket`, `PlanBenefits` for non-admin, `PlanSummaryStrip`, `PaymentSection`), linked from `AccountNav` when `flags.billing` is `true` and redirected to `/courses` when `false`. On `/teach`, `TeachPage` renders `SubscriptionBanner` inside `TeacherToday` when `brand.flags.billing && user.role !== "admin"`.
  Evidence:
  - code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
  - code: src/app/account/components/PlanTicket.tsx#PlanTicket
  - code: src/components/Auth/PlanBenefits.tsx#PlanBenefits
  - code: src/app/account/components/AccountNav.tsx#AccountNav
  - code: src/app/teach/page.tsx#TeachPage
  - code: src/app/teach/components/today/SubscriptionBanner.tsx#SubscriptionBanner
- **student:** `/account/subscription` renders a student-only `ModernStubCard` directing back to `/courses`.
  Evidence:
  - code: src/app/account/subscription/page.tsx#AccountSubscriptionPage

## Data

- `SubscriptionEvent` (no route or UI reads it)
- `User` (`tier`, `tierStartedAt`, `tierExpiresAt`, `expiryReminderFor`, `expiryReminderStage`, `isDemo` — owned by Identity & auth, F-047)
- `CronRun` (owned by Platform ops)
- `Notification` (owned by Communication, F-033)

## Open questions

None (see `BR-054-1` for `adminSetTierSchema` hard-coded tiers, and `#114` / F-049 for the unwrapped `/api/auth/admin/update-user` perpetual-tier bypass).
