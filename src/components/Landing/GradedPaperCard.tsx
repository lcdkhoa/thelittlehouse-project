"use client";

import { Box, Typography } from "@mui/material";
import type { LandingStrings } from "./content";

export interface GradedPaperCardProps {
  copy: LandingStrings;
}

/**
 * Tờ bài làm đã chấm phía học sinh trên hero (D-444).
 * Điểm và lời phê viết bằng nét chữ tay Playpen Sans (`var(--lh-font-hand)`).
 */
export default function GradedPaperCard({ copy }: GradedPaperCardProps) {
  const { student } = copy;

  return (
    <Box
      component="figure"
      role="figure"
      aria-label={student.sheetLabel}
      sx={{
        "--sheet-m": { xs: "72px", sm: "104px" },
        position: "relative",
        bgcolor: "var(--lh-surface-card, background.paper)",
        borderRadius: "var(--lh-radius-sheet)",
        backgroundImage:
          "linear-gradient(transparent 35px, var(--lh-border-subtle, rgba(0, 0, 0, 0.08)) 35px)",
        backgroundSize: "100% 36px",
        backgroundPosition: "0 28px",
        boxShadow: (theme) =>
          theme.vars
            ? "0 1px 2px rgba(var(--lh-shadow-rgb, 0, 0, 0), 0.05), 0 18px 40px -22px rgba(var(--lh-shadow-rgb, 0, 0, 0), 0.28)"
            : "0 1px 2px rgba(0, 0, 0, 0.05), 0 18px 40px -22px rgba(0, 0, 0, 0.28)",
        p: {
          xs: "28px 16px 28px calc(var(--sheet-m) + 14px)",
          sm: "28px 32px 28px calc(var(--sheet-m) + 20px)",
        },
        lineHeight: "36px",
        overflow: "hidden",
        width: "100%",
        maxWidth: 480,
        m: 0,
        minWidth: 0,
        "&::before": {
          content: '""',
          position: "absolute",
          top: 0,
          bottom: 0,
          left: "var(--sheet-m)",
          width: 1.5,
          bgcolor: "var(--lh-margin-rule, #ef4444)",
        },
      }}
    >
      <Typography
        component="p"
        variant="body1"
        sx={{ fontWeight: 600, m: 0, lineHeight: "36px", minWidth: 0 }}
      >
        {student.paperTitle}
      </Typography>
      <Typography
        component="p"
        variant="body1"
        sx={{ color: "text.secondary", m: 0, lineHeight: "36px", minWidth: 0 }}
      >
        Nguyễn Minh Hà, {student.paperClassShort}
      </Typography>

      {/* Dòng bài làm đầu tiên kèm điểm số trong lề */}
      <Box sx={{ position: "relative", minHeight: 36, lineHeight: "36px", minWidth: 0 }}>
        <Typography
          component="span"
          variant="h3"
          sx={{
            position: "absolute",
            top: 0,
            left: {
              xs: "calc(-1 * var(--sheet-m) - 14px)",
              sm: "calc(-1 * var(--sheet-m) - 20px)",
            },
            width: "var(--sheet-m)",
            pr: { xs: 1.25, sm: 2 },
            textAlign: "right",
            lineHeight: "36px",
            whiteSpace: "nowrap",
            fontFamily: "var(--lh-font-hand)",
            color: "var(--lh-pen, #dc2626)",
            fontWeight: 600,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          8,5
        </Typography>
        <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
          x + 2y = 7 (1)
        </Typography>
      </Box>

      <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
        3x − y = 7 (2)
      </Typography>

      <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
        {student.step1}
      </Typography>

      <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
        3(7 − 2y) − y = 7
      </Typography>

      <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
        {student.step2}
      </Typography>

      {/* Lời phê chữ tay của giáo viên */}
      <Typography
        component="p"
        variant="body1"
        sx={{
          m: 0,
          lineHeight: "36px",
          fontFamily: "var(--lh-font-hand)",
          color: "var(--lh-pen, #dc2626)",
          fontWeight: 400,
          minWidth: 0,
        }}
      >
        {student.remark}
      </Typography>
    </Box>
  );
}
