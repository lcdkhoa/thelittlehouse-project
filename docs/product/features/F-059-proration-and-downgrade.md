# F-059 Proration & Downgrade

Domain: Commercial
Status: as-is (verified 2026-12-14)

## Summary

Time-proration (`src/lib/subscription-core.ts`) converts leftover subscription value into bonus or converted days at the canonical daily rate `MONTH price / 30` (integer-exact `Math.floor((remainingDays * oldMonthly) / newMonthly)` so `/ 30` cancels without float drift), with no cash refunds (`D-104`, `D-105`). Upgrades via `computeGrant` (`applySubscriptionForOrder`, `F-057`) add floored bonus days during `active` (0 bonus days in `grace`); renewals (`RENEW`) extend from `currentExpiresAt` (including during `grace`, `D-471`). Active paid users can self-service downgrade without payment via `POST /api/payments/downgrade` (`downgradeByCredit`), which converts remaining days into a longer term on an active lower-ranked plan (rejecting unknown, retired, or unpriced paid targets with `400 errors.subscription.downgradeInvalidPlan` while still allowing a user on a retired current plan to leave it; `D-499`, `#127`), writes a `DOWNGRADE` `SubscriptionEvent`, and refreshes `refreshUserSessionCache` (`D-122`), while rejecting downgrades during `grace` with `409 errors.subscription.downgradeInGrace` (`D-471`). `/upgrade` proration/downgrade previews are specified in `F-051` (`S-051-12`).

## Roles

| Role          | Access                                                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| student       | see S-059-1, S-059-2, S-059-3, S-059-4, S-059-5, S-059-7, S-059-8, S-059-9, S-059-10, S-059-11, S-059-12, S-059-13 (may call `POST /api/payments/downgrade`; 400 `DOWNGRADE_NO_ACTIVE_PLAN` on `free`) |
| teacher-owner | not applicable — course ownership grants no extra proration/downgrade access; see teacher                                                                                                              |
| co-teacher    | not applicable — co-teacher status grants no extra proration/downgrade access; see teacher                                                                                                             |
| admin         | see S-059-1, S-059-2, S-059-3, S-059-4, S-059-5, S-059-7, S-059-8, S-059-9, S-059-10, S-059-11, S-059-12, S-059-13                                                                                     |
| teacher       | see S-059-1, S-059-2, S-059-3, S-059-4, S-059-5, S-059-7, S-059-8, S-059-9, S-059-10, S-059-11, S-059-12, S-059-13                                                                                     |
| anonymous     | see S-059-6 (401 on `POST /api/payments/downgrade`; `/upgrade` redirects to `/login`)                                                                                                                  |

## Rules

- **BR-059-1:** `computeGrant` (`src/lib/subscription-core.ts`) computes term length from `termDays ?? TERM_DAYS[interval]` (`MONTH: 30`, `QUARTER: 90`, `YEAR: 365`; throws on unknown interval). When `subscriptionPhase === "free"` or `currentExpiresAt == null`, it returns `GRANT` (`now + purchasedDays`); when `currentTier === purchasedTier` (including during `grace`), it returns `RENEW` (`currentExpiresAt + purchasedDays`); when `phase === "grace"` and `purchasedRank < currentRank`, it returns `GRANT` (`now + purchasedDays`); otherwise (`UPGRADE`) it adds `bonusDays = purchasedMonthly > 0 ? Math.floor((remainingDays * (currentMonthly ?? 0)) / purchasedMonthly) : 0` onto `now + purchasedDays`.
  Evidence:
  - decision: D-104
  - decision: D-471
  - code: src/lib/subscription-core.ts#computeGrant
  - code: src/lib/subscription-core.ts#TERM_DAYS
  - test: src/lib/subscription-core.test.ts › computeGrant › upgrade premium→ultra adds 30 + floored bonus days
  - test: src/lib/subscription-core.test.ts › computeGrant — bảng 3.1 › grace + gói cao hơn ⇒ UPGRADE now + 30, không bonus
