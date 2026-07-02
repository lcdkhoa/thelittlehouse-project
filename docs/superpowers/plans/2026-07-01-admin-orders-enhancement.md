# Admin Orders Page Enhancement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enhance the Admin Orders Page with a search bar, status/plan dropdowns, date filters (presets & custom), clickable rows showing a details dialog, and URL ID query sync.

**Architecture:** Add standard client-side state for filters (`q`, `statusFilter`, `planFilter`, `datePreset`, `startDate`, `endDate`), dynamic filtration logic, dynamic update of router query params using `next/navigation` or window location history state, and utilize `ModernDialog` for showing comprehensive order details and actions.

**Tech Stack:** React, Next.js, Material-UI (MUI).

## Global Constraints

- Keep styling consistent with the existing layout on `/admin/users` (using `ModernTextField` with `select` for dropdowns).
- Ensure row clicking works, but does not trigger when clicking inner action buttons directly (stopPropagation).
- Maintain existing translation keys and shapes in `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts`.

---

### Task 1: Update Localization catalogs (Vietnamese & English)

**Files:**

- Modify: `src/i18n/messages/vi.ts:472-497`
- Modify: `src/i18n/messages/en.ts:466-491`

**Interfaces:**

- Produces: Translated strings for filters and labels under `admin.orders`

- [ ] **Step 1: Update Vietnamese translations in `src/i18n/messages/vi.ts`**
      Add keys for `detailTitle`, `searchPlaceholder`, `statusFilter`, `allStatus`, `planFilter`, `allPlans`, `dateFilter`, `datePresets`, `startDate`, and `endDate` under `admin.orders`.

  ```typescript
    orders: {
      title: "Quản lý Đơn hàng",
      subtitle: "Xem và xử lý toàn bộ đơn hàng thanh toán (VietQR, MoMo, VNPay) trên hệ thống.",
      colCode: "Mã Đơn",
      colCustomer: "Khách Hàng",
      colPlan: "Gói",
      colAmount: "Số Tiền",
      colMethod: "Phương Thức",
      colCreatedAt: "Ngày Tạo",
      colStatus: "Trạng Thái",
      colAction: "Hành Động",
      empty: "Không có đơn hàng nào.",
      activate: "Kích hoạt",
      cancel: "Hủy",
      confirmActivateTitle: "Xác nhận Kích hoạt",
      confirmCancelTitle: "Xác nhận Hủy đơn",
      confirmActivateBody: "Bạn có chắc chắn muốn KÍCH HOẠT đơn hàng {code} trị giá {amount} ₫? Hành động này sẽ thay đổi trạng thái đơn hàng thành PAID và nâng cấp gói học cho học viên.",
      confirmCancelBody: "Bạn có chắc chắn muốn HỦY đơn hàng {code}? Người dùng sẽ nhìn thấy trạng thái đơn hàng bị hủy trên trang cá nhân của họ.",
      dialogBack: "Quay lại",
      dialogConfirmActivate: "Kích hoạt",
      dialogConfirmCancel: "Hủy đơn hàng",
      processing: "Đang xử lý...",
      errorPrefix: "Lỗi: ",
      successActivate: "Đơn hàng đã được kích hoạt thành công.",
      successCancel: "Đơn hàng đã được hủy thành công.",
      // NEW KEYS
      detailTitle: "Chi tiết Đơn hàng",
      searchPlaceholder: "Tìm kiếm theo mã đơn hoặc email...",
      statusFilter: "Trạng thái",
      allStatus: "Tất cả trạng thái",
      planFilter: "Gói học",
      allPlans: "Tất cả các gói",
      dateFilter: "Khoảng thời gian",
      datePresets: {
        all: "Tất cả thời gian",
        today: "Hôm nay",
        yesterday: "Hôm qua",
        last7days: "7 ngày qua",
        last30days: "30 ngày qua",
        custom: "Tùy chọn"
      },
      startDate: "Từ ngày",
      endDate: "Đến ngày"
    },
  ```

