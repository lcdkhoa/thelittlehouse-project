"use client";

import { Box, Typography } from "@mui/material";
import { formatSeatLine, type LandingStrings } from "./content";

export interface GradebookProofCardProps {
  copy: LandingStrings;
  /** Số ghế của gói miễn phí — đọc từ LandingStats (D-387, D-444). */
  seatCap: number;
}

/**
 * Tờ sổ chấm phía giáo viên trên hero (D-387, D-444).
 * Dựng theo khối figure.sheet của board thiết kế.
 */
export default function GradebookProofCard({ copy, seatCap }: GradebookProofCardProps) {
  const { teacher } = copy;
  const inUse = Math.max(0, Math.min(12, seatCap));
  const seatLineText = formatSeatLine(teacher.seatLine, inUse, seatCap);

  return (
    <Box
      component="figure"
      role="figure"
      aria-label={teacher.sheetLabel}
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
        {teacher.paperClass}
      </Typography>
      <Typography
        component="p"
        variant="body1"
        sx={{ color: "text.secondary", m: 0, lineHeight: "36px", minWidth: 0 }}
      >
        {teacher.paperTitle}
      </Typography>

      {/* Dòng 1: Nguyễn Minh Hà - 8,5 */}
      <Box sx={{ position: "relative", minHeight: 36, lineHeight: "36px", minWidth: 0 }}>
        <Typography
          component="span"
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
          Nguyễn Minh Hà
        </Typography>
      </Box>

      {/* Dòng 2: Lê Thu An - 9 */}
      <Box sx={{ position: "relative", minHeight: 36, lineHeight: "36px", minWidth: 0 }}>
        <Typography
          component="span"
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
          9
        </Typography>
        <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
          Lê Thu An
        </Typography>
      </Box>

      {/* Dòng 3: Trần Đức Long - Chờ chấm */}
      <Box sx={{ position: "relative", minHeight: 36, lineHeight: "36px", minWidth: 0 }}>
        <Typography
          component="span"
          variant="caption"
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
            color: "text.secondary",
          }}
        >
          {teacher.toMark}
        </Typography>
        <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
          Trần Đức Long
        </Typography>
      </Box>

      {/* Dòng 4: Đỗ Gia Huy - Chờ chấm */}
      <Box sx={{ position: "relative", minHeight: 36, lineHeight: "36px", minWidth: 0 }}>
        <Typography
          component="span"
          variant="caption"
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
            color: "text.secondary",
          }}
        >
          {teacher.toMark}
        </Typography>
        <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
          Đỗ Gia Huy
        </Typography>
      </Box>

      {/* Dòng 5: Phạm Bảo Vy - Chưa nộp */}
      <Box sx={{ position: "relative", minHeight: 36, lineHeight: "36px", minWidth: 0 }}>
        <Typography
          component="span"
          variant="caption"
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
            color: "var(--lh-pen, #dc2626)",
            fontWeight: 600,
          }}
        >
          {teacher.missing}
        </Typography>
        <Typography component="p" variant="body1" sx={{ m: 0, lineHeight: "36px", minWidth: 0 }}>
          Phạm Bảo Vy
        </Typography>
      </Box>

      <Typography
        component="p"
        variant="body2"
        sx={{ color: "text.secondary", m: 0, lineHeight: "36px", minWidth: 0 }}
      >
        {seatLineText}
      </Typography>
    </Box>
  );
}
