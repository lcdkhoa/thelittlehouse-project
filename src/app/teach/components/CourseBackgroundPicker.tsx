"use client";

import {
  Box,
  Button,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from "@mui/material";
import { useRef, useState } from "react";
import { PaletteIcon } from "@/components/icons";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useBrand } from "@/brands/BrandContext";
import type { BrandRamps } from "@/brands/types";
import type { CourseBackground } from "@/lib/course-settings";
import { cssHexColor } from "@/utils/css-safe";

// Curated background swatches drawn from the active brand's 50-tints so they
// stay on-identity (real hex — the pick is persisted on the course row).
function buildSwatches(ramps: BrandRamps): string[] {
  return [
    ramps.neutral[50],
    ramps.premium[50],
    ramps.primary[50],
    ramps.info[50],
    ramps.accent[50],
    ramps.neutral[0],
    ramps.neutral[900],
  ];
}

/**
 * The course's content background (none / color / image) — set by the OWNER and
 * seen by every learner, so it is authored here rather than in the player's
 * per-learner settings dialog (2026-07-28).
 *
 * Gated by customize_appearance on the ACTOR's plan, which is safe because
 * `PATCH /api/courses/[id]` restricts the change to the owner (admin bypasses
 * both) — so actor tier and owner tier are the same person's. Same treatment as
 * the accent picker beside it.
 */
export default function CourseBackgroundPicker({
  value,
  onChange,
}: {
  value: CourseBackground;
  onChange: (v: CourseBackground) => void;
}) {
  const { t } = useTranslation();
  const { allowed } = useFeature(FEATURES.CUSTOMIZE_APPEARANCE);
  const { openUpgrade } = useEntitlements();
  const { ramps } = useBrand();
  const SWATCHES = buildSwatches(ramps);
  const [picker, setPicker] = useState(false);
  const colorInputRef = useRef<HTMLInputElement | null>(null);

  // Turning a background ON is gated; switching back to "none" never is, so a
  // lapsed plan can always be cleared — the server applies the same rule.
  const guard = (fn: () => void) => {
    if (!allowed) {
      openUpgrade(FEATURES.CUSTOMIZE_APPEARANCE);
      return;
    }
    fn();
  };

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1.25 }}>
        <ModernPremiumFeature
          allowed={allowed}
          icon={<PaletteIcon size={20} sx={{ color: "text.secondary" }} />}
        />
        <ToggleButtonGroup
          aria-label={t("teach.fields.background.typeLabel")}
          exclusive
          size="small"
          value={value.bgType}
          onChange={(_, v) => {
            if (!v || v === value.bgType) return;
            if (v === "none") {
              onChange({ ...value, bgType: "none" });
              return;
            }
            guard(() => {
              if (v === "color") {
                onChange({ ...value, bgType: "color", bgColor: value.bgColor ?? SWATCHES[0] });
              } else if (value.bgImage) {
                onChange({ ...value, bgType: "image" });
              } else {
                setPicker(true);
              }
            });
          }}
          sx={{ "& .MuiToggleButton-root": { textTransform: "none", py: 0.75, px: 1.5 } }}
        >
          <ToggleButton value="none">{t("teach.fields.background.none")}</ToggleButton>
          <ToggleButton value="color">{t("teach.fields.background.color")}</ToggleButton>
          <ToggleButton value="image">{t("teach.fields.background.image")}</ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      {value.bgType === "color" ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          {/* Palette button opens the native picker (a clearer affordance than a
              bare colour swatch). The input itself is visually hidden. */}
          <Tooltip title={t("teach.fields.background.pickColor")}>
            <IconButton
              onClick={() => guard(() => colorInputRef.current?.click())}
              sx={{
                width: 40,
                height: 40,
                borderRadius: "var(--lh-radius-xs)",
                border: "1px solid",
                borderColor: "divider",
                color: "primary.main",
              }}
            >
              <PaletteIcon size={20} />
            </IconButton>
          </Tooltip>
          <Box
            component="input"
            ref={colorInputRef}
            type="color"
            value={value.bgColor ?? ramps.neutral[0]}
            onChange={(e) =>
              onChange({ ...value, bgType: "color", bgColor: (e.target as HTMLInputElement).value })
            }
            sx={{ position: "absolute", width: 0, height: 0, opacity: 0, p: 0, border: 0 }}
          />
          {/* Current colour preview. */}
          <Box
            sx={{
              width: 28,
              height: 28,
              borderRadius: "var(--lh-radius-xs)",
              bgcolor: cssHexColor(value.bgColor) ?? "transparent",
              border: "2px solid",
              borderColor: "primary.main",
            }}
          />
          {SWATCHES.map((c) => (
            <Box
              key={c}
              role="button"
              aria-label={c}
              onClick={() => guard(() => onChange({ ...value, bgType: "color", bgColor: c }))}
              sx={{
                width: 28,
                height: 28,
                borderRadius: "var(--lh-radius-xs)",
                bgcolor: c,
                cursor: "pointer",
                border: "2px solid",
                borderColor: value.bgColor === c ? "primary.main" : "divider",
              }}
            />
          ))}
        </Stack>
      ) : null}

      {value.bgType === "image" ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
          {value.bgImage ? (
            <Box
              component="img"
              src={value.bgImage}
              alt=""
              sx={{
                width: 72,
                height: 48,
                objectFit: "cover",
                borderRadius: "var(--lh-radius-xs)",
                border: "1px solid",
                borderColor: "divider",
              }}
            />
          ) : null}
          <Button variant="outlined" size="small" onClick={() => guard(() => setPicker(true))}>
            {value.bgImage
              ? t("teach.fields.background.changeImage")
              : t("teach.fields.background.chooseImage")}
          </Button>
        </Stack>
      ) : null}

      <ImagePickerDialog
        open={picker}
        onClose={() => setPicker(false)}
        confirmLabel={t("teach.fields.background.chooseImage")}
        onSelect={(img) => onChange({ ...value, bgType: "image", bgImage: img.url })}
      />
    </Stack>
  );
}
