# F-051 Plans & Prices

Domain: Commercial
Status: as-is (verified 2026-12-14)

## Summary

`Plan` and `PlanPrice` store the subscription tiers (`free`, `premium`, `ultra`, plus any admin-created plans) and per-interval VND prices (`MONTH`, `QUARTER`, `YEAR`) that power `/pricing`, `/upgrade`, the `/` landing pricing band (`getLandingData`), and admin management on `/admin/plans`. Admins list, create, update, and delete plans via `GET`/`POST /api/admin/plans` and `PATCH`/`DELETE /api/admin/plans/{id}` (`requireAdmin`, `AdminAuditLog`, `invalidateEntitlements`), with per-term prices written transactionally by `applyPlanPrices` (`amount: null` sets `isActive: false` instead of deleting the row so order history and prior prices survive). Public `/pricing` (`PricingPage` + `PricingTable`) compares active plans across intervals and highlights auto-applied campaigns (`Discount` belongs to 8b); `/upgrade` (`UpgradePage` + `UpgradeForm`) renders the plan summary, proration/downgrade preview, and discount-code box up to the checkout/downgrade action (checkout and orders belong to 8b). White-label brands with `flags.billing: false` redirect `/pricing` and `/upgrade` to `/courses` and hide pricing navigation links as brand hygiene (`D-154`).

## Roles

| Role          | Access                                                                                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-051-4, S-051-10, S-051-11, S-051-12, S-051-13, S-051-20, S-051-22, S-051-24 (403 on `/api/admin/plans*`; pricing nav hidden; `/upgrade` not blocked; `/teaching`) |
| teacher-owner | not applicable — course ownership grants no extra plan-catalog privileges; see teacher                                                                                  |
| co-teacher    | not applicable — co-teacher status grants no extra plan-catalog privileges; see teacher                                                                                 |
| admin         | see S-051-1, S-051-2, S-051-3, S-051-5, S-051-6, S-051-7, S-051-8, S-051-9, S-051-11, S-051-13, S-051-15, S-051-16, S-051-18, S-051-19, S-051-21, S-051-24              |
| teacher       | see S-051-4, S-051-10, S-051-11, S-051-12, S-051-13, S-051-17, S-051-20, S-051-23, S-051-24 (403 on `/api/admin/plans*`; `/pricing` + `/upgrade`)                       |
| anonymous     | see S-051-4, S-051-10, S-051-13, S-051-14, S-051-17, S-051-20, S-051-23, S-051-24 (401 unpinned on `/api/admin/plans*`; `/pricing`; `/upgrade` → `/login`)              |

## Rules

- **BR-051-1:** `GET /api/admin/plans` and `POST /api/admin/plans` run `requireAdmin(req)` (`401`/`403`) first; `GET` returns `Plan` rows ordered by `rank` ascending (without `prices` or `features` relations), while `POST` parses `planCreateSchema` (`400` on invalid `key` `/^[a-z0-9_]+$/` or `> 64` chars, empty `name`, or non-integer `rank`; duplicate `rank` is allowed as `Plan.rank` has no unique constraint; `409 P2002` on duplicate `key` — field routing to `field: "key"` depends on Prisma `meta.target`, which the Prisma 7 driver adapter omits, see `#49`), creates `Plan` + `PlanPrice` rows via `applyPlanPrices` inside `prisma.$transaction`, calls `invalidateEntitlements()`, and logs `plan.create` to `AdminAuditLog`.
  Evidence:
  - endpoint: GET /api/admin/plans
  - endpoint: POST /api/admin/plans
  - code: src/app/api/admin/plans/route.ts#GET
  - code: src/app/api/admin/plans/route.ts#POST
  - code: src/lib/validation.ts#planCreateSchema
  - test: src/app/api/admin/plans/route.test.ts › GET /api/admin/plans › lists plans by rank for an admin
  - test: src/app/api/admin/plans/route.test.ts › POST /api/admin/plans › creates a plan with a price row per term and invalidates entitlements
