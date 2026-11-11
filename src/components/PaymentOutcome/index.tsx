"use client";

import Link from "next/link";
import { Box, Button, Typography } from "@mui/material";
import {
  CheckIcon,
  CreditCardIcon,
  HomeIcon,
  HourglassIcon,
  RotateRightIcon,
  XIcon,
} from "@/components/icons";
import MarginRow from "@/components/MarginRow";
import StubCard from "@/components/StubCard";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate, formatVnd } from "@/utils/format";

export type OutcomeStatus =
  "PAID" | "PENDING" | "FAILED" | "EXPIRED" | "CANCELED" | "verifying" | "unknown";

export interface OutcomeOrder {
  orderCode: string;
  planKey: string;
  interval?: string | null;
  amount: number;
  provider: string;
  expiresAt?: string | null;
}

export interface PaymentOutcomeProps {
  status: OutcomeStatus;
  order: OutcomeOrder | null;
  pollCount?: number;
  role: "student" | "teacher" | "admin" | null;
}

export default function PaymentOutcome({
  status,
  order,
  pollCount = 0,
  role,
}: PaymentOutcomeProps) {
  const { t, locale } = useTranslation();

  const isPaid = status === "PAID";
  const isFailed = status === "FAILED" || status === "EXPIRED" || status === "CANCELED";
  const isPendingOrVerifying = !isPaid && !isFailed;

  const intervalLabel = order?.interval
    ? (() => {
        switch (order.interval) {
          case "MONTH":
            return t("pricing.interval.MONTH");
          case "QUARTER":
            return t("pricing.interval.QUARTER");
          case "YEAR":
            return t("pricing.interval.YEAR");
          default:
            return order.interval;
        }
      })()
    : null;

  return (
    <Box sx={{ maxWidth: 680, mx: "auto", textAlign: "center", py: 2 }}>
      {/* Stamp */}
      {isPaid && (
        <Box
          sx={{
            width: 76,
            height: 76,
            borderRadius: "50%",
            mx: "auto",
            mb: 2,
            display: "grid",
            placeItems: "center",
            border: "2.5px solid",
            borderColor: "success.main",
            color: "success.main",
            transform: "rotate(-8deg)",
          }}
        >
          <CheckIcon size={34} />
        </Box>
      )}

      {isPendingOrVerifying && (
        <Box
          sx={{
            width: 76,
            height: 76,
            borderRadius: "50%",
            mx: "auto",
            mb: 2,
            display: "grid",
            placeItems: "center",
            border: "2.5px solid",
            borderColor: "warning.main",
            color: "warning.main",
            transform: "rotate(-8deg)",
          }}
        >
          <HourglassIcon size={34} />
        </Box>
      )}

      {isFailed && (
        <Box
          sx={{
            width: 76,
            height: 76,
            borderRadius: "50%",
            mx: "auto",
            mb: 2,
            display: "grid",
            placeItems: "center",
            border: "2.5px solid",
            borderColor: "error.main",
            color: "error.main",
            transform: "rotate(-8deg)",
          }}
        >
          <XIcon size={34} />
        </Box>
      )}

      {/* Headings */}
      <Typography
        variant="h4"
        sx={{
          fontWeight: 800,
          fontFamily: "var(--font-display)",
          mb: 1,
        }}
      >
        {isPaid && t("payment.result.successTitle")}
        {isPendingOrVerifying &&
          (status === "verifying"
            ? t("payment.result.verifying")
            : t("payment.result.pendingTitle"))}
        {isFailed && t("payment.result.failureTitle")}
      </Typography>

      <Typography variant="body1" color="text.secondary" sx={{ mb: isFailed ? 0.5 : 3 }}>
        {isPaid && t("payment.result.successBody")}
        {isPendingOrVerifying &&
          (status === "verifying"
            ? `${t("common.processing")} (${pollCount}/30)`
            : t("payment.result.pendingBody"))}
        {isFailed && t("payment.result.failureBody")}
      </Typography>

      {isFailed && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          {t("payment.result.noCharge")}
        </Typography>
      )}

      {/* Receipt StubCard */}
      {order && (isPaid || isPendingOrVerifying) && (
        <Box sx={{ textAlign: "left", mb: 3 }}>
          <StubCard
            tone="plain"
            stub={
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  height: "100%",
                  gap: 2,
                }}
              >
                <Box>
                  <Typography
                    sx={{
                      fontSize: "var(--lh-text-xs)",
                      color: "text.secondary",
                      fontWeight: 600,
                      mb: 0.5,
                    }}
                  >
                    {t("payment.result.amount")}
                  </Typography>
                  <Typography
                    sx={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 800,
                      fontSize: "var(--lh-text-2xl)",
                    }}
                  >
                    {formatVnd(order.amount, locale)}
                  </Typography>
                </Box>

                {isPaid && (
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                    {role === "teacher" && (
                      <Button
                        component={Link}
                        href="/teach"
                        variant="contained"
                        startIcon={<HomeIcon size={18} />}
                        sx={{
                          py: 1,
                          fontWeight: 700,
                          borderRadius: "var(--lh-radius-md)",
                          textTransform: "none",
                        }}
                      >
                        {t("payment.result.goToday")}
                      </Button>
                    )}
                    <Button
                      component={Link}
                      href="/account/subscription"
                      variant={role === "teacher" ? "outlined" : "contained"}
                      startIcon={<CreditCardIcon size={18} />}
                      sx={{
                        py: 1,
                        fontWeight: 600,
                        borderRadius: "var(--lh-radius-md)",
                        textTransform: "none",
                      }}
                    >
                      {t("payment.result.viewMyPlan")}
                    </Button>
                  </Box>
                )}

                {isPendingOrVerifying && (
                  <Button
                    component={Link}
                    href="/account/subscription"
                    variant="outlined"
                    startIcon={<CreditCardIcon size={18} />}
                    sx={{
                      py: 1,
                      fontWeight: 600,
                      borderRadius: "var(--lh-radius-md)",
                      textTransform: "none",
                    }}
                  >
                    {t("payment.result.viewMyPlan")}
                  </Button>
                )}
              </Box>
            }
          >
            <MarginRow margin={t("payment.result.orderCode")}>
              <Typography sx={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>
                {order.orderCode}
              </Typography>
            </MarginRow>

            <MarginRow margin={t("payment.result.plan")}>
              <Typography sx={{ fontWeight: 600 }}>
                {order.planKey.toUpperCase()}
                {intervalLabel ? ` · ${intervalLabel}` : ""}
              </Typography>
            </MarginRow>

            <MarginRow margin={t("payment.result.provider")}>
              <Typography sx={{ fontWeight: 600 }}>{order.provider}</Typography>
            </MarginRow>

            {order.expiresAt && (
              <MarginRow margin={t("upgrade.validity")}>
                <Typography variant="body2">{formatDate(order.expiresAt, locale)}</Typography>
              </MarginRow>
            )}
          </StubCard>
        </Box>
      )}

      {/* Buttons for Failed */}
      {isFailed && (
        <Box sx={{ display: "flex", justifyContent: "center", gap: 2 }}>
          <Button
            component={Link}
            href="/pricing"
            variant="contained"
            startIcon={<RotateRightIcon size={18} />}
            sx={{
              py: 1.25,
              px: 3,
              fontWeight: 700,
              borderRadius: "var(--lh-radius-md)",
              textTransform: "none",
            }}
          >
            {t("payment.result.viewPlans")}
          </Button>
        </Box>
      )}
    </Box>
  );
}
