# VietQR (Bank Transfer) Payment Integration — Design Spec

**Date:** 2026-07-01
**Status:** Approved
**Scope owner:** Replacement of automatic payment gateways with manual VietQR transfer + Admin verification console.
**Supersedes:** The automatic payment provider workflows of MOMO and VNPAY (temporarily hidden).

---

## 1. Problem & Goal

The current billing setup requires fully registered business credentials to activate production-level MoMo and VNPay API gateways. Since the business registration is currently in progress, we cannot process automated payments through these gateways.

**Goal:** Implement a compliant, manual bank transfer payment flow using **VietQR**:
1. Users select plan $\rightarrow$ redirected to an internal `/order?id=<orderCode>` instructions page.
2. Render a dynamic QR code using `img.vietqr.io` with the correct transaction amount and order code in the transfer message.
3. Automatically email the admin upon checkout creation.
4. Provide a secure Admin Order Management dashboard (`/admin/orders`) for manually approving or canceling orders.
5. Make the client-side `/order` page poll the order status, dynamically updating to success or failure upon admin action.
6. Temporarily hide the MoMo and VNPay options in the UI and preserve notes for reactivation when business registration completes.

---

## 2. Key Decisions

1. **Internal Redirect Route:** Instead of redirecting to an external gateway redirect URL on VNPay/MoMo, checkout redirects to `/order?id=<orderCode>`.
2. **VietQR Payment Provider Adapter:** Integrate VietQR into the existing payment provider architecture to minimize code churn.
3. **Admin Verification Dashboard:** Create a dedicated `/admin/orders` page to list and manage orders. Admin role verification (`requireAdmin`) is enforced.
4. **Polling Optimization:** The user's order page will poll the status endpoint every 5 seconds, stopping after a 15-minute timeout. It listens to the Page Visibility API to suspend polling when the tab is inactive.
5. **No Database Migration Needed:** The database `provider` field is a `String` which comfortably accommodates the `"VIETQR"` value.

---

## 3. Technical Specifications

### 3.1. Payment Integration & Registry
*   **Path:** `src/lib/payments/vietqr.ts`
*   Define `vietqrProvider` implementing `PaymentProvider` interface:
    *   `name: "VIETQR"`
    *   `createPayment`: returns a relative local redirect URL: `/order?id=${order.orderCode}`
    *   `verifyIpn` & `verifyReturn`: return `valid: false` (not applicable for manual verification).
*   **Path:** `src/lib/payments/types.ts`
    *   Update `PaymentProviderName` type to support `"VIETQR"`:
        ```typescript
        export type PaymentProviderName = "MOMO" | "VNPAY" | "VIETQR";
        ```
*   **Path:** `src/lib/payments/index.ts`
    *   Import and register `vietqrProvider` in the `PROVIDERS` map:
        ```typescript
        const PROVIDERS: Record<PaymentProviderName, PaymentProvider> = {
          MOMO: momoProvider,
          VNPAY: vnpayProvider,
          VIETQR: vietqrProvider,
        };
        ```

### 3.2. Checkout Modifications & Admin Notifications
*   **Path:** `src/app/api/payments/checkout/route.ts`
    *   Update Zod validation schema to accept `"VIETQR"` in `provider`:
        ```typescript
        const checkoutSchema = z.object({
          planKey: z.string(),
          interval: z.enum(["MONTH", "YEAR"]),
          provider: z.enum(["MOMO", "VNPAY", "VIETQR"]),
        });
        ```
    *   After creating the order record, if `provider === "VIETQR"`, send a notification email to the admin (`process.env.ADMIN_EMAIL`).
*   **Path:** `src/lib/email/templates.ts`
    *   Add `adminOrderNotificationEmail` template containing order details (order code, client email, amount, plan name) and a button link pointing to `/admin/orders?status=PENDING` to prompt admin review.

### 3.3. Client Payment Selection (`UpgradeForm.tsx`)
*   **Path:** [UpgradeForm.tsx](file:///D:/personal_repo/littlehouse-project/src/app/upgrade/UpgradeForm.tsx)
    *   Set default provider state to `"VIETQR"`.
    *   Hide the MOMO and VNPAY radio selections, wrapped with code notes indicating:
        ```typescript
        // TODO: Reactivate MoMo and VNPay options after business registration is complete
        ```
    *   Render a styled informational card describing the Bank Transfer/VietQR method.

---

## 4. UI/UX Specifications

### 4.1. Order Page (`src/app/order/page.tsx`)
*   Extract the `id` search parameter as `orderCode`.
*   Verify the current user is the owner of the order (`order.userId === user.id`). If not, render an unauthorized error.
*   **PENDING State**:
    *   Display the VietQR dynamic image:
        `https://img.vietqr.io/image/vcb-1033229653-qr_only.png?amount=<amount>&addInfo=<orderCode>`
    *   Display transfer instructions:
        *   **Ngân hàng:** Vietcombank (VCB)
        *   **Số tài khoản:** 1033229653
        *   **Số tiền:** `<amount> ₫`
        *   **Nội dung:** `<orderCode>`
    *   Display loading spinner: *"Đang chờ xác nhận giao dịch chuyển khoản..."*
    *   Poll `/api/payments/orders/<orderCode>/status` every 5 seconds.
    *   Use Page Visibility API to pause polling when tab is hidden, and stop polling completely after 15 minutes.
*   **PAID State**:
    *   Display success UI (green checkmark), trigger session refresh (via Better Auth `getSession` then `router.refresh()`), and button to return to `/account`.
*   **CANCELED / FAILED State**:
    *   Display cancellation UI and button to return to `/pricing`.

### 4.2. Admin Order Management Page (`src/app/admin/orders/page.tsx`)
*   Accessible only to admin roles.
*   Shows a list of all orders from `prisma.order.findMany`, sorted by `createdAt` descending, showing User name/email, Plan key, Amount, Provider, Date, and Status.
*   For orders with status `"PENDING"`, render action buttons:
    *   **Kích hoạt (Approve/Activate)**: Opens a confirmation modal. On confirm, calls `PATCH /api/admin/orders/<orderCode>/status` with `{ status: "PAID" }`.
    *   **Hủy (Cancel)**: Opens confirmation modal. On confirm, calls `PATCH /api/admin/orders/<orderCode>/status` with `{ status: "CANCELED" }`.

---

## 5. Admin API Endpoints

### 5.1. List Orders
*   **Path:** `src/app/api/admin/orders/route.ts`
*   `GET`: Authenticates via `requireAdmin`. Fetches all orders from Prisma including the related user's email and name, returning them in a JSON envelope.

### 5.2. Update Order Status
*   **Path:** `src/app/api/admin/orders/[orderCode]/status/route.ts`
*   `PATCH`: Authenticates via `requireAdmin`. Reads parameter `orderCode` and body `{ status: "PAID" | "CANCELED" }`.
*   Validates that the target order status is currently `"PENDING"`.
*   If transitioning to `"PAID"`:
    *   Updates status in database to `"PAID"`, setting `paidAt`.
    *   Atomically executes `applySubscriptionForOrder(order.id, tx)` within a Prisma transaction.
    *   Logs admin action: `action: "order.activate"`.
*   If transitioning to `"CANCELED"`:
    *   Updates status in database to `"CANCELED"`.
    *   Logs admin action: `action: "order.cancel"`.
