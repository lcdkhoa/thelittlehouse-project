# F-058 Discounts

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

`Discount` supports admin-managed promo codes (`kind: "CODE"`, normalized uppercase) and auto-applied campaigns (`kind: "AUTO"`, no code) in `PERCENT` (1–99%, optional `maxDiscountAmount`) or `FIXED` (VND) types (`D-153`, `D-160`). Buyers validate codes via `POST /api/payments/discounts/validate` (`requireAuth`, rate-limited 10/60s, failing closed with generic `400 INVALID_CODE`) on `/upgrade` (`UpgradeForm`), while `/pricing` (`PricingPage` + `PricingTable`) and `/upgrade` (`UpgradePage` + `UpgradeForm`) highlight active `AUTO` campaigns with `ModernCampaignBadge` (`F-051`). Pure math in `src/lib/discount-core.ts` enforces `MIN_ORDER_TOTAL = 1000` VND (never 0đ) and no stacking (best-for-buyer wins, tie-break earliest `createdAt`), and `applySubscriptionForOrder` (`F-057`) increments `redemptionCount` at `PENDING → PAID`. Admins manage discounts via `GET`/`POST /api/admin/discounts` and `GET`/`PATCH`/`DELETE /api/admin/discounts/{id}` on `/admin/discounts` (`DiscountsManager` + `DiscountFormDialog`), where `DELETE` blocks with `409 DISCOUNT_IN_USE` once any `Order` references the discount.

## Roles

| Role          | Access                                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-058-1, S-058-2, S-058-3, S-058-4, S-058-5, S-058-10, S-058-12, S-058-13, S-058-14, S-058-15 (validate codes; 403 on `/api/admin/discounts*`)        |
| teacher-owner | not applicable — course ownership grants no extra discount privileges; see teacher                                                                        |
| co-teacher    | not applicable — co-teacher status grants no extra discount privileges; see teacher                                                                       |
| admin         | see S-058-1, S-058-2, S-058-3, S-058-4, S-058-5, S-058-6, S-058-7, S-058-8, S-058-9, S-058-11, S-058-12, S-058-13, S-058-14, S-058-15, S-058-16, S-058-17 |
| teacher       | see S-058-1, S-058-2, S-058-3, S-058-4, S-058-5, S-058-10, S-058-12, S-058-13, S-058-14, S-058-15 (validate codes; 403 on `/api/admin/discounts*`)        |
| anonymous     | see S-058-5, S-058-10 (401 on validate and `/api/admin/discounts/{id}`; 401 unpinned on `/api/admin/discounts`; sees `AUTO` promos on `/pricing`)         |

## Rules

- **BR-058-1:** `Discount.kind` (`DISCOUNT_KINDS = ["CODE", "AUTO"]`) and `Discount.type` (`DISCOUNT_TYPES = ["PERCENT", "FIXED"]`) are constrained by DB `CHECK` constraints (`discounts_kind_check`, `discounts_type_check`). `discountCreateSchema` and `discountConsistencySchema` enforce: `CODE` requires `/^[A-Za-z0-9_-]{4,32}$/` (stored uppercase via `normalizeDiscountCode`), `AUTO` forbids a `code` (`null`), `PERCENT` `value` is `1..99`, `FIXED` forbids `maxDiscountAmount`, and `endsAt > startsAt` when both are set.
  Evidence:
  - decision: D-153
  - decision: D-460
  - code: src/lib/status-values.ts#DISCOUNT_KINDS
  - code: src/lib/status-values.ts#DISCOUNT_TYPES
  - code: src/lib/validation.ts#discountCreateSchema
  - code: src/lib/validation.ts#discountConsistencySchema
  - code: src/lib/discount-core.ts#normalizeDiscountCode
