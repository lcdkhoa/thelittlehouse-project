# F-056 Checkout & Orders

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

Authenticated buyers initiate a paid-plan purchase (`POST /api/payments/checkout`) from `/upgrade` (`UpgradePage` + `UpgradeForm`), which creates a server-priced `Order` (`PENDING`, optional `Discount` snapshot), routes through the `PaymentProvider` adapter (`VIETQR` active in UI; `MOMO`/`VNPAY` disabled as "coming soon" per `D-114`), and emails `ADMIN_EMAIL` for VietQR transfers (`D-115`). Buyers track pending VietQR transfers on `/order` (`OrderPage` + `OrderView`, gated by `src/proxy.ts`; `/order?id=<orderCode>` polls `GET /api/payments/orders/{orderCode}/status` every 5s while its `GET /api/payments/orders/by-id/{orderId}` call always 404s on `orderCode` and falls back to the `status` payload without `interval`/`originalAmount`/`discountAmount`) or gateway returns on `/payment/result` (`PaymentResultPage` + `ResultView`, public in `src/proxy.ts`), both sharing `PaymentOutcome`. Past orders (latest 10) render in `PaymentSection` on `/account/subscription` (`F-054`). White-label brands with `flags.billing: false` redirect `/upgrade` and `/account/subscription` to `/courses` (`F-051`, `F-054`), while `/order`, `/payment/result`, and the `/api/payments/*` endpoints do not check `flags.billing`.

## Roles

| Role          | Access                                                                                                                                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-056-1, S-056-2, S-056-3, S-056-4, S-056-5, S-056-6, S-056-7, S-056-8, S-056-11, S-056-12, S-056-13, S-056-14, S-056-15, S-056-16, S-056-17, S-056-18, S-056-19                                 |
| teacher-owner | not applicable — course ownership grants no extra checkout or order-read privileges; see teacher                                                                                                     |
| co-teacher    | not applicable — co-teacher status grants no extra checkout or order-read privileges; see teacher                                                                                                    |
| admin         | see S-056-1, S-056-2, S-056-3, S-056-4, S-056-5, S-056-6, S-056-7, S-056-8, S-056-9, S-056-11, S-056-12, S-056-13, S-056-14, S-056-15, S-056-16, S-056-17, S-056-18, S-056-19                        |
| teacher       | see S-056-1, S-056-2, S-056-3, S-056-4, S-056-5, S-056-6, S-056-7, S-056-8, S-056-11, S-056-12, S-056-13, S-056-14, S-056-15, S-056-16, S-056-17, S-056-18, S-056-19                                 |
| anonymous     | see S-056-10, S-056-15 (401 on checkout and order-read endpoints; `/order` redirects to `/login`; `/payment/result` is public and polls `status` 30 times to `PENDING`, or `unknown` without a code) |

## Rules

