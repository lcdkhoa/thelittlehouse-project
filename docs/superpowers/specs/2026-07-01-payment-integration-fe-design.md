# Payment Integration (FE) — Design Spec

**Date:** 2026-07-01
**Status:** Approved
**Scope owner:** Front-End integration of VNPay + MoMo payments (Pricing, Upgrade, Downgrade, Order History)
**Supersedes:** The placeholder billing sections in `/pricing`, `/upgrade`, and `/account/payment`

---

## 1. Problem & Goal

The backend subscription flow (orders, webhooks, proration math, client/server entitlements) is fully implemented and tested. However, the user-facing interface remains mock/placeholder:

- `/pricing` lacks actual integration with `PlanPrice`, does not compare with the logged-in user's tier to show appropriate actions, and has no toggle for billing periods (deferred for now).
- `/upgrade` is a static placeholder page telling the user to "contact admin".
- `/account/payment` displays a mock credit card placeholder and no real subscription info or order history.

**Goal:** Integrate VNPay + MoMo billing into the Front-End. Enable users to choose plans, view a proration/days-credit preview, check out via MoMo or VNPay, see transaction results, and manage their subscription (downgrade with credit-to-days conversion, review order history).

---

## 2. Key Decisions

1. **Monthly Only:** Yearly billing cycle is deferred. The pricing page and checkout requests will default to `interval: "MONTH"`. Yearly interval is added to the project's backlog/TODO.
2. **Upgrade / Renew / Downgrade Routing (Option B & Approach 1):**
   - Under `/pricing`, clicking any plan action redirects to `/upgrade?plan=<key>`.
   - `/upgrade` acts as the single transaction center. It calculates proration previews on the server:
     - **Upgrade/Renew:** Displays pricing details, proration bonus days, payment gateway selector (MoMo / VNPay), and calls `POST /api/payments/checkout`.
     - **Downgrade:** Displays credit-to-days conversion info and a confirmation button that calls `POST /api/payments/downgrade`.
   - Under `/account/payment`, clicking "Change Plan / Đổi gói" redirects the user to `/pricing`.
3. **Proration Previews calculated on Server:** The `/upgrade/page.tsx` page computes proration preview details (remaining days, conversion credit, target expiry date) on the server using `computeGrant` / `computeDowngrade` and passes them to the client component.

---

## 3. UI/UX Specifications

### 3.1. Pricing Page (`/pricing`)