- **BR-059-2:** `computeDowngrade` (`src/lib/subscription-core.ts`) converts `remainingDays(currentExpiresAt, now)` via `targetMonthly > 0 ? Math.floor((rem * currentMonthly) / targetMonthly) : 0` and sets `expiresAt = addDays(now, days)`. `canonicalDailyRate(monthlyAmount)` (`monthlyAmount / 30`) is unused outside tests (integer ratio cancels `/ 30` to avoid float drift).
  Evidence:
  - decision: D-105
  - code: src/lib/subscription-core.ts#computeDowngrade
  - code: src/lib/subscription-core.ts#canonicalDailyRate
  - test: src/lib/subscription-core.test.ts › computeDowngrade › cheaper target ⇒ more days from converted leftover value
  - test: src/lib/subscription-core.test.ts › computeDowngrade › zero target price yields zero days (same-instant expiry)
- **BR-059-3:** `POST /api/payments/downgrade` runs `requireAuth(req)` (`401`) → `downgradeSchema.parse` (`400`, `planKey` trimmed, 1–64 chars `/^[a-z0-9_]+$/`; `D-499`, `#127`) → `downgradeByCredit(user.id, planKey)` (no rate limit, no `brand.flags.billing` check). Inside `prisma.$transaction`, `downgradeByCredit` loads `getPlanContext(tx)` (which returns `ranks`, `monthly`, and `active` across all `Plan` rows; `PlanPrice.isActive` is deliberately not filtered for the unpriced check here — `S-059-13` tracks the preview/grant drift), rejects `curTier === "free"` (`400 DOWNGRADE_NO_ACTIVE_PLAN`), `subscriptionPhase === "grace"` (`409 errors.subscription.downgradeInGrace`, `D-471`), `active[targetPlanKey] !== true` or (`targetPlanKey !== "free"` and `(monthly[targetPlanKey] ?? 0) <= 0`) (`400 errors.subscription.downgradeInvalidPlan`; `D-499`, `#127` — a user on a retired _current_ plan can still leave it, while targeting their own retired current plan answers `downgradeInvalidPlan` rather than `DOWNGRADE_NOT_LOWER`), and `(ranks[targetPlanKey] ?? -1) >= (ranks[curTier] ?? 0)` (`400 DOWNGRADE_NOT_LOWER`), updates `User` (`tier`, `tierExpiresAt`, `tierStartedAt = now`, clears reminder markers), writes `SubscriptionEvent` (`DOWNGRADE`, `orderId: null`), calls `invalidateEntitlements()`, and runs `refreshUserSessionCache(userId)` post-commit (`D-122`). Unlike `applySubscriptionForOrder` and `grantTierByAdmin`, `downgradeByCredit` does not call `cancelLowerPendingOrders`.
  Evidence:
  - decision: D-105
  - decision: D-122
  - decision: D-471
  - endpoint: POST /api/payments/downgrade
  - code: src/app/api/payments/downgrade/route.ts#POST
  - code: src/lib/subscription.ts#downgradeByCredit
  - code: src/lib/subscription.ts#getPlanContext
  - code: src/lib/validation.ts#downgradeSchema
  - test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › downgrades and returns the credit-conversion result
  - test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › returns 400 when planKey exceeds 64 chars and does not call downgradeByCredit
  - test: src/lib/subscription.test.ts › downgradeByCredit › rejects with 409 errors.subscription.downgradeInGrace when the user is in grace
  - test: src/lib/subscription.test.ts › downgradeByCredit › rejects with 400 errors.subscription.downgradeInvalidPlan for an unknown target plan and writes nothing

## Scenarios

### S-059-1 Active paid user self-downgrades to a strictly lower tier via credit conversion

Role: student, teacher, admin
Given an authenticated user with an `active` paid plan (e.g. `ultra`)
When calling `POST /api/payments/downgrade` with `{ planKey: "premium" }`
Then `downgradeByCredit` converts leftover value via `computeDowngrade`, updates `User.tier`, `tierExpiresAt`, and `tierStartedAt = now`, writes a `DOWNGRADE` `SubscriptionEvent`, calls `invalidateEntitlements()` + `refreshUserSessionCache`, and returns `200` `{ tier, expiresAt }`
Evidence:

- decision: D-105
- decision: D-122
- code: src/app/api/payments/downgrade/route.ts#POST
- code: src/lib/subscription.ts#downgradeByCredit
- test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › downgrades and returns the credit-conversion result
- test: src/lib/subscription.test.ts › downgradeByCredit › converts leftover value to days of the cheaper plan

