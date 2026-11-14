import type { SxProps, Theme } from "@mui/material";

/** Spread onto every admin template-A `<Table>`: tighter cells and breakable text on phones. */
export const adminTableSx: SxProps<Theme> = {
  "& .MuiTableCell-root": { px: { xs: 1, sm: 2 } },
  "& .MuiTableCell-body": { overflowWrap: { xs: "anywhere", sm: "normal" } },
};

/** Role chip in the primary tint (mockup `.chip.t`). */
export const roleChipSx: SxProps<Theme> = (theme) => {
  const p = (theme.vars || theme).palette;
  return {
    bgcolor: `rgba(${p.primary.mainChannel} / 0.12)`,
    color: p.primary.main,
    fontWeight: 700,
  };
};
