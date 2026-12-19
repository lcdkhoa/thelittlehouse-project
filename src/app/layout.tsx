import type { Metadata } from "next";
import NextTopLoader from "nextjs-toploader";
import { ALL_FONT_CLASSES } from "./fonts";
import { getRequestBrand } from "@/brands/server";
import { FEATURES } from "@/configs/features";
import { getLocale } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { getNavCategories } from "@/lib/nav-categories";
import { PATTERN_INTENSITY } from "@/styles/page-pattern";
import { personalShapeStyle } from "@/themes/overrides";
import { resolveSkinId } from "@/themes/registry";
import { getThemePreference } from "@/themes/server";
import Providers from "./Providers";
import "@/styles/css/index.css";
// KaTeX stylesheet for rendered math (player + editor preview). Small (~23KB);
// the heavier woff2 fonts load on demand only when math glyphs appear.
import "katex/dist/katex.min.css";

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

  const canCustomize = entitlements.values[FEATURES.CUSTOMIZE_APPEARANCE] === true;
  const activeSkinId = resolveSkinId({
    themePreset: themePreference.themePreset,
    hostBrandId: brand.id,
  });

  return (
    // `--lh-page-pattern-opacity` and personal shape overrides inlined on <html>
    // at SSR so the first paint matches the user's preferences with no flash.
    <html
      lang={locale}
      className={ALL_FONT_CLASSES}
      data-brand={brand.id}
      style={
        {
          "--lh-page-pattern-opacity": PATTERN_INTENSITY[themePreference.patternIntensity],
          ...personalShapeStyle(activeSkinId, themePreference.themeOverrides, canCustomize),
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
      </body>
    </html>
  );
}
