"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import { RestoreIcon, SparkleIcon } from "@/components/icons";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { resolveShape, type ShapePatch } from "@/styles/shape";
import {
  LEARN_LAYOUTS,
  learnLayoutOf,
  shapePatchOf,
  type LearnLayout,
  type ThemeOverrides,
} from "@/themes/overrides";
import { THEMES, getThemeSkin, isThemeId, resolveSkinId } from "@/themes/registry";
import ShapeControls from "@/themes/ShapeControls";
import { useThemePreference } from "@/themes/ThemePreferenceContext";
import ThemePreviewPanel from "./ThemePreviewPanel";

const THEME_ENDPOINT = "/api/account/theme";

/**
 * Personal shape & learner-layout customization panel (Theme 2.0 step 5).
 * Kept separate from `ThemeGallery` so skin selection stays completely un-gated (D-356).
 */
export default function ThemeCustomizePanel() {
  const { t } = useTranslation();
  const brand = useBrand();
  const snackbar = useSnackbar();
  const { allowed } = useFeature(FEATURES.CUSTOMIZE_APPEARANCE);
  const { themePreset, themeOverrides, setThemeOverrides } = useThemePreference();

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const overrideSeq = useRef(0);
  const confirmedOverrides = useRef<ThemeOverrides | null>(themeOverrides);

  useEffect(() => {
    // Keep confirmed ref aligned when context is seeded initially.
    if (overrideSeq.current === 0) {
      confirmedOverrides.current = themeOverrides;
    }
  }, [themeOverrides]);

  const activeSkinId = resolveSkinId({ themePreset, hostBrandId: brand.id });
  const activeSkin = getThemeSkin(activeSkinId);
  const activeName = isThemeId(themePreset) ? t(THEMES[themePreset].nameKey) : t("themes.default");
  const resolvedShape = resolveShape(activeSkin.shape, shapePatchOf(themeOverrides));
  const activeLayout = learnLayoutOf(themeOverrides, allowed);
  const hasStored = themeOverrides !== null;

  const commitOverrides = async (next: ThemeOverrides | null, isReset = false) => {
    const seq = ++overrideSeq.current;
    setErrorBanner(null);
    if (isReset) setResetting(true);
    setThemeOverrides(next);
    try {
      const res = await fetch(THEME_ENDPOINT, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ themeOverrides: next }),
      });
      if (!res.ok) {
        if (res.status === 403) {
          const payload = (await res.json().catch(() => ({}))) as { code?: string };
          if (overrideSeq.current !== seq) return;
          setThemeOverrides(confirmedOverrides.current);
          if (payload.code === "FEATURE_LOCKED") {
            setErrorBanner(t("themes.customize.lockedHint"));
            return;
          }
        }
        throw new Error("failed");
      }
      if (overrideSeq.current === seq) {
        confirmedOverrides.current = next;
      }
    } catch {
      if (overrideSeq.current !== seq) return;
      setThemeOverrides(confirmedOverrides.current);
      snackbar.error(t("errors.generic"));
    } finally {
      if (isReset) setResetting(false);
    }
  };

  const handleShapeChange = (patch: ShapePatch) => {
    const next: ThemeOverrides = { ...(themeOverrides ?? {}), ...patch };
    void commitOverrides(next);
  };

  const handleLayoutChange = (layout: LearnLayout) => {
    const next: ThemeOverrides = { ...(themeOverrides ?? {}), learnLayout: layout };
    void commitOverrides(next);
  };

  return (
    <Box sx={{ mt: 4 }}>
      <ModernPanel
        sx={{ overflow: "clip" }}
        title={
          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
            <ModernPremiumFeature allowed={allowed} icon={<SparkleIcon size={16} />} />
            <span>{t("themes.customize.title")}</span>
          </Stack>
        }
        action={
          <ModernButton
            buttonVariant="secondary"
            size="small"
            startIcon={<RestoreIcon size={16} />}
            disabled={!hasStored}
            loading={resetting}
            onClick={() => void commitOverrides(null, true)}
          >
            {t("themes.customize.reset")}
          </ModernButton>
        }
      >
        <Stack spacing={3}>
          {!allowed && (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("themes.customize.lockedHint")}
            </Typography>
          )}

          {errorBanner && <ModernAlert severity="error">{errorBanner}</ModernAlert>}

          <Box
            sx={{
              display: "grid",
              gap: 3,
              gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "300px minmax(0, 1fr)" },
              alignItems: "start",
            }}
          >
            <Stack spacing={2.5}>
              <ShapeControls
                value={resolvedShape}
                onChange={handleShapeChange}
                disabled={!allowed}
                idPrefix="personal-shape"
              />

              <Box>
                <Typography
                  id="personal-learn-layout-label"
                  sx={{ fontWeight: 600, fontSize: "var(--lh-text-sm)", mb: 1 }}
                >
                  {t("themes.customize.learnLayout")}
                </Typography>
                <Stack
                  direction="row"
                  role="radiogroup"
                  aria-labelledby="personal-learn-layout-label"
                  sx={{ gap: 1, flexWrap: "wrap" }}
                >
                  {LEARN_LAYOUTS.map((layout) => {
                    const selected = activeLayout === layout;
                    return (
                      <Box
                        key={layout}
                        component="button"
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={!allowed}
                        onClick={() => handleLayoutChange(layout)}
                        sx={{
                          appearance: "none",
                          font: "inherit",
                          cursor: !allowed ? "not-allowed" : "pointer",
                          opacity: !allowed ? 0.55 : 1,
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
                        {t(`themes.customize.learnLayoutOptions.${layout}`)}
                      </Box>
                    );
                  })}
                </Stack>
              </Box>
            </Stack>

            <Box
              sx={{
                position: { md: "sticky" },
                top: { md: "calc(var(--lh-topbar-h) + 16px)" },
                alignSelf: "start",
              }}
            >
              <ThemePreviewPanel skinName={activeName} size="large" />
            </Box>
          </Box>
        </Stack>
      </ModernPanel>
    </Box>
  );
}
