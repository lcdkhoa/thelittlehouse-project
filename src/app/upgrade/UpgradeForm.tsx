"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Box, Button, Chip, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import { ArrowIcon, CheckIcon, CreditCardIcon, TagIcon, XIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import ModernCampaignBadge from "@/components/ModernCampaignBadge";
import ModernMarginRow from "@/components/ModernMarginRow";
import ModernStubCard from "@/components/ModernStubCard";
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
  renewFromExpiry?: boolean;
  fromDate?: string;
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
      case "errors.subscription.downgradeInGrace":
      case "errors.subscription.downgradeInvalidPlan":
        return t(code);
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

      {isDowngrade ? (
        <ModernStubCard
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
                  {t("upgrade.downgradeTitle")}
                </Typography>
                <Typography
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: "var(--lh-text-xl)",
                  }}
                >
                  {planName}
                </Typography>
              </Box>
              <Button
                variant="contained"
                color="warning"
                onClick={() => setConfirmOpen(true)}
                disabled={submitting}
                startIcon={<ArrowIcon sx={{ transform: "rotate(90deg)" }} />}
                sx={{
                  py: 1.25,
                  fontWeight: 600,
                  borderRadius: "var(--lh-radius-md)",
                  textTransform: "none",
                }}
              >
                {submitting ? t("upgrade.processing") : t("upgrade.confirmDowngradeButton")}
              </Button>
            </Box>
          }
        >
          <Typography
            variant="h5"
            sx={{ fontWeight: 700, fontFamily: "var(--font-display)", mb: 0.5 }}
          >
            {t("upgrade.downgradeTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t("upgrade.downgradeIntro", { plan: planName })}
          </Typography>

          <ModernMarginRow margin={t("payment.result.plan")}>
            <Typography sx={{ fontWeight: 600 }}>{planName}</Typography>
          </ModernMarginRow>

          {prorationPreview?.newExpiresAt ? (
            <ModernMarginRow margin={t("upgrade.validity")}>
              <Typography variant="body2">{formatDate(prorationPreview.newExpiresAt)}</Typography>
            </ModernMarginRow>
          ) : null}

          {prorationPreview && (
            <ModernAlert severity="info" sx={{ mt: 2 }}>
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
        </ModernStubCard>
      ) : (
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            gap: { xs: 2.5, md: 3 },
          }}
        >
          <ModernStubCard
            tone="foil"
            plan={planKey === "ultra" ? "ultra" : "premium"}
            stubWidth={240}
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
                      opacity: 0.85,
                      fontWeight: 600,
                      mb: 0.5,
                    }}
                  >
                    {t("upgrade.amountDue")}
                  </Typography>
                  {effectiveDiscount ? (
                    <>
                      <Typography
                        sx={{
                          fontSize: "var(--lh-text-xs)",
                          textDecoration: "line-through",
                          opacity: 0.65,
                          mb: 0.25,
                        }}
                      >
                        {formatVnd(effectiveDiscount.originalAmount, locale)}
                      </Typography>
                      <Typography
                        sx={{
                          fontFamily: "var(--font-display)",
                          fontWeight: 800,
                          fontSize: "var(--lh-text-2xl)",
                          letterSpacing: "-0.01em",
                        }}
                      >
                        {formatVnd(effectiveDiscount.finalAmount, locale)}
                      </Typography>
                    </>
                  ) : (
                    <Typography
                      sx={{
                        fontFamily: "var(--font-display)",
                        fontWeight: 800,
                        fontSize: "var(--lh-text-2xl)",
                        letterSpacing: "-0.01em",
                      }}
                    >
                      {formatVnd(amount, locale)}
                    </Typography>
                  )}
                </Box>
                <Button
                  variant="contained"
                  onClick={handleCheckout}
                  disabled={submitting}
                  startIcon={
                    submitting ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : (
                      <CreditCardIcon size={18} />
                    )
                  }
                  sx={{
                    bgcolor: "primary.dark",
                    color: "primary.contrastText",
                    fontWeight: 700,
                    borderRadius: "var(--lh-radius-md)",
                    textTransform: "none",
                    py: 1.25,
                    "&:hover": { bgcolor: "primary.main" },
                  }}
                >
                  {submitting ? t("upgrade.processing") : t("upgrade.payWithVietqr")}
                </Button>
              </Box>
            }
          >
            <ModernMarginRow margin={t("payment.result.plan")}>
              <Typography sx={{ fontWeight: 600 }}>{planName}</Typography>
            </ModernMarginRow>

            <ModernMarginRow margin={t("upgrade.planPrice")}>
              <Typography sx={{ fontWeight: 600 }}>
                {`${formatVnd(amount, locale)} ${t(`pricing.per.${interval}`)}`}
              </Typography>
            </ModernMarginRow>

            {prorationPreview && !isDowngrade && (prorationPreview.bonusDays ?? 0) > 0 ? (
              <ModernMarginRow
                margin={t("upgrade.prorationCredit", {
                  plan: prorationPreview.currentPlanName,
                })}
              >
                <Typography component="span" sx={{ color: "success.main", fontWeight: 600 }}>
                  +{t("upgrade.prorationDaysLeft", { days: prorationPreview.bonusDays ?? 0 })}
                </Typography>
              </ModernMarginRow>
            ) : null}

            {effectiveDiscount ? (
              <ModernMarginRow margin={t("upgrade.discount.label")}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                  <Typography component="span" sx={{ color: "success.main", fontWeight: 600 }}>
                    −{formatVnd(effectiveDiscount.discountAmount, locale)}
                  </Typography>
                  {effectiveDiscount.kind === "auto" ? (
                    <ModernCampaignBadge
                      name={effectiveDiscount.name}
                      label={autoLabel}
                      endsAt={effectiveDiscount.endsAt}
                    />
                  ) : (
                    <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 600 }}>
                      {effectiveDiscount.code}
                    </Typography>
                  )}
                </Box>
              </ModernMarginRow>
            ) : null}

            {prorationPreview?.newExpiresAt ? (
              <ModernMarginRow margin={t("upgrade.validity")}>
                <Typography variant="body2">
                  {prorationPreview.renewFromExpiry && prorationPreview.fromDate
                    ? formatDate(prorationPreview.fromDate)
                    : mounted
                      ? formatDate(new Date().toISOString())
                      : ""}{" "}
                  → {formatDate(prorationPreview.newExpiresAt)}
                </Typography>
                {prorationPreview.renewFromExpiry && prorationPreview.fromDate ? (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", mt: 0.5 }}
                  >
                    {t("upgrade.renewFromExpiryNote", {
                      date: formatDate(prorationPreview.fromDate),
                    })}
                  </Typography>
                ) : null}
              </ModernMarginRow>
            ) : null}
          </ModernStubCard>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
              gap: { xs: 2.5, md: 3 },
              alignItems: "start",
            }}
          >
            {/* Discount code box */}
            <Paper
              variant="outlined"
              sx={{
                p: 2,
                borderRadius: "var(--lh-radius-md)",
                bgcolor: "background.paper",
                borderColor: "divider",
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  mb: 1.5,
                  fontWeight: 700,
                  fontSize: "var(--lh-text-sm)",
                }}
              >
                <TagIcon size={16} />
                {t("upgrade.discount.label")}
              </Box>
              {applied ? (
                <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                  <ModernAlert severity="success" sx={{ flex: 1, m: 0, py: 0.5 }}>
                    {t("upgrade.discount.applied", { code: applied.code })}
                  </ModernAlert>
                  <Button
                    color="inherit"
                    onClick={removeCode}
                    disabled={submitting}
                    size="small"
                    startIcon={<XIcon size={14} />}
                    sx={{ textTransform: "none", fontWeight: 600 }}
                  >
                    {t("upgrade.discount.remove")}
                  </Button>
                </Stack>
              ) : (
                <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
                  <ModernTextField
                    id="discount-code-input"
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
                    size="small"
                    fullWidth
                    slotProps={{
                      input: {
                        startAdornment: (
                          <TagIcon size={16} sx={{ mr: 0.5, color: "text.secondary" }} />
                        ),
                      },
                    }}
                  />
                  <Button
                    variant="outlined"
                    onClick={applyCode}
                    disabled={applying || codeInput.trim().length === 0}
                    startIcon={
                      applying ? (
                        <CircularProgress size={14} color="inherit" />
                      ) : (
                        <CheckIcon size={14} />
                      )
                    }
                    sx={{
                      flexShrink: 0,
                      py: 0.75,
                      textTransform: "none",
                      fontWeight: 600,
                      borderRadius: "var(--lh-radius-sm)",
                    }}
                  >
                    {t("upgrade.discount.apply")}
                  </Button>
                </Stack>
              )}
            </Paper>

            {/* Payment methods box */}
            <Paper
              variant="outlined"
              sx={{
                p: 2,
                borderRadius: "var(--lh-radius-md)",
                bgcolor: "background.paper",
                borderColor: "divider",
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  mb: 1.5,
                  fontWeight: 700,
                  fontSize: "var(--lh-text-sm)",
                }}
              >
                <CreditCardIcon size={16} />
                {t("upgrade.selectProvider")}
              </Box>
              <Stack spacing={1} role="radiogroup" aria-label={t("upgrade.selectProvider")}>
                {/* VietQR */}
                <Box
                  role="radio"
                  aria-checked="true"
                  tabIndex={0}
                  sx={{
                    border: "1.5px solid",
                    borderColor: "primary.main",
                    borderRadius: "var(--lh-radius-sm)",
                    p: 1.25,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    bgcolor: "action.selected",
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    VietQR
                  </Typography>
                  <CheckIcon size={16} sx={{ color: "primary.main" }} />
                </Box>

                {/* MoMo */}
                <Box
                  role="radio"
                  aria-checked="false"
                  aria-disabled="true"
                  tabIndex={-1}
                  onClick={(e) => e.preventDefault()}
                  sx={{
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: "var(--lh-radius-sm)",
                    p: 1.25,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    color: "text.disabled",
                    bgcolor: "action.disabledBackground",
                    cursor: "not-allowed",
                  }}
                >
                  <Typography variant="body2" sx={{ color: "text.disabled" }}>
                    MoMo
                  </Typography>
                  <Chip
                    size="small"
                    label={t("upgrade.providerComingSoon")}
                    sx={{
                      height: 20,
                      fontSize: "var(--lh-text-xs)",
                      color: "text.disabled",
                    }}
                  />
                </Box>

                {/* VNPay */}
                <Box
                  role="radio"
                  aria-checked="false"
                  aria-disabled="true"
                  tabIndex={-1}
                  onClick={(e) => e.preventDefault()}
                  sx={{
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: "var(--lh-radius-sm)",
                    p: 1.25,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    color: "text.disabled",
                    bgcolor: "action.disabledBackground",
                    cursor: "not-allowed",
                  }}
                >
                  <Typography variant="body2" sx={{ color: "text.disabled" }}>
                    VNPay
                  </Typography>
                  <Chip
                    size="small"
                    label={t("upgrade.providerComingSoon")}
                    sx={{
                      height: 20,
                      fontSize: "var(--lh-text-xs)",
                      color: "text.disabled",
                    }}
                  />
                </Box>
              </Stack>
            </Paper>
          </Box>
        </Box>
      )}

      {/* Confirmation Dialog for Downgrade */}
      <ModernDialog
        open={confirmOpen}
        onClose={() => (submitting ? undefined : setConfirmOpen(false))}
        title={t("upgrade.confirmDowngradeTitle")}
        footer={
          <>
            <Button
              onClick={() => setConfirmOpen(false)}
              disabled={submitting}
              startIcon={<XIcon size={16} />}
            >
              {t("common.cancel")}
            </Button>
            <Button
              onClick={handleDowngrade}
              variant="contained"
              color="warning"
              disabled={submitting}
              startIcon={
                submitting ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <ArrowIcon size={16} sx={{ transform: "rotate(90deg)" }} />
                )
              }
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
