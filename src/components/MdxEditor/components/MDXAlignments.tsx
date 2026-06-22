import type { ReactNode } from "react";
import { Box } from "@mui/material";

// ─── Types ───────────────────────────────────────────────────────────────────
interface AlignProps {
  children: ReactNode;
}

// ─── MDX Text Alignment Components ───────────────────────────────────────────
// These are custom MDX components used exclusively in Learning articles.
// They render a full-width block that aligns its children text.
//
// Usage in MDX:
//   <AlignLeft>Căn trái nội dung này</AlignLeft>
//   <AlignCenter>Căn giữa nội dung này</AlignCenter>
//   <AlignRight>Căn phải nội dung này</AlignRight>

/** Align content to the left (default, but explicit) */
export function AlignLeft({ children }: AlignProps) {
  return (
    <Box
      component="div"
      sx={{
        textAlign: "left",
        width: "100%",
        display: "block",
      }}
    >
      {children}
    </Box>
  );
}

/** Align content to the center */
export function AlignCenter({ children }: AlignProps) {
  return (
    <Box
      component="div"
      sx={{
        textAlign: "center",
        width: "100%",
        display: "block",
      }}
    >
      {children}
    </Box>
  );
}

/** Align content to the right */
export function AlignRight({ children }: AlignProps) {
  return (
    <Box
      component="div"
      sx={{
        textAlign: "right",
        width: "100%",
        display: "block",
      }}
    >
      {children}
    </Box>
  );
}
