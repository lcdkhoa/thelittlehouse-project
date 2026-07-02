# VietQR Payment Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve ESLint errors, add complete localization for VietQR order page and UpgradeForm, implement database atomic status transition check for admin route to prevent race conditions, and display success toasts in the admin order panel.

**Architecture:** Frontend fixes using React states/constants and i18n localization contexts. Backend route patch status logic using atomic Prisma queries (`updateMany` with a target where clause) and transactional rollback on zero affected rows.

**Tech Stack:** Next.js 16 (App Router), React 19, MUI 9, Prisma 7, TypeScript, ESLint.

## Global Constraints

- Preserve all existing comments and docstrings that are unrelated to code changes.
- Ensure type safety and lint safety for all edited files.
- Commit frequently after completing tasks and verification.

---

### Task 1: Localization Key Declarations (vi & en)

**Files:**

- Modify: `src/i18n/messages/vi.ts`
- Modify: `src/i18n/messages/en.ts`

**Interfaces:**

- Produces: New translation paths:
  - `upgrade.vietqrMethod`
  - `upgrade.vietqrDesc`
  - `admin.orders.successActivate`
  - `admin.orders.successCancel`
  - `payment.order.*` (keys: `title`, `description`, `infoAlert`, `bank`, `accountNumber`, `amount`, `note`, `waiting`, `successTitle`, `successBody`, `backToAccount`, `errorTitle`, `errorBody`, `viewPlans`, `notFound`, `unauthorized`, `errorGeneric`)

- [ ] **Step 1: Edit `src/i18n/messages/vi.ts` to add keys**
      Add the following keys in `src/i18n/messages/vi.ts`:
  - Under `upgrade` around line 1130:
    ```typescript
    vietqrMethod: "Phương thức: Chuyển khoản Ngân hàng (VietQR)",
    vietqrDesc: "Bạn sẽ thanh toán chuyển khoản qua ngân hàng. Hệ thống quét mã QR tự động sẽ cung cấp đầy đủ thông tin số tiền và nội dung chuyển khoản sau khi bạn bấm nút thanh toán dưới đây.",
    ```
  - Under `admin.orders` around line 491:
    ```typescript
    successActivate: "Đơn hàng đã được kích hoạt thành công.",
    successCancel: "Đơn hàng đã được hủy thành công.",
    ```
  - Under `payment` around line 1180, next to `result`:
    ```typescript
    order: {
      title: "Thanh toán đơn hàng",
      description: "Quét mã QR bằng ứng dụng ngân hàng của bạn để hoàn tất thanh toán.",
      infoAlert: "Bạn cần chuyển khoản chính xác Số tiền và Nội dung ghi chú để hệ thống nhận diện giao dịch.",
      bank: "Ngân hàng",
      accountNumber: "Số tài khoản",
      amount: "Số tiền chuyển",
      note: "Nội dung ghi chú",
      waiting: "Đang chờ xác nhận giao dịch chuyển khoản...",
      successTitle: "Thanh toán thành công!",
      successBody: "Gói tài khoản {plan} của bạn đã được kích hoạt. Chúc bạn học tập vui vẻ!",
      backToAccount: "Về trang cá nhân",
      errorTitle: "Đơn hàng không thành công",
      errorBody: "Đơn hàng ({code}) đã bị hủy, hết hạn hoặc không thành công. Vui lòng thử lại.",
      viewPlans: "Xem lại bảng giá",
      notFound: "Không tìm thấy thông tin đơn hàng.",
      unauthorized: "Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập.",
      errorGeneric: "Đã xảy ra lỗi khi tải thông tin đơn hàng.",
    },
    ```

- [ ] **Step 2: Edit `src/i18n/messages/en.ts` to add keys**
      Add the matching keys in `src/i18n/messages/en.ts`:
  - Under `upgrade`:
    ```typescript
    vietqrMethod: "Method: Bank Transfer (VietQR)",
    vietqrDesc: "You will pay via bank transfer. The automatic QR scan system will provide complete transfer amount and note details after you click the checkout button below.",
    ```
  - Under `admin.orders`:
    ```typescript
    successActivate: "Order activated successfully.",
    successCancel: "Order canceled successfully.",
    ```
  - Under `payment`:
    ```typescript
    order: {
      title: "Order Payment",
      description: "Scan the QR code using your banking app to complete payment.",
      infoAlert: "You must transfer the exact amount and note for the system to identify the transaction.",
      bank: "Bank",
      accountNumber: "Account Number",
      amount: "Transfer Amount",
      note: "Transfer Note",
      waiting: "Waiting for bank transfer confirmation...",
      successTitle: "Payment Successful!",
      successBody: "Your {plan} plan has been activated. Happy learning!",
      backToAccount: "Back to Profile",
      errorTitle: "Order Unsuccessful",
      errorBody: "The order ({code}) was canceled, expired, or failed. Please try again.",
      viewPlans: "View Plans",
      notFound: "Order information not found.",
      unauthorized: "Order not found or access denied.",
      errorGeneric: "An error occurred while loading the order.",
    },
    ```

- [ ] **Step 3: Verify translation compilation**
      Run translation verification checks or run `npm run lint` / `npm run build` to make sure there are no syntax errors.

- [ ] **Step 4: Commit translations**
  ```bash
  git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
  git commit -m "intl: add translation keys for order page, UpgradeForm info, and admin order actions"
  ```

---

### Task 2: ESLint & Localization Fixes in Frontend Components

**Files:**

- Modify: `src/app/order/page.tsx`
- Modify: `src/app/upgrade/UpgradeForm.tsx`
- Modify: `src/lib/payments/vietqr.ts`

