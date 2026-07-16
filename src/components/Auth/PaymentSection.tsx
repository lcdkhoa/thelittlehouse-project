"use client";

import { useState, useEffect } from "react";
import { Box, Stack } from "@mui/material";
import ModernPanel from "@/components/ModernPanel";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
import OrderStatusChip from "@/components/OrderStatusChip";
import PlanBenefits, { type PlanBenefit } from "@/components/Auth/PlanBenefits";
import SubscriptionStatusCard from "@/components/Auth/SubscriptionStatusCard";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate, formatVnd } from "@/utils/format";

interface OrderData {
  id: string;
  orderCode: string;
  planKey: string;
  interval: string;
  amount: number;
  provider: string;
  status: string;
  createdAt: string;
}

interface PaymentSectionProps {
  userTier: string;
  tierStartedAt: string | null;
  tierExpiresAt: string | null;
  benefits: PlanBenefit[];
  orders: OrderData[];
}

export default function PaymentSection({
  userTier,
  tierStartedAt,
  tierExpiresAt,
  benefits,
  orders,
}: PaymentSectionProps) {
  const { t, locale } = useTranslation();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Guarded by `mounted` to avoid a server/client hydration mismatch on dates.
  const formatOrderDate = (isoString: string) =>
    mounted ? formatDate(isoString, locale, { withTime: true }) : "";

  // Order-history columns (fixed 10-row list → no pagination). Custom cells via
  // renderFn keep the mono order code, uppercase plan, right-aligned amount, and
  // status chip.
  const orderColumns: ModernTableColumn<OrderData>[] = [
    {
      key: "createdAt",
      title: t("account.payment.colDate"),
      renderFn: (o) => formatOrderDate(o.createdAt),
    },
    {
      key: "orderCode",
      title: t("account.payment.colCode"),
      renderFn: (o) => (
        <Box component="span" sx={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>
          {o.orderCode}
        </Box>
      ),
    },
    {
      key: "planKey",
      title: t("account.payment.colPlan"),
      renderFn: (o) => (
        <Box component="span" sx={{ fontWeight: 600 }}>
          {o.planKey.toUpperCase()}
        </Box>
      ),
    },
    {
      key: "amount",
      title: t("account.payment.colAmount"),
      align: "right",
      renderFn: (o) => (
        <Box component="span" sx={{ fontWeight: 600 }}>
          {formatVnd(o.amount, locale)}
        </Box>
      ),
    },
    {
      key: "provider",
      title: t("account.payment.colProvider"),
      renderFn: (o) => o.provider,
    },
    {
      key: "status",
      title: t("account.payment.colStatus"),
      renderFn: (o) => <OrderStatusChip status={o.status} />,
    },
  ];

  return (
    <Stack spacing={4}>
      <SubscriptionStatusCard
        tier={userTier}
        tierStartedAt={tierStartedAt}
        tierExpiresAt={tierExpiresAt}
      />

      <PlanBenefits tier={userTier} benefits={benefits} />

      {/* History table — grounded in a panel (D-189). */}
      <ModernPanel
        title={t("account.payment.historyTitle")}
        count={orders.length || undefined}
        bodyPadding={false}
      >
        <ModernTable<OrderData>
          columns={orderColumns}
          data={orders}
          rowKey="id"
          flush
          emptyMessage={t("account.payment.noOrders")}
        />
      </ModernPanel>
    </Stack>
  );
}
