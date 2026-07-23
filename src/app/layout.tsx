import type { Metadata } from "next";
import { Baloo_2, Be_Vietnam_Pro, IBM_Plex_Mono, Nunito } from "next/font/google";
import { Suspense } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";
import NextTopLoader from "nextjs-toploader";
import Analytic from "@/components/Analytic";
import { getRequestBrand } from "@/brands/server";
import { getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { getThemePreference } from "@/themes/server";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import Providers from "./Providers";
import "@/styles/css/index.css";
// KaTeX stylesheet for rendered math (player + editor preview). Small (~23KB);
// the heavier woff2 fonts load on demand only when math glyphs appear.
import "katex/dist/katex.min.css";

// ── Theme font union (self-hosted via next/font) — D-126/D-154/D-181 ──
// next/font requires static module-scope declarations. Because a theme SKIN is
// now selectable at runtime (D-181 — teacher theme selection), every theme font
// is declared here behind its OWN stable variable and ALL classes are attached
// to <html> for every request, so any skin can reference the exact family it
// needs. This is a deliberate, scoped reversal of the earlier "inactive brand
// fonts never download" optimization — the union is small (one extra family).
// The per-skin `--font-display/body/mono` aliases are emitted at :root (host)
// and re-scoped per subtree (see src/styles/theme.ts + src/themes/skin-css-vars).

const fontBaloo2 = Baloo_2({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  variable: "--font-baloo2",
  display: "swap",
});
const fontBeVn = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bevn",
  display: "swap",
});
const fontNunito = Nunito({
  subsets: ["latin", "vietnamese"],
  variable: "--font-nunito",
  display: "swap",
});
// Mono is shared by all skins (code, IDs, data labels — has a vietnamese subset).
const monoFont = IBM_Plex_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const ALL_FONT_CLASSES = `${fontBaloo2.variable} ${fontBeVn.variable} ${fontNunito.variable} ${monoFont.variable}`;

// Title template + favicon follow the request's brand (host-resolved).
export async function generateMetadata(): Promise<Metadata> {
  const brand = await getRequestBrand();
  return {
    title: {
      template: `%s | ${brand.siteName}`,
      default: brand.siteTitle,
    },
    icons: { icon: brand.assets.favicon },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Wrap the whole body in the request's tenant context (P1c). ALS context does
  // not propagate layout→page (each page self-wraps), so this only scopes the
  // layout's own reads — today all global-model (Plan/Feature via the snapshot),
  // but wrapping keeps this entry point safe if a helper it calls later touches
  // a scoped model.
  return runRequestTenant(async () => {
    // Locale is resolved server-side from the cookie (default vi) so the document
    // language and the initial render are correct without a flash. The brand is
    // resolved from the Host header the same way (D-154) — one request, one brand,
    // known before render, so there is never a brand flash either.
    const brand = await getRequestBrand();
    const locale = await getLocale();
    const user = await getCurrentUser();
    const entitlements = await getEntitlementSnapshot(user);
    const themePreference = await getThemePreference(user);

    return (
      <html lang={locale} className={ALL_FONT_CLASSES} data-brand={brand.id}>
        <body>
          <NextTopLoader showSpinner={false} />
          <Providers
            initialLocale={locale}
            entitlements={entitlements}
            brandId={brand.id}
            themePreference={themePreference}
          >
            {children}
          </Providers>
          <SpeedInsights />
          <Analytics />
          <Suspense fallback={null}>
            <Analytic />
          </Suspense>
        </body>
      </html>
    );
  });
}
