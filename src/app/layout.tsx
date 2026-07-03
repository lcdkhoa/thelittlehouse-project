import InitColorSchemeScript from "@mui/material/InitColorSchemeScript";
import { IBM_Plex_Mono, Lora, Nunito_Sans } from "next/font/google";
import { Suspense } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import NextTopLoader from "nextjs-toploader";
import Analytic from "@/components/Analytic";
import { getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { rootMetadata } from "@/lib/page-metadata";
import Providers from "./Providers";
import "@/styles/css/index.css";
// KaTeX stylesheet for rendered math (player + editor preview). Small (~23KB);
// the heavier woff2 fonts load on demand only when math glyphs appear.
import "katex/dist/katex.min.css";

export const metadata = rootMetadata;

// ── "Nhà Nhỏ" type system (self-hosted via next/font) — D-126 ──
// Display: Lora (warm serif, h1–h4 only — the premium voice).
// Body:    Nunito Sans (rounded humanist, sustained reading).
// Mono:    IBM Plex Mono (code, IDs, data labels — has a vietnamese subset).
const displayFont = Lora({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
});
const bodyFont = Nunito_Sans({
  subsets: ["latin", "vietnamese"],
  variable: "--font-body",
  display: "swap",
});
const monoFont = IBM_Plex_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const fontVariables = `${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Locale is resolved server-side from the cookie (default vi) so the document
  // language and the initial render are correct without a flash.
  const locale = await getLocale();
  const user = await getCurrentUser();
  const entitlements = await getEntitlementSnapshot(user);

  return (
    // suppressHydrationWarning: InitColorSchemeScript mutates <html> (the
    // data-color-scheme attribute) BEFORE hydration by design — React must not
    // treat that attribute diff as a mismatch. Scoped to this tag only.
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <head>
        <link rel="icon" href="/icon.ico" />
      </head>
      <body>
        {/* Sets data-color-scheme on <html> from localStorage/OS before paint —
            the CSS-variables theme flips schemes without an SSR flash. */}
        <InitColorSchemeScript attribute="data-color-scheme" defaultMode="system" />
        <NextTopLoader showSpinner={false} />
        <Providers initialLocale={locale} entitlements={entitlements}>
          {children}
        </Providers>
        <SpeedInsights />
        <Suspense fallback={null}>
          <Analytic />
        </Suspense>
      </body>
    </html>
  );
}
