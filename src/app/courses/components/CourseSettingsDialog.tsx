"use client";

import { PaletteOutlined } from "@mui/icons-material";
import {
  Box,
  Button,
  Divider,
  FormControlLabel,
  IconButton,
  Slider,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { useRef, useState } from "react";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import ModernDialog from "@/components/ModernDialog";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import { FEATURES } from "@/configs/features";
import { useCourseSettings } from "@/contexts/CourseSettingsContext";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { useLocale } from "@/contexts/LocaleContext";
import { LOCALES } from "@/i18n/config";
import { FONT_SCALE_MAX, FONT_SCALE_MIN, FONT_SCALE_STEP } from "@/lib/course-settings";
import { tokens } from "@/styles/color";

// Curated reading-background swatches, drawn from the brand's 50-tints so they
// stay on-identity: linen, straw, pine, lake, son, plain white, and one dark.
const SWATCHES = [
  tokens.neutral[50],
  tokens.premium[50],
  tokens.primary[50],
  tokens.info[50],
  tokens.accent[50],
  tokens.neutral[0],
  tokens.neutral[900],
];

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography variant="overline" sx={{ color: "text.secondary", letterSpacing: 0.5 }}>
      {children}
    </Typography>
  );
}

/** Per-course viewing settings — theme, content background, reading layout. */
export default function CourseSettingsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t, locale, setLocale } = useLocale();
  const { settings, update, resetDefaults } = useCourseSettings();
  // A non-"none" content background is plan-gated (customize_appearance). When
  // the plan lacks it, picking Color/Image opens the upgrade prompt instead.
  const { allowed: canCustomize } = useFeature(FEATURES.CUSTOMIZE_APPEARANCE);
  const { openUpgrade } = useEntitlements();
  const [picker, setPicker] = useState(false);
  const colorInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      title={t("courses.settings.title")}
      footer={
        <>
          <Button color="inherit" onClick={() => update(resetDefaults)}>
            {t("courses.settings.reset")}
          </Button>
          <Button variant="contained" onClick={onClose}>
            {t("courses.settings.done")}
          </Button>
        </>
      }
    >
      <Stack spacing={2.5} sx={{ mt: 1 }}>
        {/* Language — reuses the global locale (cookie-backed), so switching here
            also changes the rest of the site. */}
        <Box>
          <SectionLabel>{t("courses.settings.language")}</SectionLabel>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={locale}
            onChange={(_, v) => {
              if (v && v !== locale) setLocale(v);
            }}
            sx={{
              mt: 0.5,
              "& .MuiToggleButton-root": {
                textTransform: "none",
                fontSize: { xs: "0.8125rem", sm: "0.875rem" },
                py: { xs: 0.75, sm: 1 },
                px: { xs: 1, sm: 1.5 },
              },
            }}
          >
            {LOCALES.map((l) => (
              <ToggleButton key={l} value={l}>
                {t(`courses.settings.lang.${l}`)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>

        <Divider />

        {/* Theme */}
        <Box>
          <SectionLabel>{t("courses.settings.theme")}</SectionLabel>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={settings.theme ?? "system"}
            onChange={(_, v) => {
              if (v) update({ theme: v === "system" ? null : (v as "light" | "dark") });
            }}
            sx={{
              mt: 0.5,
              "& .MuiToggleButton-root": {
                textTransform: "none",
                fontSize: { xs: "0.8125rem", sm: "0.875rem" },
                py: { xs: 0.75, sm: 1 },
                px: { xs: 1, sm: 1.5 },
              },
            }}
          >
            <ToggleButton value="system">{t("courses.settings.themeSystem")}</ToggleButton>
            <ToggleButton value="light">{t("courses.settings.themeLight")}</ToggleButton>
            <ToggleButton value="dark">{t("courses.settings.themeDark")}</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        <Divider />

        {/* Content background */}
        <Box>
          <SectionLabel>{t("courses.settings.background")}</SectionLabel>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={settings.bgType}
            onChange={(_, v) => {
              if (!v) return;
              if ((v === "color" || v === "image") && !canCustomize) {
                openUpgrade(FEATURES.CUSTOMIZE_APPEARANCE);
                return;
              }
              if (v === "color")
                update({ bgType: "color", bgColor: settings.bgColor ?? SWATCHES[0] });
              else if (v === "image") {
                if (settings.bgImage) update({ bgType: "image" });
                else setPicker(true);
              } else update({ bgType: "none" });
            }}
            sx={{
              mt: 0.5,
              "& .MuiToggleButton-root": {
                textTransform: "none",
                fontSize: { xs: "0.8125rem", sm: "0.875rem" },
                py: { xs: 0.75, sm: 1 },
                px: { xs: 1, sm: 1.5 },
              },
            }}
          >
            <ToggleButton value="none">{t("courses.settings.bgNone")}</ToggleButton>
            <ToggleButton value="color">
              <ModernPremiumFeature
                allowed={canCustomize}
                icon={<>{t("courses.settings.bgColor")}</>}
              />
            </ToggleButton>
            <ToggleButton value="image">
              <ModernPremiumFeature
                allowed={canCustomize}
                icon={<>{t("courses.settings.bgImage")}</>}
              />
            </ToggleButton>
          </ToggleButtonGroup>
          {!canCustomize ? (
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 1 }}>
              {t("features.gate.customize")}
            </Typography>
          ) : null}

          {settings.bgType === "color" ? (
            <Stack direction="row" sx={{ mt: 1.5, alignItems: "center", gap: 1, flexWrap: "wrap" }}>
              {/* Palette button opens the native picker (a clearer affordance than
                  a bare colour swatch). The input itself is visually hidden. */}
              <Tooltip title={t("courses.settings.pickColor")}>
                <IconButton
                  onClick={() => colorInputRef.current?.click()}
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: "10px",
                    border: "1px solid",
                    borderColor: "divider",
                    color: "primary.main",
                  }}
                >
                  <PaletteOutlined />
                </IconButton>
              </Tooltip>
              <Box
                component="input"
                ref={colorInputRef}
                type="color"
                value={settings.bgColor ?? tokens.neutral[0]}
                onChange={(e) =>
                  update({ bgType: "color", bgColor: (e.target as HTMLInputElement).value })
                }
                sx={{ position: "absolute", width: 0, height: 0, opacity: 0, p: 0, border: 0 }}
              />
              {/* Current colour preview. */}
              <Box
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: "8px",
                  bgcolor: settings.bgColor ?? "transparent",
                  border: "2px solid",
                  borderColor: "primary.main",
                }}
              />
              {SWATCHES.map((c) => (
                <Box
                  key={c}
                  role="button"
                  onClick={() => update({ bgType: "color", bgColor: c })}
                  sx={{
                    width: 28,
                    height: 28,
                    borderRadius: "8px",
                    bgcolor: c,
                    cursor: "pointer",
                    border: "2px solid",
                    borderColor: settings.bgColor === c ? "primary.main" : "divider",
                  }}
                />
              ))}
            </Stack>
          ) : null}

          {settings.bgType === "image" ? (
            <Stack direction="row" sx={{ mt: 1.5, alignItems: "center", gap: 1.5 }}>
              {settings.bgImage ? (
                <Box
                  component="img"
                  src={settings.bgImage}
                  alt=""
                  sx={{
                    width: 72,
                    height: 48,
                    objectFit: "cover",
                    borderRadius: "8px",
                    border: "1px solid",
                    borderColor: "divider",
                  }}
                />
              ) : null}
              <Button variant="outlined" size="small" onClick={() => setPicker(true)}>
                {settings.bgImage
                  ? t("courses.settings.changeImage")
                  : t("courses.settings.chooseImage")}
              </Button>
            </Stack>
          ) : null}
        </Box>

        <Divider />

        {/* Reading font size */}
        <Box>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
            <SectionLabel>{t("courses.settings.fontSize")}</SectionLabel>
            <Typography variant="caption" sx={{ fontWeight: 700 }}>
              {settings.fontScale}%
            </Typography>
          </Stack>
          <Slider
            size="small"
            value={settings.fontScale}
            min={FONT_SCALE_MIN}
            max={FONT_SCALE_MAX}
            step={FONT_SCALE_STEP}
            marks
            onChange={(_, v) => update({ fontScale: v as number })}
          />
        </Box>

        {/* Content width */}
        <Box>
          <SectionLabel>{t("courses.settings.contentWidth")}</SectionLabel>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={settings.contentWidth}
            onChange={(_, v) => v && update({ contentWidth: v })}
            sx={{
              mt: 0.5,
              "& .MuiToggleButton-root": {
                textTransform: "none",
                fontSize: { xs: "0.8125rem", sm: "0.875rem" },
                py: { xs: 0.75, sm: 1 },
                px: { xs: 1, sm: 1.5 },
              },
            }}
          >
            <ToggleButton value="narrow">{t("courses.settings.widthNarrow")}</ToggleButton>
            <ToggleButton value="comfortable">
              {t("courses.settings.widthComfortable")}
            </ToggleButton>
            <ToggleButton value="wide">{t("courses.settings.widthWide")}</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        <Divider sx={{ display: { xs: "none", sm: "block" } }} />

        <FormControlLabel
          control={
            <Switch
              checked={settings.focusMode}
              onChange={(e) => update({ focusMode: e.target.checked })}
            />
          }
          label={t("courses.settings.focusMode")}
          sx={{
            display: { xs: "none", sm: "inline-flex" },
            "& .MuiFormControlLabel-label": {
              fontSize: { xs: "0.875rem", sm: "0.9375rem" },
            },
          }}
        />
        <FormControlLabel
          control={
            <Switch
              checked={settings.hideWidgets}
              onChange={(e) => update({ hideWidgets: e.target.checked })}
            />
          }
          label={t("courses.settings.hideWidgets")}
          sx={{
            display: { xs: "none", sm: "inline-flex" },
            "& .MuiFormControlLabel-label": {
              fontSize: { xs: "0.875rem", sm: "0.9375rem" },
            },
          }}
        />
      </Stack>

      <ImagePickerDialog
        open={picker}
        onClose={() => setPicker(false)}
        confirmLabel={t("courses.settings.chooseImage")}
        onSelect={(img) => update({ bgType: "image", bgImage: img.url })}
      />
    </ModernDialog>
  );
}
