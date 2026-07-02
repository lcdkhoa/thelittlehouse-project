"use client";

import { Suspense, useEffect, useState, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box, Button, CircularProgress, Paper, Stack, Typography, Divider } from "@mui/material";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import ErrorOutlinedIcon from "@mui/icons-material/ErrorOutlined";
import PendingOutlinedIcon from "@mui/icons-material/PendingOutlined";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

interface OrderStatusData {
  status: string;
  planKey: string;
  amount: number;
  provider: string;
}

function PaymentResultInner() {
  const { t, locale } = useTranslation();
  const searchParams = useSearchParams();
  const router = useRouter();
  const bcp47 = locale === "en" ? "en-US" : "vi-VN";

  const orderCode =
    searchParams.get("orderCode") || searchParams.get("vnp_TxnRef") || searchParams.get("orderId");

  const [status, setStatus] = useState<
    "verifying" | "PAID" | "PENDING" | "FAILED" | "EXPIRED" | "CANCELED" | "unknown"
  >("verifying");
  const [orderData, setOrderData] = useState<OrderStatusData | null>(null);
  const [pollCount, setPollCount] = useState(0);

  const hasStartedPoll = useRef(false);

  useEffect(() => {
    if (!orderCode) {
      setStatus("unknown");
      return;
    }

    if (hasStartedPoll.current) return;
    hasStartedPoll.current = true;

    let count = 0;
    const maxPolls = 30;
    const intervalTime = 2000; // 2 seconds

    const pollStatus = async () => {
      try {
        const res = await fetch(`/api/payments/orders/${orderCode}/status`);
        if (!res.ok) {
          throw new Error("Failed to fetch status");
        }
        const json = await res.json();
        if (json.success && json.data) {
          const data = json.data as OrderStatusData;
          setOrderData(data);

          if (data.status === "PAID") {
            setStatus("PAID");

            // Tell other tabs to refresh their entitlement snapshot. The local
            // tab gets the same effect via router.refresh() below; this is just
            // so a sibling tab the user has open doesn't show the stale tier
            // until they switch to it.
            try {
              if (typeof BroadcastChannel !== "undefined") {
                new BroadcastChannel("subscription-updated").postMessage({
                  type: "tier-changed",
                });
              }
            } catch {
              // BroadcastChannel unavailable — fall back to focus refresh.
            }

            // Force refresh the Better Auth client session and reload server components (entitlements snapshot)
            authClient
              .getSession({ fetchOptions: { cache: "no-store" } })
              .then(() => {
                router.refresh();
              })
              .catch((err) => {
                console.error("Failed to refresh session on success:", err);
                router.refresh(); // Fallback: still refresh router
              });

            return true; // Stop polling
          } else if (
            data.status === "FAILED" ||
            data.status === "EXPIRED" ||
            data.status === "CANCELED"
          ) {
            setStatus(data.status as "FAILED" | "EXPIRED" | "CANCELED");
            return true; // Stop polling
          }
        }
      } catch (err) {
        console.error("Error polling order status:", err);
      }

      count++;
      setPollCount(count);

      if (count >= maxPolls) {
        setStatus("PENDING");
        return true; // Stop polling (timeout)
      }
      return false; // Continue polling
    };

    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;

    // First immediate check, then poll on an interval until a terminal state.
    // The interval and cancel flag live in effect scope so the effect returns a
    // real cleanup — previously the cleanup was returned from the .then callback
    // and discarded, leaving the poller running (and calling setState) after the
    // component unmounted.
    pollStatus().then((shouldStop) => {
      if (cancelled || shouldStop) return;
      timer = setInterval(async () => {
        if (document.hidden) return; // don't poll a backgrounded tab
        const shouldStopTimer = await pollStatus();
        if (shouldStopTimer && timer) clearInterval(timer);
      }, intervalTime);
    });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [orderCode, router]);

  // Render helpers
  const isPaid = status === "PAID";
  const isFailed = ["FAILED", "EXPIRED", "CANCELED"].includes(status);
  const isPending = status === "PENDING";
  const isVerifying = status === "verifying";
  const isUnknown = status === "unknown";

  return (
    <PageContainer tier="reading">
      <PageHeader title={t("payment.result.title")} />
      <Paper
        elevation={0}
        sx={{
          p: { xs: 4, md: 6 },
          borderRadius: 3,
          border: "1px solid",
          borderColor: "divider",
          textAlign: "center",
          backgroundColor: "background.paper",
          boxShadow: (theme) => theme.shadows[1],
        }}
      >
        <Stack spacing={4} sx={{ alignItems: "center" }}>
          {/* Header Icon & Status Color */}
          {isVerifying && (
            <CircularProgress size={64} thickness={4} sx={{ color: "primary.main" }} />
          )}

          {isPaid && (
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
              <CheckCircleOutlinedIcon sx={{ fontSize: 56, color: "success.main" }} />
            </Box>
          )}

          {isFailed && (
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
              <ErrorOutlinedIcon sx={{ fontSize: 56, color: "error.main" }} />
            </Box>
          )}

          {(isPending || isUnknown) && (
            <Box
              sx={{
                width: 80,
                height: 80,
                borderRadius: "50%",
                backgroundColor: "warning.50",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PendingOutlinedIcon sx={{ fontSize: 56, color: "warning.main" }} />
            </Box>
          )}

          {/* Title & Body */}
          <Stack spacing={1}>
            <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}>
              {isVerifying && t("payment.result.verifying")}
              {isPaid && t("payment.result.successTitle")}
              {isFailed && t("payment.result.failureTitle")}
              {isPending && t("payment.result.pendingTitle")}
              {isUnknown && t("payment.result.pendingTitle")}
            </Typography>

            <Typography variant="body1" color="text.secondary">
              {isVerifying && `${t("common.processing")} (${pollCount}/30)`}
              {isPaid && t("payment.result.successBody")}
              {isFailed && t("payment.result.failureBody")}
              {isPending && t("payment.result.pendingBody")}
              {isUnknown && t("payment.result.pendingBody")}
            </Typography>
          </Stack>

          {/* Order Details */}
          {orderCode && (
            <Box sx={{ width: "100%", mt: 2 }}>
              <Divider sx={{ mb: 3 }} />
              <Stack spacing={2} sx={{ textAlign: "left", width: "100%" }}>
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <Typography variant="body2" color="text.secondary">
                    {t("payment.result.orderCode")}
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: 600, fontFamily: "var(--font-mono)" }}
                  >
                    {orderCode}
                  </Typography>
                </Box>

                {orderData && (
                  <>
                    <Box
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        {t("payment.result.plan")}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {orderData.planKey.toUpperCase()}
                      </Typography>
                    </Box>

                    <Box
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        {t("payment.result.amount")}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {orderData.amount.toLocaleString(bcp47)} ₫
                      </Typography>
                    </Box>

                    <Box
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        {t("payment.result.provider")}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {orderData.provider}
                      </Typography>
                    </Box>

                    <Box
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <Typography variant="body2" color="text.secondary">
                        {t("payment.result.status")}
                      </Typography>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 700,
                          color: isPaid ? "success.main" : isFailed ? "error.main" : "warning.main",
                        }}
                      >
                        {status}
                      </Typography>
                    </Box>
                  </>
                )}
              </Stack>
              <Divider sx={{ mt: 3 }} />
            </Box>
          )}

          {/* Action Buttons */}
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            sx={{ width: "100%", justifyContent: "center", pt: 2 }}
          >
            <Button
              href="/account"
              variant="contained"
              disabled={isVerifying}
              sx={{
                px: 4,
                py: 1.2,
                textTransform: "none",
                fontWeight: 600,
              }}
            >
              {t("payment.result.backToAccount")}
            </Button>
            {(isFailed || isPending || isUnknown) && (
              <Button
                href="/pricing"
                variant="outlined"
                disabled={isVerifying}
                sx={{
                  px: 4,
                  py: 1.2,
                  textTransform: "none",
                  fontWeight: 600,
                }}
              >
                {t("payment.result.viewPlans")}
              </Button>
            )}
          </Stack>
        </Stack>
      </Paper>
    </PageContainer>
  );
}

export default function PaymentResultPage() {
  return (
    <Suspense fallback={null}>
      <PaymentResultInner />
    </Suspense>
  );
}
