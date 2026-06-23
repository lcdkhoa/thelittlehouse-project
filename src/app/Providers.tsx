"use client";

import { Grid } from "@mui/material";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import ClientWrapper from "@/components/ClientWrapper";
import Header from "@/components/Header";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import ThemeRegistry from "@/components/ThemeRegistry";
import { AuthProvider } from "@/contexts/AuthContext";
import { DeviceProvider } from "@/contexts/DeviceContext";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import type { Locale } from "@/i18n/config";

/**
 * Client provider tree + app shell. `initialLocale` is resolved on the server
 * (cookie) in the root layout and threaded into LocaleProvider so SSR and the
 * first client render agree.
 */
export default function Providers({
  children,
  initialLocale,
}: {
  children: React.ReactNode;
  initialLocale: Locale;
}) {
  return (
    <AppRouterCacheProvider options={{ key: "mui" }}>
      <ThemeProvider>
        <ThemeRegistry>
          <SnackbarProvider>
            <DeviceProvider>
              <AuthProvider>
                <LocaleProvider initialLocale={initialLocale}>
                  <Grid
                    key="main-container"
                    sx={{ height: "100vh", display: "flex", flexDirection: "column" }}
                  >
                    <Grid key="header-container">
                      <Header />
                    </Grid>
                    <ImpersonationBanner />
                    <ClientWrapper>{children}</ClientWrapper>
                  </Grid>
                </LocaleProvider>
              </AuthProvider>
            </DeviceProvider>
          </SnackbarProvider>
        </ThemeRegistry>
      </ThemeProvider>
    </AppRouterCacheProvider>
  );
}
