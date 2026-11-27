"use client";

import { Box, Typography } from "@mui/material";
import Link from "next/link";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";
import type { SubscriptionStatus } from "@/lib/subscription";
import { formatDate } from "@/utils/format";

export interface SubscriptionBannerProps {
  status: SubscriptionStatus | null;
}

/** Displays an expiring-soon or grace-period renewal banner on `/teach`. */
export default function SubscriptionBanner({ status }: SubscriptionBannerProps) {
  const { t, locale } = useTranslation();

  if (!status || status.phase === "free") return null;

  const isGrace = status.phase === "grace";
  if (!isGrace && !status.expiringSoon) return null;
  if (!status.expiresAt || !status.renewUrl) return null;

  const date = formatDate(new Date(status.expiresAt), locale);
  const graceEnd = status.graceEndsAt ? formatDate(new Date(status.graceEndsAt), locale) : null;

  return (
    <ModernAlert severity={isGrace ? "error" : "warning"}>
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.5,
        }}
      >
        <Typography variant="body2" component="span">
          {isGrace
            ? graceEnd
              ? t("teach.today.subscription.grace", { date, graceEnd })
              : t("account.payment.graceExpiredSoon", { date })
            : t("teach.today.subscription.expiringSoon", { date })}
        </Typography>
        <ModernButton
          component={Link}
          href={status.renewUrl}
          size="small"
          buttonVariant="secondary"
        >
          {t("account.payment.renew")}
        </ModernButton>
      </Box>
    </ModernAlert>
  );
}