- **BR-058-2:** `computeDiscountAmount(amount, discount)` (`src/lib/discount-core.ts`) floors `PERCENT` cuts via `Math.floor((amount * value) / 100)` capped at `maxDiscountAmount ?? Infinity`, takes `value` for `FIXED`, and clamps the cut to `Math.max(0, amount - MIN_ORDER_TOTAL)` (`MIN_ORDER_TOTAL = 1000` VND) so an order total never drops below `1000` VND (or `0` cut when `amount <= 1000`). `pickBestDiscount` selects the single candidate with the largest `discountAmount` (no stacking; ties break to earliest `createdAt`).
  Evidence:
  - decision: D-153
  - code: src/lib/discount-core.ts#MIN_ORDER_TOTAL
  - code: src/lib/discount-core.ts#computeDiscountAmount
  - code: src/lib/discount-core.ts#pickBestDiscount
  - test: src/lib/discount-core.test.ts › computeDiscountAmount › never drops the total below MIN_ORDER_TOTAL
  - test: src/lib/discount-core.test.ts › pickBestDiscount › breaks ties toward the earliest-created candidate
- **BR-058-3:** `POST /api/payments/discounts/validate` runs `requireAuth(req)` (`401`) → `enforceRateLimit(user.id, { name: "discount-validate", limit: 10, windowSec: 60 })` (`429` unpinned) → `discountValidatePreviewSchema.parse` (`400`) → active `PlanPrice` lookup (`400 INVALID_PLAN` if missing) → `resolveDiscountCode`. `resolveDiscountCode` rejects unknown codes, `kind === "AUTO"` rows, inactive/out-of-window/out-of-scope/`minOrderAmount` failures, `redemptionCount >= maxRedemptions`, per-user `PENDING`+`PAID` count `>= maxRedemptionsPerUser`, and `discountAmount <= 0` with the same `400 INVALID_CODE` (no enumeration oracle).
  Evidence:
  - decision: D-153
  - endpoint: POST /api/payments/discounts/validate
  - code: src/app/api/payments/discounts/validate/route.ts#POST
  - code: src/lib/discounts.ts#resolveDiscountCode
  - test: src/app/api/payments/discounts/validate/route.test.ts › POST /api/payments/discounts/validate › returns the previewed amounts for a valid code
  - test: src/lib/discounts.test.ts › resolveDiscountCode › throws INVALID_CODE when the per-user cap is exhausted (used >= max)
- **BR-058-4:** `resolveCheckoutDiscount` (`src/lib/discounts.ts`) collects the optional `code` (failing closed with `400 INVALID_CODE` if supplied and invalid, even if an `AUTO` campaign qualifies) plus all `findApplicableAutoDiscounts` (for `userId == null` on `/pricing`, per-user cap checks are skipped; checkout and `/upgrade` pass `user.id`), then picks the best single discount via `pickBestDiscount`. Redemption count is incremented only at `PENDING → PAID` inside `applySubscriptionForOrder` (`F-057`), so concurrent `PENDING` orders can overshoot `maxRedemptions` (accepted race per `D-153`).
  Evidence:
  - decision: D-153
  - code: src/lib/discounts.ts#findApplicableAutoDiscounts
  - code: src/lib/discounts.ts#resolveCheckoutDiscount
  - test: src/lib/discounts.test.ts › resolveCheckoutDiscount › picks the more favorable of a code and an AUTO campaign (no stacking)
  - test: src/lib/discounts.test.ts › resolveCheckoutDiscount › propagates INVALID_CODE from a bad code even when an AUTO campaign would apply