- [ ] **Step 1: Fix `src/app/order/page.tsx`**
  - Change `let intervalId` around line 111 to `const intervalId` initialized to `setInterval(checkStatus, pollIntervalTime)` on line 153.
  - Insert `// ignore` comment inside the empty `catch {}` block around line 138.
  - Replace hardcoded strings with translation functions:
    - `"Không tìm thấy thông tin đơn hàng."` -> `t("payment.order.notFound")`
    - `"Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập."` -> `t("payment.order.unauthorized")`
    - `"Đã xảy ra lỗi khi tải thông tin đơn hàng."` -> `t("payment.order.errorGeneric")`
    - `"Lỗi truy cập"` -> `t("payment.order.errorTitle")` (or similar fallback/key)
    - `"Yêu cầu không hợp lệ."` -> `t("payment.order.errorGeneric")`
    - `"Xem bảng giá"` -> `t("payment.order.viewPlans")`
    - `"Thanh toán đơn hàng"` -> `t("payment.order.title")`
    - `"Quét mã QR bằng ứng dụng ngân hàng của bạn để hoàn tất thanh toán."` -> `t("payment.order.description")`
    - Info Alert text: replace with `t("payment.order.infoAlert")`
    - `"Ngân hàng"` -> `t("payment.order.bank")`
    - `"Số tài khoản"` -> `t("payment.order.accountNumber")`
    - `"Số tiền chuyển"` -> `t("payment.order.amount")`
    - `"Nội dung ghi chú"` -> `t("payment.order.note")`
    - `"Đang chờ xác nhận giao dịch chuyển khoản..."` -> `t("payment.order.waiting")`
    - `"Thanh toán thành công!"` -> `t("payment.order.successTitle")`
    - Gói tài khoản ... -> `t("payment.order.successBody", { plan: order.planKey.toUpperCase() })`
    - `"Về trang cá nhân"` -> `t("payment.order.backToAccount")`
    - `"Đơn hàng không thành công"` -> `t("payment.order.errorTitle")`
    - Đơn hàng ({order.orderCode}) đã bị hủy... -> `t("payment.order.errorBody", { code: order.orderCode })`
    - `"Xem lại bảng giá"` -> `t("payment.order.viewPlans")`

- [ ] **Step 2: Fix `src/app/upgrade/UpgradeForm.tsx`**
  - Remove unused imports `FormControl`, `FormControlLabel`, `Radio`, `RadioGroup`.
  - Remove unused state setter `setProvider` by replacing `const [provider, setProvider] = useState(...)` with `const provider = "VIETQR";`.
  - Replace hardcoded VietQR card title and description with translations:
    - `"Phương thức: Chuyển khoản Ngân hàng (VietQR)"` -> `t("upgrade.vietqrMethod")`
    - `"Bạn sẽ thanh toán chuyển khoản qua ngân hàng. Hệ thống quét mã QR tự động sẽ cung cấp đầy đủ thông tin số tiền và nội dung chuyển khoản sau khi bạn bấm nút thanh toán dưới đây."` -> `t("upgrade.vietqrDesc")`

- [ ] **Step 3: Fix `src/lib/payments/vietqr.ts`**
  - Prefix unused parameters: `ctx` -> `_ctx` (line 5), `params` -> `_params` (lines 11, 21).

- [ ] **Step 4: Verify linting of modified source files**
      Run: `npx eslint src/app/order/page.tsx src/app/upgrade/UpgradeForm.tsx src/lib/payments/vietqr.ts`

- [ ] **Step 5: Commit frontend changes**
  ```bash
  git add src/app/order/page.tsx src/app/upgrade/UpgradeForm.tsx src/lib/payments/vietqr.ts
  git commit -m "fix: resolve ESLint errors and integrate localizations in order page, UpgradeForm, and VietQR payment library"
  ```

---

### Task 3: Database Race Condition & Admin Actions Snackbar

**Files:**

- Modify: `src/app/api/admin/orders/[orderCode]/status/route.ts`
- Modify: `src/app/admin/orders/page.tsx`

- [ ] **Step 1: Implement atomic status transition check in the API route**
      Modify the `PATCH` handler in `src/app/api/admin/orders/[orderCode]/status/route.ts`:
  - When status is `PAID`, replace `tx.order.update` with `tx.order.updateMany` checking `where: { id: order.id, status: "PENDING" }`. If `updateRes.count === 0`, throw an error `new Error("ORDER_NOT_PENDING")`.
  - Also atomically check `CANCELED` using `prisma.order.updateMany` with `where: { id: order.id, status: "PENDING" }`. If `count === 0`, return `jsonError(400, "Order is not pending review")`.
  - Handle `"ORDER_NOT_PENDING"` error in the `catch` block by returning `jsonError(400, "Order is not pending review")`.

- [ ] **Step 2: Add Success Toasts in Admin Order page**
      Modify `src/app/admin/orders/page.tsx`:
  - In `handleConfirmAction` under `if (json.success)`, display the success toast message:
    - If `dialogType === "PAID"`, call `snackbar.success(t("admin.orders.successActivate"))`.
    - If `dialogType === "CANCELED"`, call `snackbar.success(t("admin.orders.successCancel"))`.

- [ ] **Step 3: Verify build and linting**
      Run: `npm run lint` and `npm run build`. Verify everything compiles and lints cleanly.

- [ ] **Step 4: Commit database and admin changes**
  ```bash
  git add src/app/api/admin/orders/[orderCode]/status/route.ts src/app/admin/orders/page.tsx
  git commit -m "fix: enforce atomic order status updates and display success snackbars for admin order actions"
  ```
