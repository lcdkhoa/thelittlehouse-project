"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Stack,
  Typography,
} from "@mui/material";
import { ArrowIcon, TagIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import CampaignBadge from "@/components/CampaignBadge";
import { useTranslation } from "@/contexts/LocaleContext";
import { apiFetch } from "@/lib/api-fetch";
import { authClient } from "@/lib/auth-client";
import { bcp47, formatVnd } from "@/utils/format";

interface ProrationPreview {
  isDowngrade: boolean;
  currentPlanName: string;
  targetPlanName: string;
  bonusDays?: number;
  convertedDays?: number;
  newExpiresAt: string;
}

export interface AutoDiscount {
  name: string;
  type: "PERCENT" | "FIXED";
  value: number;
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
  endsAt: string | null;
}

export interface UpgradeFormProps {
  planKey: string;
  planName: string;
  /** Billing term being purchased (D-272). Defaults to MONTH for older callers. */
  interval?: string;
  amount: number;
  autoDiscount?: AutoDiscount | null;
  prorationPreview: ProrationPreview | null;
  currentExpiresAt: string | null;
}

export default function UpgradeForm({
  planKey,
  planName,
  interval = "MONTH",
  amount,
  autoDiscount = null,
  prorationPreview,
  currentExpiresAt: _currentExpiresAt,
}: UpgradeFormProps) {
  const { t, locale } = useTranslation();
  const router = useRouter();

  const provider = "VIETQR";
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Discount code (D-153). The preview endpoint returns server-computed
  // amounts; checkout re-validates the code itself, so this is display-only.
  const [codeInput, setCodeInput] = useState("");
  const [applying, setApplying] = useState(false);
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [applied, setApplied] = useState<{
    code: string;
    originalAmount: number;
    discountAmount: number;
    finalAmount: number;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDowngrade = prorationPreview?.isDowngrade === true;

  // Best-for-buyer between an auto-applied campaign and a typed code (D-160).
  // Display-only: checkout re-resolves the best server-side either way.
  type EffectiveDiscount =
    | {
        kind: "code";
        code: string;
        originalAmount: number;
        discountAmount: number;
        finalAmount: number;
      }
    | ({ kind: "auto" } & AutoDiscount);
  const effectiveDiscount: EffectiveDiscount | null = (() => {
    const candidates: EffectiveDiscount[] = [];
    if (applied) candidates.push({ kind: "code", ...applied });
    if (autoDiscount) candidates.push({ kind: "auto", ...autoDiscount });
    if (candidates.length === 0) return null;
    return candidates.reduce((a, b) => (b.finalAmount < a.finalAmount ? b : a));
  })();
  const autoLabel = autoDiscount
    ? autoDiscount.type === "PERCENT"
      ? `−${autoDiscount.value}%`
      : `−${formatVnd(autoDiscount.discountAmount, locale)}`
    : "";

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
      case "INVALID_CODE":
        return t("upgrade.discount.invalid");
      default:
        return code;
    }
  };

  const applyCode = async () => {
    const code = codeInput.trim();
    if (!code) return;
    setApplying(true);
    setDiscountError(null);
    try {
      const res = await apiFetch("/api/payments/discounts/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, planKey, interval }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error("invalid");
      setApplied(json.data);
    } catch {
      setApplied(null);
      setDiscountError(t("upgrade.discount.invalid"));
    } finally {
      setApplying(false);
    }
  };

  const removeCode = () => {
    setApplied(null);
    setCodeInput("");
    setDiscountError(null);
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
          interval,
          provider,
          ...(applied ? { discountCode: applied.code } : {}),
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

      // Close only once the request settles — closing eagerly (as before) hid
      // the spinner the instant the request started, leaving no in-flight
      // feedback. On error the dialog still closes (below) so the page-level
      // error banner (line ~226) is visible instead of sitting behind the
      // modal backdrop.
      setConfirmOpen(false);
      router.push("/account/subscription?success=1");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("teach.common.genericError"));
      setSubmitting(false);
      setConfirmOpen(false);
    }
  };

  const formatDate = (isoString: string) => {
    if (!mounted) return "";
    return new Date(isoString).toLocaleDateString(bcp47(locale), {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  return (
    <Stack spacing={4}>
      {error && (
        <ModernAlert severity="error" sx={{ mb: 0 }}>
          {error}
        </ModernAlert>
      )}

      <Card variant="outlined" sx={{ borderRadius: 3 }}>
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
                <ModernAlert severity="info">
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
                </ModernAlert>
              )}

              <Button
                variant="contained"
                color="warning"
                onClick={() => setConfirmOpen(true)}
                disabled={submitting}
                sx={{ py: 1.5, fontWeight: 600 }}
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
                {effectiveDiscount ? (
                  <Stack spacing={0.75} sx={{ mt: 1 }}>
                    <Typography
                      variant="h6"
                      sx={{
                        fontWeight: 500,
                        color: "text.secondary",
                        textDecoration: "line-through",
                      }}
                    >
                      {formatVnd(effectiveDiscount.originalAmount, locale)}
                      {t("pricing.perMonth").toLowerCase()}
                    </Typography>
                    {effectiveDiscount.kind === "auto" ? (
                      <CampaignBadge
                        name={effectiveDiscount.name}
                        label={autoLabel}
                        endsAt={effectiveDiscount.endsAt}
                      />
                    ) : (
                      <Typography variant="body2" sx={{ color: "success.main", fontWeight: 600 }}>
                        {t("upgrade.discount.amountOff", { code: effectiveDiscount.code })}: −
                        {formatVnd(effectiveDiscount.discountAmount, locale)}
                      </Typography>
                    )}
                    <Typography variant="h5" sx={{ fontWeight: 700 }}>
                      {t("upgrade.discount.total")}:{" "}
                      {formatVnd(effectiveDiscount.finalAmount, locale)}
                      {t("pricing.perMonth").toLowerCase()}
                    </Typography>
                  </Stack>
                ) : (
                  <Typography variant="h5" sx={{ fontWeight: 700, mt: 1 }}>
                    {formatVnd(amount, locale)}
                    {t("pricing.perMonth").toLowerCase()}
                  </Typography>
                )}
              </Box>

              {/* Discount code (D-153) */}
              <Box>
                <Typography
                  variant="subtitle2"
                  color="text.secondary"
                  sx={{ textTransform: "uppercase", fontWeight: 700, mb: 2 }}
                >
                  {t("upgrade.discount.label")}
                </Typography>
                {applied ? (
                  <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                    <ModernAlert severity="success" sx={{ flex: 1, m: 0 }}>
                      {t("upgrade.discount.applied", { code: applied.code })}
                    </ModernAlert>
                    <Button color="inherit" onClick={removeCode} disabled={submitting}>
                      {t("upgrade.discount.remove")}
                    </Button>
                  </Stack>
                ) : (
                  <Stack direction="row" spacing={2} sx={{ alignItems: "flex-start" }}>
                    <ModernTextField
                      value={codeInput}
                      aria-label={t("upgrade.discount.placeholder")}
                      placeholder={t("upgrade.discount.placeholder")}
                      error={discountError !== null}
                      helperText={discountError}
                      onChange={(e) => {
                        setCodeInput(e.target.value.toUpperCase());
                        setDiscountError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyCode();
                        }
                      }}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <TagIcon size={20} sx={{ mr: 1, color: "text.secondary" }} />
                          ),
                        },
                      }}
                      fullWidth
                    />
                    <Button
                      variant="outlined"
                      onClick={applyCode}
                      disabled={applying || codeInput.trim().length === 0}
                      startIcon={
                        applying ? <CircularProgress size={16} color="inherit" /> : undefined
                      }
                      sx={{ flexShrink: 0, py: 1 }}
                    >
                      {t("upgrade.discount.apply")}
                    </Button>
                  </Stack>
                )}
              </Box>

              <Divider />

              {prorationPreview && (
                <ModernAlert severity="success">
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
                </ModernAlert>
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
                    borderRadius: 1.5,
                    p: 3,
                    backgroundColor: "primary.50",
                  }}
                >
                  <Stack spacing={1}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "primary.main" }}>
                      {t("upgrade.vietqrMethod")}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {t("upgrade.vietqrDesc")}
                    </Typography>
                  </Stack>
                </Box>
              </Box>

              <Button
                variant="contained"
                onClick={handleCheckout}
                loading={submitting}
                loadingPosition="start"
                endIcon={<ArrowIcon />}
                sx={{ py: 1.5, fontWeight: 600 }}
              >
                {submitting ? t("upgrade.processing") : t("upgrade.checkoutButton")}
              </Button>
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* Confirmation Dialog for Downgrade */}
      <ModernDialog
        open={confirmOpen}
        onClose={() => (submitting ? undefined : setConfirmOpen(false))}
        title={t("upgrade.confirmDowngradeTitle")}
        footer={
          <>
            <Button onClick={() => setConfirmOpen(false)} disabled={submitting}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={handleDowngrade}
              variant="contained"
              color="warning"
              disabled={submitting}
              startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
              autoFocus
            >
              {t("upgrade.confirmDowngradeButton")}
            </Button>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {t("upgrade.confirmDowngradeBody", { plan: planName })}
        </Typography>
      </ModernDialog>
    </Stack>
  );
}
