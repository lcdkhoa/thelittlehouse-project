# F-057 Payment Providers & Fulfillment

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

Incoming payment confirmations arrive via `POST /api/payments/vietqr/webhook` (HMAC-SHA256-signed VCB bank-balance notifications forwarded by the owner's phone app, `D-134`) and `GET`/`POST /api/payments/{provider}/ipn` (VNPay GET query HMAC-SHA512 and MoMo POST JSON HMAC-SHA256). Both paths verify signatures in constant time (`crypto.timingSafeEqual` / `safeEqualHex`), match `Order` by `orderCode` and exact VND `amount`, atomically claim `PENDING → PAID` via `updateMany`, and invoke `applySubscriptionForOrder` (`src/lib/subscription.ts`) inside `prisma.$transaction` to compute `GRANT`/`RENEW`/`UPGRADE` via `computeGrant`, stamp `User.tier`/`tierExpiresAt`/`tierStartedAt`, set `Order.appliedAt`, increment `Discount.redemptionCount`, write `SubscriptionEvent`, cancel lower-ranked `VIETQR` `PENDING` orders (`cancelLowerPendingOrders`, `D-472`), and invalidate entitlements, followed post-commit by `refreshUserSessionCache(order.userId)` (`D-122`). While `MoMo`/`VNPay` are hidden in `/upgrade` UI (`D-114`), their adapters and IPN handlers remain live.

## Roles

| Role          | Access                                                                                                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | not applicable — webhook and IPN endpoints are server-to-server callbacks; see anonymous                                                                                           |
| teacher-owner | not applicable — webhook and IPN endpoints are server-to-server callbacks; see anonymous                                                                                           |
| co-teacher    | not applicable — webhook and IPN endpoints are server-to-server callbacks; see anonymous                                                                                           |
| admin         | not applicable — webhook and IPN endpoints are server-to-server callbacks (see `F-060` for manual admin confirm); see anonymous                                                    |
| anonymous     | see S-057-1, S-057-2, S-057-3, S-057-4, S-057-5, S-057-6, S-057-7, S-057-8, S-057-9, S-057-10, S-057-11, S-057-12, S-057-13, S-057-14, S-057-15 (payment gateway / webhook caller) |

## Rules

- **BR-057-1:** `POST /api/payments/vietqr/webhook` fails closed with `503` when `VIETQR_WEBHOOK_SECRET` is unset, applies `enforceRateLimit(clientIp(req), { name: "vietqr-webhook", limit: 30, windowSec: 60 })` (`429`), verifies `X-LH-Signature` (`t=<unix>,v1=<hex>` HMAC-SHA256 over `${t}.${rawBody}` with `crypto.timingSafeEqual` and `±15 min` freshness window → `401` on invalid/stale), parses JSON + `vietqrWebhookSchema` (`400`), NFC-normalizes `text`, and degrades non-matching notifications (`package_name !== "com.VCB"`, missing/wrong `AMOUNT_ANCHOR` for `VIETQR_ACCOUNT = "1033229653"`, missing `LH\d{17}`, non-`VIETQR` or missing order, `ALREADY_PAID`, `ORDER_NOT_PENDING`, `AMOUNT_MISMATCH`) to `200` `{ matched: false, reason }` without logging raw body or signatures (`D-455`).
  Evidence:
  - decision: D-455
  - endpoint: POST /api/payments/vietqr/webhook
  - code: src/app/api/payments/vietqr/webhook/route.ts#POST
  - code: src/lib/validation.ts#vietqrWebhookSchema
  - test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › returns 503 when the webhook secret is not configured
  - test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › rejects an invalid signature with 401 and does not fulfill
- **BR-057-2:** When `POST /api/payments/vietqr/webhook` matches a `PENDING` `VIETQR` order with exact `order.amount === amount`, it atomically claims `PENDING → PAID` (`updateMany`), merges `autoActivatedBy: "vietqr-webhook"` and `bankNotification: payload` (`OQ-057-2`) into `Order.rawPayload`, calls `applySubscriptionForOrder(order.id, tx)`, refreshes `refreshUserSessionCache(order.userId)`, logs `order.auto-activate` to `AdminAuditLog`, and sends `adminOrderAutoActivatedEmail` to `ADMIN_EMAIL` (best-effort). If a `CANCELED` `VIETQR` order receives a transfer, it logs a PII-free `warn` and sends `adminCanceledOrderPaymentEmail` (`D-472`) while returning `ORDER_NOT_PENDING`.
  Evidence:
  - decision: D-122
  - decision: D-472
  - code: src/app/api/payments/vietqr/webhook/route.ts#POST
  - code: src/lib/email/templates.ts#adminOrderAutoActivatedEmail
  - code: src/lib/email/templates.ts#adminCanceledOrderPaymentEmail
  - test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › activates a matching PENDING order and grants the tier
  - test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › logs warn (without PII) and emails admin while keeping ORDER_NOT_PENDING when a canceled order receives payment
- **BR-057-3:** `GET`/`POST /api/payments/{provider}/ipn` accepts only `MOMO` and `VNPAY` (`400` otherwise, rejecting `VIETQR`), has no rate limit (`OQ-057-1`) and no IP allowlist, and does not check `Order.expiresAt`. VNPay reads `req.nextUrl.searchParams` and replies `{ RspCode, Message }`; MoMo reads JSON body (`400` on invalid JSON) and replies `400`/`404` on error or `204` on ack. Both verify signatures with `safeEqualHex` (`momoProvider.verifyIpn` HMAC-SHA256; `vnpayProvider.verifyIpn` HMAC-SHA512 over sorted non-empty params excluding `vnp_SecureHash`/`vnp_SecureHashType`, amount `/ 100`), check order existence, exact `amount` and `provider` match, idempotency (`status === "PAID" || appliedAt !== null`), and gateway failure (`!ipnResult.success` → `FAILED` via `updateMany({ where: { id, status: "PENDING" } })`) before atomically claiming `PENDING → PAID` + `applySubscriptionForOrder` + `refreshUserSessionCache`.
  Evidence:
  - decision: D-106
  - decision: D-108
  - decision: D-116
  - decision: D-122
  - endpoint: GET /api/payments/{provider}/ipn
  - endpoint: POST /api/payments/{provider}/ipn
  - code: src/app/api/payments/[provider]/ipn/route.ts#GET
  - code: src/app/api/payments/[provider]/ipn/route.ts#POST
  - code: src/lib/payments/momo.ts#momoProvider
  - code: src/lib/payments/vnpay.ts#vnpayProvider
  - code: src/lib/payments/signature.ts#safeEqualHex
  - test: src/app/api/payments/[provider]/ipn/route.test.ts › VNPay IPN (GET) › marks the order PAID and grants the tier within a transaction
  - test: src/app/api/payments/[provider]/ipn/route.test.ts › MoMo IPN (POST) › returns 204 (no VNPay ack body) on a valid success callback
- **BR-057-4:** `applySubscriptionForOrder(orderId, tx)` (`src/lib/subscription.ts`) requires `order.status === "PAID"` (`ORDER_NOT_PAID`) and `order.appliedAt === null` (`ORDER_ALREADY_APPLIED`), resolves `computeGrant` (`F-059`), updates `User` (`tier`, `tierExpiresAt`, preserving `tierStartedAt` on `RENEW` or setting `now` on `GRANT`/`UPGRADE`, clearing `expiryReminderFor`/`expiryReminderStage`), stamps `Order.appliedAt = now`, increments `Discount.redemptionCount` by 1 if `order.discountId` is set (`D-153`), writes `SubscriptionEvent` (`GRANT` | `RENEW` | `UPGRADE` with `orderId`), cancels lower-ranked `VIETQR` `PENDING` orders for the same user (`cancelLowerPendingOrders`, `D-472`), and calls `invalidateEntitlements()`. Missing `Plan` rows default to rank `0` / monthly `0`.
  Evidence:
  - decision: D-153
  - decision: D-184
  - decision: D-472
  - code: src/lib/subscription.ts#applySubscriptionForOrder
  - test: src/lib/subscription.test.ts › applySubscriptionForOrder › grants the tier, stamps appliedAt, writes one event, invalidates the cache
  - test: src/lib/subscription.test.ts › applySubscriptionForOrder › consumes a discount redemption when the order carries one
  - test: src/lib/subscription.test.ts › applySubscriptionForOrder › cancels only VIETQR PENDING lower-ranked orders of the same user in the same transaction

## Scenarios

### S-057-1 VietQR webhook activates matching PENDING order, grants tier, and emails admin

Role: anonymous
Given a valid `X-LH-Signature` (`t`, `v1` within 15 min) and a `com.VCB` notification matching `VIETQR_ACCOUNT`, `LH\d{17}`, and exact `order.amount` on a `PENDING` `VIETQR` order
When `POST /api/payments/vietqr/webhook` runs
Then it claims `PENDING → PAID` in `prisma.$transaction`, calls `applySubscriptionForOrder`, refreshes `refreshUserSessionCache`, logs `order.auto-activate` to `AdminAuditLog`, sends `adminOrderAutoActivatedEmail` best-effort, and returns `200` `{ matched: true, orderCode }`
Evidence:

- code: src/app/api/payments/vietqr/webhook/route.ts#POST
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › activates a matching PENDING order and grants the tier
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › emails the admin on activation, merging into an existing rawPayload object
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › swallows an admin-email failure after a successful activation

### S-057-2 VietQR webhook fails closed when secret is unset (503) or signature invalid/stale (401)

Role: anonymous
Given `VIETQR_WEBHOOK_SECRET` unset (`503`) or a missing, malformed, wrong, or >15-min-stale `X-LH-Signature` (`401`)
When `POST /api/payments/vietqr/webhook` runs
Then it rejects before parsing or DB access, logs no signature or raw body (`D-455`), and fulfills nothing
Evidence:

- decision: D-455
- code: src/app/api/payments/vietqr/webhook/route.ts#POST
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › returns 503 when the webhook secret is not configured
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › rejects an invalid signature with 401 and does not fulfill
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › rejects a missing signature header with 401
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook — caller IP and log hygiene (D-455 F4 F5) › console output never carries the body or the signature › on a stale but well-formed signature, logs no signature value

### S-057-3 VietQR webhook rate-limits by clientIp (429 unpinned) and validates JSON/zod (400)

Role: anonymous
Given an authenticated or unauthenticated caller hitting `POST /api/payments/vietqr/webhook`
When `clientIp(req)` (`cf-connecting-ip` / last `x-forwarded-for`) exceeds 30/60s (`429` unpinned) or the body is invalid JSON / fails `vietqrWebhookSchema` (`400`)
Then `handleApiError` / route rejects before matching any order
Evidence:

- decision: D-455
- code: src/app/api/payments/vietqr/webhook/route.ts#POST
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › returns 400 on a body that fails the zod schema
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook — caller IP and log hygiene (D-455 F4 F5) › keys the rate limit on the last x-forwarded-for entry, not a client-typed first one
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook — caller IP and log hygiene (D-455 F4 F5) › prefers cf-connecting-ip for the rate-limit key

### S-057-4 VietQR webhook degrades non-matching, amount-mismatch, and unknown orders to matched:false

Role: anonymous
Given a validly signed `POST /api/payments/vietqr/webhook` request
When `package_name !== "com.VCB"`, credit anchor/account does not match, `orderCode` is absent, order is missing or non-`VIETQR`, or `amount !== order.amount`
Then the route returns `200` `{ matched: false, reason }` without mutating any order (leaving `PENDING` orders for manual admin review)
Evidence:

- code: src/app/api/payments/vietqr/webhook/route.ts#POST
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › ignores non-VCB notifications (matched:false)
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › does not activate when the parsed amount mismatches (matched:false)
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › returns matched:false when the order is unknown
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › degrades to NO_CREDIT_ANCHOR when the credited account is not ours
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › degrades to NO_ORDER_CODE when the memo carries no order code
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › returns ORDER_NOT_FOUND when the order is not a VietQR order

### S-057-5 VietQR webhook handles duplicate delivery, lost race, and CANCELED order payment

Role: anonymous
Given a validly signed `POST /api/payments/vietqr/webhook` for an order already `PAID`, concurrently claimed by admin (`count === 0`), or `CANCELED`
When the webhook processes the order status
Then `PAID` returns `ALREADY_PAID`, a lost race returns `ORDER_NOT_PENDING` (`lostRace: true`), and `CANCELED` logs a PII-free `warn`, emails `ADMIN_EMAIL` (`adminCanceledOrderPaymentEmail`), and returns `ORDER_NOT_PENDING`
Evidence:

- decision: D-472
- code: src/app/api/payments/vietqr/webhook/route.ts#POST
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › returns ALREADY_PAID for an order already applied
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › returns matched:false (lost race) when the atomic PENDING→PAID claim updates nothing
- test: src/app/api/payments/vietqr/webhook/route.test.ts › POST /api/payments/vietqr/webhook › logs warn (without PII) and emails admin while keeping ORDER_NOT_PENDING when a canceled order receives payment

### S-057-6 VNPay GET IPN activates PENDING order and refreshes session cache

Role: anonymous
Given a `GET /api/payments/{provider}/ipn` (`provider = "vnpay"`) callback with valid HMAC-SHA512 `vnp_SecureHash`, `vnp_ResponseCode=00`, `vnp_TransactionStatus=00`, and `vnp_Amount === order.amount * 100`
When `order.status === "PENDING"` and `order.provider === "VNPAY"`
Then it atomically claims `PENDING → PAID`, runs `applySubscriptionForOrder`, calls `refreshUserSessionCache`, and returns `200` `{ RspCode: "00", Message: "Confirm success" }`
Evidence:

- decision: D-108
- decision: D-116
- decision: D-122
- endpoint: GET /api/payments/{provider}/ipn
- code: src/app/api/payments/[provider]/ipn/route.ts#GET
- code: src/lib/payments/vnpay.ts#vnpayProvider
- test: src/app/api/payments/[provider]/ipn/route.test.ts › VNPay IPN (GET) › marks the order PAID and grants the tier within a transaction
- test: src/lib/payments/vnpay.test.ts › vnpayProvider.verifyIpn › accepts a correctly-signed success payload and converts amount /100

### S-057-7 MoMo POST IPN activates PENDING order and returns 204

Role: anonymous
Given a `POST /api/payments/{provider}/ipn` (`provider = "momo"`) JSON callback with valid HMAC-SHA256 `signature`, `resultCode=0`, and matching `amount`
When `order.status === "PENDING"` and `order.provider === "MOMO"`
Then it atomically claims `PENDING → PAID`, runs `applySubscriptionForOrder`, calls `refreshUserSessionCache`, and returns `204`
Evidence:

- decision: D-108
- decision: D-122
- endpoint: POST /api/payments/{provider}/ipn
- code: src/app/api/payments/[provider]/ipn/route.ts#POST
- code: src/lib/payments/momo.ts#momoProvider
- test: src/app/api/payments/[provider]/ipn/route.test.ts › MoMo IPN (POST) › returns 204 (no VNPay ack body) on a valid success callback
- test: src/lib/payments/momo.test.ts › momoProvider.verifyIpn › accepts a correctly-signed success payload (resultCode 0)

### S-057-8 Gateway IPN rejects unknown provider, invalid JSON, bad signature, unknown order, and amount/provider mismatch

Role: anonymous
Given an IPN request to `/api/payments/{provider}/ipn`
When `provider` is unknown/VIETQR (`400`), MoMo JSON is invalid (`400`), signature fails (`RspCode: "97"` / `400`), order is missing (`RspCode: "01"` / `404`), or `amount`/`provider` mismatches (`RspCode: "04"` / `400`)
Then the route rejects without mutating any order or granting a tier
Evidence:

- code: src/app/api/payments/[provider]/ipn/route.ts#GET
- code: src/app/api/payments/[provider]/ipn/route.ts#POST
- test: src/app/api/payments/[provider]/ipn/route.test.ts › Unknown provider › returns 400 for a provider that is not MoMo/VNPay
- test: src/app/api/payments/[provider]/ipn/route.test.ts › VNPay IPN (GET) › rejects an invalid signature and does not fulfill
- test: src/app/api/payments/[provider]/ipn/route.test.ts › VNPay IPN (GET) › returns RspCode 01 when the order is unknown
- test: src/app/api/payments/[provider]/ipn/route.test.ts › VNPay IPN (GET) › returns RspCode 04 on an amount mismatch (anti-tamper)
- test: src/app/api/payments/[provider]/ipn/route.test.ts › MoMo IPN (POST) › returns HTTP 400 for a MoMo invalid signature

### S-057-9 Gateway IPN handles duplicate PAID delivery, failed payment, and CANCELED order race

Role: anonymous
Given a validly signed IPN callback with matching amount and provider
When the order is already `PAID`/`appliedAt !== null` (VNPay `RspCode: "02"`, MoMo `204`), gateway reports failure (`!ipnResult.success` → `PENDING → FAILED`), or atomic `PENDING → PAID` claim loses a race on a `CANCELED` order
Then duplicate `PAID` does not re-apply, failed payment updates `PENDING → FAILED` only, and `CANCELED` logs a PII-free `warn` while returning the gateway ack
Evidence:

- decision: D-472
- code: src/app/api/payments/[provider]/ipn/route.ts#GET
- code: src/app/api/payments/[provider]/ipn/route.ts#POST
- test: src/app/api/payments/[provider]/ipn/route.test.ts › VNPay IPN (GET) › is idempotent: an already-PAID order returns RspCode 02
- test: src/app/api/payments/[provider]/ipn/route.test.ts › VNPay IPN (GET) › marks the order FAILED when the gateway reports a failed payment
- test: src/app/api/payments/[provider]/ipn/route.test.ts › MoMo IPN (POST) › logs a warn event without PII and keeps gateway ack when claim finds count=0 on a CANCELED order

### S-057-10 VNPay fails closed when vnp_TransactionStatus is missing

Role: anonymous
Given a validly signed VNPay IPN or return payload with `vnp_ResponseCode = "00"` but missing `vnp_TransactionStatus`
When `vnpayProvider.verifyIpn` or `verifyReturn` evaluates `isSuccess`
Then `success` is `false` (marking `PENDING → FAILED` instead of `PAID` on IPN)
Evidence:

- decision: D-116
- code: src/lib/payments/vnpay.ts#vnpayProvider
- test: src/lib/payments/vnpay.test.ts › vnpayProvider.verifyIpn › fails closed when the transaction status is missing

### S-057-11 applySubscriptionForOrder rejects unpaid or already-applied orders

Role: anonymous
Given `applySubscriptionForOrder(orderId, tx)` called inside a fulfillment transaction
When `order.status !== "PAID"` or `order.appliedAt !== null`
Then it throws `ORDER_NOT_PAID` or `ORDER_ALREADY_APPLIED` without mutating `User`, `Discount`, or `SubscriptionEvent`
Evidence:

- code: src/lib/subscription.ts#applySubscriptionForOrder
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › throws ORDER_NOT_PAID for an unpaid order
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › throws ORDER_ALREADY_APPLIED when appliedAt is already set

### S-057-12 applySubscriptionForOrder preserves tierStartedAt on RENEW and resets it on GRANT/UPGRADE

Role: anonymous
Given a `PAID` order applied via `applySubscriptionForOrder`
When the user renews the same effective tier (`RENEW`, including during `grace`) vs buys from `free`/higher tier (`GRANT`/`UPGRADE`)
Then `RENEW` preserves `User.tierStartedAt` (or falls back to `now` if null), while `GRANT`/`UPGRADE` sets `tierStartedAt = now`
Evidence:

- decision: D-184
- decision: D-471
- code: src/lib/subscription.ts#applySubscriptionForOrder
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › RENEW: re-buying the live tier preserves the original start date
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › RENEW with a missing start date falls back to now
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › UPGRADE: buying a higher tier records the current tier as fromTier and opens a new period
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › grace phase branches (D-471) › grace + same tier ⇒ RENEW from old expiry, preserves tierStartedAt

### S-057-13 applySubscriptionForOrder increments Discount.redemptionCount and cancels lower VIETQR PENDING orders

Role: anonymous
Given a `PAID` order carrying `discountId` and existing lower-ranked `VIETQR` `PENDING` orders for the same user
When `applySubscriptionForOrder` runs
Then it increments `Discount.redemptionCount` by 1 and cancels only `VIETQR` `PENDING` orders whose `planKey` ranks strictly below `result.tier` (leaving `MOMO`/`VNPAY` or equal/higher orders untouched)
Evidence:

- decision: D-153
- decision: D-472
- code: src/lib/subscription.ts#applySubscriptionForOrder
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › consumes a discount redemption when the order carries one
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › cancels only VIETQR PENDING lower-ranked orders of the same user in the same transaction

### S-057-14 Missing Plan rows fall back to free (monthly 0) during fulfillment

Role: anonymous
Given a `PAID` order whose `planKey` or user's current tier is absent from `Plan`
When `applySubscriptionForOrder` resolves `getPlanContext(tx)`
Then the missing plan defaults to monthly `0` / rank `0` without crashing
Evidence:

- code: src/lib/subscription.ts#applySubscriptionForOrder
- code: src/lib/subscription.ts#getPlanContext
- test: src/lib/subscription.test.ts › applySubscriptionForOrder › treats a current or purchased plan missing from the plan table as free (monthly 0)

### S-057-15 IPN unhandled error returns RspCode 99 for VNPay or handleApiError for MoMo

Role: anonymous
Given an unexpected exception inside `GET`/`POST /api/payments/{provider}/ipn` (e.g., missing gateway secret env var or DB failure)
When `handleIpn` catches the error
Then `VNPAY` returns `{ RspCode: "99", Message: "Input Required/Unknown error" }` and `MOMO` delegates to `handleApiError` (`500`)
Evidence:

- code: src/app/api/payments/[provider]/ipn/route.ts#GET
- code: src/app/api/payments/[provider]/ipn/route.ts#POST

## Endpoints

| Method & Path                     | Purpose                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| POST /api/payments/vietqr/webhook | Verify VCB notification HMAC and auto-activate VietQR order |
| GET /api/payments/{provider}/ipn  | VNPay IPN callback to verify signature and fulfill order    |
| POST /api/payments/{provider}/ipn | MoMo IPN callback to verify signature and fulfill order     |

## UI surfaces

None — API only.

## Data

- `Order` (transitions `PENDING → PAID` / `FAILED`; stamps `paidAt`, `appliedAt`, `gatewayTxnRef`, `rawPayload`; `cancelLowerPendingOrders` sets `PENDING → CANCELED`)
- `Discount` (`redemptionCount` incremented on `PENDING → PAID`)
- `SubscriptionEvent` (`GRANT` / `RENEW` / `UPGRADE` written by `applySubscriptionForOrder`)

## Open questions

- **OQ-057-1:** `GET`/`POST /api/payments/{provider}/ipn` has no `enforceRateLimit` call, contradicting `rbac` skill Rule 8 ("A new privileged or abusable endpoint has a rate limit ... `enforceRateLimit("<name>:" + clientIp(req), ...)` for unauthenticated callers").
  Evidence:
  - code: src/app/api/payments/[provider]/ipn/route.ts#GET
  - code: src/app/api/payments/[provider]/ipn/route.ts#POST
- **OQ-057-2:** `POST /api/payments/vietqr/webhook` persists the full `bankNotification` payload (including VCB account balance text) in `Order.rawPayload`, contradicting `legal-compliance` skill / `docs/legal-compliance.md` `R-12` (data minimization; owner deferred in `D-464`).
  Evidence:
  - decision: D-464
  - code: src/app/api/payments/vietqr/webhook/route.ts#POST
