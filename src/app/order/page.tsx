"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box, Button, CircularProgress, Paper, Stack, Typography, Divider } from "@mui/material";
import { AlertCircleIcon, CheckCircleIcon } from "@/components/icons";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ModernAlert from "@/components/ModernAlert";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";
import { formatVnd } from "@/utils/format";
import ModernCopyButton from "@/components/Buttons/ModernCopyButton";

interface OrderData {
  id: string;
  orderCode: string;
  planKey: string;
  amount: number;
  originalAmount?: number | null;
  discountAmount?: number;
  provider: string;
  status: string;
  expiresAt: string | null; // null for VietQR (no auto-expiry)
}

function OrderDetailInner() {
  const { t, locale } = useTranslation();
  const searchParams = useSearchParams();
  const router = useRouter();

  const paramId = searchParams.get("id");

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderData | null>(null);
  const [status, setStatus] = useState<string>("PENDING");

  useEffect(() => {
    if (!paramId) {
      setErrorMsg(t("payment.order.notFound"));
      setLoading(false);
      return;
    }

    const fetchOrder = async () => {
      try {
        // First check status by orderCode (which is the user's preference)
        const res = await fetch(`/api/payments/orders/${paramId}/status`);
        if (res.ok) {
          const json = await res.json();
          if (json.success) {
            // If it exists, retrieve details using the status response metadata
            // or query by ID as fallback.
            const detailsRes = await fetch(`/api/payments/orders/by-id/${paramId}`);
            let detailsJson;
            if (detailsRes.ok) {
              detailsJson = await detailsRes.json();
            }

            if (detailsJson?.success) {
              setOrder(detailsJson.data);
              setStatus(detailsJson.data.status);
            } else {
              // Fallback snapshot from status check
              setOrder({
                id: "",
                orderCode: paramId,
                planKey: json.data.planKey,
                amount: json.data.amount,
                provider: json.data.provider,
                status: json.data.status,
                expiresAt: json.data.expiresAt ?? null,
              });
              setStatus(json.data.status);
            }
            setLoading(false);
            return;
          }
        }

        // Fallback: If status check fails by code, try fetching directly by CUID order ID
        const resId = await fetch(`/api/payments/orders/by-id/${paramId}`);
        if (resId.ok) {
          const jsonId = await resId.json();
          if (jsonId.success) {
            setOrder(jsonId.data);
            setStatus(jsonId.data.status);
            setLoading(false);
            return;
          }
        }

        setErrorMsg(t("payment.order.unauthorized"));
      } catch (err) {
        console.error("Error fetching order:", err);
        setErrorMsg(t("payment.order.errorGeneric"));
      } finally {
        setLoading(false);
      }
    };

    fetchOrder();
  }, [paramId, t]);

  // Polling Status Logic
  useEffect(() => {
    if (!order || status !== "PENDING") return;

    const maxPollDuration = 15 * 60 * 1000; // 15 mins
    const pollIntervalTime = 5000; // 5 seconds
    const startTime = Date.now();

    const checkStatus = async () => {
      if (document.hidden) return; // Skip polling if page is invisible

      if (Date.now() - startTime > maxPollDuration) {
        setStatus("EXPIRED");
        clearInterval(intervalId);
        return;
      }

      try {
        const code = order.orderCode;
        const res = await fetch(`/api/payments/orders/${code}/status`);
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data.status !== "PENDING") {
            setStatus(json.data.status);
            clearInterval(intervalId);

            if (json.data.status === "PAID") {
              try {
                if (typeof BroadcastChannel !== "undefined") {
                  const bc = new BroadcastChannel("subscription-updated");
                  bc.postMessage({ type: "tier-changed" });
                  bc.close();
                }
              } catch {
                // ignore
              }

              // Refresh Better Auth session
              authClient
                .getSession({ fetchOptions: { cache: "no-store" } })
                .then(() => router.refresh())
                .catch(() => router.refresh());
            }
          }
        }
      } catch (err) {
        console.error("Polling error:", err);
      }
    };

    const intervalId = setInterval(checkStatus, pollIntervalTime);

    // Handle Page visibility changes
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        checkStatus(); // Poll immediately when page is active again
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [order, status, router]);

  if (loading) {
    return (
      <PageContainer tier="reading">
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress />
        </Box>
      </PageContainer>
    );
  }

  if (errorMsg || !order) {
    return (
      <PageContainer tier="reading">
        <Paper sx={{ p: 4, textAlign: "center", borderRadius: 3 }}>
          <AlertCircleIcon size={60} sx={{ color: "error.main", mb: 2 }} />
          <Typography variant="h5" sx={{ fontWeight: 700, mb: 2 }}>
            {t("payment.order.errorTitle")}
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 4 }}>
            {errorMsg || t("payment.order.errorGeneric")}
          </Typography>
          <Button href="/pricing" variant="contained">
            {t("payment.order.viewPlans")}
          </Button>
        </Paper>
      </PageContainer>
    );
  }

  const isPaid = status === "PAID";
  const isPending = status === "PENDING";
  const isFailed = ["FAILED", "EXPIRED", "CANCELED"].includes(status);

  return (
    <PageContainer tier="reading">
      <PageHeader
        breadcrumbs={[
          { label: t("common.home"), href: "/" },
          { label: t("account.tabs.payment"), href: "/account/subscription" },
          { label: t("payment.order.title") },
        ]}
        title={t("payment.order.title")}
        subtitle={isPending ? t("payment.order.description") : undefined}
      />
      <Paper
        elevation={0}
        sx={{
          py: { xs: 4, md: 6 },
          px: { xs: 3, md: 7 },
          maxWidth: 860,
          mx: "auto",
          borderRadius: 4,
          border: "1px solid",
          borderColor: "divider",
          backgroundColor: "background.paper",
          boxShadow: "0 8px 30px rgba(0, 0, 0, 0.02)",
        }}
      >
        {isPending && (
          <Stack spacing={4} sx={{ width: "100%" }}>
            {/* 1. Alert is placed at the very top */}
            <ModernAlert severity="info" sx={{ width: "100%", m: 0 }}>
              {t("payment.order.infoAlert")}
            </ModernAlert>

            {/* 2. Horizontal layout: QR Card on left, Details on right */}
            <Stack
              direction={{ xs: "column", md: "row" }}
              sx={{
                width: "100%",
                alignItems: { xs: "center", md: "stretch" },
                justifyContent: "center",
              }}
            >
              {/* QR Image Box */}
              <Box
                sx={{
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 3,
                  backgroundColor: "#fff",
                  boxShadow: "0 10px 30px rgba(0,0,0,0.03)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  width: { xs: "100%", md: 328 },
                  flexShrink: 0,
                }}
              >
                <Box
                  component="img"
                  src={`https://img.vietqr.io/image/vcb-1033229653-qr_only.png?amount=${order.amount}&addInfo=${order.orderCode}`}
                  alt="VietQR Payment Code"
                  sx={{ width: 280, height: 280, objectFit: "contain" }}
                />
              </Box>

              {/* Transfer Details Panel */}
              <Stack spacing={1} sx={{ flex: 1, width: "100%", justifyContent: "space-between" }}>
                {/* Row 1: Ngân hàng */}
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    py: 1.5,
                    px: 2.5,
                  }}
                >
                  <Stack spacing={0.5}>
                    <Typography
                      color="text.secondary"
                      variant="caption"
                      sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}
                    >
                      {t("payment.order.bank")}
                    </Typography>
                    <Typography sx={{ fontWeight: 700, fontSize: "var(--lh-text-lg)" }}>
                      Vietcombank (VCB)
                    </Typography>
                  </Stack>
                </Box>

                {/* Row 2: Số tài khoản */}
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    py: 1.5,
                    px: 2.5,
                    "&:hover .copy-btn": {
                      opacity: 1,
                      visibility: "visible",
                    },
                  }}
                >
                  <Stack spacing={0.5}>
                    <Typography
                      color="text.secondary"
                      variant="caption"
                      sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}
                    >
                      {t("payment.order.accountNumber")}
                    </Typography>
                    <Typography
                      sx={{
                        fontWeight: 700,
                        fontFamily: "var(--font-mono)",
                        fontSize: "var(--lh-text-lg)",
                      }}
                    >
                      1033229653
                    </Typography>
                  </Stack>
                  <ModernCopyButton
                    value="1033229653"
                    className="copy-btn"
                    sx={{
                      opacity: 0,
                      visibility: "hidden",
                      transition: "opacity 0.2s, visibility 0.2s",
                    }}
                  />
                </Box>

                {/* Row 3: Số tiền chuyển */}
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    py: 1.5,
                    px: 2.5,
                    "&:hover .copy-btn": {
                      opacity: 1,
                      visibility: "visible",
                    },
                  }}
                >
                  <Stack spacing={0.5}>
                    <Typography
                      color="text.secondary"
                      variant="caption"
                      sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}
                    >
                      {t("payment.order.amount")}
                    </Typography>
                    <Typography sx={{ fontWeight: 800, color: "primary.main", fontSize: "1.1rem" }}>
                      {formatVnd(order.amount, locale)}
                    </Typography>
                    {(order.discountAmount ?? 0) > 0 && order.originalAmount != null && (
                      <Typography variant="caption" sx={{ color: "success.main", fontWeight: 600 }}>
                        {t("payment.order.discountApplied", {
                          amount: formatVnd(order.discountAmount ?? 0, locale),
                          original: formatVnd(order.originalAmount, locale),
                        })}
                      </Typography>
                    )}
                  </Stack>
                  <ModernCopyButton
                    value={order.amount.toString()}
                    className="copy-btn"
                    sx={{
                      opacity: 0,
                      visibility: "hidden",
                      transition: "opacity 0.2s, visibility 0.2s",
                    }}
                  />
                </Box>

                {/* Row 4: Nội dung ghi chú */}
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    py: 1.5,
                    px: 2.5,
                    "&:hover .copy-btn": {
                      opacity: 1,
                      visibility: "visible",
                    },
                  }}
                >
                  <Stack spacing={0.5} sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      color="text.secondary"
                      variant="caption"
                      sx={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}
                    >
                      {t("payment.order.note")}
                    </Typography>
                    <Box sx={{ display: "inline-flex", alignSelf: "flex-start", mt: 0.5 }}>
                      <Typography
                        sx={{
                          fontWeight: 800,
                          fontFamily: "var(--font-mono)",
                          backgroundColor: "grey.200",
                          px: 1.5,
                          py: 0.5,
                          borderRadius: "6px",
                          fontSize: "0.95rem",
                        }}
                      >
                        {order.orderCode}
                      </Typography>
                    </Box>
                  </Stack>
                  <ModernCopyButton
                    value={order.orderCode}
                    className="copy-btn"
                    sx={{
                      opacity: 0,
                      visibility: "hidden",
                      transition: "opacity 0.2s, visibility 0.2s",
                    }}
                  />
                </Box>
              </Stack>
            </Stack>

            <Divider />

            {/* 3. Waiting transaction spinner at the very bottom center */}
            <Stack
              direction="row"
              spacing={2}
              sx={{ alignItems: "center", justifyContent: "center", py: 1 }}
            >
              <CircularProgress size={20} thickness={5} />
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                {t("payment.order.waiting")}
              </Typography>
            </Stack>
          </Stack>
        )}

        {isPaid && (
          <Stack spacing={4} sx={{ alignItems: "center", textAlign: "center", py: 4 }}>
            <Box
              sx={{
                width: 80,
                height: 80,
                borderRadius: "50%",
                backgroundColor: "success.50",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CheckCircleIcon size={56} sx={{ color: "success.main" }} />
            </Box>
            <Stack spacing={1}>
              <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}>
                {t("payment.order.successTitle")}
              </Typography>
              <Typography variant="body1" color="text.secondary">
                {t("payment.order.successBody", { plan: order.planKey.toUpperCase() })}
              </Typography>
            </Stack>
            <Button href="/account" variant="contained" size="large" sx={{ px: 4 }}>
              {t("payment.order.backToAccount")}
            </Button>
          </Stack>
        )}

        {isFailed && (
          <Stack spacing={4} sx={{ alignItems: "center", textAlign: "center", py: 4 }}>
            <Box
              sx={{
                width: 80,
                height: 80,
                borderRadius: "50%",
                backgroundColor: "error.50",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AlertCircleIcon size={56} sx={{ color: "error.main" }} />
            </Box>
            <Stack spacing={1}>
              <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}>
                {t("payment.order.errorTitle")}
              </Typography>
              <Typography variant="body1" color="text.secondary">
                {t("payment.order.errorBody", { code: order.orderCode })}
              </Typography>
            </Stack>
            <Button href="/pricing" variant="contained" size="large" sx={{ px: 4 }}>
              {t("payment.order.viewPlans")}
            </Button>
          </Stack>
        )}
      </Paper>
    </PageContainer>
  );
}

export default function OrderPage() {
  return (
    <Suspense
      fallback={
        <PageContainer tier="reading">
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress />
          </Box>
        </PageContainer>
      }
    >
      <OrderDetailInner />
    </Suspense>
  );
}
