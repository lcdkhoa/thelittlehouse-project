import React from "react";
import { BrandProvider } from "@/brands/BrandContext";
import { DEFAULT_BRAND_ID } from "@/brands/registry";
import ThemeRegistry from "@/components/ThemeRegistry";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { Locale } from "@/i18n/config";
import { DEFAULT_PATTERN_INTENSITY } from "@/styles/page-pattern";
import { ThemePreferenceProvider } from "@/themes/ThemePreferenceContext";
import "@/styles/css/index.css";

export default function AppProviders({
  skin,
  locale,
  children,
}: {
  skin: string;
  locale: Locale;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <BrandProvider brandId={DEFAULT_BRAND_ID}>
      <ThemePreferenceProvider
        key={skin}
        initial={{ themePreset: skin, patternIntensity: DEFAULT_PATTERN_INTENSITY }}
      >
        <ThemeRegistry hostBrandId={DEFAULT_BRAND_ID}>
          <SnackbarProvider>
            <LocaleProvider key={locale} initialLocale={locale}>
              {children}
            </LocaleProvider>
          </SnackbarProvider>
        </ThemeRegistry>
      </ThemePreferenceProvider>
    </BrandProvider>
  );
}
