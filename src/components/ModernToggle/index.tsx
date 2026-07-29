"use client";

import {
  Box,
  FormControlLabel,
  Switch,
  styled,
  type FormControlLabelProps,
  type SwitchProps,
  type SxProps,
  type Theme,
} from "@mui/material";
import type { ReactNode } from "react";

/**
 * ModernToggle — the shared on/off switch (Lumen look), the single switch of the
 * app: a rounded pill track that turns primary when on, with a soft-shadowed
 * thumb. Never render a bare MUI `<Switch>`; use this. All `SwitchProps` pass
 * through (`checked`, `disabled`, `onChange`, `sx`, …).
 *
 * Three shapes, in order of preference:
 *
 * - `label` — the common case. Wraps in a `FormControlLabel` for you, with the
 *   spacing already corrected (see below). `label` takes any node, so a label
 *   built from a `Stack` + `ModernHelpTooltip` works.
 * - `width` — center the switch inside a fixed-width slot so it lines up with
 *   neighbouring inputs (the number fields in the /admin/plans value matrix).
 *   With `label` it sizes the whole label row instead of a centering slot.
 * - neither — a bare switch.
 *
 * **Spacing:** MUI's `FormControlLabel` applies `marginLeft: -11` to cancel the
 * 12px padding a stock `Switch` carries. This switch has no padding, so that
 * negative margin would pull it off the container edge and leave the label flush
 * against the track — hence the margin reset + explicit `gap` below. This is the
 * same compensation MUI's own custom-switch demos apply per call site.
 */
// `toggleSize` is styling-only: it must not reach `Switch` (and from there the
// DOM). Overriding `shouldForwardProp` replaces MUI's default wholesale, so the
// props it filters (`ownerState`/`theme`/`sx`/`as`) are repeated here.
const StyledSwitch = styled(Switch, {
  shouldForwardProp: (prop) =>
    prop !== "toggleSize" &&
    prop !== "ownerState" &&
    prop !== "theme" &&
    prop !== "sx" &&
    prop !== "as",
})<{ toggleSize: "small" | "medium" }>(({ theme, toggleSize }) => {
  const p = (theme.vars || theme).palette;
  // Proportional metrics: thumb + 2 * inset == height, and the checked thumb
  // travels the track minus its own width and both insets.
  const m =
    toggleSize === "small"
      ? { w: 36, h: 20, thumb: 16, inset: 2 }
      : { w: 46, h: 26, thumb: 20, inset: 3 };
  return {
    width: m.w,
    height: m.h,
    padding: 0,
    "& .MuiSwitch-switchBase": {
      padding: 0,
      margin: m.inset,
      transitionDuration: "200ms",
      "&.Mui-checked": {
        transform: `translateX(${m.w - m.thumb - m.inset * 2}px)`,
        color: p.common.white,
        "& + .MuiSwitch-track": {
          backgroundColor: p.primary.main,
          opacity: 1,
          border: 0,
        },
        "&.Mui-disabled + .MuiSwitch-track": { opacity: 0.5 },
      },
      "&.Mui-focusVisible + .MuiSwitch-track": {
        boxShadow: `0 0 0 3px rgba(${p.primary.mainChannel} / 0.2)`,
      },
      "&.Mui-disabled .MuiSwitch-thumb": { opacity: 0.6 },
      "&.Mui-disabled + .MuiSwitch-track": { opacity: 0.3 },
    },
    "& .MuiSwitch-thumb": {
      boxSizing: "border-box",
      width: m.thumb,
      height: m.thumb,
      boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
    },
    "& .MuiSwitch-track": {
      borderRadius: m.h / 2,
      backgroundColor: p.grey[400],
      opacity: 1,
      transition: theme.transitions.create(["background-color"], { duration: 200 }),
    },
  };
});

export interface ModernToggleProps extends Omit<SwitchProps, "size"> {
  /** `small` (36×20) for dense rows; `medium` (46×26) is the default. */
  size?: "small" | "medium";
  /**
   * Render the switch with a label (wrapped in a `FormControlLabel`). Any node —
   * a string, or a `Stack` carrying a help tooltip.
   */
  label?: ReactNode;
  /** Where the label sits relative to the switch. Defaults to `end`. */
  labelPlacement?: FormControlLabelProps["labelPlacement"];
  /** `sx` for the `FormControlLabel` wrapper (the switch's own `sx` still goes to the switch). */
  labelSx?: SxProps<Theme>;
  /**
   * Fixed-width slot. Without `label` the switch is centered in it (column
   * alignment); with `label` it sizes the label row.
   */
  width?: number | string;
}

export default function ModernToggle({
  width,
  size = "medium",
  label,
  labelPlacement,
  labelSx,
  ...props
}: ModernToggleProps) {
  const toggle = <StyledSwitch disableRipple toggleSize={size} {...props} />;

  if (label != null) {
    // Undo FormControlLabel's padding compensation on whichever side the switch
    // sits, then space switch and label explicitly.
    const spacing: SxProps<Theme> = {
      gap: 1,
      ...(labelPlacement === "start"
        ? { marginRight: 0 }
        : labelPlacement == null || labelPlacement === "end"
          ? { marginLeft: 0 }
          : {}),
      ...(width == null ? {} : { width }),
    };
    return (
      <FormControlLabel
        control={toggle}
        label={label}
        labelPlacement={labelPlacement}
        disabled={props.disabled}
        sx={[spacing, ...(Array.isArray(labelSx) ? labelSx : [labelSx])] as SxProps<Theme>}
      />
    );
  }

  if (width == null) return toggle;
  return (
    <Box sx={{ width, display: "inline-flex", justifyContent: "center", alignItems: "center" }}>
      {toggle}
    </Box>
  );
}
