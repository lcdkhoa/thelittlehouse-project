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
import { ThemeProvider } from "@/contexts/ThemeContext";
import type { Locale } from "@/i18n/config";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";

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
}: {
  children: React.ReactNode;
  initialLocale: Locale;
  entitlements: EntitlementSnapshot;
  /** Active brand, host-resolved in the root layout (D-154). */
  brandId: string;
}) {
  return (
    <AppRouterCacheProvider options={{ key: "mui" }}>
      <BrandProvider brandId={brandId}>
        <ThemeRegistry brandId={brandId}>
          <ThemeProvider>
            <SnackbarProvider>
              <DeviceProvider>
                <AuthProvider>
                  <LocaleProvider initialLocale={initialLocale}>
                    <EntitlementProvider snapshot={entitlements}>
                      <Grid
                        key="main-container"
                        sx={{ height: "100dvh", display: "flex", flexDirection: "column" }}
                      >
                        <Header />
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
          </ThemeProvider>
        </ThemeRegistry>
      </BrandProvider>
    </AppRouterCacheProvider>
  );
}
