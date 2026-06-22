"use client";

import { Box, type BoxProps } from "@mui/material";

export default function ArticleContainer(props: BoxProps) {
  return (
    <Box
      component="article"
      sx={{
        minWidth: 0, // prevent grid blowout
        background: (theme) =>
          theme.palette.mode === "light" ? "rgba(255,255,255,0.6)" : "rgba(22,27,34,0.5)",
        borderRadius: 2.5,
        border: (theme) => `1px solid ${theme.palette.mode === "light" ? "#DDE4F5" : "#30363D"}`,
        px: { xs: 2.5, md: 4, lg: 5 },
        py: { xs: 3, md: 4 },
        backdropFilter: "blur(8px)",
      }}
      {...props}
    />
  );
}