- [ ] **Step 2: Update English translations in `src/i18n/messages/en.ts`**
      Add corresponding keys under `admin.orders`.

  ```typescript
    orders: {
      title: "Manage Orders",
      subtitle: "View and manage all payment orders (VietQR, MoMo, VNPay) across the platform.",
      colCode: "Order Code",
      colCustomer: "Customer",
      colPlan: "Plan",
      colAmount: "Amount",
      colMethod: "Method",
      colCreatedAt: "Created At",
      colStatus: "Status",
      colAction: "Actions",
      empty: "No orders found.",
      activate: "Activate",
      cancel: "Cancel",
      confirmActivateTitle: "Confirm Activation",
      confirmCancelTitle: "Confirm Cancellation",
      confirmActivateBody: "Are you sure you want to ACTIVATE order {code} worth {amount} ₫? This action will change the order status to PAID and upgrade the course plan for the student.",
      confirmCancelBody: "Are you sure you want to CANCEL order {code}? The user will see their order status as canceled on their profile.",
      dialogBack: "Go Back",
      dialogConfirmActivate: "Activate",
      dialogConfirmCancel: "Cancel Order",
      processing: "Processing...",
      errorPrefix: "Error: ",
      successActivate: "Order activated successfully.",
      successCancel: "Order canceled successfully.",
      // NEW KEYS
      detailTitle: "Order Details",
      searchPlaceholder: "Search by order code or email...",
      statusFilter: "Status",
      allStatus: "All status",
      planFilter: "Plan",
      allPlans: "All plans",
      dateFilter: "Date Range",
      datePresets: {
        all: "All time",
        today: "Today",
        yesterday: "Yesterday",
        last7days: "Last 7 days",
        last30days: "Last 30 days",
        custom: "Custom"
      },
      startDate: "Start date",
      endDate: "End date"
    },
  ```

- [ ] **Step 3: Commit translations**
      Run: `git commit -am "i18n: add search and filter translations for admin orders page"`

---

### Task 2: Implement Filter States and Search Toolbar

**Files:**

- Modify: `src/app/admin/orders/page.tsx` (Add filters toolbar & states, implement filtration logic)

**Interfaces:**

- Consumes: `ModernTextField` from `@/components/ModernTextField`
- Produces: Filtered order list based on filter states

- [ ] **Step 1: Import dependencies and add filter states**
      Add imports for `MenuItem` (from `@mui/material`) and `ModernTextField` in `src/app/admin/orders/page.tsx`. Add state hooks for `q`, `statusFilter`, `planFilter`, `datePreset`, `startDate`, and `endDate`.

  ```typescript
  import { MenuItem } from "@mui/material";
  import ModernTextField from "@/components/ModernTextField";
  ```

- [ ] **Step 2: Add Filters Toolbar UI**
      Insert the Stack layout for the toolbar below the PageHeader, mimicking `UsersToolbar`.

  ```tsx
  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 3 }}>
    <ModernTextField
      kind="search"
      placeholder={t("admin.orders.searchPlaceholder")}
      value={q}
      onChange={(e) => setQ(e.target.value)}
      onClear={() => setQ("")}
      size="small"
      sx={{ flex: 1 }}
    />
    <ModernTextField
      select
      label={t("admin.orders.statusFilter")}
      value={statusFilter}
      onChange={(e) => setStatusFilter(e.target.value)}
      size="small"
      sx={{ minWidth: 150 }}
    >
      <MenuItem value="">{t("admin.orders.allStatus")}</MenuItem>
      <MenuItem value="PENDING">PENDING</MenuItem>
      <MenuItem value="PAID">PAID</MenuItem>
      <MenuItem value="CANCELED">CANCELED</MenuItem>
      <MenuItem value="FAILED">FAILED</MenuItem>
    </ModernTextField>
    <ModernTextField
      select
      label={t("admin.orders.planFilter")}
      value={planFilter}
      onChange={(e) => setPlanFilter(e.target.value)}
      size="small"
      sx={{ minWidth: 150 }}
    >
      <MenuItem value="">{t("admin.orders.allPlans")}</MenuItem>
      <MenuItem value="PREMIUM">PREMIUM</MenuItem>
      <MenuItem value="ULTRA">ULTRA</MenuItem>
    </ModernTextField>
    <ModernTextField
      select
      label={t("admin.orders.dateFilter")}
      value={datePreset}
      onChange={(e) => setDatePreset(e.target.value)}
      size="small"
      sx={{ minWidth: 160 }}
    >
      <MenuItem value="all">{t("admin.orders.datePresets.all")}</MenuItem>
      <MenuItem value="today">{t("admin.orders.datePresets.today")}</MenuItem>
      <MenuItem value="yesterday">{t("admin.orders.datePresets.yesterday")}</MenuItem>
      <MenuItem value="7days">{t("admin.orders.datePresets.last7days")}</MenuItem>
      <MenuItem value="30days">{t("admin.orders.datePresets.last30days")}</MenuItem>
      <MenuItem value="custom">{t("admin.orders.datePresets.custom")}</MenuItem>
    </ModernTextField>
  </Stack>;

  {
    datePreset === "custom" && (
      <Stack direction="row" spacing={1.5} sx={{ mb: 3 }}>
        <ModernTextField
          label={t("admin.orders.startDate")}
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
          size="small"
          sx={{ width: 180 }}
        />
        <ModernTextField
          label={t("admin.orders.endDate")}
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
          size="small"
          sx={{ width: 180 }}
        />
      </Stack>
    );
  }
  ```

