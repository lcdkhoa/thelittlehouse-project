"use client";

import { useRouter } from "next/navigation";
import { Button, Typography } from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

/** Global upgrade prompt. Mounted once by EntitlementProvider; opened by
 *  `openUpgrade(feature)` or a "feature-locked" event (FEATURE_LOCKED API response). */
export default function ModernUpgradeModal({
  open,
  feature,
  requiredPlan,
  onClose,
}: {
  open: boolean;
  feature: string | null;
  requiredPlan: { key: string; name: string } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  function goToPlans() {
    const params = new URLSearchParams();
    if (requiredPlan) params.set("highlight", requiredPlan.key);
    if (feature) params.set("feature", feature);
    const qs = params.toString();
    onClose();
    router.push(`/pricing${qs ? `?${qs}` : ""}`);
  }

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      title={t("subscription.upgradeTitle")}
      maxWidth="xs"
      footer={
        <>
          <Button onClick={onClose} color="inherit">
            {t("subscription.cancel")}
          </Button>
          <Button onClick={goToPlans} variant="contained">
            {t("subscription.viewPlans")}
          </Button>
        </>
      }
    >
      <Typography variant="body2" color="text.secondary">
        {requiredPlan
          ? t("subscription.upgradeBody", { plan: requiredPlan.name })
          : t("subscription.upgradeBodyGeneric")}
      </Typography>
    </ModernDialog>
  );
}
