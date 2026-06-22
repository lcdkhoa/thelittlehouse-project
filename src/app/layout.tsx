"use client";

import Analytic from "@/components/Analytic";
import ClientWrapper from "@/components/ClientWrapper";
import Header from "@/components/Header";
import ThemeRegistry from "@/components/ThemeRegistry";
import { AuthProvider } from "@/contexts/AuthContext";
import { DeviceProvider } from "@/contexts/DeviceContext";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import "@/styles/css/index.css";
import { Grid } from "@mui/material";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Suspense } from "react";
import NextTopLoader from "nextjs-toploader";
import { Be_Vietnam_Pro, Lexend, JetBrains_Mono } from "next/font/google";

// ── Lumen type system (self-hosted via next/font) ──
// Display: Be Vietnam Pro (vi-native, premium voice).
// Body:    Lexend (reading-proficiency optimized — the EdTech thesis).
// Mono:    JetBrains Mono (code in lessons, data labels).
const displayFont = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});
const bodyFont = Lexend({
  subsets: ["latin", "vietnamese"],
  variable: "--font-body",
  display: "swap",
});
const monoFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const fontVariables = `${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`;

function RootLayoutContent({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <head>
        <link rel="icon" href="/icon.ico" />
      </head>
      <body>
        <NextTopLoader showSpinner={false} />
        <ThemeRegistry>
          <SnackbarProvider>
            <DeviceProvider>
              <AuthProvider>
                <LocaleProvider>
                  <Grid
                    key="main-container"
                    sx={{
                      height: "100vh",
                      display: "flex",
                      flexDirection: "column",
                    }}
                  >
                    <Grid key="header-container">
                      <Header />
                    </Grid>
                    <ClientWrapper>{children}</ClientWrapper>
                  </Grid>
                </LocaleProvider>
              </AuthProvider>
            </DeviceProvider>
          </SnackbarProvider>
        </ThemeRegistry>
        <SpeedInsights />
        <Suspense fallback={null}>
          <Analytic />
        </Suspense>
      </body>
    </html>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <RootLayoutContent>{children}</RootLayoutContent>
    </ThemeProvider>
  );
}
