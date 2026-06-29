"use client";

import type { ReactNode } from "react";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { Chip, Tooltip } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";

/**
 * Gate a feature surface by the user's plan. Allowed → render children.
 * Locked → render a clickable lock badge that opens the UpgradeModal. Pass a
 * custom `fallback` to override the default badge.
 */
export default function FeatureGate({
  feature,
  children,
  fallback,
}: {
  feature: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { t } = useTranslation();
  const { openUpgrade } = useEntitlements();
  const { allowed, requiredPlan } = useFeature(feature);

  if (allowed) return <>{children}</>;
  if (fallback !== undefined) return <>{fallback}</>;

  const label = requiredPlan
    ? t("subscription.needPlan", { plan: requiredPlan.name })
    : t("subscription.locked");

  return (
    <Tooltip title={t("subscription.upgradeTitle")}>
      <Chip
        icon={<LockOutlinedIcon />}
        label={label}
        size="small"
        onClick={() => openUpgrade(feature)}
        sx={{ cursor: "pointer" }}
      />
    </Tooltip>
  );
}