### S-059-2 Downgrade during 7-day grace period is rejected with 409 errors.subscription.downgradeInGrace

Role: student, teacher, admin
Given an authenticated paid user whose `subscriptionPhase === "grace"`
When calling `POST /api/payments/downgrade`
Then `downgradeByCredit` throws `DomainError("errors.subscription.downgradeInGrace", 409)` without mutating `User` or `SubscriptionEvent` (preventing a fresh 7-day grace loop)
Evidence:

- decision: D-471
- code: src/lib/subscription.ts#downgradeByCredit
- test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › maps DomainError(errors.subscription.downgradeInGrace, 409) to 409
- test: src/lib/subscription.test.ts › downgradeByCredit › rejects with 409 errors.subscription.downgradeInGrace when the user is in grace

### S-059-3 Downgrade rejects free users, equal/higher known plans, missing body (400), and malformed JSON (500)

Role: student, teacher, admin
Given an authenticated user calling `POST /api/payments/downgrade`
When `curTier === "free"` (`400 DOWNGRADE_NO_ACTIVE_PLAN`), `targetPlanKey` is an equal/higher known plan (`400 DOWNGRADE_NOT_LOWER`), `planKey` is missing (`400` zod `errors.validation`), or the request body is malformed JSON (`req.json()` throws `SyntaxError` → `500` via `handleApiError`, unpinned)
Then the route rejects without mutating `User` or `SubscriptionEvent`
Evidence:

- code: src/app/api/payments/downgrade/route.ts#POST
- code: src/lib/subscription.ts#downgradeByCredit
- test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › maps a DomainError to 400 with its code
- test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › returns 400 on an invalid body (zod)
- test: src/lib/subscription.test.ts › downgradeByCredit › rejects when the user has no active paid plan
- test: src/lib/subscription.test.ts › downgradeByCredit › rejects a target that is not strictly lower

### S-059-4 Upgrade proration adds floored integer bonus days (0 when purchasedMonthly is 0 or in grace)

Role: student, teacher, admin
Given an active paid user upgrading to a higher tier (or in `grace`)
When `computeGrant` computes the new expiry
Then `active` adds `Math.floor((remainingDays * currentMonthly) / purchasedMonthly)` bonus days onto `now + purchasedDays` (`0` if `purchasedMonthly <= 0`), while `grace` grants `now + purchasedDays` with `0` bonus days
Evidence:

- decision: D-104
- decision: D-471
- code: src/lib/subscription-core.ts#computeGrant
- test: src/lib/subscription-core.test.ts › computeGrant › upgrade premium→ultra adds 30 + floored bonus days
- test: src/lib/subscription-core.test.ts › computeGrant › upgrade with a zero purchased price yields no bonus days
- test: src/lib/subscription-core.test.ts › computeGrant — bảng 3.1 › grace + gói cao hơn ⇒ UPGRADE now + 30, không bonus

### S-059-5 Renewal and grace-phase lower-plan purchase rules in computeGrant

Role: student, teacher, admin
Given a paid user renewing the same tier (`active` or `grace`) or buying a lower-ranked tier while in `grace`
When `computeGrant` runs
Then same-tier renewal adds `purchasedDays` onto `currentExpiresAt` (`RENEW`), whereas lower-tier purchase during `grace` grants `now + purchasedDays` (`GRANT`)
Evidence:

- decision: D-471
- code: src/lib/subscription-core.ts#computeGrant
- test: src/lib/subscription-core.test.ts › computeGrant › renewing the same plan stacks onto the current expiry
- test: src/lib/subscription-core.test.ts › computeGrant — bảng 3.1 › grace + cùng gói ⇒ RENEW từ hạn cũ: 01/12 → 31/12 (trả ngày 04/12)
- test: src/lib/subscription-core.test.ts › computeGrant — bảng 3.1 › grace + gói thấp hơn ⇒ GRANT now + 30

### S-059-6 Unauthenticated caller receives 401 on POST /api/payments/downgrade

Role: anonymous
Given an unauthenticated caller
When calling `POST /api/payments/downgrade`
Then `requireAuth` rejects with `401`
Evidence:

