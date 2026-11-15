"use client";

import Box from "@mui/material/Box";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import Image from "next/image";
import type { JSX } from "react";
import { useBrand } from "@/brands/BrandContext";
import { GuardedLink } from "@/components/AppShell/leave-guard";
import { ChevronDoubleIcon } from "@/components/icons";
import { HOME } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { CHROME } from "@/styles/chrome";
import { tokens } from "@/styles/color";
import type { RailGroup, RailItem } from "./types";

export interface AppRailProps {
  groups: RailGroup[];
  footerItems: RailItem[];
  activeHref: string | null;
  collapsed: boolean;
  onToggle?: () => void;
  variant: "docked" | "drawer";
  onItemClick?: () => void;
  ariaLabel: string;
  testId: string;
}

export default function AppRail({
  groups,
  footerItems,
  activeHref,
  collapsed,
  onToggle,
  variant,
  onItemClick,
  ariaLabel,
  testId,
}: AppRailProps): JSX.Element {
  const { t } = useTranslation();
  const brand = useBrand();
  const isCollapsed = variant === "drawer" ? false : collapsed;
  const width = isCollapsed ? CHROME.railWidthCollapsed : CHROME.railWidth;

  const renderItem = (item: RailItem, isFooter = false) => {
    const Icon = item.icon;
    const label = t(item.labelKey);
    const isActive = activeHref === item.href;
    const hasBadge = typeof item.badge === "number" && item.badge > 0;

    const link = (
      <GuardedLink
        key={item.href}
        href={item.href}
        aria-current={isActive ? "page" : undefined}
        aria-label={isCollapsed ? (hasBadge ? `${label}, ${item.badge}` : label) : undefined}
        onClick={onItemClick}
        style={{ textDecoration: "none", color: "inherit", display: "block" }}
      >
        <Box
          sx={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: isCollapsed ? "center" : "flex-start",
            gap: isCollapsed ? 0 : "12px",
            height: CHROME.navRow,
            px: isCollapsed ? 0 : 1.5,
            borderRadius: `${CHROME.controlRadius}px`,
            bgcolor: isActive ? "action.selected" : "transparent",
            color: isActive ? "primary.dark" : isFooter ? "text.secondary" : "text.primary",
            fontSize: "var(--lh-text-md)",
            fontWeight: isActive ? 600 : 500,
            transition: `background-color ${tokens.motion.fast} ${tokens.motion.ease}`,
            "&:hover": {
              bgcolor: isActive ? "action.selected" : "action.hover",
            },
          }}
        >
          {isActive && (
            <Box
              sx={{
                position: "absolute",
                left: -12,
                top: 9,
                bottom: 9,
                width: 3,
                borderRadius: "0 3px 3px 0",
                bgcolor: "primary.main",
              }}
            />
          )}
          <Box sx={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
            <Icon size={18} />
            {hasBadge && isCollapsed && (
              <Box
                sx={{
                  position: "absolute",
                  top: -2,
                  right: -2,
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  bgcolor: "secondary.main",
                  border: "1.5px solid",
                  borderColor: "background.paper",
                }}
              />
            )}
          </Box>
          {!isCollapsed && (
            <Typography
              component="span"
              sx={{
                fontSize: "var(--lh-text-md)",
                fontWeight: isActive ? 600 : 500,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                flex: 1,
                minWidth: 0,
              }}
            >
              {label}
            </Typography>
          )}
          {hasBadge && !isCollapsed && (
            <Box
              component="span"
              sx={{
                px: 0.75,
                py: 0.125,
                borderRadius: "var(--lh-radius-pill)",
                bgcolor: "secondary.main",
                color: "secondary.contrastText",
                fontSize: "var(--lh-text-xs)",
                fontWeight: 600,
                lineHeight: 1.4,
              }}
            >
              {item.badge}
            </Box>
          )}
        </Box>
      </GuardedLink>
    );

    return (
      <Tooltip
        key={item.href}
        title={label}
        placement="right"
        disableHoverListener={!isCollapsed}
        disableFocusListener={!isCollapsed}
      >
        {link}
      </Tooltip>
    );
  };

  return (
    <Box
      component="aside"
      data-testid={testId}
      data-rail={isCollapsed ? "collapsed" : "expanded"}
      aria-label={ariaLabel}
      sx={{
        position: variant === "docked" ? "sticky" : "relative",
        top: 0,
        height: variant === "docked" ? "100dvh" : "100%",
        width,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        bgcolor: "background.paper",
        borderRight: "1px solid",
        borderColor: "divider",
        transition: `width ${tokens.motion.base} ${tokens.motion.ease}`,
        "@media (prefers-reduced-motion: reduce)": {
          transition: "none",
        },
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: isCollapsed ? "center" : "flex-start",
          height: CHROME.topbarHeight,
          px: isCollapsed ? 0 : 2.5,
          borderBottom: "1px solid",
          borderColor: "divider",
          flexShrink: 0,
        }}
      >
        <GuardedLink
          href={HOME}
          aria-label={brand.siteName}
          onClick={onItemClick}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            textDecoration: "none",
            color: "inherit",
            minWidth: 0,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 34,
              height: 34,
              borderRadius: "var(--lh-radius-sm)",
              border: "1px solid",
              borderColor: "divider",
              flexShrink: 0,
            }}
          >
            <Image
              src={brand.assets.logo ?? brand.assets.favicon}
              alt={brand.siteName}
              width={26}
              height={26}
              style={{ objectFit: "contain" }}
            />
          </Box>
          {!isCollapsed && (
            <Typography
              component="span"
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 600,
                fontSize: "var(--lh-text-base)",
                color: "text.primary",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {brand.siteName}
            </Typography>
          )}
        </GuardedLink>
      </Box>

      <Box
        component="nav"
        sx={{
          flex: 1,
          overflowY: "auto",
          px: 1.5,
          py: 1.5,
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
        }}
      >
        {groups.map((group, groupIdx) => (
          <Box
            key={group.labelKey ?? groupIdx}
            sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}
          >
            {group.labelKey && !isCollapsed && (
              <Typography
                component="div"
                sx={{
                  fontSize: "var(--lh-text-xs)",
                  fontWeight: 600,
                  color: "text.secondary",
                  mt: groupIdx === 0 ? 0 : "14px",
                  mb: "6px",
                  px: 1.5,
                }}
              >
                {t(group.labelKey)}
              </Typography>
            )}
            {group.labelKey && isCollapsed && groupIdx > 0 && (
              <Box
                sx={{
                  width: 20,
                  height: "1px",
                  bgcolor: "divider",
                  mx: "auto",
                  my: 1,
                }}
              />
            )}
            {group.items.map((item) => renderItem(item))}
          </Box>
        ))}
      </Box>

      <Box
        sx={{
          borderTop: "1px solid",
          borderColor: "divider",
          px: 1.5,
          py: 1.25,
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
        }}
      >
        {footerItems.map((item) => renderItem(item, true))}
        {variant === "docked" && onToggle && (
          <Tooltip
            title={t("shell.rail.expand")}
            placement="right"
            disableHoverListener={!isCollapsed}
            disableFocusListener={!isCollapsed}
          >
            <Box
              component="button"
              type="button"
              onClick={onToggle}
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? t("shell.rail.expand") : t("shell.rail.collapse")}
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: isCollapsed ? "center" : "flex-start",
                gap: isCollapsed ? 0 : "12px",
                height: CHROME.navRow,
                px: isCollapsed ? 0 : 1.5,
                borderRadius: `${CHROME.controlRadius}px`,
                border: "none",
                bgcolor: "transparent",
                color: "text.secondary",
                cursor: "pointer",
                fontSize: "var(--lh-text-md)",
                fontWeight: 500,
                fontFamily: "inherit",
                "&:hover": {
                  bgcolor: "action.hover",
                },
              }}
            >
              <Box
                sx={{
                  display: "inline-flex",
                  transform: isCollapsed ? "rotate(-90deg)" : "rotate(90deg)",
                  transition: `transform ${tokens.motion.base} ${tokens.motion.ease}`,
                  "@media (prefers-reduced-motion: reduce)": {
                    transition: "none",
                  },
                }}
              >
                <ChevronDoubleIcon size={18} />
              </Box>
              {!isCollapsed && (
                <Typography
                  component="span"
                  sx={{ fontSize: "var(--lh-text-md)", fontWeight: 500 }}
                >
                  {t("shell.rail.collapse")}
                </Typography>
              )}
            </Box>
          </Tooltip>
        )}
      </Box>
    </Box>
  );
}
