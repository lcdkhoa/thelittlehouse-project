"use client";

import { Suspense, useEffect, useState } from "react";
import { Box, Tooltip } from "@mui/material";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBrand } from "@/brands/BrandContext";
import { HOME } from "@/configs/constants";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import HeaderExploreMenu from "./components/HeaderExploreMenu";
import HeaderMobileNav from "./components/HeaderMobileNav";
import HeaderMyLearningLink from "./components/HeaderMyLearningLink";
import HeaderPricingLink from "./components/HeaderPricingLink";
import UtilityControls from "./components/UtilityControls";
import { HEADER_HEIGHT, isHeaderHidden } from "./visibility";
import HeaderSearchBar from "./components/HeaderSearchBar";
import Image from "next/image";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Site header — a fully transparent overlay that floats over the page content.
 *
 * It carries no background/border of its own (no second surface, no seam): the
 * page background reads continuously edge-to-edge. The app shell reserves a
 * top padding equal to HEADER_HEIGHT so content starts below the bar; content
 * scrolls underneath it.
 *
 * Layout: logo + điều hướng (Khám phá · Bảng giá) bên trái; ô tìm kiếm ở giữa;
 * trợ giúp · ngôn ngữ · thông báo · tài khoản bên phải qua UtilityControls.
 *
 * Hidden on the landing ("/"), inside the course player ("/courses/<slug>") and
 * on the auth routes, which all carry their own chrome. Because the auth routes
 * no longer render this bar at all, the old "/login" trimming (hide
 * my-learning/search/account) is gone — it was unreachable, not a rule.
 */
const Header = ({ navCategories }: { navCategories: NavCategoryGroup[] }) => {
  const pathname = usePathname();
  const { t } = useTranslation();
  const brand = useBrand();

  const [isScrolled, setIsScrolled] = useState(false);
  // Header sở hữu state của mega-menu: panel mờ đục bung ra dưới một dải TRONG
  // SUỐT (header chưa cuộn) trông như hai mặt phẳng rời nhau, nên khi panel mở
  // ta bật luôn chrome kính mờ giống lúc đã cuộn.
  const [exploreOpen, setExploreOpen] = useState(false);

  useEffect(() => {
    const handleScroll = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target && target.scrollTop !== undefined) {
        setIsScrolled(target.scrollTop > 10);
      } else {
        setIsScrolled(window.scrollY > 10);
      }
    };

    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll, { capture: true });
    };
  }, []);

  if (isHeaderHidden(pathname)) return null;

  return (
    <Box
      component="header"
      sx={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: HEADER_HEIGHT,
        zIndex: 1100,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        px: { xs: 2, sm: 3 },
        // Transparent overlay: only the interactive clusters capture pointer
        // events, so clicks pass through the empty middle to the content below.
        pointerEvents: "none",

        // Dynamic background styling when scrolled (glassy chrome).
        transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        backgroundColor: isScrolled || exploreOpen ? "background.header" : "transparent",
        backdropFilter: isScrolled || exploreOpen ? "blur(12px)" : "none",
        borderBottom: "1px solid",
        borderColor: isScrolled || exploreOpen ? "divider" : "transparent",
        boxShadow: isScrolled ? "0 4px 20px rgba(var(--lh-shadow-rgb),0.08)" : "none",
      }}
    >
      {/* ── Left — logo + điều hướng ── */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: { xs: 0.5, sm: 1 },
          pointerEvents: "auto",
        }}
      >
        {/* Hamburger đứng TRƯỚC logo (thói quen mobile); chỉ hiện dưới `md`. */}
        <HeaderMobileNav groups={navCategories} />
        <Tooltip title={t("common.home")} placement="bottom">
          <Link
            href={HOME}
            aria-label={brand.siteName}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              textDecoration: "none",
            }}
          >
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 35,
                height: 35,
                borderRadius: "var(--lh-radius-xs)",
                color: "primary.main",
                border: "1px solid",
                borderColor: "divider",
                transition: "all 0.2s ease",
                "&:hover": {
                  borderColor: "primary.main",
                  color: "primary.dark",
                },
              }}
            >
              <Image
                src={brand.assets.logo ?? brand.assets.favicon}
                alt={brand.siteName}
                width={35}
                height={35}
                style={{ objectFit: "contain" }}
              />
            </Box>
          </Link>
        </Tooltip>
        {/* "Khám phá" đứng ĐẦU: nó là mục duy nhất luôn có mặt, trong khi
            `HeaderMyLearningLink` trả null cho giáo viên và cả khi session đang
            tải — để nó đầu thì nav nhảy chỗ mỗi lần tải nguội. Thứ tự này cũng
            khớp drawer mobile, vốn đã dẫn bằng Khám phá. */}
        <HeaderExploreMenu
          groups={navCategories}
          open={exploreOpen}
          onOpenChange={setExploreOpen}
        />
        <HeaderMyLearningLink />
        <HeaderPricingLink />
      </Box>

      {/* ── Middle — search bar ── */}
      <Box sx={{ pointerEvents: "auto" }}>
        <Suspense fallback={null}>
          <HeaderSearchBar />
        </Suspense>
      </Box>

      {/* ── Right — trợ giúp · ngôn ngữ · thông báo · tài khoản ── */}
      <UtilityControls help account sx={{ pointerEvents: "auto" }} />
    </Box>
  );
};

export default Header;
