"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import { AlertCircleIcon, CreditCardIcon } from "@/components/icons";
import ModernPageContainer from "@/components/ModernPageContainer";
import ModernPageHeader from "@/components/ModernPageHeader";
import ModernAlert from "@/components/ModernAlert";
import ModernMarginRow from "@/components/ModernMarginRow";
import ModernStubCard from "@/components/ModernStubCard";
import PaymentOutcome, { type OutcomeStatus } from "@/components/PaymentOutcome";
import { useTranslation } from "@/contexts/LocaleContext";
import { useAuth } from "@/contexts/AuthContext";
import { authClient } from "@/lib/auth-client";
import { formatVnd } from "@/utils/format";
import ModernCopyButton from "@/components/ModernCopyButton";

interface OrderData {
  id: string;
  orderCode: string;
  planKey: string;
  interval?: string | null;
  amount: number;
  originalAmount?: number | null;
  discountAmount?: number;
  provider: string;
  status: string;
  expiresAt: string | null;
}

export default function OrderView() {
  const { t, locale } = useTranslation();
  const { user } = useAuth();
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
        const res = await fetch(`/api/payments/orders/${paramId}/status`);
        if (res.ok) {
          const json = await res.json();
          if (json.success) {
            const detailsRes = await fetch(`/api/payments/orders/by-id/${paramId}`);
            let detailsJson;
            if (detailsRes.ok) {
              detailsJson = await detailsRes.json();
            }

            if (detailsJson?.success) {
              setOrder(detailsJson.data);
              setStatus(detailsJson.data.status);
            } else {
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
      if (document.hidden) return;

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

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        checkStatus();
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
      <ModernPageContainer tier="reading">
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress />
        </Box>
      </ModernPageContainer>
    );
  }

  if (errorMsg || !order) {
    return (
      <ModernPageContainer tier="reading">
        <Box sx={{ maxWidth: 680, mx: "auto", textAlign: "center", py: 4 }}>
          <AlertCircleIcon size={60} sx={{ color: "error.main", mb: 2 }} />
          <Typography variant="h5" sx={{ fontWeight: 700, mb: 2 }}>
            {t("payment.order.errorTitle")}
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 4 }}>
            {errorMsg || t("payment.order.errorGeneric")}
          </Typography>
          <Button href="/pricing" variant="contained" startIcon={<CreditCardIcon size={18} />}>
            {t("payment.order.viewPlans")}
          </Button>
        </Box>
      </ModernPageContainer>
    );
  }

  if (status !== "PENDING") {
    return (
      <ModernPageContainer tier="reading">
        <ModernPageHeader
          breadcrumbs={[
            { label: t("common.home"), href: "/" },
            { label: t("account.tabs.payment"), href: "/account/subscription" },
            { label: t("payment.order.title") },
          ]}
          title={t("payment.order.title")}
          subtitle={t("payment.order.description")}
        />
        <Box sx={{ mt: 3 }}>
          <PaymentOutcome
            status={status as OutcomeStatus}
            order={{
              orderCode: order.orderCode,
              planKey: order.planKey,
              interval: order.interval,
              amount: order.amount,
              provider: order.provider,
              expiresAt: order.expiresAt,
            }}
            role={user?.role ?? null}
          />
        </Box>
      </ModernPageContainer>
    );
  }

  const qrUrl = `https://img.vietqr.io/image/vcb-1033229653-qr_only.png?amount=${order.amount}&addInfo=${order.orderCode}`;

  return (
    <ModernPageContainer tier="reading">
      <ModernPageHeader
        breadcrumbs={[
          { label: t("common.home"), href: "/" },
          { label: t("account.tabs.payment"), href: "/account/subscription" },
          { label: t("payment.order.title") },
        ]}
        title={t("payment.order.title")}
        subtitle={t("payment.order.description")}
      />
      <Box sx={{ mt: 3, maxWidth: 880, mx: "auto" }}>
        <ModernAlert severity="info" sx={{ width: "100%", mb: 3 }}>
          {t("payment.order.infoAlert")}
        </ModernAlert>
        <ModernStubCard
          tone="foil"
          plan={order.planKey === "ultra" ? "ultra" : "premium"}
          stubWidth={300}
          stub={
            <Stack spacing={2} sx={{ alignItems: "center", width: "100%", my: "auto" }}>
              <Box
                component="img"
                src={qrUrl}
                alt="VietQR"
                sx={{
                  width: 200,
                  height: 200,
                  borderRadius: "var(--lh-radius-md)",
                  bgcolor: "common.white",
                  p: 1,
                  display: "block",
                  mx: "auto",
                }}
              />
              <Box sx={{ textAlign: "center" }}>
                <Typography
                  variant="caption"
                  sx={{ opacity: 0.85, display: "block", fontWeight: 600 }}
                >
                  {t("payment.order.amount")}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 800, fontFamily: "var(--font-mono)" }}>
                  {formatVnd(order.amount, locale)}
                </Typography>
              </Box>
            </Stack>
          }
        >
          <Stack spacing={0}>
            <ModernMarginRow margin={t("payment.order.bank")}>
              <Typography sx={{ fontWeight: 600 }}>Vietcombank (VCB)</Typography>
            </ModernMarginRow>

            <ModernMarginRow
              margin={t("payment.order.accountNumber")}
              action={<ModernCopyButton value="1033229653" label={t("common.copy")} />}
            >
              <Typography sx={{ fontWeight: 700, fontFamily: "var(--font-mono)" }}>
                1033229653
              </Typography>
            </ModernMarginRow>

            <ModernMarginRow
              margin={t("payment.order.amount")}
              action={<ModernCopyButton value={String(order.amount)} label={t("common.copy")} />}
            >
              <Stack spacing={0.5}>
                <Typography sx={{ fontWeight: 700, fontFamily: "var(--font-mono)" }}>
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
            </ModernMarginRow>

            <ModernMarginRow
              margin={t("payment.order.note")}
              action={<ModernCopyButton value={order.orderCode} label={t("common.copy")} />}
            >
              <Typography sx={{ fontWeight: 700, fontFamily: "var(--font-mono)" }}>
                {order.orderCode}
              </Typography>
            </ModernMarginRow>

            <ModernMarginRow margin={t("payment.result.plan")}>
              <Typography sx={{ fontWeight: 600 }}>{order.planKey.toUpperCase()}</Typography>
            </ModernMarginRow>

            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, pt: 2.5, px: 1 }}>
              <CircularProgress size={16} thickness={5} />
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                {t("payment.order.waiting")}
              </Typography>
            </Box>
          </Stack>
        </ModernStubCard>
      </Box>
    </ModernPageContainer>
  );
}
