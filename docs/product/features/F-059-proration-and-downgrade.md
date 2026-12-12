# F-059 Proration & Downgrade

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

Time-proration (`src/lib/subscription-core.ts`) converts leftover subscription value into bonus or converted days at the canonical daily rate `MONTH price / 30` (integer-exact `Math.floor((remainingDays * oldMonthly) / newMonthly)` so `/ 30` cancels without float drift), with no cash refunds (`D-104`, `D-105`). Upgrades via `computeGrant` (`applySubscriptionForOrder`, `F-057`) add floored bonus days during `active` (0 bonus days in `grace`); renewals (`RENEW`) extend from `currentExpiresAt` (including during `grace`, `D-471`). Active paid users can self-service downgrade to a strictly lower-ranked plan without payment via `POST /api/payments/downgrade` (`downgradeByCredit`), which converts remaining days into a longer term on the cheaper plan, writes a `DOWNGRADE` `SubscriptionEvent`, and refreshes `refreshUserSessionCache` (`D-122`), while rejecting downgrades during `grace` with `409 errors.subscription.downgradeInGrace` (`D-471`).

## Roles

| Role          | Access                                                                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-059-1, S-059-2, S-059-3, S-059-4, S-059-5, S-059-7, S-059-8 (may call `POST /api/payments/downgrade`; 400 `DOWNGRADE_NO_ACTIVE_PLAN` on `free`) |
| teacher-owner | not applicable — course ownership grants no extra proration/downgrade access; see teacher                                                             |
| co-teacher    | not applicable — co-teacher status grants no extra proration/downgrade access; see teacher                                                            |
| admin         | see S-059-1, S-059-2, S-059-3, S-059-4, S-059-5, S-059-7, S-059-8                                                                                     |
| teacher       | see S-059-1, S-059-2, S-059-3, S-059-4, S-059-5, S-059-7, S-059-8, S-059-9                                                                            |
| anonymous     | see S-059-6 (401 on `POST /api/payments/downgrade`; `/upgrade` redirects to `/login`)                                                                 |

## Rules

- **BR-059-1:** `computeGrant` (`src/lib/subscription-core.ts`) computes term length from `termDays ?? TERM_DAYS[interval]` (`MONTH: 30`, `QUARTER: 90`, `YEAR: 365`; throws on unknown interval). When `subscriptionPhase === "free"` or `currentExpiresAt == null`, it returns `GRANT` (`now + purchasedDays`); when `currentTier === purchasedTier` (including during `grace`), it returns `RENEW` (`currentExpiresAt + purchasedDays`); when `phase === "grace"` and `purchasedRank < currentRank`, it returns `GRANT` (`now + purchasedDays`); otherwise (`UPGRADE`) it adds `bonusDays = purchasedMonthly > 0 ? Math.floor((remainingDays * (currentMonthly ?? 0)) / purchasedMonthly) : 0` onto `now + purchasedDays`.
  Evidence:
  - decision: D-104
  - decision: D-471
  - code: src/lib/subscription-core.ts#computeGrant
  - code: src/lib/subscription-core.ts#TERM_DAYS
  - test: src/lib/subscription-core.test.ts › computeGrant › upgrade premium→ultra adds 30 + floored bonus days
  - test: src/lib/subscription-core.test.ts › computeGrant — bảng 3.1 › grace + gói cao hơn ⇒ UPGRADE now + 30, không bonus
- **BR-059-2:** `computeDowngrade` (`src/lib/subscription-core.ts`) converts `remainingDays(currentExpiresAt, now)` via `targetMonthly > 0 ? Math.floor((rem * currentMonthly) / targetMonthly) : 0` and sets `expiresAt = addDays(now, days)`. `canonicalDailyRate(monthlyAmount)` is `monthlyAmount / 30` (used for display/audit; integer ratio cancels `/ 30` to avoid float drift).
  Evidence:
  - decision: D-105
  - code: src/lib/subscription-core.ts#computeDowngrade
  - code: src/lib/subscription-core.ts#canonicalDailyRate
  - test: src/lib/subscription-core.test.ts › computeDowngrade › cheaper target ⇒ more days from converted leftover value
  - test: src/lib/subscription-core.test.ts › computeDowngrade › zero target price yields zero days (same-instant expiry)
- **BR-059-3:** `POST /api/payments/downgrade` runs `requireAuth(req)` (`401`) → `downgradeSchema.parse` (`400`) → `downgradeByCredit(user.id, planKey)` (no rate limit, no `brand.flags.billing` check). Inside `prisma.$transaction`, `downgradeByCredit` rejects `curTier === "free"` (`400 DOWNGRADE_NO_ACTIVE_PLAN`), `subscriptionPhase === "grace"` (`409 errors.subscription.downgradeInGrace`, `D-471`), and `(ranks[targetPlanKey] ?? -1) >= (ranks[curTier] ?? 0)` (`400 DOWNGRADE_NOT_LOWER`), updates `User` (`tier`, `tierExpiresAt`, `tierStartedAt = now`, clears reminder markers), writes `SubscriptionEvent` (`DOWNGRADE`, `orderId: null`), calls `invalidateEntitlements()`, and runs `refreshUserSessionCache(userId)` post-commit (`D-122`). Unlike `applySubscriptionForOrder` and `grantTierByAdmin`, `downgradeByCredit` does not call `cancelLowerPendingOrders`.
  Evidence:
  - decision: D-105
  - decision: D-122
  - decision: D-471
  - endpoint: POST /api/payments/downgrade
  - code: src/app/api/payments/downgrade/route.ts#POST
  - code: src/lib/subscription.ts#downgradeByCredit
  - code: src/lib/validation.ts#downgradeSchema
  - test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › downgrades and returns the credit-conversion result
  - test: src/lib/subscription.test.ts › downgradeByCredit › rejects with 409 errors.subscription.downgradeInGrace when the user is in grace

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