- **BR-058-5:** `GET`/`POST /api/admin/discounts` and `GET`/`PATCH`/`DELETE /api/admin/discounts/{id}` run `requireAdmin(req)` (`401`/`403`) first, never check `brand.flags.billing`, and log writes (`discount.create`, `discount.update`, `discount.delete`) to `AdminAuditLog`. `PATCH` merges the patch with the existing DB row and re-runs `discountConsistencySchema`, nulling `code` when switching to `AUTO`. `POST`/`PATCH` map duplicate `code` (`P2002`) to `409` (field routing to `field: "code"` depends on Prisma `meta.target`, which the Prisma 7 driver adapter omits — see `#49`). `DELETE` checks `prisma.order.count({ where: { discountId: id } })` and throws `409 DISCOUNT_IN_USE` when `> 0` (soft-disable via `isActive: false` instead; schema `Order.discount` has `onDelete: SetNull`).
  Evidence:
  - decision: D-153
  - endpoint: GET /api/admin/discounts
  - endpoint: POST /api/admin/discounts
  - endpoint: GET /api/admin/discounts/{id}
  - endpoint: PATCH /api/admin/discounts/{id}
  - endpoint: DELETE /api/admin/discounts/{id}
  - code: src/app/api/admin/discounts/route.ts#GET
  - code: src/app/api/admin/discounts/route.ts#POST
  - code: src/app/api/admin/discounts/[id]/route.ts#GET
  - code: src/app/api/admin/discounts/[id]/route.ts#PATCH
  - code: src/app/api/admin/discounts/[id]/route.ts#DELETE
  - test: src/app/api/admin/discounts/[id]/route.test.ts › DELETE /api/admin/discounts/[id] › refuses (409) to delete a discount that has orders

## Scenarios

### S-058-1 Buyer previews a valid discount code on POST /api/payments/discounts/validate

Role: student, teacher, admin
Given an authenticated user and an active `PlanPrice` for `(planKey, interval)`
When submitting a matching `CODE` discount to `POST /api/payments/discounts/validate` (or typing and applying in `UpgradeForm`)
Then `resolveDiscountCode` normalizes the code uppercase, verifies applicability and per-user `PENDING`+`PAID` count, and returns `200` `{ code, originalAmount, discountAmount, finalAmount }`
Evidence:

- code: src/app/api/payments/discounts/validate/route.ts#POST
- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/api/payments/discounts/validate/route.test.ts › POST /api/payments/discounts/validate › returns the previewed amounts for a valid code
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — discount code › applies a valid code and shows the applied banner + Remove action

### S-058-2 Discount validation fails closed with generic 400 INVALID_CODE (no enumeration oracle)

Role: student, teacher, admin
Given an authenticated user calling `POST /api/payments/discounts/validate`
When the code is unknown, belongs to an `AUTO` campaign, is inactive/expired/out-of-scope, fails `minOrderAmount`, hits `maxRedemptions` or `maxRedemptionsPerUser`, or yields `0` discount at the `1000` VND floor
Then `resolveDiscountCode` throws `400 INVALID_CODE` (and `400 INVALID_PLAN` if no active `PlanPrice` exists, `400` zod on malformed body, `429` unpinned above 10/60s)
Evidence:

- decision: D-153
- code: src/app/api/payments/discounts/validate/route.ts#POST
- code: src/lib/discounts.ts#resolveDiscountCode
- test: src/app/api/payments/discounts/validate/route.test.ts › POST /api/payments/discounts/validate › maps an invalid/expired code to 400 INVALID_CODE
- test: src/app/api/payments/discounts/validate/route.test.ts › POST /api/payments/discounts/validate › returns 400 INVALID_PLAN when no active price matches
- test: src/app/api/payments/discounts/validate/route.test.ts › POST /api/payments/discounts/validate › returns 400 on an invalid body (zod)
- test: src/lib/discounts.test.ts › resolveDiscountCode › throws INVALID_CODE when the row is an AUTO campaign, not a CODE
- test: src/lib/discounts.test.ts › resolveDiscountCode › throws INVALID_CODE when the computed discount amount is 0 (floor already reached)

### S-058-3 Discount math clamps to MIN_ORDER_TOTAL (1000 VND) and caps PERCENT cuts

Role: student, teacher, admin
Given a `PERCENT` (floored, optional `maxDiscountAmount`) or `FIXED` discount applied to `amount`
When `computeDiscountAmount` runs
Then the cut never exceeds `amount - 1000` (clamping to `0` when `amount <= 1000`, never negative)
Evidence:

