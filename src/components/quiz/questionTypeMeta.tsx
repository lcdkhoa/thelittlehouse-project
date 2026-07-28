"use client";

import { Box } from "@mui/material";
import type { ComponentType } from "react";
import { radius } from "@/styles/brand.config";
import { toQuestionType, type QuestionType } from "@/lib/validation";
import {
  RadioDotIcon,
  CheckSquareIcon,
  TrueFalseIcon,
  BlankIcon,
  MatchIcon,
  PieIcon,
  FolderIcon,
  NumberedListIcon,
  StackIcon,
  type IconProps,
} from "@/components/icons";

type QPalette = "primary" | "info" | "secondary" | "success" | "error" | "warning";

/**
 * Shared visual identity for each question type — a fixed palette + custom
 * line-icon — so the quiz editor cards and the lesson stats breakdown stay
 * colour-consistent and instantly recognisable. Palette values are stable
 * (the lesson-stats bar chart reads `.palette`); only the icon changed (D-164).
 */
export const QUESTION_TYPE_META: Record<
  QuestionType,
  { palette: QPalette; Icon: ComponentType<IconProps> }
> = {
  SINGLE_CHOICE: { palette: "primary", Icon: RadioDotIcon },
  MULTIPLE_CHOICE: { palette: "info", Icon: CheckSquareIcon },
  TRUE_FALSE: { palette: "secondary", Icon: TrueFalseIcon },
  FILL_BLANK: { palette: "success", Icon: BlankIcon },
  MATCHING: { palette: "error", Icon: MatchIcon },
  CHART: { palette: "warning", Icon: PieIcon },
  CLASSIFICATION: { palette: "secondary", Icon: FolderIcon },
  // All six palettes are already taken and duplication is precedented (TRUE_FALSE and
  // CLASSIFICATION are both `secondary`), so `secondary` is chosen deliberately: it groups
  // the two drag-and-drop types in one colour family.
  ORDERING: { palette: "secondary", Icon: NumberedListIcon },
  GROUP: { palette: "info", Icon: StackIcon },
};

/** Soft-tinted square holding a question type's icon; tilts on hover (reduced-motion-gated). */
export function QuestionTypeIcon({ type, size = 34 }: { type: string; size?: number }) {
  // Callers pass raw wire strings; an unknown one falls back to SINGLE_CHOICE
  // exactly as the old `?? QUESTION_TYPE_META.SINGLE_CHOICE` did.
  const meta = QUESTION_TYPE_META[toQuestionType(type)];
  const Icon = meta.Icon;
  return (
    <Box
      sx={(theme) => ({
        width: size,
        height: size,
        borderRadius: `${radius.sm}px`,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        bgcolor: `rgba(${(theme.vars || theme).palette[meta.palette].mainChannel} / 0.12)`,
        color: `${meta.palette}.main`,
        "& > svg": { transition: "transform 0.15s ease" },
        "@media (hover: hover)": {
          "&:hover > svg": { transform: "rotate(-4deg) scale(1.08)" },
        },
        "@media (prefers-reduced-motion: reduce)": {
          "& > svg": { transition: "none" },
          "&:hover > svg": { transform: "none" },
        },
      })}
    >
      <Icon size={Math.round(size * 0.55)} />
    </Box>
  );
}