- **BR-051-2:** `PATCH /api/admin/plans/{id}` runs `requireAdmin(req)` (`401`/`403`), parses `planUpdateSchema` (`planCreateSchema.partial()`, `400`; empty body `{}` is accepted), loads the stored `Plan.key` whenever `key !== undefined || isActive === false`, rejects a `key` change against the stored `Plan.key` with `409 errors.plan.keyImmutable` and rejects `isActive: false` on the `"free"` plan with `409 errors.plan.freeAlwaysActive` before writing, auditing, or invalidating (`D-499`, `#119`; sending the same `key`, `isActive: true` on `"free"`, or other fields on `"free"` proceeds), updates `Plan` (`404 P2025` if missing) and calls `applyPlanPrices` inside `prisma.$transaction`, calls `invalidateEntitlements()`, and logs `plan.update` to `AdminAuditLog`.
  Evidence:
  - decision: D-284
  - endpoint: PATCH /api/admin/plans/{id}
  - code: src/app/api/admin/plans/[id]/route.ts#PATCH
  - code: src/lib/plan-prices.ts#applyPlanPrices
  - code: src/lib/validation.ts#planUpdateSchema
  - test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › updates the plan and upserts the monthly price
  - test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › refuses with 409 errors.plan.keyImmutable when key changes and writes nothing
  - test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › refuses with 409 errors.plan.freeAlwaysActive when turning off the free plan
- **BR-051-3:** `applyPlanPrices` (`src/lib/plan-prices.ts`) writes `PlanPrice` rows (integer `amount >= 0` in `VND`, `BILLING_INTERVALS` = `MONTH` | `QUARTER` | `YEAR`, optional `savingPct` `0..99` and `showSaving` boolean) per interval key present in `prices`: omitted intervals are untouched, `amount: null` sets `isActive: false` via `updateMany` without deleting the row (keeping historical prices readable), and non-null `amount` upserts `{ planId, interval }` with `isActive: true`.
  Evidence:
  - decision: D-284
  - code: src/lib/plan-prices.ts#applyPlanPrices
  - code: src/lib/validation.ts#planPriceInputSchema
  - test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › stops selling a term when its amount is null
  - test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › leaves a term untouched when the payload omits it
- **BR-051-4:** `DELETE /api/admin/plans/{id}` runs `requireAdmin(req)`, reads `Plan.key` and `Plan.isActive`, and rejects in order without deleting, auditing, or invalidating: `key === "free"` → `409 errors.plan.freeUndeletable`, `isActive === true` → `409 errors.plan.deactivateFirst` (narrowing the checkout race window before counts; checkout reads the plan and creates the order in separate steps), and any `User.tier` or `Order.planKey` referencing `key` → `409 errors.plan.inUse` (`D-499`, `#119`); otherwise deletes the `Plan` (`404 P2025` if missing), calls `invalidateEntitlements()`, and logs `plan.delete` to `AdminAuditLog` (Postgres `onDelete: Cascade` removes child `PlanFeature` and `PlanPrice` rows). Deactivating (`isActive: false`) stops selling the plan (`/upgrade` redirects to `/pricing`, and `catalog.plans` keeps only `isActive: true` plans for `resolveRequiredPlan` and admin most-generous), while `getCatalog()` loads all plans into `catalog.cells` so existing subscribers keep their retired plan's values until `tierExpiresAt + GRACE_DAYS` (`D-499`, `#119`).
  Evidence:
  - endpoint: DELETE /api/admin/plans/{id}
  - code: src/app/api/admin/plans/[id]/route.ts#DELETE
  - code: src/lib/entitlements.ts#getCatalog
  - test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › deletes an unused plan and invalidates entitlements
  - test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › refuses with 409 errors.plan.deactivateFirst when deleting an active plan
  - test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › refuses with 409 errors.plan.freeUndeletable when deleting the free plan
  - test: src/lib/entitlements.test.ts › retired plans (isActive: false) › serves retired plan values to an active subscriber via requireFeature, getLimit, and getEntitlementSnapshot
- **BR-051-5:** Saving badges on `PricingTable` and `PlanFormDialog` are resolved by `resolveSavingPct` (`src/lib/subscription-core.ts`): `showSaving: false` returns `0`, an explicit `savingPct` clamps to `0..99`, and `savingPct: null` falls back to `autoSavingPct(monthly, termAmount, interval)` (floored whole percent against `TERM_MONTHS` = `MONTH: 1`, `QUARTER: 3`, `YEAR: 12`).
  Evidence:
  - decision: D-284
  - code: src/lib/subscription-core.ts#resolveSavingPct
  - code: src/lib/subscription-core.ts#autoSavingPct
  - test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › derives the saving badge from the monthly price as the admin types
  - test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › lets the admin pin the saving percent by hand instead