- decision: D-153
- code: src/lib/discount-core.ts#computeDiscountAmount
- test: src/lib/discount-core.test.ts › computeDiscountAmount › PERCENT takes a floored percentage
- test: src/lib/discount-core.test.ts › computeDiscountAmount › PERCENT is capped by maxDiscountAmount
- test: src/lib/discount-core.test.ts › computeDiscountAmount › never drops the total below MIN_ORDER_TOTAL
- test: src/lib/discount-core.test.ts › computeDiscountAmount › clamps to 0 (never negative) at/below the floor

### S-058-4 No stacking: best-for-buyer wins between typed CODE and AUTO campaigns

Role: student, teacher, admin
Given both a valid typed `CODE` and one or more applicable `AUTO` campaigns on `/upgrade` or `POST /api/payments/checkout`
When `resolveCheckoutDiscount` (or `UpgradeForm` preview) picks the winner via `pickBestDiscount`
Then only the single discount saving the most VND applies (ties break to earliest `createdAt`), while an invalid typed `CODE` still rejects with `400 INVALID_CODE`
Evidence:

- decision: D-153
- code: src/lib/discounts.ts#resolveCheckoutDiscount
- code: src/lib/discount-core.ts#pickBestDiscount
- test: src/lib/discounts.test.ts › resolveCheckoutDiscount › picks the more favorable of a code and an AUTO campaign (no stacking)
- test: src/lib/discounts.test.ts › resolveCheckoutDiscount › propagates INVALID_CODE from a bad code even when an AUTO campaign would apply
- test: src/lib/discount-core.test.ts › pickBestDiscount › breaks ties toward the earliest-created candidate

### S-058-5 Public /pricing and /upgrade display AUTO campaigns via ModernCampaignBadge

Role: anonymous, student, teacher, admin
Given an active `AUTO` campaign matching `(planKey, interval)` on a billing-enabled brand
When `PricingPage` (`/pricing`, anonymous skips per-user cap) or `UpgradePage` (`/upgrade`, authenticated user checks per-user cap) loads `resolveCheckoutDiscount`
Then `PricingTable` and `UpgradeForm` render `ModernCampaignBadge` with discount label and optional `endsAt` countdown
Evidence:

- code: src/app/pricing/page.tsx#PricingPage
- code: src/app/pricing/PricingTable.tsx#PricingTable
- code: src/app/upgrade/page.tsx#UpgradePage
- code: src/components/ModernCampaignBadge/index.tsx#ModernCampaignBadge
- test: src/lib/discounts.test.ts › findApplicableAutoDiscounts › skips the per-user count entirely when userId is omitted (anonymous quote)
- test: src/components/ModernCampaignBadge/index.test.tsx › <ModernCampaignBadge /> › always shows the campaign name + discount label

### S-058-6 Admin lists and inspects discounts on GET /api/admin/discounts and GET /api/admin/discounts/{id}

Role: admin
Given an authenticated `admin`
When calling `GET /api/admin/discounts` or `GET /api/admin/discounts/{id}`
Then `GET` returns discounts ordered by `createdAt` desc with `_count.orders` (`404 P2025` if `{id}` is missing; no test pins `404`)
Evidence:

- code: src/app/api/admin/discounts/route.ts#GET
- code: src/app/api/admin/discounts/[id]/route.ts#GET
- test: src/app/api/admin/discounts/route.test.ts › GET /api/admin/discounts › lists discounts with order counts
- test: src/app/api/admin/discounts/[id]/route.test.ts › GET /api/admin/discounts/[id] › returns the discount

### S-058-7 Admin creates CODE or AUTO discount on POST /api/admin/discounts (400 / 409)

Role: admin
Given an authenticated `admin` submitting to `POST /api/admin/discounts`
When valid (`CODE` normalized uppercase, `AUTO` with `code: null`) vs invalid (`400` zod) or duplicate `code` (`409 P2002` — field routing to `field: "code"` depends on Prisma `meta.target`, which the Prisma 7 driver adapter omits, see `#49`)
Then valid payloads create the `Discount` (`201`) and log `discount.create` to `AdminAuditLog`
Evidence:

