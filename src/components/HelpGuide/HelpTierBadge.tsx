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
    // `component="span"` so the badge is phrasing content: it renders inline in
    // MDX prose (e.g. "Autosave <TierBadge/> …"), which the `p` component wraps
    // in a <p> — a <div> Chip there is invalid HTML and breaks hydration.
    <Chip
      component="span"
      size="small"
      icon={<WorkspacePremiumOutlined sx={{ fontSize: "14px !important" }} />}
      label={t(`help.tierBadge.${tier}`)}
      sx={{
        bgcolor: "warning.light",
        color: "warning.dark",
        fontWeight: 800,
        fontSize: 11,
        my: 1,
        verticalAlign: "middle",
      }}
    />
  );
}