- **BR-056-1:** `POST /api/payments/checkout` runs `requireAuth(req)` (`401`) → `enforceRateLimit(user.id, { name: "checkout", limit: 8, windowSec: 60 })` (`429`) → `checkoutSchema.parse` (`400`, `planKey`, `interval: "MONTH" | "QUARTER" | "YEAR"`, `provider: "MOMO" | "VNPAY" | "VIETQR"`, optional `discountCode`) → gateway check (`isGatewayEnabled(provider)` rejects `"MOMO"`/`"VNPAY"` with `400 PAYMENT_PROVIDER_DISABLED` on `field: "provider"` before any `PlanPrice` lookup or `Order` creation when `PAYMENT_GATEWAYS_ENABLED` omits them; `D-497`, #125) → active `PlanPrice` lookup (`400 INVALID_PLAN` if missing, `planKey === "free"`, or `price.amount <= 0`) → rank transition check (`400 INVALID_TRANSITION` if `subscriptionPhase !== "grace"` and `targetRank < currentRank`) → `resolveCheckoutDiscount` (`400 INVALID_CODE` if a typed code fails; `400 INVALID_PLAN` if `finalAmount <= 0`) → `prisma.order.create` (`orderCode = LH${Date.now()}${1000..9999}`, `status: "PENDING"`, `expiresAt: null` for `VIETQR` or `now + 15m` for `MOMO`/`VNPAY`, both unpinned in tests) → `paymentProvider.createPayment` → best-effort `adminOrderNotificationEmail` for `VIETQR`.
  Evidence:
  - decision: D-114
  - decision: D-117
  - decision: D-118
  - decision: D-153
  - endpoint: POST /api/payments/checkout
  - code: src/app/api/payments/checkout/route.ts#POST
  - code: src/lib/payments/config.ts#isGatewayEnabled
  - code: src/lib/validation.ts#checkoutSchema
  - test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › creates a pending order and returns the gateway redirect URL
  - test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › rejects disabled MOMO with 400 PAYMENT_PROVIDER_DISABLED on provider without creating an order, while VIETQR still works
  - test: src/lib/payments/config.test.ts › isGatewayEnabled › returns false for both MOMO and VNPAY when PAYMENT_GATEWAYS_ENABLED is unset or empty
- **BR-056-2:** `Order.status` is constrained by DB `CHECK` (`orders_status_check`) to `ORDER_STATUSES` (`PENDING`, `PAID`, `FAILED`, `CANCELED`). No cron or server job expires `PENDING` orders or enforces `Order.expiresAt` (`D-117` "no auto-expiry"); `OrderView` alone enforces a deliberate 15-minute client-side polling timeout (`D-446` notes: "timeout là hành vi cũ, giữ") that sets local UI state to `"EXPIRED"` (showing the failure title while the VietQR order stays `PENDING` in the DB and can still be activated by webhook or admin).
  Evidence:
  - decision: D-117
  - decision: D-446
  - decision: D-460
  - code: src/lib/status-values.ts#ORDER_STATUSES
  - code: src/app/order/OrderView.tsx#OrderView
  - test: src/app/order/OrderView.test.tsx › OrderView — polling and lifecycle › times out after 15 minutes: sets EXPIRED, shows orderCode, and omits not-charged message
- **BR-056-3:** `GET /api/payments/orders/{orderCode}/status` and `GET /api/payments/orders/by-id/{orderId}` both require `requireAuth(req)` (`401`), fetch `Order` (`by-id` includes `user: { name, email }`), allow `order.userId === user.id || user.role === "admin"`, and return the identical `404` (`{ success: false, error: "Order not found" }`) when the order is missing or belongs to another non-admin user (`D-497`, #123).
  Evidence:
  - decision: D-115
  - endpoint: GET /api/payments/orders/{orderCode}/status
  - endpoint: GET /api/payments/orders/by-id/{orderId}
  - code: src/app/api/payments/orders/[orderCode]/status/route.ts#GET
  - code: src/app/api/payments/orders/by-id/[orderId]/route.ts#GET
  - test: src/app/api/payments/orders/[orderCode]/status/route.test.ts › GET /api/payments/orders/[orderCode]/status › returns 404 for another student's order with body byte-identical to a missing order
  - test: src/app/api/payments/orders/[orderCode]/status/route.test.ts › GET /api/payments/orders/[orderCode]/status › lets an admin view another user's order status
  - test: src/app/api/payments/orders/by-id/[orderId]/route.test.ts › GET /api/payments/orders/by-id/[orderId] › lets an admin view another user's order
  - test: src/app/api/payments/orders/by-id/[orderId]/route.test.ts › GET /api/payments/orders/by-id/[orderId] › returns 404 for a non-owner non-admin with body byte-identical to a missing order
- **BR-056-4:** `POST /api/payments/checkout` resolves the caller's IP via `clientIp(req)` (falling back to `"127.0.0.1"` when `"anonymous"`) for gateway `createPayment` calls (`D-455`) and builds `returnUrl = ${appBaseUrl()}/payment/result` and `ipnUrl = ${appBaseUrl()}/api/payments/${provider.toLowerCase()}/ipn`. Because `prisma.order.create` runs before `appBaseUrl()` and `paymentProvider.createPayment()` (`momoConfig()`/`vnpayConfig()`), a missing `NEXT_PUBLIC_APP_URL` or gateway env var or gateway error leaves an orphan `PENDING` `Order` row (`D-401`).
  Evidence:
  - decision: D-401
  - decision: D-455
  - code: src/app/api/payments/checkout/route.ts#POST
  - code: src/lib/payments/config.ts#appBaseUrl
  - code: src/lib/payments/config.ts#momoConfig
  - code: src/lib/payments/config.ts#vnpayConfig
  - test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout — caller IP (D-455 F4) › passes the last x-forwarded-for entry to the gateway, not a client-typed first one
  - test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout — caller IP (D-455 F4) › passes 127.0.0.1 when no IP header exists (gateways need a value)
- **BR-056-5:** For `provider === "VIETQR"`, `POST /api/payments/checkout` sends `adminOrderNotificationEmail` to `process.env.ADMIN_EMAIL` (best-effort; skipped with `console.warn` when unset). The email includes buyer `name` (HTML-escaped) and `email` (HTML-escaped), `orderCode`, `planKey`, `interval` (hardcoded `MONTH ? "Tháng" : "Năm"`, so `QUARTER` prints `"Năm"`), `amount`, and a link to `${NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/admin/orders?status=PENDING` using the default `BRAND` name rather than `getRequestBrand()`; no buyer email is sent on order creation or activation.
  Evidence:
  - decision: D-115
  - decision: D-116
  - code: src/app/api/payments/checkout/route.ts#POST
  - code: src/lib/email/templates.ts#adminOrderNotificationEmail
  - test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › emails the admin on a VietQR checkout
  - test: src/lib/email/templates.test.ts › adminOrderNotificationEmail › HTML-escapes a malicious user name and email
- **BR-056-6:** Deleting a `User` cascades to their `Order` rows (`Order.user` `onDelete: Cascade` — billing retention gap tracked in `#112`), whereas deleting a `Discount` sets `Order.discountId` to `null` (`onDelete: SetNull`, blocked in admin API by `F-058`). Neither `/order`, `/payment/result`, nor any `/api/payments/*` route checks `brand.flags.billing` (`flags.billing: false` is UI-only on `/pricing`, `/upgrade`, `/account/subscription`, and navigation per `D-154`). On compliance, seller identity (`R-08`, naming `/order`) and electronic invoicing (`R-11`) remain open in [the legal register](../../legal-compliance.md) (`/order` renders only bank, account number, and QR with no legal entity name).
  Evidence:
  - decision: D-154
  - code: src/app/order/page.tsx#OrderPage
  - code: src/app/order/OrderView.tsx#OrderView
  - code: src/app/payment/result/page.tsx#PaymentResultPage

## Scenarios

### S-056-1 Buyer creates a VietQR order from /upgrade and receives /order redirect

Role: student, teacher, admin
Given an authenticated user on `/upgrade` (`UpgradeForm`, `provider` hardcoded to `"VIETQR"` with `MOMO`/`VNPAY` radios disabled as "coming soon") buying an active paid `PlanPrice` (or any active tier while in `grace`)
When submitting checkout to `POST /api/payments/checkout`
Then the route creates a `PENDING` `Order` (`expiresAt: null`, unpinned in tests) with `amount` from `PlanPrice`, invokes `vietqrProvider.createPayment` (`${appBaseUrl()}/order?id=${orderCode}`), emails `ADMIN_EMAIL` best-effort, and returns `200` `{ orderCode, redirectUrl }`, which `UpgradeForm` navigates to via `window.location.href`
Evidence:

- decision: D-114
- decision: D-117
- code: src/app/api/payments/checkout/route.ts#POST
- code: src/lib/payments/vietqr.ts#vietqrProvider
- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › creates a pending order and returns the gateway redirect URL
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › emails the admin on a VietQR checkout
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — plan summary + checkout › submits checkout and redirects to the gateway URL on success
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — receipt layout & payment methods › clicking momo then paying still posts provider VIETQR

### S-056-2 Buyer creates a MoMo or VNPay gateway order with 15-minute expiresAt

Role: student, teacher, admin
Given an authenticated caller sending `POST /api/payments/checkout` directly with `provider: "MOMO"` or `"VNPAY"` (unreachable from `UpgradeForm` UI per `D-114`)
When the target `PlanPrice` is active and valid
Then the route creates a `PENDING` `Order` with `expiresAt = now + 15m` (unpinned in tests), resolves `clientIp(req)` (default `"127.0.0.1"`), calls `momoProvider` or `vnpayProvider.createPayment`, skips the VietQR admin email, and returns `200` `{ orderCode, redirectUrl }`
Evidence:

- decision: D-114
- decision: D-117
- code: src/app/api/payments/checkout/route.ts#POST
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › creates a pending order and returns the gateway redirect URL
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout — caller IP (D-455 F4) › passes 127.0.0.1 when no IP header exists (gateways need a value)

### S-056-3 Checkout rejects free plans, missing/inactive PlanPrice, and 0-amount totals (400 INVALID_PLAN)

Role: student, teacher, admin
Given an authenticated caller sending `POST /api/payments/checkout`
When `planKey === "free"`, no active `Plan`/`PlanPrice` matches `(planKey, interval)`, `price.amount <= 0`, or `finalAmount <= 0` after discount (a defensive branch, reachable only through a mock because real `computeDiscountAmount` clamps to `amount - MIN_ORDER_TOTAL` = `1000` VND and `resolveCheckoutDiscount` returns `null` when the cut is `0`)
Then the route returns `400` `INVALID_PLAN` without creating an `Order`
Evidence:

- decision: D-472
- code: src/app/api/payments/checkout/route.ts#POST
- code: src/lib/discount-core.ts#computeDiscountAmount
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › returns 400 INVALID_PLAN when no active price matches
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › returns 400 INVALID_PLAN when planKey is 'free' even with a positive PlanPrice amount
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › returns 400 INVALID_PLAN when active PlanPrice has amount <= 0
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › returns 400 INVALID_PLAN when finalAmount after discount is <= 0

### S-056-4 Checkout blocks active-phase lower-rank purchase (400) while allowing it in grace

Role: student, teacher, admin
Given an authenticated user on `"ultra"`
When calling `POST /api/payments/checkout` for `"premium"` while `subscriptionPhase === "active"` vs `"grace"`
Then `"active"` returns `400` `INVALID_TRANSITION` (buyers must use downgrade `F-059`), whereas `"grace"` permits creating the `"premium"` order
Evidence:

- decision: D-471
- code: src/app/api/payments/checkout/route.ts#POST
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › returns 400 INVALID_TRANSITION when an active ultra user tries to buy premium
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › allows buying a lower-ranked plan when the user is in grace

### S-056-5 Checkout applies discount snapshot server-side and fails closed on invalid typed code

Role: student, teacher, admin
Given an authenticated caller passing `discountCode` (or omitting it when an `AUTO` campaign applies) to `POST /api/payments/checkout`
When `resolveCheckoutDiscount` runs against `price.amount`
Then a valid discount freezes `discountId`, `originalAmount`, `discountAmount`, and `amount = originalAmount - discountAmount` on the `Order` (a valid typed code can lose to a better `AUTO` campaign, in which case the `AUTO` row is the one frozen), while an invalid `discountCode` throws `400` `INVALID_CODE` instead of falling back to full price
Evidence:

- decision: D-153
- code: src/app/api/payments/checkout/route.ts#POST
- code: src/lib/discounts.ts#resolveCheckoutDiscount
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › applies a discount snapshot and charges the final amount

### S-056-6 Checkout rejects invalid body (400) and enforces per-user rate limit (429 unpinned)

Role: student, teacher, admin
Given an authenticated caller sending malformed fields (`400` zod) or exceeding 8 checkout requests per 60 seconds (`enforceRateLimit`, `429` unpinned in tests)
When `POST /api/payments/checkout` validates the request
Then zod errors return `400` `errors.validation` and rate-limit breaches map via `handleApiError` to `429`
Evidence:

- decision: D-118
- code: src/app/api/payments/checkout/route.ts#POST
- code: src/app/api/payments/discounts/validate/route.ts#POST
- code: src/app/api/payments/downgrade/route.ts#POST
- code: src/lib/api-helpers.ts#handleApiError
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › returns 400 on an invalid body (zod)

### S-056-7 Owner reads order status and detail on status/by-id routes

Role: student, teacher, admin
Given an authenticated order owner calling `GET /api/payments/orders/{orderCode}/status` or `GET /api/payments/orders/by-id/{orderId}`
When the order exists and belongs to `user.id`
Then `status` returns `200` `{ status, planKey, amount, provider }` and `by-id` returns `200` `{ id, orderCode, planKey, interval, amount, originalAmount, discountAmount, provider, status, expiresAt, createdAt, user: { name, email } }`
Evidence:

- decision: D-115
- endpoint: GET /api/payments/orders/{orderCode}/status
- endpoint: GET /api/payments/orders/by-id/{orderId}
- code: src/app/api/payments/orders/[orderCode]/status/route.ts#GET
- code: src/app/api/payments/orders/by-id/[orderId]/route.ts#GET
- test: src/app/api/payments/orders/[orderCode]/status/route.test.ts › GET /api/payments/orders/[orderCode]/status › returns the order status for its owner
- test: src/app/api/payments/orders/by-id/[orderId]/route.test.ts › GET /api/payments/orders/by-id/[orderId] › returns the order detail for its owner

### S-056-8 Non-owner and missing order return identical 404 responses

Role: student, teacher
Given an authenticated non-admin user requesting another user's order or a nonexistent order
When calling `GET /api/payments/orders/{orderCode}/status` or `GET /api/payments/orders/by-id/{orderId}`
Then both missing and foreign orders return `404` with the byte-identical `{ success: false, error: "Order not found" }` body (`D-497`, #123)
Evidence:

- code: src/app/api/payments/orders/[orderCode]/status/route.ts#GET
- code: src/app/api/payments/orders/by-id/[orderId]/route.ts#GET
- test: src/app/api/payments/orders/[orderCode]/status/route.test.ts › GET /api/payments/orders/[orderCode]/status › returns 404 when the order does not exist
- test: src/app/api/payments/orders/[orderCode]/status/route.test.ts › GET /api/payments/orders/[orderCode]/status › returns 404 for another student's order with body byte-identical to a missing order
- test: src/app/api/payments/orders/by-id/[orderId]/route.test.ts › GET /api/payments/orders/by-id/[orderId] › returns 404 for a non-owner non-admin with body byte-identical to a missing order
- test: src/app/api/payments/orders/by-id/[orderId]/route.test.ts › GET /api/payments/orders/by-id/[orderId] › returns 404 when the order does not exist

### S-056-9 Admin reads any user's order status and detail

Role: admin
Given an authenticated `admin` calling `GET /api/payments/orders/by-id/{orderId}` or `GET /api/payments/orders/{orderCode}/status` for another user's order
When `order.userId !== user.id && user.role === "admin"`
Then `by-id` returns `200` with the order detail and buyer `{ name, email }`, and `status` returns `200` with `{ status, planKey, amount, provider }` (`D-497`, #123)
Evidence:

- decision: D-115
- decision: D-120
- code: src/app/api/payments/orders/by-id/[orderId]/route.ts#GET
- code: src/app/api/payments/orders/[orderCode]/status/route.ts#GET
- test: src/app/api/payments/orders/by-id/[orderId]/route.test.ts › GET /api/payments/orders/by-id/[orderId] › lets an admin view another user's order
- test: src/app/api/payments/orders/[orderCode]/status/route.test.ts › GET /api/payments/orders/[orderCode]/status › lets an admin view another user's order status

### S-056-10 Unauthenticated callers receive 401 on checkout and order-read routes

Role: anonymous
Given an unauthenticated caller
When calling `POST /api/payments/checkout`, `GET /api/payments/orders/{orderCode}/status`, or `GET /api/payments/orders/by-id/{orderId}`
Then `requireAuth` rejects with `401`
Evidence:

- code: src/app/api/payments/checkout/route.ts#POST
- code: src/app/api/payments/orders/[orderCode]/status/route.ts#GET
- code: src/app/api/payments/orders/by-id/[orderId]/route.ts#GET
- test: src/app/api/payments/checkout/route.test.ts › POST /api/payments/checkout › maps an AuthError to 401 when unauthenticated
- test: src/app/api/payments/orders/[orderCode]/status/route.test.ts › GET /api/payments/orders/[orderCode]/status › maps an AuthError to 401 when unauthenticated
- test: src/app/api/payments/orders/by-id/[orderId]/route.test.ts › GET /api/payments/orders/by-id/[orderId] › maps an AuthError to 401 when unauthenticated

### S-056-11 Buyer views VietQR transfer instructions and polls status on /order (by-id always 404s, OQ-056-2)

Role: student, teacher, admin
Given an authenticated order owner on `/order?id=<orderCode>` (`OrderPage` → `OrderView`) with a `PENDING` `VIETQR` order
When `OrderView` loads `GET /api/payments/orders/{orderCode}/status`, then calls `GET /api/payments/orders/by-id/{orderId}` with `paramId` (`orderCode`), and polls `status` every 5 seconds (skipping hidden tabs, re-checking on `visibilitychange`)
Then `by-id` always returns `404` because `by-id` queries `where: { id }` (a cuid), so `OrderView` falls back to the `status` payload (without `interval`, `originalAmount`, `discountAmount`), renders the `img.vietqr.io` QR (`vcb-1033229653-qr_only.png?amount=...&addInfo=...`), bank `Vietcombank (VCB)`, account `1033229653` (no legal entity name, `R-08`), and copyable amount/`orderCode` without ever rendering the discount caption or passing `interval` to `PaymentOutcome` (`OQ-056-2`; note the cited test `renders breadcrumbs, info alert, and discount when applied` mocks an impossible by-id success for `id=LH…`); on `PAID` it broadcasts `"subscription-updated"`, refreshes the Better Auth session + router, and renders `PaymentOutcome`
Evidence:

- decision: D-114
- decision: D-446
- code: src/app/order/page.tsx#OrderPage
- code: src/app/order/OrderView.tsx#OrderView
- test: src/app/order/OrderView.test.tsx › OrderView — polling and lifecycle › polls every 5s while pending
- test: src/app/order/OrderView.test.tsx › OrderView — polling and lifecycle › skips a tick while the tab is hidden
- test: src/app/order/OrderView.test.tsx › OrderView — polling and lifecycle › stops polling once the order is paid and shows the outcome
- test: src/app/order/OrderView.test.tsx › OrderView — polling and lifecycle › qr image keeps the original VietQR url
- test: src/app/order/OrderView.test.tsx › OrderView — polling and lifecycle › renders breadcrumbs, info alert, and discount when applied

### S-056-12 /order client polling times out after 15 minutes or handles missing/unauthorized order

Role: student, teacher, admin
Given a visitor on `/order` (`OrderView`) whose `PENDING` order stays pending for 15 minutes, or whose `?id=` is missing/404/403
When the 15-minute client timer elapses or the initial fetches fail
Then after 15 minutes `OrderView` sets local `status` to `"EXPIRED"` (DB order remains `PENDING` and can still be activated by webhook/admin) and renders `PaymentOutcome` without `showNoCharge`; missing/404/403 renders the error screen with a `/pricing` CTA
Evidence:

- decision: D-446
- code: src/app/order/OrderView.tsx#OrderView
- test: src/app/order/OrderView.test.tsx › OrderView — polling and lifecycle › times out after 15 minutes: sets EXPIRED, shows orderCode, and omits not-charged message
- test: src/app/order/OrderView.test.tsx › OrderView — polling and lifecycle › handles order not found (404 status and by-id) and shows view plans button with icon

### S-056-13 Gateway return page /payment/result polls status and renders PaymentOutcome

Role: student, teacher, admin
Given an authenticated buyer returning to `/payment/result?orderCode=...` (or `vnp_TxnRef` / `orderId`) (`PaymentResultPage` → `ResultView`)
When `ResultView` polls `GET /api/payments/orders/{orderCode}/status` every 2s up to 30 times (pausing when hidden)
Then `PAID` refreshes session + broadcasts `subscription-updated` and renders `PaymentOutcome` (showing `/teach` button only for `teacher`), `FAILED`/`CANCELED` stops polling and renders failure with `showNoCharge` ("not charged"; the `EXPIRED` branch in `ResultView` is dead because the API never returns `EXPIRED` under `ORDER_STATUSES` / DB CHECK), and 30 unresolved polls fall back to `PENDING`
Evidence:

- decision: D-446
- code: src/app/payment/result/page.tsx#PaymentResultPage
- code: src/app/payment/result/ResultView.tsx#ResultView
- code: src/components/PaymentOutcome/index.tsx#PaymentOutcome
- test: src/app/payment/result/ResultView.test.tsx › ResultView — polling and outcomes › reads vnp_TxnRef and polls order status
- test: src/app/payment/result/ResultView.test.tsx › ResultView — polling and outcomes › shows failure for EXPIRED and stops polling
- test: src/app/payment/result/ResultView.test.tsx › ResultView — polling and outcomes › failed gateway result says the customer was not charged

### S-056-14 /account/subscription PaymentSection renders latest 10 orders for teacher and admin

Role: student, teacher, admin
Given an authenticated `teacher` or `admin` visiting `/account/subscription` on a billing-enabled brand (`student` sees a stub without `PaymentSection`; `flags.billing: false` redirects to `/courses`)
When `AccountSubscriptionPage` queries the user's latest 10 `Order` rows (`rawPayload` omitted)
Then `PaymentSection` renders `ModernTable` with date, mono `orderCode`, uppercased `planKey`, formatted VND `amount`, `provider`, and `ModernOrderStatusChip`, or an empty message when none exist
Evidence:

- decision: D-446
- code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
- code: src/components/Auth/PaymentSection.tsx#PaymentSection
- test: src/components/Auth/PaymentSection.test.tsx › PaymentSection › renders the order-history rows with mono code and uppercased plan
- test: src/components/Auth/PaymentSection.test.tsx › PaymentSection › shows the empty message when there are no orders
- test: src/app/account/subscription/page.test.tsx › AccountSubscriptionPage — server page role tests › teacher sees ticket, benefits, strip with currentKey=premium, and payment history

### S-056-15 Proxy gating and flags.billing behavior on /order and /payment/result

Role: anonymous, student, teacher, admin
Given a visitor requesting `/order`, `/payment/result`, or any path carrying `vnp_TxnRef` or `orderId` query params
When `src/proxy.ts` runs (and regardless of `brand.flags.billing`, which neither `OrderPage` nor `PaymentResultPage` checks)
Then `proxy` redirects any non-`/payment/result` path with `vnp_TxnRef` or `orderId` to `/payment/result`; `/order` (not in `PUBLIC_PATHS`) redirects `anonymous` visitors to `/login?next=...`, whereas `/payment/result` (in `PUBLIC_PATHS`) lets `anonymous` visitors in (with an `orderCode` they poll `status` getting `401` 30 times and render `PENDING`; without a code they render `unknown`)
Evidence:

- decision: D-154
- code: src/proxy.ts#proxy
- code: src/app/order/page.tsx#OrderPage
- code: src/app/payment/result/page.tsx#PaymentResultPage
- code: src/app/payment/result/ResultView.tsx#ResultView

### S-056-16 UpgradeForm surfaces checkout errors inline via ModernAlert

Role: student, teacher, admin
Given an authenticated user on `/upgrade` (`UpgradeForm`)
When `POST /api/payments/checkout` fails with a known error code (`INVALID_PLAN`, `INVALID_TRANSITION`, `INVALID_CODE`) or an unmapped error
Then `UpgradeForm` re-enables the submit button and displays a localized (or fallback) `ModernAlert` error banner
Evidence:

- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — plan summary + checkout › shows a friendly checkout error and re-enables the button on failure
- test: src/app/upgrade/UpgradeForm.test.tsx › UpgradeForm — plan summary + checkout › falls back to the generic checkout error when the response carries no error code

### S-056-17 Concurrent API checkout calls create duplicate PENDING orders (no idempotency key)

Role: student, teacher, admin
Given an authenticated user sending concurrent API calls (direct requests or several tabs; the UI disables the pay button while `submitting` and navigates away on success) to `POST /api/payments/checkout`
When up to 8 requests arrive within 60 seconds (`enforceRateLimit` limit `8`, window `60`)
Then each request creates a separate `PENDING` `Order` with its own `orderCode` and sends a separate `adminOrderNotificationEmail` for `VIETQR` (no idempotency key; 9th request within 60s hits `429`; no test pins this)
Evidence:

- decision: D-118
- code: src/app/api/payments/checkout/route.ts#POST
- code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm

### S-056-18 Missing NEXT_PUBLIC_APP_URL or gateway env vars leaves an orphan PENDING order (500)

Role: student, teacher, admin
Given an authenticated caller sending `POST /api/payments/checkout` when `NEXT_PUBLIC_APP_URL` is unset in production (`appBaseUrl()`) or `MOMO_*`/`VNPAY_*` env vars are unset (`momoConfig()`/`vnpayConfig()`)
When `prisma.order.create` succeeds before `appBaseUrl()` / `paymentProvider.createPayment()` throws
Then `handleApiError` returns `500` while the newly created `PENDING` `Order` remains orphaned in the database (`D-401`)
Evidence:

- decision: D-401
- code: src/app/api/payments/checkout/route.ts#POST
- code: src/lib/payments/config.ts#appBaseUrl
- code: src/lib/payments/config.ts#momoConfig
- code: src/lib/payments/config.ts#vnpayConfig

### S-056-19 Malformed JSON body returns 500 on checkout, discount validate, and downgrade (unpinned)

Role: student, teacher, admin
Given an authenticated caller sending malformed JSON to `POST /api/payments/checkout` (or `POST /api/payments/discounts/validate` / `POST /api/payments/downgrade`)
When `await req.json()` throws `SyntaxError` before zod parsing
Then `handleApiError` logs the error and returns `500` (no test pins this)
Evidence:

- code: src/app/api/payments/checkout/route.ts#POST
- code: src/app/api/payments/discounts/validate/route.ts#POST
- code: src/app/api/payments/downgrade/route.ts#POST
- code: src/lib/api-helpers.ts#handleApiError

## Endpoints

| Method & Path                               | Purpose                                                       |
| ------------------------------------------- | ------------------------------------------------------------- |
| POST /api/payments/checkout                 | Create PENDING Order and return VietQR/gateway redirect       |
| GET /api/payments/orders/{orderCode}/status | Poll order status, planKey, amount, provider (owner or admin) |
| GET /api/payments/orders/by-id/{orderId}    | Read full order details + buyer info (owner or admin)         |

## UI surfaces

- **student, teacher, admin:** `/upgrade` (`UpgradePage` → `UpgradeForm`) submits `POST /api/payments/checkout` with `provider: "VIETQR"` (MoMo/VNPay radios disabled as coming soon) and redirects to `redirectUrl`; hidden on `flags.billing: false` brands (redirects to `/courses`).
  Evidence:
  - code: src/app/upgrade/page.tsx#UpgradePage
  - code: src/app/upgrade/UpgradeForm.tsx#UpgradeForm
- **student, teacher, admin:** `/order?id=<orderCode>` (`OrderPage` → `OrderView` + `PaymentOutcome`, gated by `src/proxy.ts` — `anonymous` redirects to `/login`) renders VietQR QR (`img.vietqr.io`), VCB `1033229653` (no legal entity name, `R-08`), copyable amount/code, and 5s polling (15m client timeout to `"EXPIRED"`). Because `OrderView` calls `by-id` with `orderCode`, `by-id` always 404s and `OrderView` falls back to `status` without discount breakdown or `interval`.
  Evidence:
  - code: src/proxy.ts#proxy
  - code: src/app/order/page.tsx#OrderPage
  - code: src/app/order/OrderView.tsx#OrderView
- **anonymous, student, teacher, admin:** `/payment/result` (`PaymentResultPage` → `ResultView` + `PaymentOutcome`, public in `src/proxy.ts`; `proxy` also redirects any path with `vnp_TxnRef` or `orderId` here) polls `status` every 2s (max 30) and renders outcome with `showNoCharge` on failure (`anonymous` with a code gets 401 × 30 → `PENDING`).
  Evidence:
  - code: src/proxy.ts#proxy
  - code: src/app/payment/result/page.tsx#PaymentResultPage
  - code: src/app/payment/result/ResultView.tsx#ResultView
  - code: src/components/PaymentOutcome/index.tsx#PaymentOutcome
- **teacher, admin:** `/account/subscription` (`AccountSubscriptionPage` → `PaymentSection`) renders the user's latest 10 orders (`rawPayload` omitted); hidden for `student` (stub) and `flags.billing: false` brands (redirects to `/courses`).
  Evidence:
  - code: src/app/account/subscription/page.tsx#AccountSubscriptionPage
  - code: src/components/Auth/PaymentSection.tsx#PaymentSection

## Data

- `Order` (columns: `orderCode`, `userId`, `planKey`, `interval`, `amount`, `currency`, `discountId`, `originalAmount`, `discountAmount`, `provider`, `status`, `gatewayTxnRef`, `rawPayload`, `paidAt`, `appliedAt`, `expiresAt`; `user` `onDelete: Cascade` tracked in `#112`; `discount` `onDelete: SetNull`; DB CHECK `orders_status_check` on `ORDER_STATUSES`)
- `Plan` / `PlanPrice` (see `F-051`)
- `Discount` (see `F-058`)
- `SubscriptionEvent` (see `F-054`)

## Open questions

- **OQ-056-2:** `OrderView` on `/order?id=<orderCode>` calls `/api/payments/orders/by-id/${paramId}` with `orderCode`, which always 404s because `by-id/[orderId]/route.ts` queries `where: { id }` (a cuid), causing `OrderView` to fall back to `status` (omitting `originalAmount`, `discountAmount`, and `interval`) — contradicting `D-153` ("`/order` shows the discounted breakdown") and `D-115` (`by-id` "consumed by `/order`"). Tracked in #124.
  Evidence:
  - decision: D-115
  - decision: D-153
  - code: src/app/order/OrderView.tsx#OrderView
  - code: src/app/api/payments/orders/by-id/[orderId]/route.ts#GET
