"use client";

import { Button, type ButtonProps, type SxProps, type Theme } from "@mui/material";

export type ActionButtonVariant = "primary" | "secondary" | "danger";

interface ActionButtonProps extends Omit<ButtonProps, "variant" | "color"> {
  /** Visual intent. Defaults to "primary". */
  buttonVariant?: ActionButtonVariant;
  sx?: SxProps<Theme>;
}

// Shared, theme-aware action button used across dialogs and controls.
// Matches the repo's indigo palette + dark-mode treatment.
const baseSx: SxProps<Theme> = {
  borderRadius: "10px",
  textTransform: "none",
  fontWeight: 600,
  fontSize: "0.875rem",
  px: 2.5,
  py: 0.85,
};

const variantSx: Record<ActionButtonVariant, SxProps<Theme>> = {
  primary: (theme) => ({
    color: theme.palette.mode === "dark" ? "#0D1117" : "#fff",
    background:
      theme.palette.mode === "dark"
        ? "linear-gradient(90deg, #A5B4FC 0%, #6366F1 100%)"
        : "linear-gradient(90deg, #4F46E5 0%, #4338CA 100%)",
    "&:hover": {
      background:
        theme.palette.mode === "dark"
          ? "linear-gradient(90deg, #A5B4FC 0%, #6366F1 100%)"
          : "linear-gradient(90deg, #4F46E5 0%, #4338CA 100%)",
      boxShadow:
        theme.palette.mode === "dark"
          ? "0 6px 20px rgba(99,102,241,0.5)"
          : "0 6px 20px rgba(79,70,229,0.4)",
    },
    "&.Mui-disabled": { opacity: 0.55, color: theme.palette.mode === "dark" ? "#0D1117" : "#fff" },
  }),
  secondary: (theme) => ({
    color: theme.palette.text.secondary,
    background: "transparent",
    border: `1px solid ${theme.palette.mode === "dark" ? "#30363D" : "#DDE4F5"}`,
    "&:hover": {
      background: theme.palette.action.hover,
      borderColor: theme.palette.text.disabled,
    },
  }),
  danger: {
    color: "#fff",
    background: "linear-gradient(90deg, #EF4444 0%, #DC2626 100%)",
    "&:hover": {
      background: "linear-gradient(90deg, #DC2626 0%, #B91C1C 100%)",
      boxShadow: "0 6px 20px rgba(220,38,38,0.4)",
    },
    "&.Mui-disabled": { opacity: 0.55, color: "#fff" },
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
      sx={[
        baseSx,
        variantSx[buttonVariant],
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
      {...props}
    />
  );
}
