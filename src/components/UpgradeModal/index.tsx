"use client";

import { useRouter } from "next/navigation";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

/** Global upgrade prompt. Mounted once by EntitlementProvider; opened either by
 *  a FeatureGate badge click or by a FEATURE_LOCKED API response. */
export default function UpgradeModal({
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
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{t("subscription.upgradeTitle")}</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {requiredPlan
            ? t("subscription.upgradeBody", { plan: requiredPlan.name })
            : t("subscription.upgradeBodyGeneric")}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit">
          {t("subscription.cancel")}
        </Button>
        <Button onClick={goToPlans} variant="contained">
          {t("subscription.viewPlans")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
