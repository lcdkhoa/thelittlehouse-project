"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box, Typography, Button, CircularProgress, Stack, MenuItem, Divider } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernDateTimePicker, { type DateRange } from "@/components/ModernDateTimePicker";
import ModernTextField from "@/components/ModernTextField";
import ModernCopyButton from "@/components/Buttons/ModernCopyButton";
import ModernPanel from "@/components/ModernPanel";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import { parsePageSize } from "@/components/ModernTable";
import OrderStatusChip from "@/components/OrderStatusChip";
import { CheckIcon, XIcon } from "@/components/icons";
import { formatDate, formatVnd } from "@/utils/format";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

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

// Translate a date-preset + custom range into ISO from/to bounds (local-day
// boundaries, matching the previous client-side filter semantics).
function computeDateRange(
  preset: string,
  startDate: string,
  endDate: string,
): { from?: string; to?: string } {
  const startOfDay = (d: Date) => {
    const r = new Date(d);
    r.setHours(0, 0, 0, 0);
    return r;
  };
  const endOfDay = (d: Date) => {
    const r = new Date(d);
    r.setHours(23, 59, 59, 999);
    return r;
  };
  const now = new Date();
  switch (preset) {
    case "today":
      return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString() };
    case "yesterday": {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      return { from: startOfDay(y).toISOString(), to: endOfDay(y).toISOString() };
    }
    case "7days": {
      const b = new Date(now);
      b.setDate(now.getDate() - 7);
      return { from: startOfDay(b).toISOString() };
    }
    case "30days": {
      const b = new Date(now);
      b.setDate(now.getDate() - 30);
      return { from: startOfDay(b).toISOString() };
    }
    case "custom":
      return {
        from: startDate ? startOfDay(new Date(startDate)).toISOString() : undefined,
        to: endDate ? endOfDay(new Date(endDate)).toISOString() : undefined,
      };
    default:
      return {};
  }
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
  const [error, setError] = useState<string | null>(null);

  // Filter states
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [datePreset, setDatePreset] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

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
        if (!res.ok) return;
        const json = await res.json();
        if (active && json.success) setDetailOrder(json.data as Order);
      } catch {
        // best-effort; the modal just won't open
      }
    })();
    return () => {
      active = false;
    };
  }, [paramId, orders]);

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
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set("page", String(currentPage));
        params.set("pageSize", String(pageSize));
        if (debouncedQ) params.set("q", debouncedQ);
        if (statusFilter) params.set("status", statusFilter);
        if (planFilter) params.set("plan", planFilter);
        const range = computeDateRange(datePreset, startDate, endDate);
        if (range.from) params.set("from", range.from);
        if (range.to) params.set("to", range.to);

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
        setError(t("errors.generic"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    currentPage,
    pageSize,
    debouncedQ,
    statusFilter,
    planFilter,
    datePreset,
    startDate,
    endDate,
    t,
  ]);

  // When a filter changes, jump back to page 1 so results aren't hidden on a
  // now-out-of-range page.
  const filterSig = `${debouncedQ}|${statusFilter}|${planFilter}|${datePreset}|${startDate}|${endDate}`;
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
    try {
      const res = await fetch(`/api/admin/orders/${selectedOrder.orderCode}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: dialogType }),
      });

      if (!res.ok) throw new Error("Failed to update status");
      const json = await res.json();
      if (json.success) {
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
      } else {
        throw new Error(json.error || "Failed");
      }
    } catch (err: unknown) {
      const errMessage = err instanceof Error ? err.message : String(err);
      snackbar.error(`${t("admin.orders.errorPrefix")}${errMessage}`);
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

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.orders.title")} subtitle={t("admin.orders.subtitle")} />

      {error && (
        <ModernAlert severity="error" sx={{ mb: 3 }}>
          {error}
        </ModernAlert>
      )}

      <ModernPanel
        title={t("common.list")}
        count={total}
        bodyPadding={false}
        toolbar={
          <Stack spacing={1.5}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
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
            </Stack>

            {datePreset === "custom" && (
              <Box sx={{ width: 360, maxWidth: "100%" }}>
                <ModernDateTimePicker
                  mode="range"
                  size="small"
                  fullWidth
                  value={[
                    startDate ? new Date(`${startDate}T00:00:00`) : null,
                    endDate ? new Date(`${endDate}T00:00:00`) : null,
                  ]}
                  onChange={(v) => {
                    const [s, e] = v as DateRange;
                    const ymd = (d: Date | null) =>
                      d
                        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
                            d.getDate(),
                          ).padStart(2, "0")}`
                        : "";
                    setStartDate(ymd(s));
                    setEndDate(ymd(e));
                  }}
                />
              </Box>
            )}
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
                disabled={actionLoading}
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
                disabled={actionLoading}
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