### S-059-3 Downgrade rejects free users and equal/higher/unknown target plans (400)

Role: student, teacher, admin
Given an authenticated user on `free` or targeting a plan with rank `>=` current rank (or missing `planKey` body)
When calling `POST /api/payments/downgrade`
Then `free` returns `400 DOWNGRADE_NO_ACTIVE_PLAN`, equal/higher/unknown target returns `400 DOWNGRADE_NOT_LOWER` (unknown target defaults to rank `-1`, except when `curTier` is also absent at rank `0`), and invalid JSON body returns `400` zod
Evidence:

- code: src/app/api/payments/downgrade/route.ts#POST
- code: src/lib/subscription.ts#downgradeByCredit
- test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › maps a DomainError to 400 with its code
- test: src/app/api/payments/downgrade/route.test.ts › POST /api/payments/downgrade › returns 400 on an invalid body (zod)
- test: src/lib/subscription.test.ts › downgradeByCredit › rejects when the user has no active paid plan
- test: src/lib/subscription.test.ts › downgradeByCredit › rejects a target that is not strictly lower
- test: src/lib/subscription.test.ts › downgradeByCredit › does not crash when the current tier and target plan are both absent from the plan table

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

### S-059-7 UpgradePage computes proration vs downgrade previews from MONTH prices

Role: student, teacher, admin
Given an authenticated user visiting `/upgrade?plan=<planKey>&interval=<interval>` on a billing-enabled brand
When `targetRank < userRank && phase !== "grace"` (`isDowngrade = true`) vs upgrade/renew/grace
Then `UpgradePage` passes `targetMonthlyPrice` (the `MONTH` `PlanPrice`) into `computeDowngrade` / `computeGrant` so bonus/converted days never use the multi-month term price, and sets `renewFromExpiry` on same-tier renewal during `grace`
Evidence:

- decision: D-272
- decision: D-471
- code: src/app/upgrade/page.tsx#UpgradePage
- test: src/app/upgrade/page.test.tsx › UpgradePage — grace phase flow (D-471 P1) › keeps lower-ranked target as credit downgrade (isDowngrade=true) when user is active
- test: src/app/upgrade/page.test.tsx › UpgradePage — grace phase flow (D-471 P1) › treats lower-ranked target as a fresh purchase (isDowngrade=false, bonusDays=0) when user is in grace
- test: src/app/upgrade/page.test.tsx › UpgradePage — grace phase flow (D-471 P1) › extends from old expiry on same-tier renewal during grace and sets renewFromExpiry + fromDate

### S-059-8 UpgradeForm executes downgrade via ConfirmDialog and refreshes session

Role: student, teacher, admin
Given an authenticated user on `/upgrade` with `prorationPreview.isDowngrade === true`
When clicking the downgrade button, confirming in `ModernDialog`, and `POST /api/payments/downgrade` succeeds (or returns `409` / error)
Then on success `UpgradeForm` refreshes `authClient.getSession` (best-effort), closes the dialog, and navigates to `/account/subscription?success=1` (`router.refresh()`); on error it closes the dialog and renders the localized error in `ModernAlert`
Evidence:

- decision: D-446
- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — downgrade flow › submits the downgrade, refreshes the session, and navigates on success
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — downgrade flow › shows a localized message when downgrade returns 409 errors.subscription.downgradeInGrace
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — downgrade flow › still navigates even when refreshing the session throws (best-effort)

### S-059-9 UpgradeForm renders proration bonus days and grace continuation caption

Role: teacher
Given an authenticated `teacher` on `/upgrade` (`UpgradeForm`)
When `prorationPreview.bonusDays > 0` or `renewFromExpiry` is `true`
Then `UpgradeForm` renders the bonus-days row (omitted when `0`) and the old-expiry → new-expiry continuation caption
Evidence:

- decision: D-471
- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — receipt layout & payment methods › proration row shows only when there is a credit
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — receipt layout & payment methods › shows old expiry → new expiry and continuation caption when renewFromExpiry is true

## Endpoints

| Method & Path                | Purpose                                               |
| ---------------------------- | ----------------------------------------------------- |
| POST /api/payments/downgrade | Self-service credit-conversion downgrade (no payment) |

## UI surfaces

- **student, teacher, admin:** `/upgrade` (`UpgradePage` → `UpgradeForm`) renders `prorationPreview` (bonus days, grace continuation caption, or downgrade converted days) and the downgrade confirmation `ModernDialog`; hidden on `flags.billing: false` brands (redirects to `/courses`).
  Evidence:
  - code: src/app/upgrade/page.tsx#UpgradePage
  - code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm

## Data

- `User` (`tier`, `tierExpiresAt`, `tierStartedAt`, `expiryReminderFor`, `expiryReminderStage` — see `F-054`)
- `Plan` / `PlanPrice` (`MONTH` price used as canonical daily-rate basis — see `F-051`)
- `SubscriptionEvent` (`DOWNGRADE` written by `downgradeByCredit` — see `F-054`)

## Open questions

None.
