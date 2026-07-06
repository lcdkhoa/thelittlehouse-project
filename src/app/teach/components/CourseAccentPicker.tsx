"use client";

import { CheckRounded, PaletteOutlined } from "@mui/icons-material";
import { Box, Stack, Tooltip } from "@mui/material";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import { COURSE_ACCENTS, COURSE_ACCENT_KEYS, type CourseAccentKey } from "@/configs/course-accents";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useBrand } from "@/brands/BrandContext";

/**
 * Whitelisted course-accent swatch row (customize_appearance-gated). The
 * teacher picks one of the AA-checked accents (or the brand default); locked
 * plans see the shared lock badge and any pick opens the upgrade modal.
 * Server enforcement lives in PATCH /api/courses/[id].
 */
export default function CourseAccentPicker({
  value,
  onChange,
}: {
  value: CourseAccentKey | null;
  onChange: (v: CourseAccentKey | null) => void;
}) {
  const { t } = useTranslation();
  const { allowed } = useFeature(FEATURES.CUSTOMIZE_APPEARANCE);
  const { ramps } = useBrand();
  const { openUpgrade } = useEntitlements();

  const swatch = (key: CourseAccentKey | null) => {
    const color = key ? COURSE_ACCENTS[key].light.main : ramps.primary[600];
    const selected = value === key;
    const locked = !allowed && key !== null;
    const label = key ? t(`teach.accent.${key}`) : t("teach.accent.default");
    return (
      <Tooltip key={key ?? "default"} title={label}>
        <Box
          component="button"
          type="button"
          aria-pressed={selected}
          aria-label={label}
          onClick={() => (locked ? openUpgrade(FEATURES.CUSTOMIZE_APPEARANCE) : onChange(key))}
          sx={{
            width: 34,
            height: 34,
            borderRadius: "50%",
            cursor: "pointer",
            bgcolor: color,
            border: "2px solid",
            borderColor: selected ? "text.primary" : "transparent",
            boxShadow: selected ? "0 0 0 2px var(--lh-surface-card) inset" : "none",
            display: "grid",
            placeItems: "center",
            opacity: locked ? 0.55 : 1,
            p: 0,
            transition: "transform 120ms",
            "&:hover": { transform: "scale(1.08)" },
            "@media (prefers-reduced-motion: reduce)": { transition: "none" },
          }}
        >
          {selected ? <CheckRounded sx={{ fontSize: 18, color: "common.white" }} /> : null}
        </Box>
      </Tooltip>
    );
  };

  return (
    <Stack direction="row" sx={{ gap: 1.25, flexWrap: "wrap", alignItems: "center" }}>
      <ModernPremiumFeature
        allowed={allowed}
        icon={<PaletteOutlined sx={{ fontSize: 20, color: "text.secondary" }} />}
      />
      {swatch(null)}
      {COURSE_ACCENT_KEYS.map((k) => swatch(k))}
    </Stack>
  );
}
