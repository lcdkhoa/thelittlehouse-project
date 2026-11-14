import type { Metadata } from "next";
import {
  Baloo_2,
  Be_Vietnam_Pro,
  Bricolage_Grotesque,
  Comfortaa,
  IBM_Plex_Mono,
  Literata,
  Nunito,
  Playpen_Sans,
  Roboto_Slab,
} from "next/font/google";
import { Suspense } from "react";
import NextTopLoader from "nextjs-toploader";
import Analytic from "@/components/Analytic";
import { getRequestBrand } from "@/brands/server";
import { getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { getNavCategories } from "@/lib/nav-categories";
import { PATTERN_INTENSITY } from "@/styles/page-pattern";
import { getThemePreference } from "@/themes/server";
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
const fontComfortaa = Comfortaa({
  subsets: ["latin", "vietnamese"],
  variable: "--font-comfortaa",
  display: "swap",
});
const fontRobotoSlab = Roboto_Slab({
  subsets: ["latin", "vietnamese"],
  variable: "--font-roboto-slab",
  display: "swap",
});
const fontLiterata = Literata({
  subsets: ["latin", "vietnamese"],
  variable: "--font-literata",
  display: "swap",
});
const fontBricolage = Bricolage_Grotesque({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});
// Mono is shared by all skins (code, IDs, data labels — has a vietnamese subset).
const monoFont = IBM_Plex_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

const fontPlaypen = Playpen_Sans({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "600"],
  variable: "--font-hand",
  display: "swap",
});

const ALL_FONT_CLASSES = `${fontBaloo2.variable} ${fontBeVn.variable} ${fontNunito.variable} ${fontComfortaa.variable} ${fontRobotoSlab.variable} ${fontLiterata.variable} ${fontBricolage.variable} ${monoFont.variable} ${fontPlaypen.variable}`;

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
  // `brand`/`locale` đọc header + cookie, `user` đọc session — ba thứ này rẻ và
  // `user` là đầu vào của tầng sau nên phải xong trước.
  const [brand, locale, user] = await Promise.all([
    getRequestBrand(),
    getLocale(),
    getCurrentUser(),
  ]);

  // SONG SONG, không tuần tự (D-355): mỗi cái là một vòng DB riêng. Xâu chuỗi
  // bằng `await` liên tiếp thì tổng = tổng ba độ trễ; `Promise.all` thì tổng =
  // cái chậm nhất. Đây là lý do mega-menu "Khám phá" (`getNavCategories`) gần
  // như KHÔNG cộng gì vào TTFB dù root layout chạy ở MỌI route, kể cả nơi header
  // bị ẩn (/login, /courses/x/learn).
  // Từ 2026-08-09 `getNavCategories` KHÔNG còn nhận `user` — taxonomy giống nhau
  // cho mọi vai. Chỉ hai cái còn lại phụ thuộc người xem.
  // Đọc ở server rồi truyền xuống props ⇒ client không gọi API mỗi lần mở menu.
  // `getCurrentUser` được React `cache()` bọc (auth.ts:257) nên không phát sinh
  // vòng session thứ hai.
  const [entitlements, themePreference, navCategories] = await Promise.all([
    getEntitlementSnapshot(user),
    getThemePreference(user),
    getNavCategories(),
  ]);

  return (
    // `--lh-page-pattern-opacity` in ra ngay ở lượt render đầu (D-360): hoa văn
    // là thứ nhìn thấy được ngay khi trang xuất hiện, nên nếu chờ effect phía
    // client ghi biến thì người chọn "Nền phẳng" vẫn thấy hoa văn nhấp nháy một
    // nhịp. `PagePatternVars` (trong Providers) chỉ lo phần đổi TẠI CHỖ sau đó.
    <html
      lang={locale}
      className={ALL_FONT_CLASSES}
      data-brand={brand.id}
      style={
        {
          "--lh-page-pattern-opacity": PATTERN_INTENSITY[themePreference.patternIntensity],
        } as React.CSSProperties
      }
    >
      <body>
        <NextTopLoader showSpinner={false} color={brand.semantic.primary.main} />
        <Providers
          initialLocale={locale}
          entitlements={entitlements}
          brandId={brand.id}
          themePreference={themePreference}
          navCategories={navCategories}
        >
          {children}
        </Providers>
        <Suspense fallback={null}>
          <Analytic />
        </Suspense>
      </body>
    </html>
  );
}
