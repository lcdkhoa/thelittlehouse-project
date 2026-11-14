"use client";

import { Box, Drawer, IconButton } from "@mui/material";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useRef, useState, type JSX, type ReactNode } from "react";
import { useBrand } from "@/brands/BrandContext";
import { GuardedLink, ShellLeaveGuardProvider } from "@/components/AppShell/leave-guard";
import AppRail from "@/components/AppShell/rail/AppRail";
import type { RailState } from "@/components/AppShell/rail/rail-cookie";
import { useRailCollapsed } from "@/components/AppShell/rail/useRailCollapsed";
import { ShellNavProvider } from "@/components/AppShell/shell-nav-context";
import ShellTopbar from "@/components/AppShell/ShellTopbar";
import { MenuIcon } from "@/components/icons";
import { HOME } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { CHROME } from "@/styles/chrome";
import {
  ADMIN_NAV_GROUPS,
  adminActiveHref,
  adminRailGroups,
  type AdminBadges,
} from "./admin-nav-items";

export type { AdminBadges };

export interface AdminShellProps {
  children: ReactNode;
  badges: AdminBadges;
  crumbs: ReactNode;
  initialRail: RailState;
}

export default function AdminShell({
  children,
  badges,
  crumbs,
  initialRail,
}: AdminShellProps): JSX.Element {
  const pathname = usePathname();
  const brand = useBrand();
  const { t } = useTranslation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  const { collapsed, toggle } = useRailCollapsed({ initial: initialRail, forceCollapsed: false });

  const activeHref = adminActiveHref(pathname) ?? null;
  const activeItem = ADMIN_NAV_GROUPS.flatMap((g) => g.items).find((it) => it.href === activeHref);
  const activeLabelKey = activeItem?.labelKey ?? null;
  const groups = adminRailGroups(badges);

  const closeDrawer = (returnFocus = false) => {
    setDrawerOpen(false);
    if (returnFocus) {
      requestAnimationFrame(() => menuBtnRef.current?.focus());
    }
  };

  const mobileStart = (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <IconButton
        ref={menuBtnRef}
        aria-label={t("shell.rail.openMenu")}
        onClick={() => setDrawerOpen(true)}
        size="small"
      >
        <MenuIcon size={20} />
      </IconButton>
      <GuardedLink
        href={HOME}
        aria-label={brand.siteName}
        style={{
          display: "flex",
          alignItems: "center",
          textDecoration: "none",
          color: "inherit",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            borderRadius: "var(--lh-radius-sm)",
            border: "1px solid",
            borderColor: "divider",
          }}
        >
          <Image
            src={brand.assets.logo ?? brand.assets.favicon}
            alt={brand.siteName}
            width={24}
            height={24}
            style={{ objectFit: "contain" }}
          />
        </Box>
      </GuardedLink>
    </Box>
  );

  return (
    <ShellLeaveGuardProvider>
      <ShellNavProvider activeLabelKey={activeLabelKey}>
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
              md: "auto 1fr",
            },
            gridTemplateRows: {
              xs: "auto 1fr",
              md: "auto 1fr",
            },
            minHeight: "100%",
          }}
        >
          <Box sx={{ gridArea: "rail", display: { xs: "none", md: "flex" } }}>
            <AppRail
              groups={groups}
              footerItems={[]}
              activeHref={activeHref}
              collapsed={collapsed}
              onToggle={toggle}
              variant="docked"
              ariaLabel={t("admin.nav.ariaLabel")}
              testId="admin-rail"
            />
          </Box>

          <ShellTopbar crumbs={crumbs} mobileStart={mobileStart} />

          <Box sx={{ gridArea: "main", minWidth: 0 }}>{children}</Box>

          <Drawer
            anchor="left"
            open={drawerOpen}
            onClose={() => closeDrawer(true)}
            slotProps={{ paper: { sx: { width: CHROME.railWidth } } }}
          >
            <AppRail
              groups={groups}
              footerItems={[]}
              activeHref={activeHref}
              collapsed={false}
              variant="drawer"
              onItemClick={() => closeDrawer(false)}
              ariaLabel={t("admin.nav.ariaLabel")}
              testId="admin-rail-drawer"
            />
          </Drawer>
        </Box>
      </ShellNavProvider>
    </ShellLeaveGuardProvider>
  );
}
