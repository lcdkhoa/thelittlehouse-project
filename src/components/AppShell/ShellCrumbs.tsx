"use client";

import { Box, ButtonBase } from "@mui/material";
import { Fragment, type JSX } from "react";
import type { Crumb } from "@/components/ModernBreadcrumb";
import { useTranslation } from "@/contexts/LocaleContext";
import { GuardedLink } from "./leave-guard";
import { useShellActiveLabelKey } from "./shell-nav-context";

const labelSx = { fontSize: "var(--lh-text-sm)" } as const;

const linkSx = {
  ...labelSx,
  color: "text.secondary",
  textDecoration: "none",
  whiteSpace: "nowrap",
  flex: "0 1 auto",
  minWidth: 0,
  maxWidth: 280,
  overflow: "hidden",
  textOverflow: "ellipsis",
  "&:hover": { textDecoration: "underline" },
} as const;

const plainSx = {
  ...labelSx,
  color: "text.secondary",
  whiteSpace: "nowrap",
  flex: "0 1 auto",
  minWidth: 0,
  maxWidth: 280,
  overflow: "hidden",
  textOverflow: "ellipsis",
} as const;

const currentSx = {
  ...labelSx,
  fontWeight: 600,
  color: "text.primary",
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  flex: "0 1 auto",
} as const;

const separatorSx = {
  ...labelSx,
  color: "text.disabled",
  flexShrink: 0,
} as const;

export function ShellCrumbs({ items }: { items: Crumb[] }): JSX.Element {
  return (
    <Box
      component="nav"
      aria-label="breadcrumb"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.75,
        minWidth: 0,
        overflow: "hidden",
        ...labelSx,
      }}
    >
      {items.map((c, i) => {
        const last = i === items.length - 1;
        return (
          <Fragment key={`${c.label}-${i}`}>
            {last ? (
              <Box component="span" aria-current="page" sx={currentSx}>
                {c.label}
              </Box>
            ) : c.href ? (
              <Box component={GuardedLink} href={c.href} title={c.label} sx={linkSx}>
                {c.label}
              </Box>
            ) : c.onClick ? (
              <ButtonBase disableRipple onClick={c.onClick} title={c.label} sx={linkSx}>
                {c.label}
              </ButtonBase>
            ) : (
              <Box component="span" title={c.label} sx={plainSx}>
                {c.label}
              </Box>
            )}
            {!last ? (
              <Box component="span" aria-hidden sx={separatorSx}>
                /
              </Box>
            ) : null}
          </Fragment>
        );
      })}
    </Box>
  );
}

export function RailCrumb(): JSX.Element {
  const { t } = useTranslation();
  const key = useShellActiveLabelKey();
  return <ShellCrumbs items={key === null ? [] : [{ label: t(key) }]} />;
}