- code: src/app/api/admin/discounts/route.ts#POST
- test: src/app/api/admin/discounts/route.test.ts › POST /api/admin/discounts › creates a PERCENT code discount (normalized code)
- test: src/app/api/admin/discounts/route.test.ts › POST /api/admin/discounts › returns 400 on an invalid value (zod)

### S-058-8 Admin updates discount with merged cross-field consistency check on PATCH /api/admin/discounts/{id}

Role: admin
Given an existing `Discount` and an authenticated `admin` calling `PATCH /api/admin/discounts/{id}`
When partial fields are merged with the existing row and validated by `discountConsistencySchema`
Then valid updates save (`AUTO` clears `code: null`), log `discount.update`, and return `200`, while merged rule violations return `400` and missing `{id}` returns `404` (`P2025`, no test pins `404`)
Evidence:

- code: src/app/api/admin/discounts/[id]/route.ts#PATCH
- test: src/app/api/admin/discounts/[id]/route.test.ts › PATCH /api/admin/discounts/[id] › updates the discount value (consistency re-check passes)
- test: src/app/api/admin/discounts/[id]/route.test.ts › PATCH /api/admin/discounts/[id] › returns 400 when the merged row violates a cross-field rule
- test: src/app/api/admin/discounts/[id]/route.test.ts › PATCH /api/admin/discounts/[id] › switches CODE→AUTO, clearing the code (kind provided, code blanked)

### S-058-9 Admin deletes unused discount or is blocked with 409 DISCOUNT_IN_USE

Role: admin
Given an authenticated `admin` calling `DELETE /api/admin/discounts/{id}`
When `orderCount === 0` vs `orderCount > 0`
Then unused discounts are hard-deleted and logged (`discount.delete`), whereas referenced discounts fail with `409 DISCOUNT_IN_USE` (requiring soft-disable via `isActive: false`)
Evidence:

- decision: D-153
- code: src/app/api/admin/discounts/[id]/route.ts#DELETE
- test: src/app/api/admin/discounts/[id]/route.test.ts › DELETE /api/admin/discounts/[id] › hard-deletes an unused discount
- test: src/app/api/admin/discounts/[id]/route.test.ts › DELETE /api/admin/discounts/[id] › refuses (409) to delete a discount that has orders

### S-058-10 Non-admin and anonymous callers rejected on discount endpoints (401 / 403)

Role: anonymous, student, teacher
Given an unauthenticated caller or a `student`/`teacher`
When calling `POST /api/payments/discounts/validate` (anonymous → `401`) or `/api/admin/discounts*` (anonymous → `401`, pinned on `[id]`, unpinned on collection; `student`/`teacher` → `403`)
Then the guard rejects before DB mutation
Evidence:

- code: src/app/api/payments/discounts/validate/route.ts#POST
- code: src/app/api/admin/discounts/route.ts#GET
- code: src/app/api/admin/discounts/[id]/route.ts#GET
- test: src/app/api/payments/discounts/validate/route.test.ts › POST /api/payments/discounts/validate › maps an AuthError to 401 when unauthenticated
- test: src/app/api/admin/discounts/route.test.ts › GET /api/admin/discounts › maps a 403 from requireAdmin
- test: src/app/api/admin/discounts/[id]/route.test.ts › GET /api/admin/discounts/[id] › maps a 401 from requireAdmin (unauthenticated)
- test: src/app/api/admin/discounts/[id]/route.test.ts › PATCH /api/admin/discounts/[id] › maps a 403 from requireAdmin

### S-058-11 Admin manages discounts in DiscountsManager and DiscountFormDialog

