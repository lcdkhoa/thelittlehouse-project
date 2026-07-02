# Design Spec: Admin Orders Page Enhancement

Enhance the admin orders management page (`/admin/orders`) to support query search, advanced status/plan/date filtering, a detail modal for orders, and URL query parameter synchronization.

## Goals

- Provide administrators with a fast, responsive filtering interface for order data.
- Enable viewing detailed order information in a beautiful modern modal with quick status actions.
- Allow sharing specific order links using a URL parameter (`/admin/orders?id=xxxxx`).

---

## Proposed Changes

### 1. Filter Toolbar

Add a filter bar above the order list table consisting of:

- **Search Bar**: A search text field querying the Order Code (`orderCode`) or Customer Email (`user.email`).
- **Status Filter**: Dropdown with options: "All" (Tất cả), "PENDING", "PAID", "CANCELED", "FAILED".
- **Plan Filter**: Dropdown with options: "All" (Tất cả), "PREMIUM", "ULTRA".
- **Date Filter**: Dropdown with presets: "All Time" (Tất cả thời gian), "Today" (Hôm nay), "Yesterday" (Hôm qua), "Last 7 Days" (7 ngày qua), "Last 30 Days" (30 ngày qua), and "Custom" (Tùy chọn).
- **Custom Dates**: If "Custom" is selected, render "Start Date" and "End Date" picker inputs (`type="date"`).

### 2. Clickable Rows & Detail Modal

- Make rows in the `<Table>` component clickable (change cursor style, highlight row background on hover).
- When a row is clicked:
  - Open a `ModernDialog` with the order's comprehensive metadata.
  - Set the URL query parameter `?id=order_id`.
- Inside the Modal:
  - Show all order details clearly formatted.
  - If the order status is `"PENDING"`, render two action buttons: **Kích hoạt** (Activate, green) and **Hủy đơn** (Cancel, red outline).
  - Clicking these buttons will open the existing confirmation modal.

### 3. URL Synchronization

- On page load, retrieve the `id` search param from the URL using `useSearchParams`.
- If an order with that ID exists in the orders list, set it as the selected detail order to automatically open the detail modal.
- On closing the modal, remove the `id` search parameter from the URL using `router.replace("/admin/orders")` or updating route state.

---

## Verification Plan

### Manual Verification

- Access `/admin/orders` and check if the search bar and filter inputs display correctly.
- Test searching by order code (e.g. `LH17829145544527221`) and customer email (e.g. `lcdkhoa@hotmail.com`).
- Verify dropdown filters (Status, Plan, Date range presets, and custom dates).
- Click on an order row and ensure the `ModernDialog` opens displaying full details, and the URL updates to `/admin/orders?id=xxxxx`.
- Close the dialog and verify that the URL query parameters are cleared.
- Copy the `/admin/orders?id=xxxxx` URL, open it in a new tab, and verify that the detail dialog is immediately shown for that order.
- Click "Kích hoạt" or "Hủy" from within the details modal, proceed with the confirmation, and check if the order status updates correctly in both the details modal and the main table list.
