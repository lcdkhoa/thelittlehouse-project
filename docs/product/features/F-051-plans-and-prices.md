# F-051 Plans & Prices

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

`Plan` and `PlanPrice` store the subscription tiers (`free`, `premium`, `ultra`) and per-interval VND prices (`MONTH`, `QUARTER`, `YEAR`) that power `/pricing`, `/upgrade`, and admin management on `/admin/plans`. Admins list, create, update, and delete plans via `GET`/`POST /api/admin/plans` and `PATCH`/`DELETE /api/admin/plans/{id}` (`requireAdmin`, `AdminAuditLog`, `invalidateEntitlements`), with per-term prices written transactionally by `applyPlanPrices` (`amount: null` sets `isActive: false` instead of deleting the row so order history and prior prices survive). Public `/pricing` (`PricingPage` + `PricingTable`) compares active plans across intervals and highlights auto-applied campaigns (`Discount` belongs to 8b); `/upgrade` (`UpgradePage` + `UpgradeForm`) renders the plan summary, proration/downgrade preview, and discount-code box up to the checkout/downgrade action (checkout and orders belong to 8b). White-label brands with `flags.billing: false` redirect `/pricing` and `/upgrade` to `/courses` and hide pricing navigation links as brand hygiene (`D-154`).

## Roles

| Role          | Access                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-051-4, S-051-10, S-051-11, S-051-12, S-051-13 (403 on `/api/admin/plans*`; pricing nav hidden; `/pricing` has no "Your plan") |
| teacher-owner | not applicable — course ownership grants no extra plan-catalog privileges; see teacher                                              |
| co-teacher    | not applicable — co-teacher status grants no extra plan-catalog privileges; see teacher                                             |
| admin         | see S-051-1, S-051-2, S-051-3, S-051-5, S-051-6, S-051-7, S-051-8, S-051-9, S-051-11, S-051-13                                      |
| teacher       | see S-051-4, S-051-10, S-051-11, S-051-12, S-051-13, S-051-14 (403 on `/api/admin/plans*`; views `/pricing` and `/upgrade`)         |
| anonymous     | see S-051-4, S-051-10, S-051-13, S-051-14 (401 on `/api/admin/plans*`; views `/pricing`; `/upgrade` redirects to `/login`)          |

## Rules

- **BR-051-1:** `GET /api/admin/plans` and `POST /api/admin/plans` run `requireAdmin(req)` (`401`/`403`) first; `GET` returns `Plan` rows ordered by `rank` ascending (without `prices` or `features` relations), while `POST` parses `planCreateSchema` (`400` on invalid `key` `/^[a-z0-9_]+$/`, empty `name`, or non-integer `rank`; `409 P2002` with `field: "key"` on duplicate `key`), creates `Plan` + `PlanPrice` rows via `applyPlanPrices` inside `prisma.$transaction`, calls `invalidateEntitlements()`, and logs `plan.create` to `AdminAuditLog`.
  Evidence:
  - endpoint: GET /api/admin/plans
  - endpoint: POST /api/admin/plans
  - code: src/app/api/admin/plans/route.ts#GET
  - code: src/app/api/admin/plans/route.ts#POST
  - code: src/lib/validation.ts#planCreateSchema
  - test: src/app/api/admin/plans/route.test.ts › GET /api/admin/plans › lists plans by rank for an admin
  - test: src/app/api/admin/plans/route.test.ts › POST /api/admin/plans › creates a plan with a price row per term and invalidates entitlements
- **BR-051-2:** `PATCH /api/admin/plans/{id}` runs `requireAdmin(req)` (`401`/`403`), parses `planUpdateSchema` (`planCreateSchema.partial()`, `400`), updates `Plan` (`404 P2025` if missing; `409 P2002` on duplicate `key`) and calls `applyPlanPrices` inside `prisma.$transaction`, calls `invalidateEntitlements()`, and logs `plan.update` to `AdminAuditLog`.
  Evidence:
  - decision: D-284
  - endpoint: PATCH /api/admin/plans/{id}
  - code: src/app/api/admin/plans/[id]/route.ts#PATCH
  - code: src/lib/plan-prices.ts#applyPlanPrices
  - code: src/lib/validation.ts#planUpdateSchema
  - test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › updates the plan and upserts the monthly price
- **BR-051-3:** `applyPlanPrices` (`src/lib/plan-prices.ts`) writes `PlanPrice` rows (integer `amount >= 0` in `VND`, `BILLING_INTERVALS` = `MONTH` | `QUARTER` | `YEAR`, optional `savingPct` `0..99` and `showSaving` boolean) per interval key present in `prices`: omitted intervals are untouched, `amount: null` sets `isActive: false` via `updateMany` without deleting the row (keeping historical prices readable), and non-null `amount` upserts `{ planId, interval }` with `isActive: true`.
  Evidence:
  - decision: D-284
  - code: src/lib/plan-prices.ts#applyPlanPrices
  - code: src/lib/validation.ts#planPriceInputSchema
  - test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › stops selling a term when its amount is null
  - test: src/app/api/admin/plans/[id]/route.test.ts › PATCH /api/admin/plans/[id] › leaves a term untouched when the payload omits it
