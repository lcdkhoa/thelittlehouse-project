// Số đo khung làm việc v2 (spec 2026-11-14 §4). Một nguồn cho TS và biến CSS.
export const CHROME = {
  railWidth: 248,
  railWidthCollapsed: 72,
  topbarHeight: 64,
  controlHeight: 36,
  controlRadius: 10,
  navRow: 40,
  pageMax: 1440,
  pagePad: { xs: 16, md: 24, lg: 32 }, // MUI md = 900, lg = 1200
  railBreakpoint: "md",
} as const;
