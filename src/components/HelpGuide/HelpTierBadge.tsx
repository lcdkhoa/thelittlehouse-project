"use client";

import { Chip } from "@mui/material";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import { useTranslation } from "@/contexts/LocaleContext";

interface HelpTierBadgeProps {
  tier: "premium" | "ultra";
}

/** MDX-only helper — the same lock-badge visual language as ModernPremiumFeature. */
export default function HelpTierBadge({ tier }: HelpTierBadgeProps) {
  const { t } = useTranslation();

  return (
    <Chip
      size="small"
      icon={<WorkspacePremiumOutlined sx={{ fontSize: "14px !important" }} />}
      label={t(`help.tierBadge.${tier}`)}
      sx={{
        bgcolor: "warning.light",
        color: "warning.dark",
        fontWeight: 800,
        fontSize: 11,
        my: 1,
      }}
    />
  );
}
