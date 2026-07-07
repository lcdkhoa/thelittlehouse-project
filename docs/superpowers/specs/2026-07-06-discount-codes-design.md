# Discount (mã giảm giá + campaign) — design spec

**Date:** 2026-07-06 · **Decision Log:** D-153 · **Status:** approved by owner (Q&A 2026-07-06)

## Problem

The platform sells plan subscriptions (`Order` → `PlanPrice`, providers MoMo/VNPay/VietQR — live
flow is VietQR manual/auto-confirm). The owner wants admin-managed **discounts** applied at
checkout, with a CRUD console at `/admin/discounts` (admin-only).

## Owner decisions (Q&A 2026-07-06)

| #   | Question          | Decision                                                                                                                                                           |
| --- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Mechanism         | **Both**: manually-entered codes AND auto-applied campaigns. One model, `kind: CODE \| AUTO`.                                                                      |
| 2   | Discount types    | `PERCENT` (with `maxDiscountAmount` cap) and `FIXED` (VND). Both support `minOrderAmount`.                                                                         |
| 3   | Scope             | Per-discount optional `planKeys[]` + `intervals[]`; empty = applies to all.                                                                                        |
| 4   | Usage limits      | Optional `maxRedemptions` (total) + `maxRedemptionsPerUser`; null = unlimited.                                                                                     |
| 5   | Zero-total orders | **Blocked.** Final amount always ≥ floor (`MIN_ORDER_TOTAL = 1000` VND); validation refuses configs that could hit 0 only via the floor clamp (clamp, never zero). |
| 6   | Stacking          | **No stacking.** Exactly one discount per order; when both an AUTO campaign and a CODE match, the server picks the one most favorable to the buyer.                |
| 7   | Phasing           | **Phase 1 = CODE** (schema already carries `kind` so no re-migration). **Phase 2 = AUTO campaigns** + strikethrough pricing on `/pricing`.                         |

## Data model (Prisma, schema `littlehouse`)

New model `Discount` (`discounts` table):

- `id` cuid, `kind` `"CODE" | "AUTO"` (Phase 1 UI only creates CODE)
- `code` `String? @unique` — required for CODE, normalized **UPPERCASE** on write & lookup; null for AUTO
- `name` String — internal label shown in admin list
- `type` `"PERCENT" | "FIXED"`; `value` Int (PERCENT: 1–99; FIXED: VND > 0)
- `maxDiscountAmount` Int? (PERCENT only), `minOrderAmount` Int?
- `planKeys` String[] default [], `intervals` String[] default [] — empty = all
- `startsAt` / `endsAt` DateTime? — active window
- `maxRedemptions` Int?, `maxRedemptionsPerUser` Int?, `redemptionCount` Int default 0
- `isActive` Boolean default true — soft-disable
- `createdAt`/`updatedAt`; index on `isActive`

`Order` gains snapshot columns (history survives later edits to the discount):

- `discountId String?` (+ relation, `onDelete: SetNull`)
- `originalAmount Int?` — pre-discount price (null on undiscounted orders)
- `discountAmount Int @default(0)`
- `amount` stays the **final payable amount** — the VietQR QR, webhook exact-amount match, and
  gateway IPN amount check all keep working with zero changes.

## Pure core — `src/lib/discount-core.ts` (no I/O, mirrors `entitlements-core.ts`)

