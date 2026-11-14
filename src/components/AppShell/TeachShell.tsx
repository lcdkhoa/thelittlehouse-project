"use client";

import { Box, Drawer, IconButton } from "@mui/material";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useRef, useState, type JSX, type ReactNode } from "react";
import { useBrand } from "@/brands/BrandContext";
import { GuardedLink, ShellLeaveGuardProvider } from "@/components/AppShell/leave-guard";
import AppRail from "@/components/AppShell/rail/AppRail";
import type { RailState } from "@/components/AppShell/rail/rail-cookie";
import type { RailItem } from "@/components/AppShell/rail/types";
import { useRailCollapsed } from "@/components/AppShell/rail/useRailCollapsed";
import { ShellNavProvider } from "@/components/AppShell/shell-nav-context";
import ShellTopbar from "@/components/AppShell/ShellTopbar";
import { CreditCardIcon, MenuIcon, StackIcon } from "@/components/icons";
import { HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { CHROME } from "@/styles/chrome";
import { TEACH_NAV_GROUPS, TEACH_NAV_ITEMS, teachActiveHref } from "./teach-nav-items";

export interface TeachShellProps {
  children: ReactNode;
  crumbs: ReactNode;
  initialRail: RailState;
}

export default function TeachShell({
  children,
  crumbs,
  initialRail,
}: TeachShellProps): JSX.Element {
  const pathname = usePathname();
  const brand = useBrand();
  const { user } = useAuth();
  const { t } = useTranslation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  const forceCollapsed = pathname.startsWith("/teach/lessons/");
  const { collapsed, toggle } = useRailCollapsed({ initial: initialRail, forceCollapsed });

  const activeHref = teachActiveHref(pathname);
  const activeItem = TEACH_NAV_ITEMS.find((it) => it.href === activeHref);
  const activeLabelKey = activeItem?.labelKey ?? null;

  const showBilling = Boolean(brand.flags.billing && user?.role !== "student");
  const footerItems: RailItem[] = [
    { href: "/courses", labelKey: "teach.nav.library", icon: StackIcon },
    ...(showBilling
      ? [{ href: "/pricing", labelKey: "header.pricing", icon: CreditCardIcon }]
      : []),
  ];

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
          data-mode="teach"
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
              groups={TEACH_NAV_GROUPS}
              footerItems={footerItems}
              activeHref={activeHref}
              collapsed={collapsed}
              onToggle={toggle}
              variant="docked"
              ariaLabel={t("teach.nav.ariaLabel")}
              testId="teach-rail"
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
              groups={TEACH_NAV_GROUPS}
              footerItems={footerItems}
              activeHref={activeHref}
              collapsed={false}
              variant="drawer"
              onItemClick={() => closeDrawer(false)}
              ariaLabel={t("teach.nav.ariaLabel")}
              testId="teach-rail-drawer"
            />
          </Drawer>
        </Box>
      </ShellNavProvider>
    </ShellLeaveGuardProvider>
  );
}
