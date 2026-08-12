"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box, Typography, Button, CircularProgress, Stack, Divider } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernTextField from "@/components/ModernTextField";
import ModernCopyButton from "@/components/Buttons/ModernCopyButton";
import ModernPanel from "@/components/ModernPanel";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import { parsePageSize } from "@/components/ModernTable";
import OrderStatusChip from "@/components/OrderStatusChip";
import { CheckIcon, XIcon } from "@/components/icons";
import { apiFilterParams, type FilterValues } from "@/lib/filter-params";
import { apiFetch } from "@/lib/api-fetch";
import { formatDate, formatVnd } from "@/utils/format";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";

interface Order {
  id: string;
  orderCode: string;
  planKey: string;
  amount: number;
  provider: string;
  status: string;
  createdAt: string;
  user: {
    name: string | null;
    email: string;
  };
}

function AdminOrdersInner() {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramId = searchParams.get("id");

  const bcp47 = locale === "en" ? "en-US" : "vi-VN";
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
  });

  // Filter states — free-text search stays outside the popup; the rest lives in
  // a single FilterValues map applied via ModernFilter.
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [filters, setFilters] = useState<FilterValues>({});

  // Debounce the free-text search so we don't hit the API on every keystroke.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQ(q.trim()), 350);
    return () => clearTimeout(id);
  }, [q]);

  const pageSize = parsePageSize(searchParams.get("pageSize"));
  const currentPage = Math.max(1, Number(searchParams.get("page")) || 1);

  const [detailOrder, setDetailOrder] = useState<Order | null>(null);

  const openDetail = (order: Order) => {
    setDetailOrder(order);
    const params = new URLSearchParams(window.location.search);
    params.set("id", order.id);
    router.replace(`/admin/orders?${params.toString()}`);
  };

  const closeDetail = () => {
    setDetailOrder(null);
    const params = new URLSearchParams(window.location.search);
    params.delete("id");
    const newQs = params.toString();
    router.replace(newQs ? `/admin/orders?${newQs}` : "/admin/orders");
  };

  useEffect(() => {
    if (!paramId) return;
    const found = orders.find((o) => o.id === paramId || o.orderCode === paramId);
    if (found) {
      setDetailOrder(found);
      return;
    }
    // Deep-linked order isn't on the current page — fetch it directly so the
    // detail modal still opens (server-side pagination no longer loads all rows).
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/payments/orders/by-id/${paramId}`);
        if (!res.ok) throw new Error("fetch failed");
        const json = await res.json();
        if (!json.success) throw new Error("fetch failed");
        if (active) setDetailOrder(json.data as Order);
      } catch {
        if (active) snackbar.error(t("errors.generic"));
      }
    })();
    return () => {
      active = false;
    };
  }, [paramId, orders, snackbar, t]);

  // Confirm dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<"PAID" | "CANCELED">("PAID");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Fetch a page from the server whenever filters or pagination change
  // (server-side filtering + pagination — PERF-H1; no longer loads all rows).
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("page", String(currentPage));
        params.set("pageSize", String(pageSize));
        if (debouncedQ) params.set("q", debouncedQ);
        // Nhóm ngày nở thành `from`/`to` bên trong `apiFilterParams` — đừng tự
        // dịch tay ở đây nữa (bốn bản chép tay là lý do hàm đó ra đời).
        for (const [key, val] of Object.entries(apiFilterParams(filters, filterConfig))) {
          params.set(key, val);
        }

        const res = await fetch(`/api/admin/orders?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("fetch failed");
        const json = await res.json();
        if (!active) return;
        if (!json.success) throw new Error(json.error || "fetch failed");
        setOrders(json.data.orders);
        setTotal(json.data.total);
      } catch (err: unknown) {
        if (!active || (err instanceof DOMException && err.name === "AbortError")) return;
        snackbar.error(t("errors.generic"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterConfig chỉ cần tên/kiểu nhóm
  }, [currentPage, pageSize, debouncedQ, filters, snackbar, t]);

  // When a filter changes, jump back to page 1 so results aren't hidden on a
  // now-out-of-range page.
  const filterSig = `${debouncedQ}|${JSON.stringify(filters)}`;
  const prevFilterSig = useRef(filterSig);
  useEffect(() => {
    if (prevFilterSig.current === filterSig) return;
    prevFilterSig.current = filterSig;
    const params = new URLSearchParams(window.location.search);
    if ((params.get("page") ?? "1") !== "1") {
      params.set("page", "1");
      router.replace(`/admin/orders?${params.toString()}`);
    }
  }, [filterSig, router]);

  const openConfirmDialog = (order: Order, type: "PAID" | "CANCELED") => {
    setSelectedOrder(order);
    setDialogType(type);
    setDialogOpen(true);
  };

  const handleConfirmAction = async () => {
    if (!selectedOrder) return;
    setActionLoading(true);
    reset();
    try {
      const result = await submit(() =>
        apiFetch(`/api/admin/orders/${selectedOrder.orderCode}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: dialogType }),
        }),
      );
      if (result.ok) {
        // Update local state
        setOrders((prev) =>
          prev.map((o) =>
            o.orderCode === selectedOrder.orderCode ? { ...o, status: dialogType } : o,
          ),
        );
        // Update detail modal state if it's currently open for the same order
        if (detailOrder && detailOrder.orderCode === selectedOrder.orderCode) {
          setDetailOrder((prev) => (prev ? { ...prev, status: dialogType } : null));
        }
        if (dialogType === "PAID") {
          snackbar.success(t("admin.orders.successActivate"));
        } else {
          snackbar.success(t("admin.orders.successCancel"));
        }
      }
    } finally {
      setActionLoading(false);
      setDialogOpen(false);
      setSelectedOrder(null);
    }
  };

  // Filtering + pagination are server-side (see the fetch effect above); `orders`
  // is already the current page and `total` the filtered count.

  // ── Column definitions ─────────────────────────────────────────────
  const columns: ModernTableColumn<Order>[] = [
    {
      key: "orderCode",
      title: t("admin.orders.colCode"),
      renderFn: (order) => (
        <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)", fontWeight: 500 }}>
          {order.orderCode}
        </Typography>
      ),
    },
    {
      key: "user",
      title: t("admin.orders.colCustomer"),
      renderFn: (order) => (
        <>
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            {order.user.name || "—"}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {order.user.email}
          </Typography>
        </>
      ),
    },
    {
      key: "planKey",
      title: t("admin.orders.colPlan"),
      renderFn: (order) => (
        <Typography variant="body2" sx={{ textTransform: "uppercase", fontWeight: 600 }}>
          {order.planKey}
        </Typography>
      ),
    },
    {
      key: "amount",
      title: t("admin.orders.colAmount"),
      renderFn: (order) => (
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {formatVnd(order.amount, locale)}
        </Typography>
      ),
    },
    {
      key: "provider",
      title: t("admin.orders.colMethod"),
    },
    {
      key: "createdAt",
      title: t("admin.orders.colCreatedAt"),
      renderFn: (order) => (
        <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
          {formatDate(order.createdAt, locale, { withTime: true })}
        </Typography>
      ),
    },
    {
      key: "status",
      title: t("admin.orders.colStatus"),
      renderFn: (order) => <OrderStatusChip status={order.status} />,
    },
  ];

  // Static config keyed by locale — labels are already translated because
  // FilterGroup takes strings, not i18n keys.
  const filterConfig: FilterGroup[] = [
    {
      name: "status",
      label: t("admin.orders.statusFilter"),
      type: "multiselect",
      options: (["PENDING", "PAID", "CANCELED", "EXPIRED", "FAILED"] as const).map((s) => ({
        value: s,
        label: s,
      })),
    },
    {
      name: "plan",
      label: t("admin.orders.planFilter"),
      type: "multiselect",
      options: [
        { value: "PREMIUM", label: "PREMIUM" },
        { value: "ULTRA", label: "ULTRA" },
      ],
    },
    {
      name: "provider",
      label: t("admin.orders.providerFilter"),
      type: "multiselect",
      options: (["VIETQR", "MOMO", "VNPAY"] as const).map((p) => ({ value: p, label: p })),
    },
    { name: "created", label: t("admin.orders.dateFilter"), type: "dateRange" },
  ];

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.orders.title")} subtitle={t("admin.orders.subtitle")} />

      {formError && (
        <ModernAlert severity="error" sx={{ mb: 3 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      )}

      <ModernPanel
        title={t("common.list")}
        count={total}
        bodyPadding={false}
        toolbar={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
            sx={{ alignItems: "center" }}
          >
            <ModernTextField
              kind="search"
              aria-label={t("admin.orders.searchPlaceholder")}
              placeholder={t("admin.orders.searchPlaceholder")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onClear={() => setQ("")}
              size="small"
              sx={{ flex: 1, width: "100%" }}
            />
            <ModernFilter config={filterConfig} value={filters} onApply={setFilters} />
          </Stack>
        }
      >
        <ModernTable
          columns={columns}
          data={orders}
          rowKey="id"
          loading={loading}
          page={currentPage}
          total={total}
          pageSize={pageSize}
          basePath="/admin/orders"
          flush
          onRowClick={openDetail}
          emptyMessage={t("admin.orders.empty")}
        />
      </ModernPanel>

      {/* Order Details Dialog */}
      <ModernDialog
        open={Boolean(detailOrder)}
        onClose={closeDetail}
        title={t("admin.orders.detailTitle")}
        maxWidth="sm"
      >
        {detailOrder && (
          <Stack spacing={2.5}>
            <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
              <Typography variant="subtitle2" color="text.secondary">
                {t("admin.orders.colCode")}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <Typography
                  variant="body2"
                  sx={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}
                >
                  {detailOrder.orderCode}
                </Typography>
                <ModernCopyButton value={detailOrder.orderCode} size="small" />
              </Stack>
            </Stack>

            <Divider />

            <Box
              sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2.5 }}
            >
              <Box>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 600, display: "block" }}
                >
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
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 600, display: "block" }}
                >
                  {t("admin.orders.colStatus")}
                </Typography>
                <Box sx={{ mt: 0.5 }}>
                  <OrderStatusChip status={detailOrder.status} />
                </Box>
              </Box>

              <Box>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 600, display: "block" }}
                >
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
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 600, display: "block" }}
                >
                  {t("admin.orders.colAmount")}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 700, mt: 0.5 }}>
                  {formatVnd(detailOrder.amount, locale)}
                </Typography>
              </Box>

              <Box>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 600, display: "block" }}
                >
                  {t("admin.orders.colMethod")}
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  {detailOrder.provider}
                </Typography>
              </Box>

              <Box>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 600, display: "block" }}
                >
                  {t("admin.orders.colCreatedAt")}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {formatDate(detailOrder.createdAt, locale, { withTime: true })}
                </Typography>
              </Box>
            </Box>

            {detailOrder.status === "PENDING" && (
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 1.5,
                  pt: 2,
                  borderTop: "1px solid",
                  borderColor: "divider",
                }}
              >
                <ModernButton
                  buttonVariant="primary"
                  startIcon={<CheckIcon size={16} />}
                  onClick={(e) => {
                    e.stopPropagation();
                    openConfirmDialog(detailOrder, "PAID");
                  }}
                  sx={{
                    backgroundColor: "success.main",
                    "&:hover": { backgroundColor: "success.dark" },
                  }}
                >
                  {t("admin.orders.activate")}
                </ModernButton>
                <Button
                  variant="outlined"
                  color="error"
                  startIcon={<XIcon size={16} />}
                  onClick={(e) => {
                    e.stopPropagation();
                    openConfirmDialog(detailOrder, "CANCELED");
                  }}
                  sx={{ textTransform: "none", fontWeight: 600 }}
                >
                  {t("admin.orders.cancel")}
                </Button>
              </Box>
            )}
          </Stack>
        )}
      </ModernDialog>

      {/* Confirm Dialog */}
      <ModernDialog
        open={dialogOpen}
        onClose={() => !actionLoading && setDialogOpen(false)}
        title={
          dialogType === "PAID"
            ? t("admin.orders.confirmActivateTitle")
            : t("admin.orders.confirmCancelTitle")
        }
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              onClick={() => setDialogOpen(false)}
              disabled={actionLoading}
            >
              {t("admin.orders.dialogBack")}
            </ModernButton>
            {dialogType === "PAID" ? (
              <ModernButton
                buttonVariant="primary"
                onClick={handleConfirmAction}
                loading={actionLoading}
                loadingPosition="start"
                autoFocus
                sx={{
                  backgroundColor: "success.main",
                  "&:hover": { backgroundColor: "success.dark" },
                }}
              >
                {actionLoading
                  ? t("admin.orders.processing")
                  : t("admin.orders.dialogConfirmActivate")}
              </ModernButton>
            ) : (
              <Button
                onClick={handleConfirmAction}
                variant="contained"
                color="error"
                loading={actionLoading}
                loadingPosition="start"
                autoFocus
              >
                {actionLoading
                  ? t("admin.orders.processing")
                  : t("admin.orders.dialogConfirmCancel")}
              </Button>
            )}
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {dialogType === "PAID"
            ? t("admin.orders.confirmActivateBody", {
                code: selectedOrder?.orderCode ?? "",
                amount: selectedOrder ? selectedOrder.amount.toLocaleString(bcp47) : "",
              })
            : t("admin.orders.confirmCancelBody", {
                code: selectedOrder?.orderCode ?? "",
              })}
        </Typography>
      </ModernDialog>
    </PageContainer>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense
      fallback={
        <PageContainer tier="wide">
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress />
          </Box>
        </PageContainer>
      }
    >
      <AdminOrdersInner />
    </Suspense>
  );
}
