"use client";

import { useEffect, useState } from "react";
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
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Stack,
} from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import PageContainer from "@/components/PageContainer";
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

export default function AdminOrdersPage() {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const bcp47 = locale === "en" ? "en-US" : "vi-VN";
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <PageContainer tier="reading">
      <Box sx={{ py: 4 }}>
        <Typography variant="h4" sx={{ fontWeight: 800, mb: 4, fontFamily: "var(--font-display)" }}>
          {t("admin.orders.title")}
        </Typography>

        {error && (
          <Alert severity="error" sx={{ mb: 4 }}>
            {error}
          </Alert>
        )}

        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress />
          </Box>
        ) : (
          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: "8px" }}>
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
                {orders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                      {t("admin.orders.empty")}
                    </TableCell>
                  </TableRow>
                ) : (
                  orders.map((order) => (
                    <TableRow key={order.id}>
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
                              onClick={() => openConfirmDialog(order, "PAID")}
                              sx={{ textTransform: "none", fontWeight: 600 }}
                            >
                              {t("admin.orders.activate")}
                            </Button>
                            <Button
                              variant="outlined"
                              color="error"
                              size="small"
                              startIcon={<CloseIcon />}
                              onClick={() => openConfirmDialog(order, "CANCELED")}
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
      </Box>

      {/* Confirm Dialog */}
      <Dialog open={dialogOpen} onClose={() => !actionLoading && setDialogOpen(false)}>
        <DialogTitle sx={{ fontWeight: 700 }}>
          {dialogType === "PAID"
            ? t("admin.orders.confirmActivateTitle")
            : t("admin.orders.confirmCancelTitle")}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {dialogType === "PAID"
              ? t("admin.orders.confirmActivateBody", {
                  code: selectedOrder?.orderCode ?? "",
                  amount: selectedOrder ? selectedOrder.amount.toLocaleString(bcp47) : "",
                })
              : t("admin.orders.confirmCancelBody", {
                  code: selectedOrder?.orderCode ?? "",
                })}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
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
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
}