- [ ] **Step 3: Implement client-side filtering logic**
      Filter the `orders` list before rendering in the table.

  ```typescript
  const filteredOrders = orders.filter((order) => {
    // Search query
    if (q.trim()) {
      const query = q.toLowerCase();
      const codeMatch = order.orderCode.toLowerCase().includes(query);
      const emailMatch = order.user.email.toLowerCase().includes(query);
      if (!codeMatch && !emailMatch) return false;
    }
    // Status
    if (statusFilter && order.status !== statusFilter) return false;
    // Plan
    if (planFilter && order.planKey.toUpperCase() !== planFilter.toUpperCase()) return false;
    // Date filter
    if (datePreset !== "all") {
      const orderDate = new Date(order.createdAt);
      const now = new Date();
      const getStartOfDay = (d: Date) => new Date(d.setHours(0, 0, 0, 0));
      const getEndOfDay = (d: Date) => new Date(d.setHours(23, 59, 59, 999));

      if (datePreset === "today") {
        if (orderDate < getStartOfDay(now) || orderDate > getEndOfDay(now)) return false;
      } else if (datePreset === "yesterday") {
        const yesterday = new Date();
        yesterday.setDate(now.getDate() - 1);
        if (orderDate < getStartOfDay(yesterday) || orderDate > getEndOfDay(yesterday))
          return false;
      } else if (datePreset === "7days") {
        const boundary = new Date();
        boundary.setDate(now.getDate() - 7);
        if (orderDate < getStartOfDay(boundary)) return false;
      } else if (datePreset === "30days") {
        const boundary = new Date();
        boundary.setDate(now.getDate() - 30);
        if (orderDate < getStartOfDay(boundary)) return false;
      } else if (datePreset === "custom") {
        if (startDate && orderDate < getStartOfDay(new Date(startDate))) return false;
        if (endDate && orderDate > getEndOfDay(new Date(endDate))) return false;
      }
    }
    return true;
  });
  ```

---

### Task 3: Implement Clickable Table Rows and Detail Modal with Action Syncing

**Files:**

- Modify: `src/app/admin/orders/page.tsx`

**Interfaces:**

- Consumes: `ModernDialog` from `@/components/ModernDialog`
- Consumes: `ModernCopyButton` from `@/components/Buttons/ModernCopyButton`
- Produces: Detailed Modal UI for displaying order specifics and triggering actions.

- [ ] **Step 1: Add state for Details Dialog**
      Define `detailOrder` state in `AdminOrdersPage` component:

  ```typescript
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  ```

- [ ] **Step 2: Make Table Rows Clickable**
      Update the table row to be hoverable, clickable, and set custom mouse pointer style. Make sure the buttons click handler calls `e.stopPropagation()`.

  ```tsx
  <TableRow
    key={order.id}
    hover
    onClick={() => setDetailOrder(order)}
    sx={{ cursor: "pointer" }}
  >
  ...
  // Inner buttons:
  onClick={(e) => {
    e.stopPropagation();
    openConfirmDialog(order, "PAID");
  }}
  ```

