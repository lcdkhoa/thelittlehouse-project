"use client";

import {
  Box,
  Button,
  Divider,
  FormControlLabel,
  Slider,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import { useCourseSettings } from "@/contexts/CourseSettingsContext";
import { useLocale } from "@/contexts/LocaleContext";
import { LOCALES } from "@/i18n/config";
import { FONT_SCALE_MAX, FONT_SCALE_MIN, FONT_SCALE_STEP } from "@/lib/course-settings";

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography variant="overline" sx={{ color: "text.secondary", letterSpacing: 0.5 }}>
      {children}
    </Typography>
  );
}

/**
 * Per-learner reading settings — language, type size, layout. Deliberately NOT
 * the content background: that belongs to the course and its teacher sets it in
 * `/teach` (2026-07-28), so a learner without a subscription only ever adjusts
 * things that serve their own reading.
 */
export default function CourseSettingsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t, locale, setLocale } = useLocale();
  const { settings, update, resetDefaults } = useCourseSettings();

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

        {/* TEMP (remove later): dark mode disabled site-wide (owner decision,
            2026-07-06) — the per-course Theme (system/light/dark) picker is
            hidden because the player is pinned to light (PlayerShell). Restore
            this <Box> + its leading <Divider /> to re-enable dark mode. */}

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
    </ModernDialog>
  );
}
