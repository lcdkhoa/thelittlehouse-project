"use client";

import { useState, useEffect } from "react";
import CreditCardOutlinedIcon from "@mui/icons-material/CreditCardOutlined";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import DiamondOutlinedIcon from "@mui/icons-material/DiamondOutlined";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import {
  Box,
  Button,
  Card,
  CardContent,
  Paper,
  Stack,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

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
  const bcp47 = locale === "en" ? "en-US" : "vi-VN";
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const getPlanIcon = (tier: string) => {
    switch (tier) {
      case "free":
        return <SchoolOutlinedIcon sx={{ fontSize: 40, color: "text.secondary" }} />;
      case "premium":
        return <AutoAwesomeOutlinedIcon sx={{ fontSize: 40, color: "primary.main" }} />;
      case "ultra":
        return <DiamondOutlinedIcon sx={{ fontSize: 40, color: "secondary.main" }} />;
      default:
        return <SchoolOutlinedIcon sx={{ fontSize: 40, color: "text.secondary" }} />;
    }
  };

  const remainingDays = () => {
    if (!mounted || !tierExpiresAt) return 0;
    const ms = new Date(tierExpiresAt).getTime() - Date.now();
    return ms <= 0 ? 0 : Math.floor(ms / 86400000);
  };

  const formatOrderDate = (isoString: string) => {
    if (!mounted) return "";
    return new Date(isoString).toLocaleDateString(bcp47, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getStatusChipColor = (status: string) => {
    switch (status) {
      case "PAID":
        return "success";
      case "PENDING":
        return "warning";
      case "FAILED":
      case "EXPIRED":
      case "CANCELED":
        return "error";
      default:
        return "default";
    }
  };

  const daysLeft = remainingDays();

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
                  bgcolor: "neutral.50",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {getPlanIcon(userTier)}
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
                      date: new Date(tierExpiresAt).toLocaleDateString(bcp47),
                    })}{" "}
                    ({t("account.payment.daysLeft", { n: daysLeft })})
                  </Typography>
                )}
              </Stack>
            </Stack>
            <Button
              variant="contained"
              href="/pricing"
              sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px`, fontWeight: 600 }}
            >
              {userTier === "free"
                ? t("account.payment.upgradeNow")
                : t("account.payment.changePlan")}
            </Button>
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
            <CreditCardOutlinedIcon sx={{ fontSize: 48, color: "text.secondary" }} />
            <Typography variant="body1" color="text.secondary" sx={{ fontWeight: 500 }}>
              {t("account.payment.noOrders")}
            </Typography>
          </Stack>
        </Paper>
      ) : (
        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ borderRadius: `${tokens.radius.md}px` }}
        >
          <Table>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colDate")}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colCode")}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colPlan")}</TableCell>
                <TableCell sx={{ fontWeight: 700 }} align="right">
                  {t("account.payment.colAmount")}
                </TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colProvider")}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colStatus")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id} hover>
                  <TableCell variant="body">{formatOrderDate(o.createdAt)}</TableCell>
                  <TableCell
                    variant="body"
                    sx={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}
                  >
                    {o.orderCode}
                  </TableCell>
                  <TableCell variant="body" sx={{ fontWeight: 600 }}>
                    {o.planKey.toUpperCase()}
                  </TableCell>
                  <TableCell variant="body" align="right" sx={{ fontWeight: 600 }}>
                    {o.amount.toLocaleString(bcp47)} ₫
                  </TableCell>
                  <TableCell variant="body">{o.provider}</TableCell>
                  <TableCell variant="body">
                    <Chip
                      label={o.status}
                      size="small"
                      color={getStatusChipColor(o.status)}
                      sx={{ fontWeight: 600, borderRadius: `${tokens.radius.xs}px` }}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Stack>
  );
}
