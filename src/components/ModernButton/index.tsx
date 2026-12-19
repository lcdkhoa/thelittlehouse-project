"use client";

import { Button, type ButtonProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { ArrowIcon } from "@/components/icons";

export type ModernButtonVariant = "primary" | "secondary" | "ghost" | "son" | "straw" | "danger";

export interface ModernButtonProps extends Omit<ButtonProps, "variant" | "color"> {
  /** Visual intent. Defaults to "primary" (pine solid). */
  buttonVariant?: ModernButtonVariant;
  /** Append an arrow icon that slides on hover (the Playful-Editorial delight). */
  withArrow?: boolean;
  /** Anchor attributes, used when rendered as a link (`component={Link}` / `component="a"`). */
  target?: string;
  rel?: string;
  sx?: SxProps<Theme>;
}

/**
 * ModernButton — the canonical Playful-Editorial button (spec §6). radius 12,
 * weight 700, textTransform:none come from the theme base override; each variant
 * only sets color/background/border, all from semantic tokens (pine=primary,
 * son=secondary, straw=warning). Delight: the whole button lifts 1px on hover and
 * (with `withArrow`) an arrow icon slides +3px — both suppressed under
 * prefers-reduced-motion. No heavy shadows. Supersedes the legacy ActionButton.
 */
/**
 * Disabled styling for the solid variants, scoped so it cannot beat MUI's
 * `&.MuiButton-loading { color: transparent }` (`Button.js:277-288`) — same
 * specificity (0,2,0), and `sx` is serialised after the root variants, so an
 * unscoped `&.Mui-disabled` wins and leaves the label readable UNDER the spinner
 * (D-347/D1). `MuiButton-loadingPositionCenter` is only present while loading
 * (`Button.js:42`), so `loadingPosition="start"|"end"` — where MUI deliberately
 * keeps the label visible next to the spinner — still gets the disabled colour.
 */
const DISABLED_NOT_LOADING = "&.Mui-disabled:not(.MuiButton-loadingPositionCenter)";

const variantSx: Record<ModernButtonVariant, SxProps<Theme>> = {
  primary: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.primary.contrastText,
      backgroundColor: p.primary.main,
      boxShadow: "var(--lh-shadow-btn)",
      "&:hover": { backgroundColor: p.primary.dark, boxShadow: "var(--lh-shadow-btn)" },
      [DISABLED_NOT_LOADING]: { opacity: 0.5, color: p.primary.contrastText },
    };
  },
  secondary: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.primary.main,
      backgroundColor: "transparent",
      border: `1.5px solid ${p.primary.main}`,
      "&:hover": { backgroundColor: p.action.hover, borderColor: p.primary.dark },
    };
  },
  ghost: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.text.primary,
      backgroundColor: "transparent",
      "&:hover": { backgroundColor: p.action.hover },
    };
  },
  son: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.secondary.contrastText,
      backgroundColor: p.secondary.main,
      boxShadow: "var(--lh-shadow-btn)",
      "&:hover": { backgroundColor: p.secondary.dark, boxShadow: "var(--lh-shadow-btn)" },
      [DISABLED_NOT_LOADING]: { opacity: 0.5, color: p.secondary.contrastText },
    };
  },
  straw: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.warning.contrastText,
      backgroundColor: p.warning.main,
      boxShadow: "var(--lh-shadow-btn)",
      "&:hover": { backgroundColor: p.warning.dark, boxShadow: "var(--lh-shadow-btn)" },
      [DISABLED_NOT_LOADING]: { opacity: 0.5, color: p.warning.contrastText },
    };
  },
  // Hành động phá huỷ / không lùi lại được (rời vai giáo viên, xoá). `error` ramp,
  // và khi `disabled` vì đang chờ (đếm ngược ma sát) thì NHÃN PHẢI CÒN ĐỌC ĐƯỢC —
  // người dùng cần thấy mình đang chờ cái gì, nên giữ nền + chữ, chỉ hạ opacity.
  danger: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.error.contrastText,
      backgroundColor: p.error.main,
      boxShadow: "var(--lh-shadow-btn)",
      "&:hover": { backgroundColor: p.error.dark, boxShadow: "var(--lh-shadow-btn)" },
      [DISABLED_NOT_LOADING]: {
        opacity: 0.5,
        color: p.error.contrastText,
        backgroundColor: p.error.main,
      },
    };
  },
};

const delightSx: SxProps<Theme> = {
  transition: "transform 0.15s ease, background-color 0.15s ease, border-color 0.15s ease",
  "& .lh-btn-arrow": { transition: "transform 0.15s ease" },
  "@media (hover: hover)": {
    "&:hover": { transform: "translateY(-1px)" },
    "&:hover .lh-btn-arrow": { transform: "translateX(3px)" },
  },
  "@media (prefers-reduced-motion: reduce)": {
    transition: "background-color 0.15s ease, border-color 0.15s ease",
    "&:hover": { transform: "none" },
    "& .lh-btn-arrow": { transition: "none" },
    "&:hover .lh-btn-arrow": { transform: "none" },
  },
};

export default function ModernButton({
  buttonVariant = "primary",
  withArrow = false,
  sx,
  children,
  ...props
}: ModernButtonProps) {
  return (
    <Button
      variant="text"
      disableElevation
      data-variant={buttonVariant}
      endIcon={withArrow ? <ArrowIcon size={18} className="lh-btn-arrow" /> : props.endIcon}
      sx={[delightSx, variantSx[buttonVariant], ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
      {...props}
    >
      {children}
    </Button>
  );
}
