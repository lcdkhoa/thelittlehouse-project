"use client";

import { Box, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { JSX, ReactNode } from "react";
import { useBrand } from "@/brands/BrandContext";
import { GuardedLink, ShellLeaveGuardProvider } from "@/components/AppShell/leave-guard";
import AppRail from "@/components/AppShell/rail/AppRail";
import type { RailState } from "@/components/AppShell/rail/rail-cookie";
import type { RailGroup, RailItem } from "@/components/AppShell/rail/types";
import { useRailCollapsed } from "@/components/AppShell/rail/useRailCollapsed";
import { ShellNavProvider } from "@/components/AppShell/shell-nav-context";
import { RailCrumb } from "@/components/AppShell/ShellCrumbs";
import ShellTopbar from "@/components/AppShell/ShellTopbar";
import {
  BookIcon,
  BookOpenIcon,
  CalendarIcon,
  MedalIcon,
  StickyNoteIcon,
  UserCircleIcon,
} from "@/components/icons";
import { HOME } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";

export interface LearnShellProps {
  children: ReactNode;
  initialRail: RailState;
}

const LEARN_HEADER_ITEMS = [
  { href: "/my-learning", labelKey: "myLearning.tabs.today", icon: BookOpenIcon },
  { href: "/courses", labelKey: "myLearning.tabs.courses", icon: BookIcon },
  { href: "/my-learning/schedule", labelKey: "myLearning.tabs.schedule", icon: CalendarIcon },
  { href: "/my-learning/notes", labelKey: "myLearning.tabs.notes", icon: StickyNoteIcon },
  {
    href: "/my-learning/certificates",
    labelKey: "myLearning.tabs.certificates",
    icon: MedalIcon,
  },
];

const LEARN_SUBNAV_ITEMS: RailItem[] = [
  { href: "/my-learning", labelKey: "myLearning.tabs.today", icon: BookOpenIcon },
  { href: "/my-learning/schedule", labelKey: "myLearning.tabs.schedule", icon: CalendarIcon },
  { href: "/my-learning/notes", labelKey: "myLearning.tabs.notes", icon: StickyNoteIcon },
  {
    href: "/my-learning/certificates",
    labelKey: "myLearning.tabs.certificates",
    icon: MedalIcon,
  },
];

export const LEARN_RAIL_GROUPS: RailGroup[] = [
  {
    labelKey: "myLearning.navGroup",
    items: LEARN_SUBNAV_ITEMS,
  },
];

const LEARN_TABBAR_ITEMS = [
  { href: "/my-learning", labelKey: "myLearning.tabs.today", icon: BookOpenIcon },
  { href: "/courses", labelKey: "myLearning.tabs.courses", icon: BookIcon },
  { href: "/my-learning/schedule", labelKey: "myLearning.tabs.schedule", icon: CalendarIcon },
  { href: "/account", labelKey: "myLearning.tabs.account", icon: UserCircleIcon },
];

function getActiveHref(items: { href: string }[], pathname: string): string {
  return items.reduce((best, it) => {
    const matches = pathname === it.href || pathname.startsWith(`${it.href}/`);
    return matches && it.href.length > best.length ? it.href : best;
  }, "");
}

export default function LearnShell({ children, initialRail }: LearnShellProps): JSX.Element {
  const pathname = usePathname();
  const brand = useBrand();
  const { t } = useTranslation();

  const { collapsed, toggle } = useRailCollapsed({ initial: initialRail, forceCollapsed: false });

  const headerActiveHref = getActiveHref(LEARN_HEADER_ITEMS, pathname);
  const subnavActiveHref = getActiveHref(LEARN_SUBNAV_ITEMS, pathname);
  const tabbarActiveHref = getActiveHref(LEARN_TABBAR_ITEMS, pathname);

  const activeItem = LEARN_SUBNAV_ITEMS.find((it) => it.href === subnavActiveHref);
  const activeLabelKey = activeItem?.labelKey ?? null;

  const footerItems: RailItem[] = [
    { href: "/courses", labelKey: "teach.nav.library", icon: BookIcon },
  ];

  const mobileStart = (
    <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 1, md: 2 }, minWidth: 0 }}>
      <GuardedLink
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
      </GuardedLink>

      {/* 4 My-Learning tabs + Library link (hidden on xs, sm..md only) */}
      <Box
        component="nav"
        aria-label={t("myLearning.navAria")}
        sx={{
          display: { xs: "none", sm: "flex" },
          alignItems: "center",
          gap: 0.5,
          flexWrap: "wrap",
        }}
      >
        {LEARN_HEADER_ITEMS.map((it) => {
          const active = it.href === headerActiveHref;
          const Icon = it.icon;
          return (
            <Box
              key={it.href}
              component={Link}
              href={it.href}
              aria-current={active ? "page" : undefined}
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.75,
                height: 36,
                px: 1.5,
                borderRadius: "var(--lh-radius-sm)",
                textDecoration: "none",
                color: active ? "primary.main" : "text.secondary",
                bgcolor: active ? "action.selected" : "transparent",
                fontWeight: active ? 700 : 500,
                fontSize: "var(--lh-text-sm)",
                lineHeight: 1.2,
                whiteSpace: "nowrap",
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
              <Icon size={16} />
              <Typography component="span" sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                {t(it.labelKey)}
              </Typography>
            </Box>
          );
        })}
      </Box>
    </Box>
  );

  return (
    <ShellLeaveGuardProvider>
      <ShellNavProvider activeLabelKey={activeLabelKey}>
        <Box
          data-mode="learn"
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
              xs: "minmax(0, 1fr)",
              md: "auto minmax(0, 1fr)",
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
              groups={LEARN_RAIL_GROUPS}
              footerItems={footerItems}
              activeHref={subnavActiveHref}
              collapsed={collapsed}
              onToggle={toggle}
              variant="docked"
              ariaLabel={t("myLearning.navAria")}
              testId="learn-rail"
            />
          </Box>

          <ShellTopbar crumbs={<RailCrumb />} mobileStart={mobileStart} />

          {/* ── Main content (div thường để tránh lồng landmark khi ModernPageContainer bọc main) ── */}
          <Box
            sx={{
              gridArea: "main",
              minWidth: 0,
            }}
          >
            {/* Dải chip điều hướng ngang trên mobile (< sm) cho 4 mục góc học tập (F1, D-433) */}
            <Box
              component="nav"
              data-testid="learn-mobile-chips"
              aria-label={t("myLearning.navAria")}
              sx={{
                display: { xs: "flex", sm: "none" },
                alignItems: "center",
                gap: 1,
                px: { xs: 2, md: 3 },
                py: 1.25,
                overflowX: "auto",
                borderBottom: "1px solid",
                borderColor: "divider",
                bgcolor: "background.paper",
                scrollbarWidth: "none",
                "&::-webkit-scrollbar": { display: "none" },
              }}
            >
              {LEARN_SUBNAV_ITEMS.map((it) => {
                const active = it.href === subnavActiveHref;
                const Icon = it.icon;
                return (
                  <Box
                    key={it.href}
                    component={Link}
                    href={it.href}
                    aria-current={active ? "page" : undefined}
                    sx={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 0.75,
                      height: 32,
                      px: 1.5,
                      borderRadius: "var(--lh-radius-sm)",
                      textDecoration: "none",
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      fontSize: "var(--lh-text-sm)",
                      fontWeight: active ? 700 : 500,
                      color: active ? "primary.main" : "text.secondary",
                      bgcolor: active ? "action.selected" : "transparent",
                      border: "1px solid",
                      borderColor: active ? "primary.main" : "divider",
                      transition: (theme) =>
                        theme.transitions.create(["background-color", "color", "border-color"], {
                          duration: theme.transitions.duration.shorter,
                        }),
                      "& svg": { flexShrink: 0 },
                      "&:hover": {
                        bgcolor: active ? "action.selected" : "action.hover",
                        color: active ? "primary.main" : "text.primary",
                      },
                    }}
                  >
                    <Icon size={16} />
                    <Typography
                      component="span"
                      sx={{ fontSize: "inherit", fontWeight: "inherit" }}
                    >
                      {t(it.labelKey)}
                    </Typography>
                  </Box>
                );
              })}
            </Box>

            {children}
          </Box>

          {/* ── Fixed mobile bottom tab bar (4 items, xs only) ── */}
          <Box
            component="nav"
            data-tabbar
            aria-label={t("myLearning.mobileNavAria")}
            sx={{
              display: { xs: "grid", sm: "none" },
              gridTemplateColumns: "repeat(4, 1fr)",
              position: "fixed",
              bottom: 0,
              left: 0,
              right: 0,
              height: "var(--lh-tabbar-h)",
              minHeight: 52,
              bgcolor: "background.paper",
              borderTop: "1px solid",
              borderColor: "divider",
              zIndex: 1100,
            }}
          >
            {LEARN_TABBAR_ITEMS.map((it) => {
              const active =
                it.href === "/my-learning"
                  ? pathname === "/my-learning"
                  : it.href === tabbarActiveHref;
              const Icon = it.icon;
              return (
                <Box
                  key={it.href}
                  component={Link}
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 0.25,
                    height: "100%",
                    minHeight: 52,
                    textDecoration: "none",
                    color: active ? "primary.main" : "text.secondary",
                    fontSize: "var(--lh-text-2xs)",
                    fontWeight: active ? 700 : 500,
                    transition: (theme) =>
                      theme.transitions.create("color", {
                        duration: theme.transitions.duration.shorter,
                      }),
                    "&:hover": {
                      color: active ? "primary.main" : "text.primary",
                    },
                  }}
                >
                  <Icon size={20} />
                  <Typography
                    component="span"
                    sx={{
                      fontSize: "inherit",
                      fontWeight: "inherit",
                      lineHeight: 1,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {t(it.labelKey)}
                  </Typography>
                </Box>
              );
            })}
          </Box>
        </Box>
      </ShellNavProvider>
    </ShellLeaveGuardProvider>
  );
}
