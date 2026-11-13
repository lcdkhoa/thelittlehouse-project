"use client";

import { Box, Drawer, IconButton, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { useBrand } from "@/brands/BrandContext";
import HeaderSearchBar from "@/components/Header/components/HeaderSearchBar";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { MenuIcon } from "@/components/icons";
import { HOME } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  ADMIN_NAV_GROUPS,
  isAdminNavActive,
  type AdminBadgeKey,
  type AdminNavItemDef,
} from "./admin-nav-items";
import { TEACH_RAIL_WIDTH } from "./TeachShell";

export const ADMIN_RAIL_WIDTH = TEACH_RAIL_WIDTH;

export type AdminBadges = Record<AdminBadgeKey, number>;

interface AdminShellProps {
  children: ReactNode;
  badges: AdminBadges;
}

export default function AdminShell({ children, badges }: AdminShellProps) {
  const pathname = usePathname();
  const brand = useBrand();
  const { t } = useTranslation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderNavList = (onItemClick?: () => void) => (
    <Box
      component="nav"
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 0.5,
        p: 1.5,
        flex: 1,
        whiteSpace: "nowrap",
      }}
    >
      {ADMIN_NAV_GROUPS.map((group, groupIndex) => (
        <Box key={group.labelKey} sx={{ mb: 1 }}>
          <Typography
            component="div"
            sx={{
              fontFamily: "var(--font-mono)",
              fontSize: "var(--lh-text-2xs)",
              letterSpacing: ".12em",
              textTransform: "uppercase",
              color: "text.secondary",
              mt: groupIndex === 0 ? 0 : 1.5,
              mb: 0.75,
              px: 1.25,
              fontWeight: 700,
            }}
          >
            {t(group.labelKey)}
          </Typography>

          {group.items.map((item: AdminNavItemDef) => {
            const active = isAdminNavActive(item, pathname);
            const Icon = item.icon;
            const count = item.badgeKey ? (badges?.[item.badgeKey] ?? 0) : 0;

            return (
              <Box
                key={item.href}
                component={Link}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={onItemClick}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.25,
                  height: "var(--lh-row)",
                  px: 1.25,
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
                  {t(item.labelKey)}
                </Typography>
                {count > 0 ? (
                  <Box
                    component="span"
                    aria-label={`${count}`}
                    sx={{
                      ml: "auto",
                      fontSize: "var(--lh-text-2xs)",
                      fontWeight: 700,
                      px: 0.85,
                      py: 0.125,
                      borderRadius: "var(--lh-radius-pill)",
                      bgcolor: item.badgeKey === "health" ? "error.light" : "warning.light",
                      color: item.badgeKey === "health" ? "error.dark" : "warning.dark",
                      lineHeight: 1.5,
                    }}
                  >
                    {count}
                  </Box>
                ) : null}
              </Box>
            );
          })}
        </Box>
      ))}
    </Box>
  );

  return (
    <Box
      data-mode="admin"
      sx={{
        display: "grid",
        gridTemplateAreas: {
          xs: `
            "header"
            "main"
          `,
          md: `
            "rail header"
            "rail main"
          `,
        },
        gridTemplateColumns: {
          xs: "100%",
          md: `${ADMIN_RAIL_WIDTH}px 1fr`,
        },
        gridTemplateRows: {
          xs: "auto 1fr",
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
          {/* Mobile hamburger menu & logo */}
          <Box sx={{ display: { xs: "flex", md: "none" }, alignItems: "center", gap: 1 }}>
            <IconButton
              onClick={() => setMobileOpen(true)}
              aria-label={t("admin.nav.menu")}
              edge="start"
              size="small"
              sx={{ color: "text.primary" }}
            >
              <MenuIcon size={20} />
            </IconButton>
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

      {/* ── Desktop Admin rail ── */}
      <Box
        component="aside"
        data-testid="admin-rail"
        aria-label={t("admin.nav.ariaLabel")}
        sx={{
          gridArea: "rail",
          width: ADMIN_RAIL_WIDTH,
          position: "sticky",
          top: 0,
          height: "100dvh",
          alignSelf: "start",
          display: { xs: "none", md: "flex" },
          flexDirection: "column",
          borderRight: "1px solid",
          borderColor: "divider",
          overflowX: "hidden",
          overflowY: "auto",
          bgcolor: "background.paper",
          zIndex: 10,
        }}
      >
        {/* Logo in desktop rail */}
        <Box
          sx={{
            display: "flex",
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

        {/* 5 nav groups */}
        {renderNavList()}
      </Box>

      {/* ── Mobile Drawer ── */}
      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        anchor="left"
        slotProps={{
          paper: {
            "aria-label": t("admin.nav.ariaLabel"),
            sx: {
              width: ADMIN_RAIL_WIDTH,
              bgcolor: "background.paper",
              overflowY: "auto",
            },
          },
        }}
      >
        <Box
          sx={{
            display: "flex",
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
            onClick={() => setMobileOpen(false)}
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
        {renderNavList(() => setMobileOpen(false))}
      </Drawer>

      {/* ── Main content area ── */}
      <Box
        component="main"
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
