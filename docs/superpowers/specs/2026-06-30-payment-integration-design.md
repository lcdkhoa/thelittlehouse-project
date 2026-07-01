# Payment Integration (MoMo + VNPay) — Design Spec

**Date:** 2026-06-30
**Status:** Approved (brainstorming) → ready for implementation plan
**Scope owner:** Real payment / billing for the Littlehouse course platform
**Supersedes:** the "deferred" billing note in
`docs/superpowers/specs/2026-06-29-subscription-feature-gating-design.md` (§1 Out of scope)

---

## 1. Problem & Goal

The subscription/entitlements system is fully built (typed feature catalog, `user.tier`,
plan/feature matrix, `/pricing`), but **upgrading is a placeholder** — `/upgrade` only shows
a "coming soon / contact admin" screen and `user.tier` is set manually by an admin. There is
**no payment infrastructure** (no order/transaction model, no gateway integration, no webhook).

**Goal:** Let a logged-in user buy a paid plan (premium / ultra) for a fixed term via
**MoMo** and **VNPay** (Vietnam's two dominant methods), have their `tier` granted
automatically and securely after payment, and have it auto-expire back to `free` when the
term ends. Built to industry best practice with **absolute safety against double-charging /
double-granting**.

**Non-goals (deferred — see §13):** auto-renewal (recurring), credit card, e-invoice/VAT,
automated refunds, coupons, installments, multi-currency.

---

## 2. Decisions (locked during brainstorming)

| #   | Decision                  | Choice                                                                                                                                                                                             |
| --- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Subscription lifetime     | **Fixed term, auto-expiry.** One payment = N days; store `tierExpiresAt`; auto-downgrade to `free` on expiry (lazy guard + daily cron). No auto-renew.                                             |
| 2   | Billing periods           | **Monthly + yearly** (yearly discounted). Prices live in a new `PlanPrice` table per `(plan, interval)` — never hardcoded.                                                                         |
| 3   | Repurchase / change model | **Google Play `IMMEDIATE_WITH_TIME_PRORATION`.** Renew same plan = stack days; upgrade = switch now + convert leftover value to bonus days; **no refunds** — value honored as time.                |
| 4   | Downgrade                 | **In v1, immediate via credit→days conversion** (a non-payment account action), using the same generic conversion helper. Value-preserving (cheaper plan ⇒ more days).                             |
| 5   | Integration architecture  | **Provider-adapter pattern + IPN webhook as source of truth + order state machine.** (Hướng A.)                                                                                                    |
| 6   | Auto-renew feasibility    | **Out of scope v1.** MoMo _does_ support it (tokenization/subscription); VNPay's standard product does **not** → manual repurchase works identically on both. Documented as a future path.         |
| 7   | QR rendering              | **Gateway-hosted page.** We build a signed redirect URL; the gateway renders the QR + bank list (the `pay.vnpay.vn` screen). We render **no** QR ourselves.                                        |
| 8   | Expiry reminder           | **Notification 7 days before expiry** (reuse the existing TRANSACTIONAL notification system), once per expiry date.                                                                                |
| 9   | Proration day-rate        | **Canonical daily rate = plan's MONTH price ÷ 30**, regardless of interval bought. Makes month/year mixing trivial: `bonusDays = remainingDays × (oldMonthly ÷ newMonthly)`. Year term = 365 days. |
| 10  | Currency                  | **VND only.**                                                                                                                                                                                      |

---

## 3. Data Model (Prisma — schema `littlehouse`, all additive / non-destructive)

### New tables

```prisma
// Source of truth for purchasable prices, per plan per interval. Free plan has no rows.
model PlanPrice {
  id        String   @id @default(cuid())
  planId    String
  plan      Plan     @relation(fields: [planId], references: [id], onDelete: Cascade)
  interval  String                       // "MONTH" | "YEAR"
  amount    Int                          // VND
  currency  String   @default("VND")
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([planId, interval])
  @@map("plan_prices")
  @@schema("littlehouse")
}

// One purchase attempt. The state machine: PENDING → PAID | FAILED | EXPIRED | CANCELED.
model Order {
  id            String   @id @default(cuid())
  orderCode     String   @unique          // our ref → vnp_TxnRef / momo orderId
  userId        String
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  planKey       String                    // snapshot of the plan bought
  interval      String                    // "MONTH" | "YEAR"
  amount        Int                        // VND, snapshotted at creation (server-computed)
  currency      String   @default("VND")
  provider      String                    // "MOMO" | "VNPAY"
  status        String   @default("PENDING")
  gatewayTxnRef String?                    // gateway's own txn id (vnp_TransactionNo / transId)
  rawPayload    Json?                      // request + IPN payloads, for reconciliation/debug
  paidAt        DateTime?
  appliedAt     DateTime?                  // set when tier granted — guards double-apply
  expiresAt     DateTime                   // payment-link TTL (~15 min)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  @@index([userId])
  @@index([status])
  @@map("orders")
  @@schema("littlehouse")
}

// Audit log of every tier/expiry change — including downgrades (which have no Order).
model SubscriptionEvent {
  id            String   @id @default(cuid())
  userId        String
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  type          String                    // GRANT | RENEW | UPGRADE | DOWNGRADE | EXPIRE | ADMIN
  fromTier      String?
  toTier        String?
  fromExpiresAt DateTime?
  toExpiresAt   DateTime?
  orderId       String?                    // null for downgrade / admin / expire
  createdAt     DateTime @default(now())
  @@index([userId])
  @@map("subscription_events")
  @@schema("littlehouse")
}
```

### Changes to `User`

```prisma
tierExpiresAt    DateTime?   // when the paid tier expires; null = free / never
expiryReminderFor DateTime?  // the expiry date we already sent a 7-day reminder for (dedupe)
// + relations: orders Order[], subscriptionEvents SubscriptionEvent[]
```

`Plan.priceAmount` is kept (legacy monthly display); **checkout and the canonical daily rate
read `PlanPrice`**. Migration: additive (3 tables + 2 columns) → `npm run db:migrate`, then
`npm run db:generate`. Seed populates `PlanPrice` for premium/ultra (MONTH + YEAR).

---

## 4. Provider Adapter Layer — `src/lib/payments/`

A single interface; each gateway is one implementation. Adding credit card later = one new file.

```ts
interface PaymentProvider {
  name: "MOMO" | "VNPAY";
  // Build the signed redirect URL the user is sent to (gateway hosts the QR page).
  createPayment(
    order: Order,
    ctx: { returnUrl: string; ipnUrl: string; clientIp: string },
  ): Promise<{ redirectUrl: string }>;
  // Verify a server-to-server IPN callback (source of truth). Verifies signature.
  verifyIpn(params: Record<string, string>): {
    valid: boolean;
    orderCode: string;
    gatewayTxnRef: string;
    amount: number;
    success: boolean;
    raw: unknown;
  };
  // Verify the user-facing return params — for DISPLAY only, never grants.
  verifyReturn(params: Record<string, string>): {
    valid: boolean;
    orderCode: string;
    success: boolean;
  };
}
```

- `vnpay.ts` — HMAC-**SHA512**; params sorted alphabetically before signing; builds
  `…/vpcpay.html?…&vnp_SecureHash=…`. Params: `vnp_Amount` (×100, VND), `vnp_TxnRef`,
  `vnp_OrderInfo`, `vnp_OrderType`, `vnp_ReturnUrl`, `vnp_IpAddr`, `vnp_Locale`, etc.
- `momo.ts` — HMAC-**SHA256**; POST create → `{ payUrl, qrCodeUrl, deeplink }`; fields
  `partnerCode, orderId, requestId, amount, ipnUrl, redirectUrl, signature, …`.
- `index.ts` — `getProvider(name)` registry.
- All secrets from `process.env`, **validated at module init** (throw if missing, like
  `src/lib/prisma.ts`). No central env wrapper exists in the repo (matches convention).

---

## 5. Payment Flow — routes under `src/app/api/payments/`

All DB routes: `export const runtime = "nodejs"`, `export const dynamic = "force-dynamic"`,
body wrapped in try/catch → `handleApiError`, success via `jsonOk`.

1. **`POST /api/payments/checkout`** (auth required)
   - Body `{ planKey, interval, provider }` (zod-validated).
   - **Server computes `amount` from `PlanPrice`** (active row). Never trusts the client.
   - Guard transition: allowed only for **same-or-higher rank** plan than the user's current
     active paid tier (renew / upgrade). A lower plan → 400 "dùng đổi gói (downgrade)".
   - Create `Order(PENDING)` with unique `orderCode`, snapshot `amount`, `expiresAt = now+15m`.
   - `provider.createPayment(order, { returnUrl, ipnUrl, clientIp })` → `{ redirectUrl }`.
   - Return `{ orderCode, redirectUrl }`; client redirects to the gateway.

2. **`POST|GET /api/payments/[provider]/ipn`** (public — gateway calls it; **source of truth**)
   - `provider.verifyIpn(params)`; invalid signature → gateway-specific reject ack.
   - Look up `Order` by `orderCode`; **verify `amount` == `Order.amount`** and currency
     (anti-tamper); verify provider matches.
   - On success & order PENDING → **atomic claim**: `updateMany({ where: { id, status: "PENDING" }, data: { status: "PAID", paidAt, gatewayTxnRef } })`; if it claimed (count===1), inside the
     same `$transaction` call `applySubscriptionForOrder(order, tx)` and set `appliedAt`.
   - Already PAID/applied → ack success **without** re-applying (idempotent; VNPay re-sends IPNs).
   - Gateway failure → mark `FAILED` if still PENDING.
   - Return the **exact ack body** each gateway expects (VNPay `{ RspCode, Message }`; MoMo 204/200).

3. **`GET /api/payments/orders/[orderCode]/status`** (auth, owner-only) — returns Order status
   so the result page can poll (IPN may lag the redirect).

4. **`POST /api/payments/downgrade`** (auth, **no money**) — see §6 `downgradeByCredit`.

### Return page (display only)

`src/app/payment/result/page.tsx` reads gateway return params, calls `verifyReturn` for a
first impression, then **polls Order status** and shows pending / success / failure. It
**never grants tier**.

---

## 6. Tier Lifecycle & Proration — `src/lib/subscription.ts` (`"server-only"`)

**Canonical daily rate** of a plan = `PlanPrice(plan, MONTH).amount / 30`, used for ALL credit
conversions regardless of which interval was bought. Term length: MONTH = 30 days, YEAR = 365.

| Case                                       | Result                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| First buy (currently free)                 | `expiresAt = now + termDays`; `tier = bought`                                                                       |
| Renew (same tier, active)                  | `expiresAt = currentExpiry + termDays` (stack)                                                                      |
| Upgrade (higher tier, active)              | switch now; `expiresAt = now + termDays + bonusDays`, where `bonusDays = remainingDays × (oldMonthly / newMonthly)` |
| Downgrade (lower tier, active; no payment) | `tier = target`; `expiresAt = now + remainingDays × (currentMonthly / targetMonthly)` (cheaper ⇒ more days)         |

Functions:

- `applySubscriptionForOrder(order, tx)` — the single **idempotent** grant; runs only on the
  PENDING→PAID transition; writes `SubscriptionEvent`; `invalidateEntitlements()`.
- `downgradeByCredit(user, targetPlanKey)` — symmetric conversion; `SubscriptionEvent(DOWNGRADE)`.
- `effectiveTier(tier, tierExpiresAt)` — **lazy guard**: returns `"free"` if expired. Used by
  the entitlements resolver and device-limit so access is correct even if the cron lags.
- `expireDueSubscriptions()` — flips expired rows to `free`, `SubscriptionEvent(EXPIRE)`.

Edge cases: `remainingDays` floored at 0; expired-but-not-yet-cron user treated as free by the
lazy guard; conversion rounds **down** to whole days (user-favorable rounding documented).

---

## 7. Cron — Vercel Cron, daily

`GET /api/cron/subscriptions`, guarded by a `CRON_SECRET` header (standard Vercel pattern;
`vercel.json` cron entry). Each run:

1. **Expire:** `tierExpiresAt < now` & tier ≠ free → set free, `SubscriptionEvent(EXPIRE)`,
   `invalidateEntitlements()`.
2. **7-day reminder:** `tierExpiresAt` within ≤ 7 days & `expiryReminderFor ≠ tierExpiresAt` →
   create a **TRANSACTIONAL `Notification`** ("Gói của bạn sắp hết hạn", CTA `/pricing`); set
   `expiryReminderFor = tierExpiresAt`. A later renewal pushes the date out → re-reminds for it.

---

## 8. Security (primary requirement)

- **Never trust the client** for amount/plan — server derives `amount` from `PlanPrice`.
- **IPN signature verification** (HMAC + env secret) — reject invalid.
- **Amount match** — IPN amount must equal `Order.amount` (anti-tamper).
- **Idempotency / no double-grant** — grant only on the atomic PENDING→PAID `updateMany` claim
  inside a `$transaction`; `appliedAt` guard; safe under concurrent/duplicate IPNs.
- **`orderCode` unique** — one grant per order. **Return page never grants.**
- **No double-charge** — each checkout is a fresh order; we never auto-charge; gateway dedupes
  by `orderCode`.
- **Link expiry** — `Order.expiresAt`; stale orders not granted.
- **Secrets** — server-only `process.env`; never `NEXT_PUBLIC_*`; never logged. No PII/secret
  in logs; `rawPayload` stored server-side only.
- IPN endpoint authenticated by **signature**, not IP allowlist.

---

## 9. Frontend (i18n en+vi for every string; reuse shared components + Lumen tokens)

- **`/pricing`** — add a **Month/Year toggle**, read `PlanPrice`, show a "save X%" badge.
  "Choose" → `/upgrade?plan=<key>&interval=<MONTH|YEAR>`.
- **`/upgrade`** (replaces placeholder) — show plan + interval + amount + a **proration preview**
  ("còn N ngày premium → nâng ultra được +M ngày"); pick provider (MoMo / VNPay); "Thanh toán"
  → `POST /checkout` → redirect to gateway.
- **`/payment/result`** — pending / success / failure, polls Order status, links to account.
- **`/account/payment`** — current plan, **expiry date + days remaining**, order history,
  **downgrade action** (with credit→days preview + confirm) → `POST /downgrade`, link to `/pricing`.

---

## 10. Admin

- Extend `/admin/plans` to **edit `PlanPrice`** (month/year amounts) alongside the feature matrix.
- **`/admin/orders`** + `GET /api/admin/orders` — order lookup (status, user, amount, provider,
  gateway ref) for support; optional **manual grant** for edge cases → writes `AdminAuditLog`.
- `/admin/users/[id]` manual tier set now also sets `tierExpiresAt` (routes through the same
  grant path) and writes `SubscriptionEvent(ADMIN)`.

---

## 11. Environment & onboarding

Add a **PAYMENTS** section to `.env.sample`:

```
# VNPay
VNPAY_TMN_CODE=
VNPAY_HASH_SECRET=
VNPAY_PAY_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
# MoMo
MOMO_PARTNER_CODE=
MOMO_ACCESS_KEY=
MOMO_SECRET_KEY=
MOMO_ENDPOINT=https://test-payment.momo.vn/v2/gateway/api/create
# Cron
CRON_SECRET=
```

Return/IPN URLs derive from `NEXT_PUBLIC_APP_URL`. Doc records sandbox onboarding: register a
VNPay sandbox merchant (TmnCode + HashSecret, configure IPN URL in their portal) and obtain
MoMo test credentials.

---

## 12. Testing (no test runner — `tsx` scripts + manual sandbox)

- `scripts/test-proration.ts` — first-buy / renew / upgrade / downgrade, month + year, edges
  (expired, 0 days remaining, rounding).
- `scripts/test-signing.ts` — per-gateway sign→verify round-trip with sample secret.
- `scripts/test-apply-idempotent.ts` — simulate duplicate IPN → tier granted exactly once.
- Keep `npm run lint` + `npm run build` green.
- Manual sandbox checklist: success / failure / user-cancel / link-timeout / IPN replay.

---

## 13. Out of scope / deferred (YAGNI)

Auto-renewal (recurring) — MoMo tokenization/subscription is the future path; VNPay standard
product has none. Credit card (future adapter). E-invoice / VAT (hóa đơn điện tử). Automated
refunds (v1: manual via admin downgrade/grant). Coupons / promo codes. Installments (VNPay
supports). Multi-currency.

---

## 14. Documentation updates (part of this work)

- Add Decision Log entries in `docs/learning-platform-redesign.md` (lifetime model, proration,
  adapter pattern, QR-hosted, no-auto-renew rationale).
- Update the subscription section of `CLAUDE.md` (billing now implemented; new models
  `PlanPrice` / `Order` / `SubscriptionEvent`; `tierExpiresAt`).
- Cross-link from the 2026-06-29 spec's deferred-billing note to this spec.