- **BR-051-6:** White-label brands with `flags.billing: false` redirect `/pricing` (`PricingPage`) and `/upgrade` (`UpgradePage`) to `/courses` and hide the pricing link in `HeaderPricingLink`, `HeaderMobileNav`, and `TeachShell`; `flags.billing` is UI hygiene only (`D-154`), not a security boundary.
  Evidence:
  - decision: D-154
  - code: src/app/pricing/page.tsx#PricingPage
  - code: src/app/upgrade/page.tsx#UpgradePage
  - code: src/components/Header/components/HeaderPricingLink.tsx#HeaderPricingLink
  - code: src/components/Header/components/HeaderMobileNav.tsx#HeaderMobileNav
  - code: src/components/AppShell/TeachShell.tsx#TeachShell
  - test: src/app/pricing/page.test.tsx › PricingPage — server page role tests › redirects to /courses when brand billing flag is false
  - test: src/components/Header/components/HeaderPricingLink.test.tsx › brand flags.billing=false: KHÔNG render gì cả
- **BR-051-7:** Public landing pricing band on `/` (`Home`, anonymous only; signed-in users redirect via `homeFor`) and `/teaching` (`TeachingLandingPage`, any visitor; `lane="teacher"`) calls `getLandingData` (`src/lib/landing-data.ts`) → `MarketingSections` to load active `Plan` rows ordered by `rank` ascending with their active `MONTH` `PlanPrice` and `max_active_students` seat cap (`planSeatCap`), failing open to an empty array on error; `/learning` (`lane="student"`) also calls `getLandingData`, but `MarketingSections` renders no plan list there. Neither `/` nor `/teaching` nor `getLandingData` checks `brand.flags.billing`, so a billing-off brand still shows prices on `/` and `/teaching`.
  Evidence:
  - decision: D-387
  - decision: D-444
  - code: src/lib/landing-data.ts#getLandingData
  - code: src/app/page.tsx#Home
  - code: src/app/teaching/page.tsx#TeachingLandingPage
  - code: src/components/Landing/MarketingSections.tsx#MarketingSections
  - code: src/components/Landing/MarketingSections.tsx#LandingPlan
  - test: src/components/Landing/MarketingSections.test.tsx › MarketingSections (D-444) › renders student marketing sections (free promise, no pricing table)

## Scenarios

### S-051-1 Admin lists plans on GET /api/admin/plans

Role: admin
Given an authenticated `admin`
When requesting `GET /api/admin/plans`
Then `requireAdmin` passes and the handler returns `200` with all `Plan` rows ordered by `rank` ascending
Evidence:

- code: src/app/api/admin/plans/route.ts#GET
- test: src/app/api/admin/plans/route.test.ts › GET /api/admin/plans › lists plans by rank for an admin

### S-051-2 Admin creates a plan with per-term prices on POST /api/admin/plans

Role: admin
Given an authenticated `admin`
When submitting valid `{ key, name, rank, prices }` (or omitting `prices`) to `POST /api/admin/plans`
Then `Plan` and any `PlanPrice` rows are created inside one `prisma.$transaction`, `invalidateEntitlements()` clears the catalog cache, `AdminAuditLog` records `plan.create`, and the route returns `201`
Evidence:

- code: src/app/api/admin/plans/route.ts#POST
- code: src/lib/plan-prices.ts#applyPlanPrices
- test: src/app/api/admin/plans/route.test.ts › POST /api/admin/plans › creates a plan with a price row per term and invalidates entitlements
- test: src/app/api/admin/plans/route.test.ts › POST /api/admin/plans › skips the price rows when prices is omitted

### S-051-3 Admin plan creation validation and duplicate-key conflict (400 / 409)

Role: admin
Given an authenticated `admin` calling `POST /api/admin/plans`
When `key` fails `/^[a-z0-9_]+$/` or `name`/`rank` is invalid (`400`), or `key` already exists (`P2002` → `409`; field routing to `field: "key"` depends on Prisma `meta.target`, which the Prisma 7 driver adapter omits — see `#49`)
Then the handler rejects without creating a plan or calling `invalidateEntitlements()`
Evidence:

