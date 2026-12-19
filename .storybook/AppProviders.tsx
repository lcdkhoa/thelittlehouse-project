import { Box } from "@mui/material";
import React from "react";
import { BrandProvider } from "@/brands/BrandContext";
import { DEFAULT_BRAND_ID } from "@/brands/registry";
import ThemeRegistry from "@/components/ThemeRegistry";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { Locale } from "@/i18n/config";
import { DEFAULT_PATTERN_INTENSITY } from "@/styles/page-pattern";
import { shapeCssVars, type ShapePatch } from "@/styles/shape";
import { getThemeSkin } from "@/themes/registry";
import { ThemePreferenceProvider } from "@/themes/ThemePreferenceContext";
import "@/styles/css/index.css";

export default function AppProviders({
  skin,
  locale,
  shapePatch,
  children,
}: {
  skin: string;
  locale: Locale;
  shapePatch?: ShapePatch;
  children: React.ReactNode;
}): React.JSX.Element {
  const hasPatch = shapePatch != null && Object.keys(shapePatch).length > 0;
  const content = hasPatch ? (
    <Box sx={{ ...shapeCssVars(getThemeSkin(skin), shapePatch), display: "contents" }}>
      {children}
    </Box>
  ) : (
    children
  );
  return (
    <BrandProvider brandId={DEFAULT_BRAND_ID}>
      <ThemePreferenceProvider
        key={skin}
        initial={{ themePreset: skin, patternIntensity: DEFAULT_PATTERN_INTENSITY }}
      >
        <ThemeRegistry hostBrandId={DEFAULT_BRAND_ID}>
          <SnackbarProvider>
            <LocaleProvider key={locale} initialLocale={locale}>
              {content}
            </LocaleProvider>
          </SnackbarProvider>
        </ThemeRegistry>
      </ThemePreferenceProvider>
    </BrandProvider>
  );
}
