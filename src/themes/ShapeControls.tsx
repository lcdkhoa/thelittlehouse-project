"use client";

import { Box, Slider, Stack, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  BORDER_WIDTHS,
  BUTTON_SHAPES,
  DENSITIES,
  INPUT_STYLES,
  RADIUS_SCALE_MAX,
  RADIUS_SCALE_MIN,
  RADIUS_SCALE_STEP,
  SHADOW_STYLES,
  SURFACES,
  TYPE_RATIOS,
  type ShapePatch,
  type ShapeTokens,
} from "@/styles/shape";

export interface ShapeControlsProps {
  value: ShapeTokens;
  onChange: (patch: ShapePatch) => void;
  onCommit?: (patch: ShapePatch) => void;
  disabled: boolean;
  idPrefix: string;
}

type EnumGroup<K extends keyof ShapeTokens> = {
  key: K;
  labelKey: string;
  options: readonly ShapeTokens[K][];
  optionKeyPrefix: string;
};

const ENUM_GROUPS: readonly EnumGroup<keyof Omit<ShapeTokens, "radiusScale">>[] = [
  {
    key: "buttonShape",
    labelKey: "themes.customize.buttonShape",
    options: BUTTON_SHAPES,
    optionKeyPrefix: "themes.customize.buttonShapeOptions",
  },
  {
    key: "inputStyle",
    labelKey: "themes.customize.inputStyle",
    options: INPUT_STYLES,
    optionKeyPrefix: "themes.customize.inputStyleOptions",
  },
  {
    key: "borderWidth",
    labelKey: "themes.customize.borderWidth",
    options: BORDER_WIDTHS,
    optionKeyPrefix: "themes.customize.borderWidthOptions",
  },
  {
    key: "shadowStyle",
    labelKey: "themes.customize.shadowStyle",
    options: SHADOW_STYLES,
    optionKeyPrefix: "themes.customize.shadowStyleOptions",
  },
  {
    key: "surface",
    labelKey: "themes.customize.surface",
    options: SURFACES,
    optionKeyPrefix: "themes.customize.surfaceOptions",
  },
  {
    key: "density",
    labelKey: "themes.customize.density",
    options: DENSITIES,
    optionKeyPrefix: "themes.customize.densityOptions",
  },
  {
    key: "typeRatio",
    labelKey: "themes.customize.typeRatio",
    options: TYPE_RATIOS,
    optionKeyPrefix: "themes.customize.typeRatioOptions",
  },
];

/**
 * Shared shape-token controls (used by `/account/theme` and per-course shape settings).
 */
export default function ShapeControls({
  value,
  onChange,
  onCommit,
  disabled,
  idPrefix,
}: ShapeControlsProps) {
  const { t } = useTranslation();

  return (
    <Stack spacing={2.5}>
      <Box>
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between", mb: 0.5 }}
        >
          <Typography
            component="label"
            htmlFor={`${idPrefix}-radiusScale`}
            sx={{ fontWeight: 600, fontSize: "var(--lh-text-sm)" }}
          >
            {t("themes.customize.radius")}
          </Typography>
          <Typography
            sx={{
              fontFamily: "var(--font-mono)",
              fontSize: "var(--lh-text-xs)",
              color: "text.secondary",
            }}
          >
            {`${value.radiusScale.toFixed(2)}×`}
          </Typography>
        </Stack>
        <Slider
          id={`${idPrefix}-radiusScale`}
          value={value.radiusScale}
          min={RADIUS_SCALE_MIN}
          max={RADIUS_SCALE_MAX}
          step={RADIUS_SCALE_STEP}
          disabled={disabled}
          valueLabelDisplay="auto"
          aria-label={t("themes.customize.radius")}
          onChange={(_e, next) => {
            if (typeof next === "number") onChange({ radiusScale: next });
          }}
          onChangeCommitted={(_e, next) => {
            if (typeof next === "number") (onCommit ?? onChange)({ radiusScale: next });
          }}
        />
      </Box>

      {ENUM_GROUPS.map((group) => {
        const labelId = `${idPrefix}-${group.key}-label`;
        return (
          <Box key={group.key}>
            <Typography id={labelId} sx={{ fontWeight: 600, fontSize: "var(--lh-text-sm)", mb: 1 }}>
              {t(group.labelKey)}
            </Typography>
            <Stack
              direction="row"
              role="radiogroup"
              aria-labelledby={labelId}
              sx={{ gap: 1, flexWrap: "wrap" }}
            >
              {group.options.map((opt) => {
                const selected = value[group.key] === opt;
                return (
                  <Box
                    key={String(opt)}
                    component="button"
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    onClick={() => onChange({ [group.key]: opt } as ShapePatch)}
                    sx={{
                      appearance: "none",
                      font: "inherit",
                      cursor: disabled ? "not-allowed" : "pointer",
                      opacity: disabled ? 0.55 : 1,
                      px: 1.5,
                      py: 0.75,
                      borderRadius: "var(--lh-radius-sm)",
                      border: "1.5px solid",
                      borderColor: selected ? "primary.main" : "divider",
                      bgcolor: selected ? "action.selected" : "background.paper",
                      color: selected ? "primary.main" : "text.primary",
                      fontWeight: selected ? 700 : 500,
                      fontSize: "var(--lh-text-xs)",
                    }}
                  >
                    {t(`${group.optionKeyPrefix}.${String(opt)}`)}
                  </Box>
                );
              })}
            </Stack>
          </Box>
        );
      })}
    </Stack>
  );
}