- **Path:** [pricing/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/pricing/page.tsx) & [PricingTable.tsx](file:///d:/personal_repo/littlehouse-project/src/app/pricing/PricingTable.tsx)
- **Data Loading:**
  - Update Prisma query to fetch plans including active prices: `include: { features: true, prices: { where: { isActive: true } } }`.
- **Button Display Rules:**
  - Let `userTier` be the current user's active tier (default `"free"` if not authenticated).
  - Let `userRank` be the rank of `userTier`, and `targetRank` be the rank of the current column.
  - Render the action button as follows:
    - **Target is Current Plan:**
      - If `"free"`: Show **"Current Plan"** (Disabled).
      - If paid (`"premium"` / `"ultra"`): Show **"Renew Plan"** (Enabled, redirects to `/upgrade?plan=<key>`).
    - **Target is Higher Rank (`targetRank > userRank`):**
      - Show **"Upgrade"** (Enabled, redirects to `/upgrade?plan=<key>`).
    - **Target is Lower Rank (`targetRank < userRank`):**
      - Show **"Downgrade"** (Enabled, redirects to `/upgrade?plan=<key>`).

### 3.2. Upgrade/Downgrade Transaction Page (`/upgrade`)

- **Path:** [upgrade/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/upgrade/page.tsx)
- **Server Calculations:**
  - Retrieve user session. If anonymous, redirect to `/login?returnTo=/upgrade?plan=<key>`.
  - Validate `?plan=<key>` query param against active plans in DB. If invalid, redirect to `/pricing`.
  - Fetch target monthly price and user's current tier monthly price.
  - If `targetRank >= userRank` (Upgrade / Renew):
    - Run `computeGrant` server-side to calculate:
      - `newExpiresAt`: calculated expiry date.
      - `bonusDays`: number of extra days converted from current tier credit (only in `UPGRADE` case).
  - If `targetRank < userRank` (Downgrade):
    - Run `computeDowngrade` server-side to calculate:
      - `newExpiresAt`: calculated expiry date.
      - `convertedDays`: total days on the target tier from current remaining credit.
- **Client Rendering (`UpgradeForm`):**
  - **Upgrade/Renew Mode:**
    - Render plan name, "Monthly" interval, and price amount in VND.
    - Show preview of changes:
      - Current expiration date (if any).
      - New expiration date.
      - If `bonusDays > 0`, render a visual highlight: _"You will receive {bonusDays} additional days on the {plan} plan converted from your current plan credit."_
    - Payment Method Selector: Radio list with custom logos for **MoMo** and **VNPay**.
    - Checkout Button: Triggers `apiFetch("/api/payments/checkout", { method: "POST", body: { planKey, interval: "MONTH", provider } })`.
      - On success: redirect browser via `window.location.href = data.redirectUrl`.
      - On error: show alert banner.
  - **Downgrade Mode:**
    - Render text: _"Downgrade to {plan} plan"_
    - Render proration notice: _"Your remaining {currentPlan} days will be converted into {convertedDays} days of the {targetPlan} plan. Your new expiration date will be {newExpiresAt}."_
    - Confirm Button: Triggers a Dialog confirmation.
      - Clicking confirmation calls `apiFetch("/api/payments/downgrade", { method: "POST", body: { planKey } })`.
      - On success: show success toast and redirect to `/account/payment`.

### 3.3. Account Settings - Payment Tab (`/account/payment`)

- **Path:** [account/payment/page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/account/payment/page.tsx) & [PaymentSection.tsx](file:///d:/personal_repo/littlehouse-project/src/components/Auth/PaymentSection.tsx)
- **Data Loading:**
  - Retrieve current user's `tier` and `tierExpiresAt`.
  - Fetch latest 10 orders of the user (`prisma.order.findMany`).
- **UI Sections:**
  - **Subscription Status Card:**
    - Show active tier name (Free / Premium / Ultra) with appropriate icon.
    - If on a paid plan:
      - Show expiry date and days remaining (using `remainingDays` helper client-side).
      - Show **"Change Plan"** button (redirects to `/pricing`).
    - If on Free plan:
      - Show **"Upgrade Now"** button (redirects to `/pricing`).
  - **Transaction History:**
    - Render a table showing:
      - Order Date (formatted).
      - Order Code (monospace).
      - Plan & Billing (e.g. `PREMIUM (Monthly)`).
      - Amount (formatted VND, e.g. `99.000 ₫`).
      - Provider (MOMO / VNPAY).
      - Status (styled MUI Chips: `PAID` = green success, `PENDING` = yellow warning, `FAILED`/`EXPIRED`/`CANCELED` = error/default).
    - Render empty state message if no orders found.

---

## 4. Internationalization (i18n)

Define translation keys in [vi.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/vi.ts) and [en.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/en.ts) for:

- `/pricing` button states: `pricing.renew`, `pricing.upgrade`, `pricing.downgrade`, `pricing.currentFree`.
- `/upgrade` form text: titles, payment method selections, proration alerts, confirm dialog strings, error states.
- `/account/payment` text: subscription information, days remaining text, empty history state, history column headers, order status chips.

---

## 5. Verification Plan

1. **Static compilation:** Run `npm run lint && npm run build` to verify no TypeScript or Next.js build errors.
2. **Proration testing:**
   - Simulate upgrade flow: verify days calculation displays correctly on `/upgrade` page.
   - Simulate downgrade flow: verify target days conversion displays correctly, confirm downgrade, and verify it updates `user.tier` and redirect/history updates.
3. **Checkout flow:**
   - Click "Upgrade" or "Renew", select VNPay/MoMo, click "Thanh toán".
   - Confirm it calls `/api/payments/checkout` and redirects to the correct sandbox payment screen.
4. **Order History verification:**
   - Verify transaction history updates with correct order code, amount, and status indicators.
