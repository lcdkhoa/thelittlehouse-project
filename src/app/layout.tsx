import type { Metadata } from "next";
import { Baloo_2, Be_Vietnam_Pro, IBM_Plex_Mono, Nunito } from "next/font/google";
import { Suspense } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import NextTopLoader from "nextjs-toploader";
import Analytic from "@/components/Analytic";
import { getRequestBrand } from "@/brands/server";
import type { BrandId } from "@/brands/types";
import { getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import Providers from "./Providers";
import "@/styles/css/index.css";
// KaTeX stylesheet for rendered math (player + editor preview). Small (~23KB);
// the heavier woff2 fonts load on demand only when math glyphs appear.
import "katex/dist/katex.min.css";

// ── Per-brand type systems (self-hosted via next/font) — D-126/D-154 ──
// next/font requires static module-scope declarations, so EVERY brand's fonts
// are declared here; only the active brand's classes are applied to <html>, so
// browsers never download the inactive brand's font files (the CSS variables
// of unapplied classes simply don't exist on the page).
//
// All brands bind the SAME variables (--font-display/body/mono) — the theme's
// type scale is brand-agnostic; only the families behind the vars change.

// "Nhà Nhỏ": Baloo 2 (rounded warm display) · Be Vietnam Pro (Vietnamese-first body).
const nhaNhoDisplay = Baloo_2({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
});
const nhaNhoBody = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});
// "Học Vui Online": Baloo 2 (rounded, kid-friendly display) · Nunito (body).
const hocVuiDisplay = Baloo_2({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});
const hocVuiBody = Nunito({
  subsets: ["latin", "vietnamese"],
  variable: "--font-body",
  display: "swap",
});
// Mono is shared by all brands (code, IDs, data labels — has a vietnamese subset).
const monoFont = IBM_Plex_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const FONT_CLASSES: Record<BrandId, string> = {
  "nha-nho": `${nhaNhoDisplay.variable} ${nhaNhoBody.variable} ${monoFont.variable}`,
  "hoc-vui": `${hocVuiDisplay.variable} ${hocVuiBody.variable} ${monoFont.variable}`,
};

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
  // Locale is resolved server-side from the cookie (default vi) so the document
  // language and the initial render are correct without a flash. The brand is
  // resolved from the Host header the same way (D-154) — one request, one brand,
  // known before render, so there is never a brand flash either.
  const brand = await getRequestBrand();
  const locale = await getLocale();
  const user = await getCurrentUser();
  const entitlements = await getEntitlementSnapshot(user);

  return (
    <html lang={locale} className={FONT_CLASSES[brand.id]} data-brand={brand.id}>
      <body>
        <NextTopLoader showSpinner={false} />
        <Providers initialLocale={locale} entitlements={entitlements} brandId={brand.id}>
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
