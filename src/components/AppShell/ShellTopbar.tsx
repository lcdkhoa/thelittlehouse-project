"use client";

import { Box } from "@mui/material";
import { Suspense, type JSX, type ReactNode } from "react";
import HeaderSearchBar from "@/components/Header/components/HeaderSearchBar";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { CHROME } from "@/styles/chrome";

export default function ShellTopbar({
  crumbs,
  mobileStart,
}: {
  crumbs: ReactNode;
  mobileStart?: ReactNode;
}): JSX.Element {
  return (
    <Box
      component="header"
      data-testid="shell-topbar"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1.5,
        minHeight: CHROME.topbarHeight,
        px: {
          xs: `${CHROME.pagePad.xs}px`,
          md: `${CHROME.pagePad.md}px`,
          lg: `${CHROME.pagePad.lg}px`,
        },
        borderBottom: "1px solid",
        borderColor: "divider",
        bgcolor: "background.default",
      }}
    >
      {mobileStart ? (
        <Box
          data-testid="shell-topbar-mobile"
          sx={{
            display: { xs: "flex", md: "none" },
            alignItems: "center",
            gap: 1.5,
            minWidth: 0,
            flex: 1,
          }}
        >
          {mobileStart}
        </Box>
      ) : null}
      <Box
        data-testid="shell-topbar-crumbs"
        sx={{
          display: { xs: "none", md: "flex" },
          flex: 1,
          minWidth: 0,
          alignItems: "center",
        }}
      >
        {crumbs}
      </Box>
      <Suspense fallback={null}>
        <HeaderSearchBar width={240} />
      </Suspense>
      <UtilityControls help language notifications account />
    </Box>
  );
}