- [ ] **Step 3: Create the Details Modal Component**
      Implement the order details dialog inside the return block using `<ModernDialog>` component.
      Include labels for customer email, creation date, status (with Color Chip), amount, and action buttons in the footer if PENDING.

  ```tsx
  <ModernDialog
    open={Boolean(detailOrder)}
    onClose={() => setDetailOrder(null)}
    title={t("admin.orders.detailTitle")}
    maxWidth="sm"
  >
    {detailOrder && (
      <Stack spacing={2.5}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="subtitle2" color="text.secondary">
            {t("admin.orders.colCode")}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>
              {detailOrder.orderCode}
            </Typography>
            <ModernCopyButton value={detailOrder.orderCode} size="small" />
          </Stack>
        </Stack>

        <Divider />

        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {t("admin.orders.colCustomer")}
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.5 }}>
              {detailOrder.user.name || "—"}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {detailOrder.user.email}
            </Typography>
          </Box>

          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {t("admin.orders.colStatus")}
            </Typography>
            <Box sx={{ mt: 0.5 }}>
              <Chip
                label={detailOrder.status}
                size="small"
                color={getStatusChipColor(detailOrder.status)}
                sx={{ fontWeight: 600, fontSize: "0.75rem" }}
              />
            </Box>
          </Box>

          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {t("admin.orders.colPlan")}
            </Typography>
            <Typography
              variant="body2"
              sx={{ textTransform: "uppercase", fontWeight: 700, mt: 0.5 }}
            >
              {detailOrder.planKey}
            </Typography>
          </Box>

          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {t("admin.orders.colAmount")}
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 700, mt: 0.5 }}>
              {detailOrder.amount.toLocaleString(bcp47)} ₫
            </Typography>
          </Box>

          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {t("admin.orders.colMethod")}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {detailOrder.provider}
            </Typography>
          </Box>

          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {t("admin.orders.colCreatedAt")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {new Date(detailOrder.createdAt).toLocaleString(bcp47)}
            </Typography>
          </Box>
        </Box>

        {detailOrder.status === "PENDING" && (
          <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1.5, pt: 1 }}>
            <Button
              variant="contained"
              color="success"
              startIcon={<CheckIcon />}
              onClick={() => openConfirmDialog(detailOrder, "PAID")}
              sx={{ textTransform: "none", fontWeight: 600 }}
            >
              {t("admin.orders.activate")}
            </Button>
            <Button
              variant="outlined"
              color="error"
              startIcon={<CloseIcon />}
              onClick={() => openConfirmDialog(detailOrder, "CANCELED")}
              sx={{ textTransform: "none", fontWeight: 600 }}
            >
              {t("admin.orders.cancel")}
            </Button>
          </Box>
        )}
      </Stack>
    )}
  </ModernDialog>
  ```

- [ ] **Step 4: Update state in handleConfirmAction success**
      Ensure that when the status is updated, we update the status in the details modal state if the modal matches:
  ```typescript
  if (detailOrder && detailOrder.orderCode === selectedOrder.orderCode) {
    setDetailOrder((prev) => (prev ? { ...prev, status: dialogType } : null));
  }
  ```

---

### Task 4: URL Query Parameter Synchronization

**Files:**

- Modify: `src/app/admin/orders/page.tsx`

**Interfaces:**

- Consumes: NextJS router, `useSearchParams` hook.
- Produces: Bi-directional synchronization of order details and `?id=xxxxx` query parameter.

- [ ] **Step 1: Add Router hook and Search Params hook**
      Import `useSearchParams` and `useRouter` from `next/navigation`.

  ```typescript
  import { useSearchParams, useRouter } from "next/navigation";
  ```

- [ ] **Step 2: Sync opening modal to URL**
      Modify row click / open modal handler to push URL search param change without refreshing or invoking server fetch:

  ```typescript
  const openDetail = (order: Order) => {
    setDetailOrder(order);
    const params = new URLSearchParams(window.location.search);
    params.set("id", order.id);
    router.replace(`/admin/orders?${params.toString()}`);
  };
  ```

- [ ] **Step 3: Sync closing modal to URL**
      Modify close modal handler to clear ID query param:

  ```typescript
  const closeDetail = () => {
    setDetailOrder(null);
    const params = new URLSearchParams(window.location.search);
    params.delete("id");
    const newQs = params.toString();
    router.replace(newQs ? `/admin/orders?${newQs}` : "/admin/orders");
  };
  ```

- [ ] **Step 4: Load default selected order on mount**
      Add a `useEffect` that checks the `id` search parameter. If it exists and matches an order in `orders`, open the details modal.

  ```typescript
  const searchParams = useSearchParams();
  const paramId = searchParams.get("id");

  useEffect(() => {
    if (paramId && orders.length > 0) {
      const found = orders.find((o) => o.id === paramId || o.orderCode === paramId);
      if (found) {
        setDetailOrder(found);
      }
    }
  }, [paramId, orders]);
  ```

  Wrap the main component export in a `<Suspense>` boundary if NextJS complains about client-side `useSearchParams` usage (or use the existing layout Suspense if applicable). Since the client page uses `"use client"`, wrap it properly. Let's look at `orders/page.tsx`: wait, it doesn't currently use `Suspense`. We must wrap the page component in `<Suspense>` so Next.js doesn't throw errors about bailouts on build time.

---

### Task 5: Build and Verification

- [ ] **Step 1: Run production build check**
      Run: `npm run build`
      Verify there are no TypeScript compiler errors or routing bailout issues.