- `MIN_ORDER_TOTAL = 1000` (VND floor, owner decision #5)
- `isDiscountApplicable(d, { planKey, interval, amount, now })` — active, in window, scope match,
  `minOrderAmount` met, total-redemption cap not exhausted.
- `computeDiscount(amount, d)` → `discountAmount`:
  PERCENT = `min(floor(amount·value/100), maxDiscountAmount ?? ∞)`; FIXED = `value`;
  then clamped so `amount − discountAmount ≥ MIN_ORDER_TOTAL` (clamp, never zero).
- `pickBestDiscount(amount, candidates)` — largest `discountAmount` wins (owner decision #6);
  deterministic tiebreak (oldest `createdAt`). Phase 1 candidates = the single typed code;
  Phase 2 adds matching AUTO campaigns to the same call — no redesign needed.

## API

### Admin CRUD (all `requireAdmin` + `logAdminAction`, zod, `jsonOk/handleApiError`, nodejs/force-dynamic)

- `GET /api/admin/discounts` — list, newest first (includes `_count.orders` for the delete guard UI).
- `POST /api/admin/discounts` — create (`discount.create` audit).
- `GET/PATCH/DELETE /api/admin/discounts/[id]` — `discount.update` / `discount.delete` audits.
  DELETE **refuses (409 `DISCOUNT_IN_USE`) when any Order references it** — admin must soft-disable
  (`isActive=false`) instead, so order history keeps its FK. Hard delete allowed only for
  never-used discounts.

Validation (zod, `src/lib/validation.ts`): PERCENT ⇒ `1 ≤ value ≤ 99` (never 100 — decision #5);
FIXED ⇒ `value ≥ 1`; `maxDiscountAmount` only with PERCENT; `endsAt > startsAt`; code
`/^[A-Z0-9_-]{4,32}$/i` (stored uppercase); update schema = `.partial()` with the same refinements.

### Buyer-facing

- `POST /api/payments/discounts/validate` — body `{ code, planKey, interval }`. `requireAuth` +
  `enforceRateLimit(user.id, { name: "discount-validate", limit: 10, windowSec: 60 })` (anti
  brute-force enumeration). Recomputes price server-side and returns
  `{ code, originalAmount, discountAmount, finalAmount }`. **Every failure reason** (unknown code,
  inactive, out of window, scope mismatch, min not met, caps exhausted) returns the same generic
  400 `INVALID_CODE` — no enumeration oracle. Per-user cap check counts that user's
  PENDING+PAID orders holding the discount.
- `POST /api/payments/checkout` — `checkoutSchema` gains optional `discountCode`. The server
  re-resolves and re-validates the code itself (never trusts the preview) and writes the snapshot
  (`discountId`, `originalAmount`, `discountAmount`, final `amount`) on the Order. Invalid code at
  checkout ⇒ 400 `INVALID_CODE` (fail closed, not silent full price).

### Redemption consume — at PENDING→PAID, single chokepoint

All three PAID paths (gateway IPN, VietQR webhook, admin confirm) already funnel through
`applySubscriptionForOrder(orderId, tx)` inside the atomic PENDING→PAID claim. That function now
also increments `Discount.redemptionCount` (unconditional `update … increment: 1` — the money was
already received at the discounted price, so PAID-time can only count, not reject; the **gate** is
checkout/validate-time). Canceled/expired/failed PENDING orders never consume a redemption.

**Accepted race (documented, small blast radius):** two buyers can both pass the checkout-time
`redemptionCount < maxRedemptions` check before either pays, overshooting the total cap by a few
units. Acceptable for a single-admin platform; the alternative (reserve-at-checkout with release
on cancel/expiry) breaks on VietQR PENDING orders, which never auto-expire (D-117).

## UI

- **`/admin/discounts`** — new `AdminNav` item; page mirrors `/admin/plans` (server page +
  `DiscountsManager` client: `ModernTable` list — code, name, type/value, scope, window,
  redemptions used/cap, status chip — + create/edit form dialog + `ConfirmDialog` for delete;
  delete button disabled → tooltip when the discount has orders). i18n `admin.discounts.*` (vi+en).
- **`/upgrade` (`UpgradeForm`)** — discount-code input + Apply button → calls validate endpoint →
  shows breakdown (original struck through, `−discountAmount`, final). Checkout body carries the
  applied `discountCode`. Errors show generic invalid-code message. i18n `upgrade.discount.*`.
- **`/order`** — order detail responses include `originalAmount`/`discountAmount`; when
  `discountAmount > 0` the amount row shows the discounted breakdown. QR amount unchanged
  (= final `amount`).

## Security / RBAC checklist

- Admin routes: `requireAdmin` chokepoint + `AdminAuditLog` on every mutation.
- Price is always server-computed (`PlanPrice` + server-resolved discount); client sends only a code.
- Rate-limited validate endpoint + generic `INVALID_CODE` → no code enumeration.
- Atomic PENDING→PAID claim unchanged; consume inside the same tx; snapshot on Order prevents
  retroactive history rewrites; `onDelete: SetNull` keeps orders intact.
- Zero-total impossible by construction (floor clamp + value validation).

## Phase 2 — AUTO campaigns (D-160, shipped 2026-07-07)

Owner Q&A (2026-07-07): campaign display = struck price + **campaign-name badge**; AUTO campaigns
**honor `maxRedemptionsPerUser`**; include an **`endsAt` countdown**.

- **Admin** (`/admin/discounts`): `DiscountFormDialog` gains a **kind selector** (Code | Campaign).
  AUTO rows have no `code`. Validation (`src/lib/validation.ts`): `code` is required iff
  `kind === "CODE"` and must be absent for `AUTO` (`discountRules` + `discountConsistencySchema`
  now see `kind`/`code`). `POST`/`PATCH /api/admin/discounts` respect the submitted `kind` (POST no
  longer hardcodes `"CODE"`). List shows a "Tự động" chip instead of a code for AUTO rows.
- **Resolver** (`src/lib/discounts.ts`):
  - `findApplicableAutoDiscounts({ userId?, planKey, interval, amount })` → all active/in-window/
    in-scope AUTO campaigns with total- and **per-user** caps not exhausted. `userId` optional:
    anonymous `/pricing` shows the headline promo (skips the per-user count — no user to count).
  - `resolveCheckoutDiscount({ code?, userId, planKey, interval, amount })` → collects the optional
    typed-code row (still fail-closed `INVALID_CODE` on a bad code) + applicable AUTO rows and runs
    `pickBestDiscount` (best-for-buyer, no stacking). `POST /api/payments/checkout` calls this, so
    **AUTO auto-applies even without a code**. Order snapshot + PAID-time `redemptionCount` path
    unchanged.
- **Buyer display**: `/upgrade` server page computes the best AUTO quote and `UpgradeForm` shows it
  by default (struck original + discounted total + campaign badge); a typed code that beats it wins
  visually, checkout re-resolves best-for-buyer either way. `/pricing` renders struck original +
  discounted monthly price + campaign badge per plan. Shared `CampaignBadge`
  (`src/components/CampaignBadge/`): campaign name + `−X%`/`−Nđ` + `endsAt` countdown. i18n `promo.*`.
- **Accepted nuance**: the public `/pricing` per-user check is best-effort (anonymous visitors see
  the promo); the authoritative per-user gate lives at `/upgrade` + checkout, both user-aware.

### Out of scope (Phase 3+)

Per-code analytics dashboard, yearly-interval strikethrough (the `/pricing` yearly toggle is still
deferred), stacking, campaign scheduling automation.
