"use client";

import { Box, Switch, styled, type SwitchProps } from "@mui/material";

/**
 * ModernToggle — the shared on/off switch (Lumen look). A thin wrapper over MUI
 * `Switch`: a rounded pill track that turns primary when on, with a soft-shadowed
 * thumb. All `SwitchProps` pass through (`checked`, `disabled`, `onChange`, …).
 *
 * Pass `width` to center the switch inside a fixed-width slot so it lines up with
 * neighbouring inputs (e.g. the number fields in the /admin/plans value matrix).
 */
const StyledSwitch = styled(Switch)(({ theme }) => {
  const p = (theme.vars || theme).palette;
  return {
    width: 46,
    height: 26,
    padding: 0,
    "& .MuiSwitch-switchBase": {
      padding: 0,
      margin: 3,
      transitionDuration: "200ms",
      "&.Mui-checked": {
        transform: "translateX(20px)",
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
      width: 20,
      height: 20,
      boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
    },
    "& .MuiSwitch-track": {
      borderRadius: 13,
      backgroundColor: p.grey[400],
      opacity: 1,
      transition: theme.transitions.create(["background-color"], { duration: 200 }),
      ...theme.applyStyles("dark", {
        backgroundColor: p.grey[700],
      }),
    },
  };
});

export interface ModernToggleProps extends SwitchProps {
  /** Center the switch inside a fixed-width slot (px or CSS length) for column alignment. */
  width?: number | string;
}

export default function ModernToggle({ width, ...props }: ModernToggleProps) {
  const toggle = <StyledSwitch disableRipple {...props} />;
  if (width == null) return toggle;
  return (
    <Box sx={{ width, display: "inline-flex", justifyContent: "center", alignItems: "center" }}>
      {toggle}
    </Box>
  );
}