Role: admin
Given an `admin` on `/admin/discounts` (`AdminDiscountsPage` → `DiscountsManager` + `DiscountFormDialog`)
When creating/editing `CODE` or `AUTO` discounts (with `0`/blank converted to `null` via `optionalAmountOrNull`) or deleting an unused discount via `ConfirmDialog`
Then `DiscountFormDialog` locks `kind` in edit mode, validates inline keeping Save enabled (`D-317`), and routes server errors to fields/banner/snackbar; `DiscountsManager` hides delete when `orderCount > 0` and maps `409 DISCOUNT_IN_USE` to `admin.discounts.inUse`
Evidence:

- decision: D-317
- code: src/app/admin/discounts/page.tsx#AdminDiscountsPage
- code: src/app/admin/discounts/DiscountsManager.tsx#DiscountsManager
- code: src/app/admin/discounts/DiscountFormDialog.tsx#DiscountFormDialog
- test: src/app/admin/discounts/DiscountsManager.test.tsx › DiscountsManager — delete flow › hides the delete button for a discount already used by orders
- test: src/app/admin/discounts/DiscountsManager.test.tsx › DiscountsManager — delete flow › shows a specific in-use error when the API rejects the delete for that reason
- test: src/app/admin/discounts/DiscountFormDialog.test.tsx › DiscountFormDialog › edits an existing discount, locking the kind field and pre-filling values
- test: src/app/admin/discounts/DiscountFormDialog.test.tsx › DiscountFormDialog › paints a field error from the server without a toast (tier 1)

### S-058-12 Per-user redemption cap counts PENDING and PAID orders to prevent parallel bypass

Role: student, teacher, admin
Given a discount with `maxRedemptionsPerUser` set and an existing `PENDING` or `PAID` order for the buyer
When the buyer validates the code or checks out again
Then `resolveDiscountCode` and `findApplicableAutoDiscounts` count `status: { in: ["PENDING", "PAID"] }` and reject/skip once `used >= maxRedemptionsPerUser`
Evidence:

- code: src/lib/discounts.ts#resolveDiscountCode
- code: src/lib/discounts.ts#findApplicableAutoDiscounts
- test: src/lib/discounts.test.ts › resolveDiscountCode › allows a per-user-capped code when usage is still under the cap
- test: src/lib/discounts.test.ts › findApplicableAutoDiscounts › excludes a campaign whose per-user cap is already exhausted for this user

### S-058-13 UpgradeForm lets buyers apply and remove a discount code

Role: student, teacher, admin
Given an authenticated user on `/upgrade` (`UpgradeForm`)
When entering a code and clicking Apply (or Remove)
Then `UpgradeForm` calls `POST /api/payments/discounts/validate`, shows `discountError` inline on failure without clearing the input, or updates the receipt breakdown and passes `discountCode` to checkout on success
Evidence:

- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — discount code › shows an inline error for an invalid code and keeps the input editable
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — discount code › includes the applied discount code in the checkout request body

### S-058-14 Abandoned VietQR PENDING order consumes per-user cap until canceled

Role: student, teacher, admin
Given a `Discount` with `maxRedemptionsPerUser = 1` and a buyer who created an unpaid `PENDING` `VIETQR` order using that discount
When the buyer abandons payment and later tries to validate or check out with the same discount (and no higher-ranked purchase has canceled the `PENDING` order)
Then because `VIETQR` `PENDING` orders never expire (`D-117`) and `resolveDiscountCode` / `findApplicableAutoDiscounts` count `status: { in: ["PENDING", "PAID"] }`, the buyer's allowance remains exhausted until an admin cancels the `PENDING` order (`F-060`)
Evidence:

- decision: D-117
- code: src/lib/discounts.ts#resolveDiscountCode
- code: src/lib/discounts.ts#findApplicableAutoDiscounts

### S-058-15 Parallel checkouts can overshoot maxRedemptionsPerUser (count-then-create race)

Role: student, teacher, admin
Given a `Discount` with `maxRedemptionsPerUser` near exhaustion
When a buyer sends parallel `POST /api/payments/checkout` requests
Then `resolveDiscountCode` / `findApplicableAutoDiscounts` runs `prisma.order.count` before `prisma.order.create` without an advisory lock or DB constraint, allowing concurrent requests to pass the check and exceed `maxRedemptionsPerUser`
Evidence:

