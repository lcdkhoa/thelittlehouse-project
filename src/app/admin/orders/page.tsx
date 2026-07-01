"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Box,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  Button,
  Chip,
  CircularProgress,
  Stack,
  MenuItem,
  Divider,
} from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import ModernCopyButton from "@/components/Buttons/ModernCopyButton";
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

function AdminOrdersInner() {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramId = searchParams.get("id");

  const bcp47 = locale === "en" ? "en-US" : "vi-VN";
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter states
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [datePreset, setDatePreset] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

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
    if (paramId && orders.length > 0) {
      const found = orders.find((o) => o.id === paramId || o.orderCode === paramId);
      if (found) {
        setDetailOrder(found);
      }
    }
  }, [paramId, orders]);

  // Confirm dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<"PAID" | "CANCELED">("PAID");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/orders");
      if (!res.ok) throw new Error("Failed to fetch orders");
      const json = await res.json();
      if (json.success) {
        setOrders(json.data);
      } else {
        throw new Error(json.error || "Failed");
      }
    } catch (err: unknown) {
      const errMessage = err instanceof Error ? err.message : String(err);
      setError(errMessage);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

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
            o.orderCode === selectedOrder.orderCode ? { ...o, status: dialogType } : o
          )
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

  const getStatusChipColor = (status: string) => {
    switch (status) {
      case "PAID":
        return "success";
      case "PENDING":
        return "warning";
      case "CANCELED":
      case "FAILED":
        return "error";
      default:
        return "default";
    }
  };

  const filteredOrders = orders.filter((order) => {
    // 1. Search query (order code or customer email)
    if (q.trim()) {
      const query = q.toLowerCase();
      const codeMatch = order.orderCode.toLowerCase().includes(query);
      const emailMatch = order.user.email.toLowerCase().includes(query);
      if (!codeMatch && !emailMatch) return false;
    }

    // 2. Status filter
    if (statusFilter && order.status !== statusFilter) {
      return false;
    }

    // 3. Plan filter
    if (planFilter && order.planKey.toUpperCase() !== planFilter.toUpperCase()) {
      return false;
    }

    // 4. Date filter
    if (datePreset !== "all") {
      const orderDate = new Date(order.createdAt);
      const now = new Date();
      
      const getStartOfDay = (d: Date) => {
        const res = new Date(d);
        res.setHours(0, 0, 0, 0);
        return res;
      };
      
      const getEndOfDay = (d: Date) => {
        const res = new Date(d);
        res.setHours(23, 59, 59, 999);
        return res;
      };

      if (datePreset === "today") {
        if (orderDate < getStartOfDay(now) || orderDate > getEndOfDay(now)) return false;
      } else if (datePreset === "yesterday") {
        const yesterday = new Date(now);
        yesterday.setDate(now.getDate() - 1);
        if (orderDate < getStartOfDay(yesterday) || orderDate > getEndOfDay(yesterday)) return false;
      } else if (datePreset === "7days") {
        const boundary = new Date(now);
        boundary.setDate(now.getDate() - 7);
        if (orderDate < getStartOfDay(boundary)) return false;
      } else if (datePreset === "30days") {
        const boundary = new Date(now);
        boundary.setDate(now.getDate() - 30);
        if (orderDate < getStartOfDay(boundary)) return false;
      } else if (datePreset === "custom") {
        if (startDate && orderDate < getStartOfDay(new Date(startDate))) return false;
        if (endDate && orderDate > getEndOfDay(new Date(endDate))) return false;
      }
    }

    return true;
  });

  return (
    <PageContainer tier="wide">
      <PageHeader
        title={t("admin.orders.title")}
        subtitle={t("admin.orders.subtitle")}
      />

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2 }}>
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
        <Stack direction="row" spacing={1.5} sx={{ mb: 2 }}>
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
      )}

      {error && (
        <ModernAlert severity="error" sx={{ mb: 3 }}>
          {error}
        </ModernAlert>
      )}

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress />
        </Box>
      ) : (
        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>{t("admin.orders.colCode")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("admin.orders.colCustomer")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("admin.orders.colPlan")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("admin.orders.colAmount")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("admin.orders.colMethod")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("admin.orders.colCreatedAt")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("admin.orders.colStatus")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }} align="right">
                  {t("admin.orders.colAction")}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                    {t("admin.orders.empty")}
                  </TableCell>
                </TableRow>
              ) : (
                filteredOrders.map((order) => (
                  <TableRow
                    key={order.id}
                    hover
                    onClick={() => openDetail(order)}
                    sx={{ cursor: "pointer" }}
                  >
                    <TableCell sx={{ fontFamily: "var(--font-mono)", fontWeight: 500 }}>
                      {order.orderCode}
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {order.user.name || "—"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {order.user.email}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ textTransform: "uppercase", fontWeight: 600 }}>
                      {order.planKey}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>
                      {order.amount.toLocaleString(bcp47)} ₫
                    </TableCell>
                    <TableCell sx={{ fontSize: "0.85rem" }}>
                      {order.provider}
                    </TableCell>
                    <TableCell sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                      {new Date(order.createdAt).toLocaleString(bcp47)}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={order.status}
                        size="small"
                        color={getStatusChipColor(order.status)}
                        sx={{ fontWeight: 600, fontSize: "0.75rem" }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      {order.status === "PENDING" && (
                        <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
                          <Button
                            variant="contained"
                            color="success"
                            size="small"
                            startIcon={<CheckIcon />}
                            onClick={(e) => {
                              e.stopPropagation();
                              openConfirmDialog(order, "PAID");
                            }}
                            sx={{ textTransform: "none", fontWeight: 600 }}
                          >
                            {t("admin.orders.activate")}
                          </Button>
                          <Button
                            variant="outlined"
                            color="error"
                            size="small"
                            startIcon={<CloseIcon />}
                            onClick={(e) => {
                              e.stopPropagation();
                              openConfirmDialog(order, "CANCELED");
                            }}
                            sx={{ textTransform: "none", fontWeight: 600 }}
                          >
                            {t("admin.orders.cancel")}
                          </Button>
                        </Stack>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}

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
                <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>
                  {detailOrder.orderCode}
                </Typography>
                <ModernCopyButton value={detailOrder.orderCode} size="small" />
              </Stack>
            </Stack>

            <Divider />

            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2.5 }}>
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: "block" }}>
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
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: "block" }}>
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
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: "block" }}>
                  {t("admin.orders.colPlan")}
                </Typography>
                <Typography variant="body2" sx={{ textTransform: "uppercase", fontWeight: 700, mt: 0.5 }}>
                  {detailOrder.planKey}
                </Typography>
              </Box>

              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: "block" }}>
                  {t("admin.orders.colAmount")}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 700, mt: 0.5 }}>
                  {detailOrder.amount.toLocaleString(bcp47)} ₫
                </Typography>
              </Box>

              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: "block" }}>
                  {t("admin.orders.colMethod")}
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  {detailOrder.provider}
                </Typography>
              </Box>

              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: "block" }}>
                  {t("admin.orders.colCreatedAt")}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {new Date(detailOrder.createdAt).toLocaleString(bcp47)}
                </Typography>
              </Box>
            </Box>

            {detailOrder.status === "PENDING" && (
              <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1.5, pt: 2, borderTop: "1px solid", borderColor: "divider" }}>
                <Button
                  variant="contained"
                  color="success"
                  startIcon={<CheckIcon />}
                  onClick={(e) => {
                    e.stopPropagation();
                    openConfirmDialog(detailOrder, "PAID");
                  }}
                  sx={{ textTransform: "none", fontWeight: 600 }}
                >
                  {t("admin.orders.activate")}
                </Button>
                <Button
                  variant="outlined"
                  color="error"
                  startIcon={<CloseIcon />}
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
            <Button onClick={() => setDialogOpen(false)} disabled={actionLoading}>
              {t("admin.orders.dialogBack")}
            </Button>
            <Button
              onClick={handleConfirmAction}
              variant="contained"
              color={dialogType === "PAID" ? "success" : "error"}
              disabled={actionLoading}
              autoFocus
            >
              {actionLoading
                ? t("admin.orders.processing")
                : dialogType === "PAID"
                  ? t("admin.orders.dialogConfirmActivate")
                  : t("admin.orders.dialogConfirmCancel")}
            </Button>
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
