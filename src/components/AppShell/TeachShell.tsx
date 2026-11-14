"use client";

import { Box, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { useBrand } from "@/brands/BrandContext";
import HeaderSearchBar from "@/components/Header/components/HeaderSearchBar";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { CreditCardIcon, StackIcon } from "@/components/icons";
import { HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { TEACH_NAV_ITEMS } from "./teach-nav-items";

/** Bề rộng rail giáo viên (px). Khớp với --lh-pattern-shift = 120px (240/2) trong theme. */
export const TEACH_RAIL_WIDTH = 240;

interface TeachShellProps {
  children: ReactNode;
}

export default function TeachShell({ children }: TeachShellProps) {
  const pathname = usePathname();
  const brand = useBrand();
  const { user } = useAuth();
  const { t } = useTranslation();

  // So khớp mục rail: /teach là "Hôm nay" chỉ sáng khi pathname === "/teach";
  // các mục khác so khớp tiền tố: /teach/classroom/abc sáng /teach/classroom.
  const activeHref = TEACH_NAV_ITEMS.reduce((best, it) => {
    let matches = false;
    if (it.href === "/teach") {
      matches = pathname === "/teach";
    } else if (it.href === "/teach/courses") {
      matches =
        pathname === "/teach/courses" ||
        pathname.startsWith("/teach/courses/") ||
        pathname === "/teach/lessons" ||
        pathname.startsWith("/teach/lessons/");
    } else {
      matches = pathname === it.href || pathname.startsWith(`${it.href}/`);
    }
    return matches && it.href.length > best.length ? it.href : best;
  }, "");

  const showBilling = Boolean(brand.flags.billing && user?.role !== "student");

  return (
    <Box
      data-mode="teach"
      sx={{
        display: "grid",
        gridTemplateAreas: {
          xs: `
            "header"
            "rail"
            "main"
          `,
          md: `
            "rail header"
            "rail main"
          `,
        },
        gridTemplateColumns: {
          xs: "100%",
          md: `${TEACH_RAIL_WIDTH}px 1fr`,
        },
        gridTemplateRows: {
          xs: "auto auto 1fr",
          md: "auto 1fr",
        },
        minHeight: "100%",
      }}
    >
      {/* ── Top utility header ── */}
      <Box
        component="header"
        sx={{
          gridArea: "header",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 2,
          pl: { xs: 2, md: 3 },
          pr: { xs: 4, md: 3 },
          py: 1.5,
          minHeight: 64,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
          {/* Logo on mobile header (desktop has logo in aside rail) */}
          <Box sx={{ display: { xs: "flex", md: "none" }, alignItems: "center" }}>
            <Link
              href={HOME}
              aria-label={brand.siteName}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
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
                  borderRadius: "var(--lh-radius-sm)",
                  border: "1px solid",
                  borderColor: "divider",
                }}
              >
                <Image
                  src={brand.assets.logo ?? brand.assets.favicon}
                  alt={brand.siteName}
                  width={28}
                  height={28}
                  style={{ objectFit: "contain" }}
                />
              </Box>
            </Link>
          </Box>
          <Suspense fallback={null}>
            <HeaderSearchBar />
          </Suspense>
        </Box>
        <UtilityControls help language notifications account />
      </Box>

      {/* ── Teacher rail ── */}
      <Box
        component="aside"
        data-testid="teach-rail"
        aria-label={t("teach.nav.ariaLabel")}
        sx={{
          gridArea: "rail",
          width: { xs: "100%", md: TEACH_RAIL_WIDTH },
          position: { xs: "static", md: "sticky" },
          top: 0,
          height: { xs: "auto", md: "100dvh" },
          alignSelf: "start",
          display: "flex",
          flexDirection: { xs: "row", md: "column" },
          borderRight: { xs: "none", md: "1px solid" },
          borderBottom: { xs: "1px solid", md: "none" },
          borderColor: "divider",
          overflowX: { xs: "auto", md: "hidden" },
          overflowY: { xs: "visible", md: "auto" },
          bgcolor: "background.paper",
          zIndex: 10,
        }}
      >
        {/* Logo in desktop rail */}
        <Box
          sx={{
            display: { xs: "none", md: "flex" },
            alignItems: "center",
            px: 2.5,
            py: 2,
            minHeight: 64,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          <Link
            href={HOME}
            aria-label={brand.siteName}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 35,
                height: 35,
                borderRadius: "var(--lh-radius-sm)",
                border: "1px solid",
                borderColor: "divider",
                flexShrink: 0,
              }}
            >
              <Image
                src={brand.assets.logo ?? brand.assets.favicon}
                alt={brand.siteName}
                width={28}
                height={28}
                style={{ objectFit: "contain" }}
              />
            </Box>
            <Typography
              component="span"
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: "var(--lh-text-md)",
                color: "text.primary",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {brand.siteName}
            </Typography>
          </Link>
        </Box>

        {/* 5 teach nav items */}
        <Box
          component="nav"
          sx={{
            display: "flex",
            flexDirection: { xs: "row", md: "column" },
            gap: 0.5,
            p: { xs: 1, md: 1.5 },
            flex: { xs: "none", md: 1 },
            whiteSpace: "nowrap",
          }}
        >
          {TEACH_NAV_ITEMS.map((it) => {
            const active = it.href === activeHref;
            const Icon = it.icon;
            return (
              <Box
                key={it.href}
                component={Link}
                href={it.href}
                aria-current={active ? "page" : undefined}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.25,
                  height: "var(--lh-row)",
                  px: 1.5,
                  borderRadius: "var(--lh-radius-sm)",
                  textDecoration: "none",
                  color: active ? "primary.main" : "text.secondary",
                  bgcolor: active ? "action.selected" : "transparent",
                  fontWeight: active ? 700 : 500,
                  fontSize: "var(--lh-text-sm)",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  transition: (theme) =>
                    theme.transitions.create(["background-color", "color"], {
                      duration: theme.transitions.duration.shorter,
                    }),
                  "& svg": { flexShrink: 0 },
                  "&:hover": {
                    bgcolor: active ? "action.selected" : "action.hover",
                    color: active ? "primary.main" : "text.primary",
                  },
                }}
              >
                <Icon size={18} />
                <Typography component="span" sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                  {t(it.labelKey)}
                </Typography>
              </Box>
            );
          })}
        </Box>

        {/* Đáy rail: Thư viện (luôn hiện, F2) + Bảng giá (khi billing bật) */}
        <Box
          sx={{
            mt: { xs: 0, md: "auto" },
            p: { xs: 1, md: 1.5 },
            borderTop: { xs: "none", md: "1px solid" },
            borderColor: "divider",
            display: "flex",
            flexDirection: { xs: "row", md: "column" },
            gap: 0.5,
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          {(() => {
            const isCoursesActive = pathname === "/courses" || pathname.startsWith("/courses/");
            return (
              <Box
                component={Link}
                href="/courses"
                aria-current={isCoursesActive ? "page" : undefined}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.25,
                  height: "var(--lh-row)",
                  px: 1.5,
                  borderRadius: "var(--lh-radius-sm)",
                  textDecoration: "none",
                  color: isCoursesActive ? "primary.main" : "text.secondary",
                  bgcolor: isCoursesActive ? "action.selected" : "transparent",
                  fontWeight: isCoursesActive ? 700 : 500,
                  fontSize: "var(--lh-text-sm)",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  transition: (theme) =>
                    theme.transitions.create(["background-color", "color"], {
                      duration: theme.transitions.duration.shorter,
                    }),
                  "& svg": { flexShrink: 0 },
                  "&:hover": {
                    bgcolor: isCoursesActive ? "action.selected" : "action.hover",
                    color: isCoursesActive ? "primary.main" : "text.primary",
                  },
                }}
              >
                <StackIcon size={18} />
                <Typography component="span" sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                  {t("teach.nav.library")}
                </Typography>
              </Box>
            );
          })()}

          {showBilling ? (
            <Box
              component={Link}
              href="/pricing"
              aria-current={pathname === "/pricing" ? "page" : undefined}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.25,
                height: "var(--lh-row)",
                px: 1.5,
                borderRadius: "var(--lh-radius-sm)",
                textDecoration: "none",
                color: pathname === "/pricing" ? "primary.main" : "text.secondary",
                bgcolor: pathname === "/pricing" ? "action.selected" : "transparent",
                fontWeight: pathname === "/pricing" ? 700 : 500,
                fontSize: "var(--lh-text-sm)",
                whiteSpace: "nowrap",
                flexShrink: 0,
                transition: (theme) =>
                  theme.transitions.create(["background-color", "color"], {
                    duration: theme.transitions.duration.shorter,
                  }),
                "& svg": { flexShrink: 0 },
                "&:hover": {
                  bgcolor: "action.hover",
                  color: "text.primary",
                },
              }}
            >
              <CreditCardIcon size={18} />
              <Typography component="span" sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                {t("header.pricing")}
              </Typography>
            </Box>
          ) : null}
        </Box>
      </Box>

      {/* ── Main content area ── */}
      <Box
        sx={{
          gridArea: "main",
          flex: 1,
          minWidth: 0,
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