- code: src/app/api/admin/plans/route.ts#POST
- code: src/lib/api-helpers.ts#handleApiError
- test: src/app/api/admin/plans/route.test.ts › POST /api/admin/plans › returns 400 on an invalid key (zod)

### S-051-4 Non-admin or anonymous caller rejected on /api/admin/plans* (401 unpinned / 403)

Role: anonymous, student, teacher
Given an unauthenticated caller or a `student`/`teacher` requesting `GET`/`POST /api/admin/plans` or `PATCH`/`DELETE /api/admin/plans/{id}`
When `requireAdmin` runs before validation or DB access
Then the route returns `401` (anonymous; unpinned in tests — cited tests only mock `403` from `requireAdmin`) or `403` (`student`/`teacher`)
Evidence:

- code: src/app/api/admin/plans/route.ts#GET
- code: src/app/api/admin/plans/[id]/route.ts#PATCH
- test: src/app/api/admin/plans/route.test.ts › GET /api/admin/plans › maps a 403 from requireAdmin
- test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › maps a 403 from requireAdmin

### S-051-5 Admin updates a plan and per-term prices on PATCH /api/admin/plans/{id}

Role: admin
Given an existing `Plan` and an authenticated `admin`
When calling `PATCH /api/admin/plans/{id}` with partial fields and `prices` for selected intervals (including `savingPct` / `showSaving`)
Then omitted intervals stay untouched, supplied intervals upsert `PlanPrice` with `isActive: true`, `invalidateEntitlements()` runs, `AdminAuditLog` records `plan.update`, and `200` is returned
Evidence:

- decision: D-284
- code: src/app/api/admin/plans/[id]/route.ts#PATCH
- code: src/lib/plan-prices.ts#applyPlanPrices
- test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › updates the plan and upserts the monthly price
- test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › upserts the quarterly and yearly prices with their saving badge (D-284)
- test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › leaves a term untouched when the payload omits it

### S-051-6 Admin deactivates a billing term by setting price amount to null

Role: admin
Given an active `PlanPrice` row for an interval
When an `admin` sends `PATCH /api/admin/plans/{id}` with `prices: { [interval]: { amount: null } }`
Then `applyPlanPrices` sets `isActive: false` on that `PlanPrice` row instead of deleting it, so the last price survives in the DB and in `PlanFormDialog` hints
Evidence:

- decision: D-284
- code: src/lib/plan-prices.ts#applyPlanPrices
- test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › stops selling a term when its amount is null
- test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › shows an empty price for a deactivated term and keeps its last price as a hint

### S-051-7 Admin deletes an unused inactive plan (missing returns 404; free, active, or in-use returns 409)

Role: admin
Given an authenticated `admin` calling `DELETE /api/admin/plans/{id}`
When the plan is inactive & unused vs missing vs `free`, active (`isActive: true`), or referenced by `User.tier` / `Order.planKey`
Then an inactive unused plan is deleted (cascading `PlanFeature` and `PlanPrice`), `invalidateEntitlements()` runs, and `AdminAuditLog` records `plan.delete`; a missing plan maps `P2025` to `404`; checks run in order: `free` → `409 errors.plan.freeUndeletable`, `isActive: true` → `409 errors.plan.deactivateFirst`, `User.tier`/`Order.planKey` count > 0 → `409 errors.plan.inUse`, all without deleting, auditing, or invalidating (`D-499`, `#119`)
Evidence:

- code: src/app/api/admin/plans/[id]/route.ts#DELETE
- code: src/lib/api-helpers.ts#handleApiError
- test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › deletes an unused plan and invalidates entitlements
- test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › refuses with 409 errors.plan.deactivateFirst when deleting an active plan
- test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › refuses with 409 errors.plan.freeUndeletable when deleting the free plan
- test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › refuses with 409 errors.plan.inUse when at least 1 user is on the plan key
- test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › refuses with 409 errors.plan.inUse when 0 users and 1 order reference the plan key

### S-051-8 Admin creates or edits plans in PlanFormDialog with live saving preview and 3-tier errors

