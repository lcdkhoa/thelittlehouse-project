"use client";

import { useState, useEffect } from "react";
import { Box, Card, CardContent, Paper, Stack, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
import { CreditCardIcon, CrownIcon } from "@/components/icons";
import OrderStatusChip from "@/components/OrderStatusChip";
import PlanIcon from "@/components/PlanIcon";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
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
  tierExpiresAt: string | null;
  orders: OrderData[];
}

export default function PaymentSection({ userTier, tierExpiresAt, orders }: PaymentSectionProps) {
  const { t, locale } = useTranslation();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const remainingDays = () => {
    if (!mounted || !tierExpiresAt) return 0;
    const ms = new Date(tierExpiresAt).getTime() - Date.now();
    return ms <= 0 ? 0 : Math.floor(ms / 86400000);
  };

  // Guarded by `mounted` to avoid a server/client hydration mismatch on dates.
  const formatOrderDate = (isoString: string) =>
    mounted ? formatDate(isoString, locale, { withTime: true }) : "";

  const daysLeft = remainingDays();
  const isUltra = userTier === "ultra";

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
      {/* Tier status card */}
      <Card variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px` }}>
        <CardContent sx={{ p: 4 }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={3}
            sx={{ justifyContent: "space-between", alignItems: "center" }}
          >
            <Stack direction="row" spacing={2.5} sx={{ alignItems: "center" }}>
              <Box
                sx={{
                  p: 2,
                  borderRadius: `${tokens.radius.sm}px`,
                  bgcolor: isUltra ? "warning.50" : "neutral.50",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isUltra ? (
                  <CrownIcon size={40} sx={{ color: "warning.main" }} />
                ) : (
                  <PlanIcon tier={userTier} size={40} />
                )}
              </Box>
              <Stack spacing={0.5}>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ textTransform: "uppercase", fontWeight: 700 }}
                >
                  {t("account.payment.title")}
                </Typography>
                <Typography
                  variant="h5"
                  sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}
                >
                  {userTier.toUpperCase()}
                </Typography>
                {mounted && userTier !== "free" && tierExpiresAt && (
                  <Typography variant="body2" color="text.secondary">
                    {t("account.payment.expiresOn", {
                      date: formatDate(tierExpiresAt, locale),
                    })}{" "}
                    ({t("account.payment.daysLeft", { n: daysLeft })})
                  </Typography>
                )}
              </Stack>
            </Stack>
            <ModernButton
              buttonVariant="primary"
              href="/pricing"
              sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px` }}
            >
              {userTier === "free"
                ? t("account.payment.upgradeNow")
                : t("account.payment.changePlan")}
            </ModernButton>
          </Stack>
        </CardContent>
      </Card>

      {/* History table */}
      <Typography variant="h6" sx={{ fontWeight: 700, mb: -2 }}>
        {t("account.payment.historyTitle")}
      </Typography>

      {orders.length === 0 ? (
        <Paper
          variant="outlined"
          sx={{
            p: 6,
            borderRadius: `${tokens.radius.md}px`,
            textAlign: "center",
          }}
        >
          <Stack spacing={2} sx={{ alignItems: "center" }}>
            <CreditCardIcon size={48} sx={{ color: "text.secondary" }} />
            <Typography variant="body1" color="text.secondary" sx={{ fontWeight: 500 }}>
              {t("account.payment.noOrders")}
            </Typography>
          </Stack>
        </Paper>
      ) : (
        <ModernTable<OrderData> columns={orderColumns} data={orders} rowKey="id" />
      )}
    </Stack>
  );
}
