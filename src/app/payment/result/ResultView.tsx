"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Box } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import PaymentOutcome, { type OutcomeOrder, type OutcomeStatus } from "@/components/PaymentOutcome";
import { useTranslation } from "@/contexts/LocaleContext";
import { useAuth } from "@/contexts/AuthContext";
import { authClient } from "@/lib/auth-client";

interface OrderStatusData {
  status: string;
  planKey: string;
  amount: number;
  provider: string;
}

export default function ResultView() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();

  const orderCode =
    searchParams.get("orderCode") || searchParams.get("vnp_TxnRef") || searchParams.get("orderId");

  const [status, setStatus] = useState<OutcomeStatus>("verifying");
  const [orderData, setOrderData] = useState<OrderStatusData | null>(null);
  const [pollCount, setPollCount] = useState(0);

  useEffect(() => {
    if (!orderCode) {
      setStatus("unknown");
      return;
    }

    let count = 0;
    const maxPolls = 30;
    const intervalTime = 2000;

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

            try {
              if (typeof BroadcastChannel !== "undefined") {
                new BroadcastChannel("subscription-updated").postMessage({
                  type: "tier-changed",
                });
              }
            } catch {
              // ignore
            }

            authClient
              .getSession({ fetchOptions: { cache: "no-store" } })
              .then(() => {
                router.refresh();
              })
              .catch((err) => {
                console.error("Failed to refresh session on success:", err);
                router.refresh();
              });

            return true;
          } else if (
            data.status === "FAILED" ||
            data.status === "EXPIRED" ||
            data.status === "CANCELED"
          ) {
            setStatus(data.status as OutcomeStatus);
            return true;
          }
        }
      } catch (err) {
        console.error("Error polling order status:", err);
      }

      count++;
      setPollCount(count);

      if (count >= maxPolls) {
        setStatus("PENDING");
        return true;
      }
      return false;
    };

    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;

    pollStatus().then((shouldStop) => {
      if (cancelled || shouldStop) return;
      timer = setInterval(async () => {
        if (document.hidden) return;
        const shouldStopTimer = await pollStatus();
        if (shouldStopTimer && timer) clearInterval(timer);
      }, intervalTime);
    });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [orderCode, router]);

  const outcomeOrder: OutcomeOrder | null = orderData
    ? {
        orderCode: orderCode || "",
        planKey: orderData.planKey,
        amount: orderData.amount,
        provider: orderData.provider,
      }
    : orderCode
      ? {
          orderCode,
          planKey: "premium",
          amount: 0,
          provider: "VIETQR",
        }
      : null;

  return (
    <PageContainer tier="reading">
      <PageHeader
        breadcrumbs={[
          { label: t("common.home"), href: "/" },
          { label: t("account.tabs.payment"), href: "/account/subscription" },
          { label: t("payment.result.title") },
        ]}
        title={t("payment.result.title")}
      />
      <Box sx={{ mt: 3 }}>
        <PaymentOutcome
          status={status}
          order={outcomeOrder}
          pollCount={pollCount}
          role={user?.role ?? null}
        />
      </Box>
    </PageContainer>
  );
}