Role: admin
Given an `admin` on `/admin/plans` (`PlansManager` + `PlanFormDialog`)
When opening create (`key` editable) or edit (`key` disabled), entering per-term prices, and submitting
Then `PlanFormDialog` validates empty `key`/`name` inline (keeping Save enabled), computes live auto-saving percentages from the monthly price, and routes server field errors (`field` depends on Prisma `meta.target`, omitted by the Prisma 7 driver adapter — see `#49`) or system errors to inline fields or snackbar toasts
Evidence:

- code: src/app/admin/plans/PlanFormDialog.tsx#PlanFormDialog
- code: src/app/admin/plans/PlansManager.tsx#PlansManager
- test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › keeps Save enabled and paints key/name errors on submit when create fields are empty
- test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › seeds edit mode from initial row and disables the key field
- test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › paints a server field error without a toast (tier 1)

### S-051-9 Admin deletes a plan from PlansManager after confirmation (or sees localized 409 error)

Role: admin
Given an `admin` on `/admin/plans` (`PlansManager`)
When clicking delete on a plan row and confirming in `ConfirmDialog`
Then `PlansManager` sends `DELETE /api/admin/plans/{id}`; on `200` it shows a success toast, closes the dialog, and refreshes the router, while on `409 errors.plan.inUse` it renders the localized error without refreshing
Evidence:

- code: src/app/admin/plans/PlansManager.tsx#PlansManager
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › delete asks confirmation
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › deletes a plan after confirming
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › shows the translated errors.plan.inUse message when DELETE returns 409

### S-051-10 Public /pricing page compares active plans, intervals, and features

Role: anonymous, student, teacher
Given a visitor on `/pricing` (`PricingPage` + `PricingTable`) on a brand with `flags.billing: true`
When switching billing intervals (`MONTH` / `QUARTER` / `YEAR`), searching features (diacritic-insensitive), toggling differences-only, or using the narrow-screen two-plan picker
Then `PricingTable` renders active plans ordered by `order` with VND prices, saving badges, feature values grouped by `FEATURE_CATEGORY_ORDER`, and `showYourPlan=true` only for authenticated `teacher` users (`false` for `student`, `admin`, and `anonymous`)
Evidence:

- code: src/app/pricing/page.tsx#PricingPage
- code: src/app/pricing/PricingTable.tsx#PricingTable
- test: src/app/pricing/page.test.tsx › PricingPage — server page role tests › passes showYourPlan=true when current user is a teacher
- test: src/app/pricing/page.test.tsx › PricingPage — server page role tests › passes showYourPlan=false when current user is a student
- test: src/app/pricing/PricingTable.test.tsx › PricingTable — search, filter, and category grouping › performs accent-insensitive Vietnamese diacritic search matching

### S-051-11 Grace-period display on /pricing differs for real vs demo teachers

Role: teacher, student, admin
Given a signed-in user on `/pricing` whose paid subscription has passed `tierExpiresAt`
When `subscriptionPhase` is `"grace"`
Then `PricingPage` passes `currentPhase: "grace"` and `graceEndsAt` for a non-demo user, while passing `graceEndsAt: null` for a `isDemo: true` teacher (who receives no grace promise)
Evidence:

- code: src/app/pricing/page.tsx#PricingPage
- test: src/app/pricing/page.test.tsx › PricingPage — server page role tests › passes currentPhase='grace' and graceEndsAt when user is in grace, and 'active' with null when active
- test: src/app/pricing/page.test.tsx › PricingPage — server page role tests › passes graceEndsAt=null for a demo teacher whose tier expired (no grace promise)

### S-051-12 Authenticated teacher views /upgrade proration or downgrade preview before checkout

Role: teacher, student
Given an authenticated user navigating to `/upgrade?plan=<planKey>&interval=<interval>` on a billing-enabled brand
When the target plan is active and non-zero (or is a lower-rank plan while active, triggering `isDowngrade`)
Then `UpgradePage` falls back unknown `interval` values to `"MONTH"`, redirects missing/unknown/free non-downgrade plans to `/pricing`, computes `computeGrant` or `computeDowngrade` proration previews, and renders `UpgradeForm` (checkout and downgrade execution belong to 8b)
Evidence:

