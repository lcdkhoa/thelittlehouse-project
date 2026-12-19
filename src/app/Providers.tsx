"use client";

import { Grid } from "@mui/material";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import { BrandProvider } from "@/brands/BrandContext";
import ClientWrapper from "@/components/ClientWrapper";
import Header from "@/components/Header";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import ThemeRegistry from "@/components/ThemeRegistry";
import { AuthProvider } from "@/contexts/AuthContext";
import { DeviceProvider } from "@/contexts/DeviceContext";
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { Locale } from "@/i18n/config";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import PagePatternVars from "@/themes/PagePatternVars";
import ShapeOverrideVars from "@/themes/ShapeOverrideVars";
import type { ThemePreference } from "@/themes/server";
import { ThemePreferenceProvider } from "@/themes/ThemePreferenceContext";

/**
 * Client provider tree + app shell. `initialLocale` is resolved on the server
 * (cookie) in the root layout and threaded into LocaleProvider so SSR and the
 * first client render agree. `entitlements` is resolved server-side and injected
 * into EntitlementProvider so SSR and the first client render agree.
 */
export default function Providers({
  children,
  initialLocale,
  entitlements,
  brandId,
  themePreference,
  navCategories,
}: {
  children: React.ReactNode;
  initialLocale: Locale;
  entitlements: EntitlementSnapshot;
  /** Active brand, host-resolved in the root layout (D-154). */
  brandId: string;
  /** The signed-in user's theme-skin preference, seeded server-side (D-181). */
  themePreference: ThemePreference;
  /** Môn học cho mega-menu "Khám phá", query server-side ở root layout (D-355). */
  navCategories: NavCategoryGroup[];
}) {
  return (
    <AppRouterCacheProvider options={{ key: "mui" }}>
      <BrandProvider brandId={brandId}>
        {/* ThemePreferenceProvider wraps ThemeRegistry so the ACTIVE skin (the
            signed-in user's own preference) drives the app-wide MUI theme —
            header, catalog, backgrounds all re-skin on toggle (D-181). */}
        <ThemePreferenceProvider initial={themePreference}>
          {/* Ghi `--lh-page-pattern-opacity` lên <html> khi người dùng đổi độ
              đậm (D-360). Nằm TRONG ThemePreferenceProvider để đọc được lựa
              chọn, và NGOÀI ThemeRegistry vì nó không đụng gì tới theme MUI. */}
          <PagePatternVars />
          <ThemeRegistry hostBrandId={brandId}>
            <SnackbarProvider>
              <DeviceProvider>
                <AuthProvider>
                  <LocaleProvider initialLocale={initialLocale}>
                    <EntitlementProvider snapshot={entitlements}>
                      <ShapeOverrideVars />
                      <Grid
                        key="main-container"
                        sx={{ height: "100dvh", display: "flex", flexDirection: "column" }}
                      >
                        <Header navCategories={navCategories} />
                        <ClientWrapper>
                          <ImpersonationBanner />
                          {children}
                        </ClientWrapper>
                      </Grid>
                    </EntitlementProvider>
                  </LocaleProvider>
                </AuthProvider>
              </DeviceProvider>
            </SnackbarProvider>
          </ThemeRegistry>
        </ThemePreferenceProvider>
      </BrandProvider>
    </AppRouterCacheProvider>
  );
}
