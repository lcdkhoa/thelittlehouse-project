"use client";

import { Box, Typography } from "@mui/material";
import { format } from "date-fns";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

export type AssignmentStatusKind =
  "notSubmitted" | "overdue" | "closed" | "submitted" | "graded" | "returned";

/** A submission's own state wins; without one the deadline decides. */
export function assignmentStatusKind(opts: {
  submissionStatus: "SUBMITTED" | "GRADED" | "RETURNED" | null;
  overdue: boolean;
  closed: boolean;
}): AssignmentStatusKind {
  if (opts.submissionStatus === "GRADED") return "graded";
  if (opts.submissionStatus === "RETURNED") return "returned";
  if (opts.submissionStatus === "SUBMITTED") return "submitted";
  if (opts.closed) return "closed";
  if (opts.overdue) return "overdue";
  return "notSubmitted";
}

const STATUS_COLOR: Record<AssignmentStatusKind, string> = {
  notSubmitted: "text.primary",
  overdue: "warning.dark",
  closed: "error.main",
  submitted: "primary.main",
  graded: "success.main",
  returned: "warning.dark",
};

/**
 * Total points · due · question count · status, replacing the old chips — one of
 * which read "100 bài tập" because it glued maxPoints to the lesson-type label.
 * A 1px-gap grid over a divider-coloured ground draws the cell rules, so the row
 * wraps on a narrow screen without orphaned borders (owner, 2026-10-14).
 */
export default function AssignmentFacts({
  maxPoints,
  due,
  questionCount,
  status,
}: {
  maxPoints: number;
  due: Date | null;
  questionCount: number;
  status: AssignmentStatusKind;
}) {
  const { t } = useTranslation();
  const cells: { label: string; value: string; color?: string }[] = [
    {
      label: t("courses.assignment.facts.totalPoints"),
      value: t("courses.assignment.facts.points", { count: maxPoints }),
    },
    {
      label: t("courses.assignment.facts.due"),
      value: due ? format(due, "HH:mm dd/MM/yyyy") : t("courses.assignment.facts.noDue"),
    },
    ...(questionCount > 0
      ? [
          {
            label: t("courses.assignment.facts.questions"),
            value: t("courses.assignment.facts.questionCount", { count: questionCount }),
          },
        ]
      : []),
    {
      label: t("courses.assignment.facts.status"),
      value: t(`courses.assignment.statusKind.${status}`),
      color: STATUS_COLOR[status],
    },
  ];
  return (
    <Box
      component="dl"
      sx={{
        m: 0,
        mb: 3,
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
        gap: "1px",
        bgcolor: "divider",
        border: 1,
        borderColor: "divider",
        borderRadius: `${tokens.radius.md}px`,
        overflow: "hidden",
      }}
    >
      {cells.map((c) => (
        <Box key={c.label} sx={{ bgcolor: "background.paper", px: 2, py: 1.5 }}>
          <Typography component="dt" variant="caption" color="text.secondary">
            {c.label}
          </Typography>
          <Typography component="dd" sx={{ m: 0, fontWeight: 600, color: c.color }}>
            {c.value}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