- **BR-051-4:** `DELETE /api/admin/plans/{id}` runs `requireAdmin(req)`, deletes the `Plan` (`404 P2025` if missing), calls `invalidateEntitlements()`, and logs `plan.delete` to `AdminAuditLog`; Postgres `onDelete: Cascade` removes child `PlanFeature` and `PlanPrice` rows while `User.tier` and `Order.planKey` remain untouched strings (no FK to `Plan`), and there is no guard preventing deletion of core plan keys (`free`, `premium`, `ultra`).
  Evidence:
  - endpoint: DELETE /api/admin/plans/{id}
  - code: src/app/api/admin/plans/[id]/route.ts#DELETE
  - test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › deletes the plan and invalidates entitlements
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
When `key` fails `/^[a-z0-9_]+$/` or `name`/`rank` is invalid (`400`), or `key` already exists (`P2002` → `409` with `field: "key"`)
Then the handler rejects without creating a plan or calling `invalidateEntitlements()`
Evidence:

- code: src/app/api/admin/plans/route.ts#POST
- code: src/lib/api-helpers.ts#handleApiError
- test: src/app/api/admin/plans/route.test.ts › POST /api/admin/plans › returns 400 on an invalid key (zod)

### S-051-4 Non-admin or anonymous caller rejected on /api/admin/plans* (401 / 403)

Role: anonymous, student, teacher
Given an unauthenticated caller or a `student`/`teacher` requesting `GET`/`POST /api/admin/plans` or `PATCH`/`DELETE /api/admin/plans/{id}`
When `requireAdmin` runs before validation or DB access
Then the route returns `401` (anonymous) or `403` (`student`/`teacher`)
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

### S-051-7 Admin deletes a plan (and missing plan returns 404)

Role: admin
Given an authenticated `admin` calling `DELETE /api/admin/plans/{id}`
When the plan exists or is missing
Then an existing plan is deleted (cascading `PlanFeature` and `PlanPrice`, leaving `User.tier` and `Order.planKey` intact as strings), `invalidateEntitlements()` runs, and `AdminAuditLog` records `plan.delete`; a missing plan maps `P2025` to `404`
Evidence:

- code: src/app/api/admin/plans/[id]/route.ts#DELETE
- code: src/lib/api-helpers.ts#handleApiError
- test: src/app/api/admin/plans/[id]/route.test.ts › DELETE /api/admin/plans/[id] › deletes the plan and invalidates entitlements

### S-051-8 Admin creates or edits plans in PlanFormDialog with live saving preview and 3-tier errors

Role: admin
Given an `admin` on `/admin/plans` (`PlansManager` + `PlanFormDialog`)
When opening create (`key` editable) or edit (`key` disabled), entering per-term prices, and submitting
Then `PlanFormDialog` validates empty `key`/`name` inline (keeping Save enabled), computes live auto-saving percentages from the monthly price, and routes server field/system errors to inline fields or snackbar toasts
Evidence:

- code: src/app/admin/plans/PlanFormDialog.tsx#PlanFormDialog
- code: src/app/admin/plans/PlansManager.tsx#PlansManager
- test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › keeps Save enabled and paints key/name errors on submit when create fields are empty
- test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › seeds edit mode from initial row and disables the key field
- test: src/app/admin/plans/PlanFormDialog.test.tsx › PlanFormDialog › paints a server field error without a toast (tier 1)

### S-051-9 Admin deletes a plan from PlansManager after confirmation

Role: admin
Given an `admin` on `/admin/plans` (`PlansManager`)
When clicking delete on a plan row and confirming in `ConfirmDialog`
Then `PlansManager` sends `DELETE /api/admin/plans/{id}`, shows a success toast, closes the dialog, and refreshes the router
Evidence:

- code: src/app/admin/plans/PlansManager.tsx#PlansManager
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › delete asks confirmation
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › deletes a plan after confirming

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

## Endpoints

| Method & Path                | Purpose                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| GET /api/admin/plans         | List all `Plan` rows ordered by `rank` ascending           |
| POST /api/admin/plans        | Create a `Plan` and optional `PlanPrice` rows              |
| PATCH /api/admin/plans/{id}  | Update a `Plan` and upsert or deactivate `PlanPrice` terms |
| DELETE /api/admin/plans/{id} | Delete a `Plan` (cascades `PlanFeature` and `PlanPrice`)   |

## UI surfaces

- **anonymous / teacher:** Public comparison matrix at `/pricing` (`PricingPage` → `PricingTable`), hidden/redirected to `/courses` when `flags.billing` is `false`. Desktop header link via `HeaderPricingLink` (`brand.flags.billing && user?.role !== "student"`), mobile drawer link via `HeaderMobileNav` (`brand.flags.billing && user?.role !== "student"`), and teacher rail footer link via `TeachShell` (`brand.flags.billing && user?.role !== "student"`).
  Evidence:
  - code: src/app/pricing/page.tsx#PricingPage
  - code: src/app/pricing/PricingTable.tsx#PricingTable
  - code: src/components/Header/components/HeaderPricingLink.tsx#HeaderPricingLink
  - code: src/components/Header/components/HeaderMobileNav.tsx#HeaderMobileNav
  - code: src/components/AppShell/TeachShell.tsx#TeachShell
- **teacher / student (authenticated):** Upgrade / downgrade preview at `/upgrade` (`UpgradePage` → `UpgradeForm`), redirected to `/courses` when `flags.billing` is `false` or `/login` when signed out.
  Evidence:
  - code: src/app/upgrade/page.tsx#UpgradePage
  - code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- **admin:** Plan CRUD and per-term price editor at `/admin/plans` (`AdminPlansPage` → `PlansManager` + `PlanFormDialog` + `ConfirmDialog`).
  Evidence:
  - code: src/app/admin/plans/page.tsx#AdminPlansPage
  - code: src/app/admin/plans/PlansManager.tsx#PlansManager
  - code: src/app/admin/plans/PlanFormDialog.tsx#PlanFormDialog

## Data

- `Plan`
- `PlanPrice`

## Open questions

None.
