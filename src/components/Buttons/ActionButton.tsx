"use client";

import { Button, type ButtonProps, type SxProps, type Theme } from "@mui/material";
import { alpha } from "@mui/material/styles";

export type ActionButtonVariant = "primary" | "secondary" | "danger";

interface ActionButtonProps extends Omit<ButtonProps, "variant" | "color"> {
  /** Visual intent. Defaults to "primary". */
  buttonVariant?: ActionButtonVariant;
  sx?: SxProps<Theme>;
}

// Shared, theme-aware action button used across dialogs and controls.
// All colors derive from the semantic palette so it re-themes with the brand.
const baseSx: SxProps<Theme> = {
  borderRadius: "10px",
  textTransform: "none",
  fontWeight: 700,
  fontSize: "0.875rem",
  px: 2.5,
  py: 0.85,
};

const variantSx: Record<ActionButtonVariant, SxProps<Theme>> = {
  primary: (theme) => ({
    color: theme.palette.primary.contrastText,
    background: `linear-gradient(90deg, ${theme.palette.primary.main} 0%, ${theme.palette.primary.dark} 100%)`,
    "&:hover": {
      background: `linear-gradient(90deg, ${theme.palette.primary.main} 0%, ${theme.palette.primary.dark} 100%)`,
      boxShadow: `0 6px 20px ${alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.5 : 0.4)}`,
    },
    "&.Mui-disabled": { opacity: 0.55, color: theme.palette.primary.contrastText },
  }),
  secondary: (theme) => ({
    color: theme.palette.text.secondary,
    background: "transparent",
    border: `1px solid ${theme.palette.divider}`,
    "&:hover": {
      background: theme.palette.action.hover,
      borderColor: theme.palette.text.disabled,
    },
  }),
  danger: (theme) => ({
    color: theme.palette.error.contrastText,
    background: `linear-gradient(90deg, ${theme.palette.error.main} 0%, ${theme.palette.error.dark} 100%)`,
    "&:hover": {
      background: `linear-gradient(90deg, ${theme.palette.error.dark} 0%, ${theme.palette.error.dark} 100%)`,
      boxShadow: `0 6px 20px ${alpha(theme.palette.error.main, 0.4)}`,
    },
    "&.Mui-disabled": { opacity: 0.55, color: theme.palette.error.contrastText },
  }),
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