- decision: D-272
- code: src/app/upgrade/page.tsx#UpgradePage
- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/upgrade/page.test.tsx › UpgradePage — grace phase flow (D-471 P1) › keeps lower-ranked target as credit downgrade (isDowngrade=true) when user is active
- test: src/app/upgrade/page.test.tsx › UpgradePage — grace phase flow (D-471 P1) › extends from old expiry on same-tier renewal during grace and sets renewFromExpiry + fromDate

### S-051-13 Brand with flags.billing: false hides pricing and redirects /pricing and /upgrade

Role: anonymous, student, teacher, admin
Given a request on a brand whose `flags.billing` is `false`
When the user visits `/pricing` or `/upgrade`, or renders `HeaderPricingLink`, `HeaderMobileNav`, or `TeachShell`
Then `PricingPage` and `UpgradePage` redirect to `/courses`, and the pricing navigation links render nothing
Evidence:

- decision: D-154
- code: src/app/pricing/page.tsx#PricingPage
- code: src/app/upgrade/page.tsx#UpgradePage
- code: src/components/Header/components/HeaderPricingLink.tsx#HeaderPricingLink
- code: src/components/AppShell/TeachShell.tsx#TeachShell
- test: src/app/pricing/page.test.tsx › PricingPage — server page role tests › redirects to /courses when brand billing flag is false
- test: src/components/AppShell/TeachShell.test.tsx › renders pricing link at bottom of rail when flags.billing is true, hides when false

### S-051-14 Anonymous visitor on /upgrade is redirected to /login with next parameter

Role: anonymous
Given an unauthenticated visitor requesting `/upgrade?plan=premium&interval=YEAR` on a billing-enabled brand
When `getCurrentUser()` returns `null`
Then `UpgradePage` redirects to `/login?next=%2Fupgrade%3Fplan%3Dpremium%26interval%3DYEAR`
Evidence:

- code: src/app/upgrade/page.tsx#UpgradePage

### S-051-15 Deactivating a plan stops new sales while preserving live subscribers' entitlements until expiry

