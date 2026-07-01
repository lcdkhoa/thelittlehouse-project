"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Box,
  Button,
  Card,
  CardContent,
  FormControl,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from "@mui/material";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { useTranslation } from "@/contexts/LocaleContext";
import { apiFetch } from "@/lib/api-fetch";
import { tokens } from "@/styles/color";
import { authClient } from "@/lib/auth-client";

interface ProrationPreview {
  isDowngrade: boolean;
  currentPlanName: string;
  targetPlanName: string;
  bonusDays?: number;
  convertedDays?: number;
  newExpiresAt: string;
}

export interface UpgradeFormProps {
  planKey: string;
  planName: string;
  amount: number;
  prorationPreview: ProrationPreview | null;
  currentExpiresAt: string | null;
}

export default function UpgradeForm({
  planKey,
  planName,
  amount,
  prorationPreview,
  currentExpiresAt: _currentExpiresAt,
}: UpgradeFormProps) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const bcp47 = locale === "en" ? "en-US" : "vi-VN";

  const [provider, setProvider] = useState<"VNPAY" | "MOMO" | "VIETQR">("VIETQR");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDowngrade = prorationPreview?.isDowngrade === true;

  const getFriendlyError = (code: string | null | undefined, fallback: string) => {
    if (!code) return fallback;
    switch (code) {
      case "INVALID_PLAN":
        return t("errors.subscription.invalidPlan");
      case "DOWNGRADE_NO_ACTIVE_PLAN":
        return t("errors.subscription.noActivePlan");
      case "INVALID_TRANSITION":
        return t("upgrade.errors.invalidTransition");
      case "DOWNGRADE_NOT_LOWER":
        return t("upgrade.errors.downgradeNotLower");
      case "PLAN_NOT_FOUND":
        return t("upgrade.errors.planNotFound");
      case "PRICE_NOT_FOUND":
        return t("upgrade.errors.priceNotFound");
      default:
        return code;
    }
  };

  const handleCheckout = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planKey,
          interval: "MONTH",
          provider,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(getFriendlyError(json.error, t("upgrade.checkoutError")));
      }

      window.location.href = json.data.redirectUrl;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("teach.common.genericError"));
      setSubmitting(false);
    }
  };

  const handleDowngrade = async () => {
    setSubmitting(true);
    setError(null);
    setConfirmOpen(false);
    try {
      const res = await apiFetch("/api/payments/downgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planKey }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(getFriendlyError(json.error, t("upgrade.downgradeError")));
      }

      try {
        await authClient.getSession({ fetchOptions: { cache: "no-store" } });
      } catch (err) {
        console.error("Failed to refresh session on downgrade:", err);
      }

      router.push("/account/payment?success=1");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("teach.common.genericError"));
      setSubmitting(false);
    }
  };

  const formatDate = (isoString: string) => {
    if (!mounted) return "";
    return new Date(isoString).toLocaleDateString(bcp47, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  return (
    <Stack spacing={4}>
      {error && <Alert severity="error">{error}</Alert>}

      <Card variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px` }}>
        <CardContent sx={{ p: 4 }}>
          {isDowngrade ? (
            <Stack spacing={3}>
              <Typography variant="h5" sx={{ fontWeight: 700, fontFamily: "var(--font-display)" }}>
                {t("upgrade.downgradeTitle")}
              </Typography>
              <Typography variant="body1">
                {t("upgrade.downgradeIntro", { plan: planName })}
              </Typography>

              {prorationPreview && (
                <Alert
                  severity="info"
                  icon={<InfoOutlinedIcon />}
                  sx={{ borderRadius: `${tokens.radius.sm}px` }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                    {t("upgrade.prorationTitle")}
                  </Typography>
                  <Typography variant="body2">
                    {t("upgrade.downgradeProrationInfo", {
                      currentPlan: prorationPreview.currentPlanName,
                      days: prorationPreview.convertedDays ?? 0,
                      targetPlan: prorationPreview.targetPlanName,
                      date: formatDate(prorationPreview.newExpiresAt),
                    })}
                  </Typography>
                </Alert>
              )}

              <Button
                variant="contained"
                color="warning"
                onClick={() => setConfirmOpen(true)}
                disabled={submitting}
                sx={{ py: 1.5, borderRadius: `${tokens.radius.sm}px`, fontWeight: 600 }}
              >
                {submitting ? t("upgrade.processing") : t("upgrade.confirmDowngradeButton")}
              </Button>
            </Stack>
          ) : (
            <Stack spacing={4}>
              <Box>
                <Typography
                  variant="subtitle2"
                  color="text.secondary"
                  sx={{ textTransform: "uppercase", fontWeight: 700 }}
                >
                  {t("upgrade.billingPlan")}
                </Typography>
                <Typography
                  variant="h4"
                  sx={{
                    fontWeight: 800,
                    fontFamily: "var(--font-display)",
                    color: "primary.main",
                    mt: 0.5,
                  }}
                >
                  {planName}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 700, mt: 1 }}>
                  {amount.toLocaleString(bcp47)} ₫ / {t("pricing.perMonth").toLowerCase()}
                </Typography>
              </Box>

              {prorationPreview && (
                <Alert
                  severity="success"
                  icon={<CheckCircleIcon />}
                  sx={{ borderRadius: `${tokens.radius.sm}px` }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                    {t("upgrade.newExpiryTitle")}
                  </Typography>
                  <Typography variant="body2" sx={{ mb: prorationPreview.bonusDays ? 0.5 : 0 }}>
                    {t("upgrade.expiryDateChange", {
                      date: formatDate(prorationPreview.newExpiresAt),
                    })}
                  </Typography>
                  {prorationPreview.bonusDays && prorationPreview.bonusDays > 0 ? (
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      {t("upgrade.bonusDaysInfo", {
                        days: prorationPreview.bonusDays ?? 0,
                        currentPlan: prorationPreview.currentPlanName,
                      })}
                    </Typography>
                  ) : null}
                </Alert>
              )}

              <Box>
                <Typography
                  variant="subtitle2"
                  color="text.secondary"
                  sx={{ textTransform: "uppercase", fontWeight: 700, mb: 2 }}
                >
                  {t("upgrade.selectProvider")}
                </Typography>

                {/* 
                  TODO: Re-enable MoMo & VNPay radio selections when business registration is completed.
                  To restore, uncomment the block below and remove the VietQR informational card.
                */}
                {/*
                <FormControl component="fieldset" sx={{ width: "100%" }}>
                  <RadioGroup
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as "VNPAY" | "MOMO")}
                  >
                    <Stack spacing={2}>
                      <FormControlLabel
                        value="VNPAY"
                        control={<Radio />}
                        label={
                          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                            <Box
                              component="img"
                              src="https://sandbox.vnpayment.vn/paymentv2/Images/about/logo-vnpay.png"
                              alt="VNPay Logo"
                              sx={{ height: 24, objectFit: "contain" }}
                            />
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              {t("upgrade.providerVnpay")}
                            </Typography>
                          </Stack>
                        }
                        sx={{
                          border: "1px solid",
                          borderColor: provider === "VNPAY" ? "primary.main" : "divider",
                          borderRadius: `${tokens.radius.sm}px`,
                          p: 2,
                          width: "100%",
                          m: 0,
                          backgroundColor: provider === "VNPAY" ? "primary.50" : "transparent",
                        }}
                      />

                      <FormControlLabel
                        value="MOMO"
                        control={<Radio />}
                        label={
                          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                            <Box
                              component="img"
                              src="https://upload.wikimedia.org/wikipedia/vi/f/fe/MoMo_Logo.png"
                              alt="MoMo Logo"
                              sx={{ height: 24, objectFit: "contain" }}
                            />
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              {t("upgrade.providerMomo")}
                            </Typography>
                          </Stack>
                        }
                        sx={{
                          border: "1px solid",
                          borderColor: provider === "MOMO" ? "primary.main" : "divider",
                          borderRadius: `${tokens.radius.sm}px`,
                          p: 2,
                          width: "100%",
                          m: 0,
                          backgroundColor: provider === "MOMO" ? "primary.50" : "transparent",
                        }}
                      />
                    </Stack>
                  </RadioGroup>
                </FormControl>
                */}

                <Box
                  sx={{
                    border: "1px solid",
                    borderColor: "primary.main",
                    borderRadius: `${tokens.radius.sm}px`,
                    p: 3,
                    backgroundColor: "primary.50",
                  }}
                >
                  <Stack spacing={1}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "primary.main" }}>
                      Phương thức: Chuyển khoản Ngân hàng (VietQR)
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Bạn sẽ thanh toán chuyển khoản qua ngân hàng. Hệ thống quét mã QR tự động sẽ cung cấp đầy đủ thông tin số tiền và nội dung chuyển khoản sau khi bạn bấm nút thanh toán dưới đây.
                    </Typography>
                  </Stack>
                </Box>
              </Box>

              <Button
                variant="contained"
                onClick={handleCheckout}
                disabled={submitting}
                endIcon={<ArrowForwardIcon />}
                sx={{ py: 1.5, borderRadius: `${tokens.radius.sm}px`, fontWeight: 600 }}
              >
                {submitting ? t("upgrade.processing") : t("upgrade.checkoutButton")}
              </Button>
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* Confirmation Dialog for Downgrade */}
      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        sx={{ "& .MuiPaper-root": { borderRadius: `${tokens.radius.md}px` } }}
      >
        <DialogTitle sx={{ fontWeight: 700 }}>{t("upgrade.confirmDowngradeTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t("upgrade.confirmDowngradeBody", { plan: planName })}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={() => setConfirmOpen(false)} disabled={submitting}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={handleDowngrade}
            variant="contained"
            color="warning"
            disabled={submitting}
            autoFocus
          >
            {t("upgrade.confirmDowngradeButton")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