- code: src/app/api/payments/downgrade/route.ts#POST
- test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › maps an AuthError to 401 when unauthenticated

### S-059-7 Unknown, retired, unpriced paid, or overlong planKey downgrade is rejected (400); retired current plan can still be left

Role: student, teacher, admin
Given an authenticated `active` paid user calling `POST /api/payments/downgrade` with a `planKey` failing `[a-z0-9_]{1,64}` (`400` zod), an unknown `planKey`, a retired lower-ranked plan (`isActive: false`), or an active lower paid plan with no `MONTH` price (versus a user on a retired _current_ plan downgrading to an active lower plan or `"free"`)
When `downgradeSchema.parse` or `downgradeByCredit` validates the target (`D-499`, `#127`)
Then invalid/inactive/unpriced paid targets reject with `400` (`errors.validation` or `errors.subscription.downgradeInvalidPlan`, localized in `UpgradeForm` — targeting the user's own retired current plan answers `downgradeInvalidPlan` rather than `DOWNGRADE_NOT_LOWER`, and `PlanPrice.isActive` is deliberately not filtered for the unpriced check) without mutating `User` or `SubscriptionEvent`, while a user on a retired current plan still downgrades to an active lower plan (or `"free"`)
Evidence:

- code: src/lib/validation.ts#downgradeSchema
- code: src/lib/subscription.ts#downgradeByCredit
- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › returns 400 when planKey exceeds 64 chars and does not call downgradeByCredit
- test: src/lib/subscription.test.ts › downgradeByCredit › rejects with 400 errors.subscription.downgradeInvalidPlan for an unknown target plan and writes nothing
- test: src/lib/subscription.test.ts › downgradeByCredit › rejects with 400 errors.subscription.downgradeInvalidPlan for a retired lower plan and writes nothing
- test: src/lib/subscription.test.ts › downgradeByCredit › rejects with 400 errors.subscription.downgradeInvalidPlan for an active lower paid plan with no MONTH price
- test: src/lib/subscription.test.ts › downgradeByCredit › allows a user on a retired plan to downgrade to an active lower plan
- test: src/lib/subscription.test.ts › downgradeByCredit › allows downgrading to active free plan (monthly 0)
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — downgrade flow › shows a localized message when downgrade returns 400 errors.subscription.downgradeInvalidPlan

### S-059-8 UpgradeForm executes downgrade via ConfirmDialog and refreshes session

Role: student, teacher, admin
Given an authenticated user on `/upgrade` with `prorationPreview.isDowngrade === true` (previewed by `UpgradePage` in `F-051` `S-051-12`)
When clicking the downgrade button, confirming in `ModernDialog`, and `POST /api/payments/downgrade` succeeds (or returns `409` / error)
Then on success `UpgradeForm` refreshes `authClient.getSession` (best-effort), closes the dialog, and navigates to `/account/subscription?success=1` (`router.refresh()`); on error it closes the dialog and renders the localized error in `ModernAlert`
Evidence:

- decision: D-446
- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — downgrade flow › submits the downgrade, refreshes the session, and navigates on success
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — downgrade flow › shows a localized message when downgrade returns 409 errors.subscription.downgradeInGrace
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — downgrade flow › still navigates even when refreshing the session throws (best-effort)

### S-059-9 Active paid user downgrades to free via /upgrade?plan=free (0 days, remaining value forfeited)

Role: student, teacher, admin
Given an authenticated `active` paid user visiting `/upgrade?plan=free`
When `UpgradePage` sets `isDowngrade = true` (`targetRank < userRank && phase !== "grace"`) and the user confirms in `UpgradeForm`
Then `POST /api/payments/downgrade` calls `downgradeByCredit(user.id, "free")` with `targetMonthly = 0` → `0` converted days, setting `User.tier = "free"` and `tierExpiresAt = now` (forfeiting remaining value; no test covers `/upgrade?plan=free` for an `active` user — `page.test.tsx` covers only the `grace` case)
Evidence:

- code: src/app/upgrade/page.tsx#UpgradePage
- code: src/lib/subscription.ts#downgradeByCredit
- code: src/lib/subscription-core.ts#computeDowngrade
- test: src/lib/subscription-core.test.ts › computeDowngrade › zero target price yields zero days (same-instant expiry)

### S-059-10 Missing User row in downgradeByCredit returns 404 P2025 (unpinned)

Role: student, teacher, admin
Given an authenticated session whose `User` row was deleted before `POST /api/payments/downgrade` runs
When `tx.user.findUniqueOrThrow` fails with `P2025`
Then `handleApiError` returns `404` (no test pins this)
Evidence:

- code: src/lib/subscription.ts#downgradeByCredit
- code: src/lib/api-helpers.ts#handleApiError

### S-059-11 Proration credit uses catalog MONTH price and floors partial days

Role: student, teacher, admin
Given an `active` paid user who bought at a discount or on `YEAR` pricing with fractional remaining days
When `applySubscriptionForOrder` or `downgradeByCredit` computes proration via `getPlanContext` + `computeGrant` / `computeDowngrade`
Then credit is calculated from the catalog `MONTH` `PlanPrice` (not the discounted/annual amount paid — no test pins this), and `remainingDays` floors (`Math.floor(ms / DAY_MS)`) so any partial day is lost (the cited `remainingDays` test pins only the floor)
Evidence:

- code: src/lib/subscription.ts#applySubscriptionForOrder
- code: src/lib/subscription-core.ts#remainingDays
- test: src/lib/subscription-core.test.ts › remainingDays › counts whole days to a future expiry

### S-059-12 Lower-tier PENDING gateway order paid while a higher tier is active runs UPGRADE branch

Role: student, teacher, admin
Given a `PENDING` `MOMO` or `VNPAY` order for `"premium"` whose buyer subsequently obtained `"ultra"` (`active`) before the gateway IPN arrives
When the IPN fulfills the `"premium"` order via `applySubscriptionForOrder` → `computeGrant`
Then because `computeGrant` has no active-lower guard and `curTier !== purchasedTier` (`phase === "active"`), it executes the `UPGRADE` branch: writing a `"UPGRADE"` `SubscriptionEvent`, dropping `User.tier` to `"premium"`, and awarding `bonusDays = Math.floor(rem * ultraMonthly / premiumMonthly)`
Evidence:

- code: src/lib/subscription.ts#applySubscriptionForOrder
- code: src/lib/subscription-core.ts#computeGrant

### S-059-13 getPlanContext ignores PlanPrice.isActive while UpgradePage filters it (preview/grant drift)

Role: student, teacher, admin
Given a plan where an admin clears the `MONTH` price (payload `amount: null` → row `isActive: false`, `amount` kept per `src/lib/plan-prices.ts`, `F-051`)
When `UpgradePage` previews proration vs `applySubscriptionForOrder` / `downgradeByCredit` executes `getPlanContext`
Then `UpgradePage` (`where: { isActive: true }`) treats the monthly price as `0`, whereas `getPlanContext` (`prices: { where: { interval: "MONTH" } }`, no `isActive` filter) still reads the deactivated `amount`, causing preview and grant/downgrade math to diverge
Evidence:

- code: src/lib/subscription.ts#getPlanContext
- code: src/app/upgrade/page.tsx#UpgradePage

## Endpoints

| Method & Path                | Purpose                                               |
| ---------------------------- | ----------------------------------------------------- |
| POST /api/payments/downgrade | Self-service credit-conversion downgrade (no payment) |

## UI surfaces

- **student, teacher, admin:** `/upgrade` (`UpgradePage` → `UpgradeForm`, preview rules in `F-051` `S-051-12`) renders `prorationPreview` (bonus days, grace continuation caption, or downgrade converted days) and the downgrade confirmation `ModernDialog`; hidden on `flags.billing: false` brands (redirects to `/courses`).
  Evidence:
  - code: src/app/upgrade/page.tsx#UpgradePage
  - code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm

## Data

- `User` (`tier`, `tierExpiresAt`, `tierStartedAt`, `expiryReminderFor`, `expiryReminderStage` — see `F-054`)
- `Plan` / `PlanPrice` (`MONTH` price used as canonical daily-rate basis — see `F-051`)
- `SubscriptionEvent` (`DOWNGRADE` written by `downgradeByCredit` — see `F-054`)

## Open questions

None (OQ-059-1 closed in `D-499`, `#127`).
