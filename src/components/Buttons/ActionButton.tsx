"use client";

import { Button, type ButtonProps, type SxProps, type Theme } from "@mui/material";

export type ActionButtonVariant = "primary" | "secondary" | "danger";

interface ActionButtonProps extends Omit<ButtonProps, "variant" | "color"> {
  /** Visual intent. Defaults to "primary". */
  buttonVariant?: ActionButtonVariant;
  sx?: SxProps<Theme>;
}

// Shared, theme-aware action button used across dialogs and controls.
// All colors derive from the semantic palette so it re-themes with the brand.
const baseSx: SxProps<Theme> = {
  borderRadius: "var(--lh-radius-xs)",
  textTransform: "none",
  fontWeight: 700,
  fontSize: "var(--lh-text-md)",
  px: 2.5,
  py: 0.85,
};

const variantSx: Record<ActionButtonVariant, SxProps<Theme>> = {
  primary: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.primary.contrastText,
      background: `linear-gradient(90deg, ${p.primary.main} 0%, ${p.primary.dark} 100%)`,
      "&:hover": {
        background: `linear-gradient(90deg, ${p.primary.main} 0%, ${p.primary.dark} 100%)`,
        boxShadow: `0 6px 20px rgba(${p.primary.mainChannel} / 0.4)`,
      },
      "&.Mui-disabled": { opacity: 0.55, color: p.primary.contrastText },
    };
  },
  secondary: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.text.secondary,
      background: "transparent",
      border: `1px solid ${p.divider}`,
      "&:hover": {
        background: p.action.hover,
        borderColor: p.text.disabled,
      },
    };
  },
  danger: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.error.contrastText,
      background: `linear-gradient(90deg, ${p.error.main} 0%, ${p.error.dark} 100%)`,
      "&:hover": {
        background: `linear-gradient(90deg, ${p.error.dark} 0%, ${p.error.dark} 100%)`,
        boxShadow: `0 6px 20px rgba(${p.error.mainChannel} / 0.4)`,
      },
      "&.Mui-disabled": { opacity: 0.55, color: p.error.contrastText },
    };
  },
};

export default function ActionButton({
  buttonVariant = "primary",
  sx,
  ...props
}: ActionButtonProps) {
  return (
    <Button
      variant="contained"
      disableElevation
      sx={[baseSx, variantSx[buttonVariant], ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
      {...props}
    />
  );
}