Role: admin
Given paid subscribers with `User.tier = "legacy_pro"` and future `tierExpiresAt` (or within `GRACE_DAYS`)
When an `admin` sets `isActive: false` via `PATCH /api/admin/plans/{id}`
Then `getCatalog()` loads all plans into `catalog.cells` (so `requireFeature`, `getLimit`, `getEntitlementSnapshot`, and owner-tier helpers keep serving the retired plan's values until `tierExpiresAt + GRACE_DAYS`), while `catalog.plans` keeps only `isActive: true` plans so `resolveRequiredPlan` and admin most-generous ignore the retired plan (`D-499`, `#119`)
Evidence:

- code: src/app/api/admin/plans/[id]/route.ts#PATCH
- code: src/lib/entitlements.ts#getCatalog
- code: src/lib/entitlements-core.ts#resolveValue
- test: src/lib/entitlements.test.ts › retired plans (isActive: false) › loads all plans (no isActive filter) and keeps only active plans in catalog.plans
- test: src/lib/entitlements.test.ts › retired plans (isActive: false) › serves retired plan values to an active subscriber via requireFeature, getLimit, and getEntitlementSnapshot
- test: src/lib/entitlements.test.ts › retired plans (isActive: false) › drops a retired plan subscriber to free values once past tierExpiresAt + GRACE_DAYS
- test: src/lib/entitlements.test.ts › retired plans (isActive: false) › never upsells a retired plan in resolveRequiredPlan and ignores it for admin most-generous

### S-051-16 Admin cannot rename Plan.key (409) but can create plans with a duplicate rank

Role: admin
Given an authenticated `admin` calling `POST /api/admin/plans` or `PATCH /api/admin/plans/{id}`
When `rank` matches an existing plan's `rank`, or `PATCH` supplies a different `key` vs the same `key`
Then `POST` succeeds because `Plan.rank` has no unique constraint, `PATCH` with the same `key` proceeds, and `PATCH` with a different `key` returns `409 errors.plan.keyImmutable` without writing or auditing (`D-499`, `#119`)
Evidence:

- code: src/app/api/admin/plans/route.ts#POST
- code: src/app/api/admin/plans/[id]/route.ts#PATCH
- test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › refuses with 409 errors.plan.keyImmutable when key changes and writes nothing
- test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › allows PATCH with the same key and isActive: false

### S-051-17 Amount 0 vs null on /pricing and /upgrade

Role: anonymous, teacher
Given a `PlanPrice` with `amount: 0` (active) vs `amount: null` (`isActive: false`)
When `PricingTable` renders (anonymous or `teacher`) or `UpgradePage` renders (authenticated `teacher`; anonymous redirects to `/login` before the `chargeAmount` check)
Then `PricingTable` hides any interval tab where no plan has `amount > 0`, displays `pricing.free` for `termPrice === 0`, and falls back `termPrice` to the `MONTH` price when a term's `PlanPrice` is inactive (`amount: null`); `UpgradePage` redirects non-downgrade targets with `chargeAmount <= 0` to `/pricing` (note: the cited test covers only `plan=free`, and no test covers a non-free plan with `amount: 0`), while an inactive `amount: null` row is filtered out so `chargeAmount` falls back to the `MONTH` price without redirecting (if the `MONTH` row is also inactive, `chargeAmount` is 0 and it redirects)
Evidence:

- code: src/app/pricing/PricingTable.tsx#PricingTable
- code: src/app/upgrade/page.tsx#UpgradePage
- test: src/app/upgrade/page.test.tsx › UpgradePage — grace phase flow (D-471 P1) › redirects to /pricing instead of rendering a 0-VND VietQR checkout when plan=free in grace

### S-051-18 PATCH or DELETE /api/admin/plans/{id} on unknown id returns 404 (P2025)

Role: admin
Given an authenticated `admin`
When calling `PATCH /api/admin/plans/{id}` or `DELETE /api/admin/plans/{id}` with a non-existent `id`
Then Prisma throws `P2025` and `handleApiError` returns `404`
Evidence:

- code: src/app/api/admin/plans/[id]/route.ts#PATCH
- code: src/app/api/admin/plans/[id]/route.ts#DELETE
- code: src/lib/api-helpers.ts#handleApiError

### S-051-19 PATCH /api/admin/plans/{id} with an empty body succeeds

Role: admin
Given an authenticated `admin` and an existing `Plan`
When calling `PATCH /api/admin/plans/{id}` with `{}`
Then `planUpdateSchema` accepts the empty object, `applyPlanPrices(tx, id, undefined)` returns immediately leaving all `PlanPrice` rows untouched, and `200` is returned
Evidence:

- code: src/app/api/admin/plans/[id]/route.ts#PATCH
- code: src/lib/plan-prices.ts#applyPlanPrices

### S-051-20 English locale visitors on /pricing see Vietnamese DB feature names (OQ-052-1)

Role: anonymous, student, teacher
Given an `en` locale visitor on `/pricing` (`PricingPage`)
When `PricingPage` passes DB `Feature.name` directly to `PricingTable` (seeded in Vietnamese in `prisma/seed-content/plans.ts`)
Then category headers and units translate via `features.category.*` / `features.units.*`, while feature row names display the DB `Feature.name` string (`OQ-052-1`)
Evidence:

- code: src/app/pricing/page.tsx#PricingPage
- code: src/app/pricing/PricingTable.tsx#PricingTable

### S-051-21 Admin visiting /upgrade sees UpgradeForm for own effective tier

Role: admin
Given an authenticated `admin` visiting `/upgrade?plan=premium&interval=MONTH` on a billing-enabled brand
When `UpgradePage` checks `getCurrentUser()` without a role exclusion
Then `UpgradePage` computes `effectiveTier(user.tier, user.tierExpiresAt, now)` and renders `UpgradeForm`
Evidence:

- code: src/app/upgrade/page.tsx#UpgradePage

### S-051-22 Student reaching /upgrade sees UpgradeForm

Role: student
Given an authenticated `student` visiting `/upgrade?plan=premium&interval=MONTH` on a billing-enabled brand
When `UpgradePage` runs without a `student` role check
Then `UpgradePage` renders `UpgradeForm` (no student redirect exists on `/upgrade`, unlike `/account/subscription`, which shows students a stub)
Evidence:

- code: src/app/upgrade/page.tsx#UpgradePage

### S-051-23 /pricing highlight query parameter emphasizes the matching plan card

Role: anonymous, teacher
Given a visitor opening `/pricing?highlight=premium`
When `PricingPage` passes `highlightKey="premium"` to `PricingTable`
Then `PricingTable` highlights the `"premium"` plan card (`p.key === highlightKey`)
Evidence:

- code: src/app/pricing/page.tsx#PricingPage
- code: src/app/pricing/PricingTable.tsx#PricingTable

### S-051-24 Landing page pricing band displays active plans and seat caps

Role: anonymous, student, teacher, admin
Given a visitor on `/` (anonymous only; signed-in users redirect via `homeFor`) or `/teaching` (any visitor; `lane="teacher"`) — `/learning` (`lane="student"`) loads `getLandingData` but `MarketingSections` renders no plan list
When `getLandingData()` queries active `Plan` rows by `rank` ascending with active `MONTH` `PlanPrice` and `max_active_students` (without checking `brand.flags.billing`, so a billing-off brand still shows prices on `/` and `/teaching`)
Then `MarketingSections` renders the landing pricing band with each plan's monthly amount and seat cap
Evidence:

- decision: D-387
- decision: D-444
- code: src/lib/landing-data.ts#getLandingData
- code: src/app/page.tsx#Home
- code: src/app/teaching/page.tsx#TeachingLandingPage
- code: src/components/Landing/MarketingSections.tsx#MarketingSections
- test: src/components/Landing/MarketingSections.test.tsx › MarketingSections (D-444) › renders student marketing sections (free promise, no pricing table)

## Endpoints

| Method & Path                | Purpose                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| GET /api/admin/plans         | List all `Plan` rows ordered by `rank` ascending           |
| POST /api/admin/plans        | Create a `Plan` and optional `PlanPrice` rows              |
| PATCH /api/admin/plans/{id}  | Update a `Plan` and upsert or deactivate `PlanPrice` terms |
| DELETE /api/admin/plans/{id} | Delete a `Plan` (cascades `PlanFeature` and `PlanPrice`)   |

## UI surfaces

- **anonymous / student / teacher / admin:** Public comparison matrix at `/pricing` (`PricingPage` → `PricingTable`), hidden/redirected to `/courses` when `flags.billing` is `false`; landing pricing band at `/` (anonymous) and `/teaching` (any visitor; `lane="teacher"`) via `Home` / `TeachingLandingPage` → `getLandingData` → `MarketingSections` (does not check `flags.billing`; `/learning` with `lane="student"` loads `getLandingData` but renders no plan list). Desktop header link via `HeaderPricingLink` (`brand.flags.billing && user?.role !== "student"`), mobile drawer link via `HeaderMobileNav` (`brand.flags.billing && user?.role !== "student"`), and teacher rail footer link via `TeachShell` (`brand.flags.billing && user?.role !== "student"`).
  Evidence:
  - code: src/app/pricing/page.tsx#PricingPage
  - code: src/app/pricing/PricingTable.tsx#PricingTable
  - code: src/app/page.tsx#Home
  - code: src/app/teaching/page.tsx#TeachingLandingPage
  - code: src/components/Landing/MarketingSections.tsx#MarketingSections
  - code: src/components/Header/components/HeaderPricingLink.tsx#HeaderPricingLink
  - code: src/components/Header/components/HeaderMobileNav.tsx#HeaderMobileNav
  - code: src/components/AppShell/TeachShell.tsx#TeachShell
- **teacher / student / admin (authenticated):** Upgrade / downgrade preview at `/upgrade` (`UpgradePage` → `UpgradeForm`), redirected to `/courses` when `flags.billing` is `false` or `/login` when signed out.
  Evidence:
  - code: src/app/upgrade/page.tsx#UpgradePage
  - code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- **admin:** Plan CRUD and per-term price editor at `/admin/plans` (`AdminPlansPage` → `PlansManager` + `PlanFormDialog` + `ConfirmDialog`).
  Evidence:
  - code: src/app/admin/plans/page.tsx#AdminPlansPage
  - code: src/app/admin/plans/PlansManager.tsx#PlansManager
  - code: src/app/admin/plans/PlanFormDialog.tsx#PlanFormDialog

## Data

- `Plan` (`priceAmount` is unused (legacy))
- `PlanPrice`

## Open questions

None (OQ-051-1 closed in `D-499`, `#119`; `adminSetTierSchema` remaining `free`/`premium`/`ultra` is recorded debt in `F-054` `BR-054-1`).