- code: src/lib/discounts.ts#resolveDiscountCode
- code: src/app/api/payments/checkout/route.ts#POST

### S-058-16 DELETE /api/admin/discounts/{id} missing id (404 unpinned) and count-then-delete race

Role: admin
Given an authenticated `admin` calling `DELETE /api/admin/discounts/{id}`
When `{id}` does not exist (`404 P2025`, no test pins this) or a concurrent checkout creates an `Order` between `prisma.order.count` and `prisma.discount.delete`
Then missing `{id}` returns `404`, and a concurrent `Order` survives with `discountId: null` via `Order.discount` `onDelete: SetNull`
Evidence:

- code: src/app/api/admin/discounts/[id]/route.ts#DELETE

### S-058-17 PATCH /api/admin/discounts/{id} allows lowering maxRedemptions below redemptionCount

Role: admin
Given an existing `Discount` with `redemptionCount = 10`
When an `admin` sends `PATCH /api/admin/discounts/{id}` with `{ maxRedemptions: 5 }`
Then `PATCH` succeeds (`200`) without comparing against `redemptionCount`, and `isDiscountApplicable` (`redemptionCount >= maxRedemptions`) immediately rejects future redemptions
Evidence:

- code: src/app/api/admin/discounts/[id]/route.ts#PATCH
- code: src/lib/discount-core.ts#isDiscountApplicable

## Endpoints

| Method & Path                         | Purpose                                               |
| ------------------------------------- | ----------------------------------------------------- |
| POST /api/payments/discounts/validate | Validate promo code and preview discounted price      |
| GET /api/admin/discounts              | List all discounts with order counts (admin)          |
| POST /api/admin/discounts             | Create CODE or AUTO discount (admin)                  |
| GET /api/admin/discounts/{id}         | Get discount detail with order count (admin)          |
| PATCH /api/admin/discounts/{id}       | Update discount with merged consistency check (admin) |
| DELETE /api/admin/discounts/{id}      | Hard-delete unused discount or 409 if referenced      |

## UI surfaces

- **anonymous, student, teacher, admin:** `/pricing` (`PricingPage` → `PricingTable` → `ModernCampaignBadge`) shows strikethrough pricing and active `AUTO` campaign badges per `(planKey, interval)`; hidden on `flags.billing: false`.
  Evidence:
  - code: src/app/pricing/page.tsx#PricingPage
  - code: src/app/pricing/PricingTable.tsx#PricingTable
  - code: src/components/ModernCampaignBadge/index.tsx#ModernCampaignBadge
- **student, teacher, admin:** `/upgrade` (`UpgradePage` → `UpgradeForm` + `ModernCampaignBadge`) renders the discount-code input, best-for-buyer `AUTO` vs `CODE` breakdown, and validation errors; hidden on `flags.billing: false`.
  Evidence:
  - code: src/app/upgrade/page.tsx#UpgradePage
  - code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- **admin:** `/admin/discounts` (`AdminDiscountsPage` → `DiscountsManager` + `DiscountFormDialog`) manages `CODE` and `AUTO` discounts.
  Evidence:
  - code: src/app/admin/discounts/page.tsx#AdminDiscountsPage
  - code: src/app/admin/discounts/DiscountsManager.tsx#DiscountsManager
  - code: src/app/admin/discounts/DiscountFormDialog.tsx#DiscountFormDialog

## Data

- `Discount` (columns: `kind`, `code`, `name`, `type`, `value`, `maxDiscountAmount`, `minOrderAmount`, `planKeys`, `intervals`, `startsAt`, `endsAt`, `maxRedemptions`, `maxRedemptionsPerUser`, `redemptionCount`, `isActive`; DB CHECKs `discounts_kind_check`, `discounts_type_check`)
- `Order` (`discountId`, `originalAmount`, `discountAmount`; `onDelete: SetNull` — see `F-056`)

## Open questions

None.
