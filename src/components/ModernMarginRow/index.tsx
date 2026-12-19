"use client";

import Box from "@mui/material/Box";
import type { ReactNode } from "react";

export interface ModernMarginRowProps {
  /** Left "margin" column content. */
  margin: ReactNode;
  /** Row content. */
  children: ReactNode;
  /** Optional action rendered at the end of the row. */
  action?: ReactNode;
  /** Underlying element. Defaults to "div". */
  component?: "div" | "li";
  /** Margin column width in px at sm and up. Defaults to 150. */
  marginWidth?: number;
  /** Margin text tone. "warning" highlights the margin text. */
  tone?: "default" | "warning";
}

const XS_MARGIN_WIDTH = 104;

export default function ModernMarginRow({
  margin,
  children,
  action,
  component = "div",
  marginWidth = 150,
  tone = "default",
}: ModernMarginRowProps) {
  const hasAction = action !== undefined;

  return (
    <Box
      component={component}
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: `${XS_MARGIN_WIDTH}px minmax(0, 1fr)`,
          sm: hasAction
            ? `${marginWidth}px minmax(0, 1fr) auto`
            : `${marginWidth}px minmax(0, 1fr)`,
        },
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Box
        sx={{
          textAlign: "right",
          pr: 1.5,
          py: 1.25,
          borderRight: "2px solid",
          borderColor: "error.light",
          color: tone === "warning" ? "warning.dark" : "text.secondary",
          fontSize: "var(--lh-text-sm)",
          minWidth: 0,
        }}
      >
        {margin}
      </Box>
      <Box sx={{ pl: 2, py: 1.25, minWidth: 0 }}>{children}</Box>
      {hasAction ? (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            pl: 2,
            gridColumn: { xs: 2, sm: "auto" },
          }}
        >
          {action}
        </Box>
      ) : null}
    </Box>
  );
}
