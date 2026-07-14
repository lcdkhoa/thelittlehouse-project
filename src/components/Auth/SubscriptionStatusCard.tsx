"use client";

import { useEffect, useState } from "react";
import { Box, Card, CardContent, LinearProgress, Stack, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import PlanIcon from "@/components/PlanIcon";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { formatDate } from "@/utils/format";

/** Days remaining at or below which we nudge the user to renew — the same
 *  threshold the daily subscription cron emails on. */
const EXPIRING_SOON_DAYS = 7;

export interface SubscriptionStatusCardProps {
  /** Effective tier (already resolved server-side through effectiveTier). */
  tier: string;
  tierStartedAt: string | null;
  tierExpiresAt: string | null;
}

/**
 * The plan card on /account/subscription: which plan, how long is left, and the
 * exact period it runs for. Deliberately says nothing about WHERE the plan came
 * from — an admin-granted tier and a purchased one look identical here.
 */
export default function SubscriptionStatusCard({
  tier,
  tierStartedAt,
  tierExpiresAt,
}: SubscriptionStatusCardProps) {
  const { t, locale } = useTranslation();

  // Dates and "days left" are relative to the client clock, so they can't be
  // computed during SSR without a hydration mismatch (the app-wide pattern).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isFree = tier === "free";
  const expiresAt = tierExpiresAt ? new Date(tierExpiresAt) : null;
  const startedAt = tierStartedAt ? new Date(tierStartedAt) : null;

  // Ceil, not floor: a 90-day grant read back a second later is 89.99… days, and
  // telling someone who just bought 3 months that they have "89 ngày" is wrong.
  // The last partial day likewise counts as 1, not 0. (Entitlement math still
  // floors — see subscription-core.remainingDays; this is display only.)
  const daysLeft =
    expiresAt && mounted
      ? Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 86_400_000))
      : 0;
  const expiringSoon = !isFree && expiresAt != null && mounted && daysLeft <= EXPIRING_SOON_DAYS;

  // The meter needs both ends of the period. A legacy row with no start date
  // still gets its day count and expiry — we just don't draw a bar we can't size.
  const showMeter = !isFree && expiresAt != null && mounted;
  const showBar = showMeter && startedAt != null && expiresAt.getTime() > startedAt.getTime();
  const elapsedPct =
    showBar && startedAt
      ? Math.min(
          100,
          Math.max(
            0,
            ((Date.now() - startedAt.getTime()) / (expiresAt.getTime() - startedAt.getTime())) *
              100,
          ),
        )
      : 0;

  const statusLabel = isFree
    ? t("account.payment.statusFree")
    : expiringSoon
      ? t("account.payment.statusExpiring")
      : t("account.payment.statusActive");

  return (
    <Card variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px` }}>
      <CardContent sx={{ p: 4 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={3}
          sx={{ justifyContent: "space-between", alignItems: { xs: "flex-start", sm: "center" } }}
        >
          <Stack direction="row" spacing={2.5} sx={{ alignItems: "center" }}>
            <Box
              sx={{
                p: 2,
                borderRadius: `${tokens.radius.sm}px`,
                bgcolor: isFree ? "neutral.50" : "warning.50",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PlanIcon tier={tier} size={40} />
            </Box>
            <Stack spacing={0.5}>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ textTransform: "uppercase", fontWeight: 700 }}
              >
                {t("account.payment.title")}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <Typography
                  variant="h5"
                  sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}
                >
                  {tier.toUpperCase()}
                </Typography>
                {mounted && (
                  <ModernChip
                    size="small"
                    tone={isFree ? "neutral" : expiringSoon ? "warning" : "success"}
                    label={statusLabel}
                  />
                )}
              </Stack>
              {isFree && (
                <Typography variant="body2" color="text.secondary">
                  {t("account.payment.freeForever")}
                </Typography>
              )}
            </Stack>
          </Stack>

          <Stack direction="row" spacing={1}>
            {isFree ? (
              <ModernButton
                buttonVariant="primary"
                href="/pricing"
                sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px` }}
              >
                {t("account.payment.upgradeNow")}
              </ModernButton>
            ) : (
              <>
                <ModernButton
                  buttonVariant="primary"
                  href={`/upgrade?plan=${tier}`}
                  sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px` }}
                >
                  {expiringSoon ? t("account.payment.renewNow") : t("account.payment.renew")}
                </ModernButton>
                <ModernButton
                  buttonVariant="secondary"
                  href="/pricing"
                  sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px` }}
                >
                  {t("account.payment.changePlan")}
                </ModernButton>
              </>
            )}
          </Stack>
        </Stack>

        {showMeter && expiresAt && (
          <Box
            sx={{
              mt: 3,
              p: 2,
              borderRadius: `${tokens.radius.sm}px`,
              bgcolor: expiringSoon ? "error.50" : "neutral.50",
            }}
          >
            <Typography
              variant="body1"
              sx={{ fontWeight: 600, color: expiringSoon ? "error.dark" : "text.primary" }}
            >
              {t("account.payment.daysRemaining", { n: daysLeft })}
            </Typography>
            {showBar && (
              <LinearProgress
                variant="determinate"
                value={elapsedPct}
                aria-label={t("account.payment.daysRemaining", { n: daysLeft })}
                // MUI derives the track from the bar color, which on this palette
                // lands almost on top of it — an empty bar then reads as a full
                // one. Pin both ends explicitly so elapsed vs remaining is legible.
                sx={{
                  mt: 1,
                  height: 8,
                  borderRadius: 999,
                  bgcolor: "divider",
                  "& .MuiLinearProgress-bar": {
                    borderRadius: 999,
                    bgcolor: expiringSoon ? "error.main" : "primary.main",
                  },
                }}
              />
            )}
            <Stack direction="row" spacing={3} sx={{ mt: 1.25, flexWrap: "wrap" }}>
              {startedAt && (
                <Typography variant="body2" color="text.secondary">
                  {t("account.payment.startedOn", { date: formatDate(startedAt, locale) })}
                </Typography>
              )}
              <Typography variant="body2" color="text.secondary">
                {t("account.payment.expiresOnShort", { date: formatDate(expiresAt, locale) })}
              </Typography>
            </Stack>
          </Box>
        )}
      </CardContent>
    </Card>
  );
}
