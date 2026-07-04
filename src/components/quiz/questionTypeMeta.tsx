"use client";

import {
  CheckBoxOutlined,
  CompareArrowsOutlined,
  PieChartOutlined,
  RadioButtonChecked,
  RuleOutlined,
  ShortTextOutlined,
} from "@mui/icons-material";
import { Box, type SvgIconProps } from "@mui/material";
import type { ReactNode } from "react";
import { tokens } from "@/styles/color";

type QPalette = "primary" | "info" | "secondary" | "success" | "error" | "warning";

/**
 * Shared visual identity for each question type — a fixed palette + icon — so
 * the quiz editor cards and the lesson stats breakdown stay colour-consistent
 * and instantly recognisable.
 */
export const QUESTION_TYPE_META: Record<
  string,
  { palette: QPalette; icon: (p: SvgIconProps) => ReactNode }
> = {
  SINGLE_CHOICE: { palette: "primary", icon: (p) => <RadioButtonChecked {...p} /> },
  MULTIPLE_CHOICE: { palette: "info", icon: (p) => <CheckBoxOutlined {...p} /> },
  TRUE_FALSE: { palette: "secondary", icon: (p) => <RuleOutlined {...p} /> },
  FILL_BLANK: { palette: "success", icon: (p) => <ShortTextOutlined {...p} /> },
  MATCHING: { palette: "error", icon: (p) => <CompareArrowsOutlined {...p} /> },
  CHART: { palette: "warning", icon: (p) => <PieChartOutlined {...p} /> },
};

/** Soft-tinted square holding a question type's icon. */
export function QuestionTypeIcon({ type, size = 34 }: { type: string; size?: number }) {
  const meta = QUESTION_TYPE_META[type] ?? QUESTION_TYPE_META.SINGLE_CHOICE;
  return (
    <Box
      sx={(theme) => ({
        width: size,
        height: size,
        borderRadius: `${tokens.radius.sm}px`,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        bgcolor: `rgba(${(theme.vars || theme).palette[meta.palette].mainChannel} / 0.12)`,
        color: `${meta.palette}.main`,
        ...theme.applyStyles("dark", {
          bgcolor: `rgba(${(theme.vars || theme).palette[meta.palette].mainChannel} / 0.24)`,
        }),
      })}
    >
      {meta.icon({ sx: { fontSize: Math.round(size * 0.55) } })}
    </Box>
  );
}
