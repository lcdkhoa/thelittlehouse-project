# Payment Integration — Phase 2: Flow and Cron Implementation Plan

Goal: Implement the checkout and IPN webhook endpoints, status polling API, downgrade endpoint, daily subscription cron with 7-day-before-expiry notifications, lazy guard wiring on entitlements, i18n support, and run live-sandbox round-trip testing.

## Task 1: Wire Entitlement Expiry (Lazy Guard)

- [ ] **Step 1: Expose `tierExpiresAt` in Better Auth additional fields**
      In `src/lib/auth-server.ts`, add `tierExpiresAt` under `user.additionalFields`:

  ```ts
  tierExpiresAt: { type: "date", required: false, defaultValue: null },
  ```

- [ ] **Step 2: Update `AuthUser` in `src/lib/auth.ts`**
      Modify `AuthUser` to include `tierExpiresAt: Date | null;` and update `getAuthContext(req)` and `getCurrentUser()` to parse and extract `tierExpiresAt` from `session.user`.

- [ ] **Step 3: Update `device-limit` check in `src/lib/auth-server.ts`**
      Update the database hook on session creation to fetch `tierExpiresAt`, compute the effective tier using `effectiveTier`, and resolve the limit for the effective tier.

- [ ] **Step 4: Update `userFrom` in `src/lib/entitlements.ts`**
      Update `userFrom` to call `effectiveTier(user.tier, user.tierExpiresAt, new Date())` to get the user's active tier rank.

- [ ] **Step 5: Verify build is green**
      Run: `npm run build` and ensure no typecheck errors.

---

## Task 2: POST /api/payments/checkout Route

- [ ] **Step 1: Implement the checkout handler in [route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/payments/checkout/route.ts)**
  - Check authentication via `requireAuth(req)`.
  - Validate body: `{ planKey, interval: "MONTH" | "YEAR", provider: "MOMO" | "VNPAY" }` using Zod.
  - Server-compute amount from active `PlanPrice`. Reject if missing or inactive.
  - Check tier rank rules: retrieve `ranks` via `getPlanContext()`. Reject if target tier rank < current tier rank. Same-tier renew is allowed.
  - Create a unique `orderCode`: `LH${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`.
  - Create order in DB: `Order` with status `PENDING`, `expiresAt = now + 15 min`.
  - Call provider: `getProvider(provider).createPayment(order, { returnUrl, ipnUrl, clientIp })`.
  - Return `{ orderCode, redirectUrl }`.
  - Wrap in try/catch delegating to `handleApiError(err, "checkout")`.

- [ ] **Step 2: Verify typecheck**
      Run `npx tsc --noEmit -p tsconfig.json` and ensure it compiles.

---

## Task 3: GET/POST /api/payments/[provider]/ipn Route

- [ ] **Step 1: Implement the IPN handler in [route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/payments/[provider]/ipn/route.ts)**
  - Await `params` and extract `provider`. Normalize to uppercase (e.g. `MOMO`, `VNPAY`).
  - Read input params: query string for GET (VNPay), request body json for POST (MoMo).
  - Verify signature using `provider.verifyIpn(params)`.
  - Check order: Retrieve the `Order` from DB. Verify signature is valid, `ipn.amount === order.amount`, currency, and provider match.
  - On success:
    - If status is `PENDING`, run transaction: `updateMany({ where: { id: order.id, status: "PENDING" }, data: { status: "PAID", paidAt: new Date(), gatewayTxnRef } })`.
    - If updated row count is 1, call `applySubscriptionForOrder(order.id, tx)` inside the same transaction.
    - If already PAID or applied, skip applying and return success (idempotent).
  - On gateway reported failure: update status to `FAILED` if still `PENDING`.
  - Return gateway-specific response:
    - VNPay: `{ RspCode, Message }`
    - MoMo: status 204 or 200

- [ ] **Step 2: Verify build is green**
      Run: `npm run build`

---

## Task 4: GET /api/payments/orders/[orderCode]/status Route

- [ ] **Step 1: Implement the status route in [route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/payments/orders/[orderCode]/status/route.ts)**
  - Check authentication via `requireAuth(req)`.
  - Extract `orderCode` from route params.
  - Retrieve the order from DB. Ensure the caller owns it (`order.userId === user.id`).
  - Return `{ success: true, data: { status: order.status, planKey: order.planKey } }`.

---

## Task 5: POST /api/payments/downgrade Route

- [ ] **Step 1: Implement downgrade route in [route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/payments/downgrade/route.ts)**
  - Check authentication via `requireAuth(req)`.
  - Zod-validate target `planKey`.
  - Call `downgradeByCredit(user.id, targetPlanKey)`.
  - Handle errors: map `DOWNGRADE_NO_ACTIVE_PLAN` / `DOWNGRADE_NOT_LOWER` to status 400.

---

## Task 6: Daily Cron for Subscription Expiry and 7-day Reminder

- [ ] **Step 1: Add try-catch per-user inside `expireDueSubscriptions` loop in [subscription.ts](file:///d:/personal_repo/littlehouse-project/src/lib/subscription.ts)**
      Update `expireDueSubscriptions` to wrap user tier-expire transaction processing in a `try-catch` block so one problematic record doesn't block processing other expired accounts.

- [ ] **Step 2: Implement the Cron API handler in [route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/cron/subscriptions/route.ts)**
  - Authenticate using `Authorization: Bearer <CRON_SECRET>` or header token check.
  - Call `expireDueSubscriptions()`.
  - Perform 7-day reminder notifications check:
    - Find users where `tierExpiresAt` is within 7 days from now (i.e. `now < tierExpiresAt <= now + 7 days`), and `expiryReminderFor !== tierExpiresAt` (deduplication).
    - Loop and call `createTransactionalNotification` for each, sending Vi and En messages, linking to `/pricing` page.
    - Inside a transaction, write `expiryReminderFor = tierExpiresAt`.
  - Return success response.

- [ ] **Step 3: Add `vercel.json` cron entry**
      Update `vercel.json` to schedule the new endpoint daily.

---

## Task 7: i18n translations

- [ ] **Step 1: Add billing translations**
      Define keys under:
  - `errors.subscription.*`: translation for downgrade error cases.
  - `payment.result.*`: text for status page (success, pending, failure).
  - `notifications.expiry.*`: title and body for 7-day reminder notifications.

- [ ] **Step 2: Run verification script**
      Run: `npx tsx scripts/check-i18n.ts`

---

## Task 8: Sandbox Validation & Hardening

- [ ] **Step 1: Perform Adapter verification**
      Run: `npm run test:payments` and confirm both VNPAY and MOMO sign-verify tests pass.

- [ ] **Step 2: Sandbox checkout execution**
      Create a test script `scripts/test-sandbox-payment.ts` or similar to manually simulate checkout redirects.

---

## Verification Plan

### Automated Tests

- `npm run test:payments` to test provider sign-verify round-trips.
- `npx tsx scripts/test-apply-subscription.ts` to verify DB updates.

### Manual Verification

- Run Next.js in development mode (`npm run dev`) and hit `/api/payments/checkout` to confirm it redirects to VNPay/MoMo sandbox screen.
- Trigger IPN route simulating gateway response and verify order changes status to `PAID` and `user.tier` updates.
- Call the cron route manually with `CRON_SECRET` and inspect user database state and notifications.
