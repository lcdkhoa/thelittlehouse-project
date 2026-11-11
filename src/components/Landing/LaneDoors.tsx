"use client";

import { Box, Button } from "@mui/material";
import Link from "next/link";
import type { LandingLane } from "./content";

export interface LaneDoorsProps {
  currentLane: LandingLane;
  teacherLabel: string;
  studentLabel: string;
  groupLabel: string;
}

/**
 * Cửa hai làn (D-444).
 * Hai link tới /teaching và /learning; trang hiện tại mang `aria-current="page"`.
 */
export default function LaneDoors({
  currentLane,
  teacherLabel,
  studentLabel,
  groupLabel,
}: LaneDoorsProps) {
  return (
    <Box
      role="group"
      aria-label={groupLabel}
      sx={{
        display: "inline-flex",
        gap: 0.5,
        p: 0.5,
        borderRadius: "var(--lh-radius-control)",
        bgcolor: "var(--lh-surface-raised, rgba(0, 0, 0, 0.04))",
      }}
    >
      <Button
        component={Link}
        href="/teaching"
        aria-current={currentLane === "teacher" ? "page" : undefined}
        variant="text"
        sx={{
          px: 1.5,
          py: 0.75,
          minHeight: 34,
          borderRadius: "calc(var(--lh-radius-control) - 3px)",
          fontWeight: currentLane === "teacher" ? 700 : 600,
          color: currentLane === "teacher" ? "var(--lh-action-primary)" : "text.secondary",
          bgcolor: currentLane === "teacher" ? "background.paper" : "transparent",
          boxShadow: currentLane === "teacher" ? 1 : 0,
          textTransform: "none",
          "&:hover": {
            bgcolor: currentLane === "teacher" ? "background.paper" : "action.hover",
          },
        }}
      >
        {teacherLabel}
      </Button>
      <Button
        component={Link}
        href="/learning"
        aria-current={currentLane === "student" ? "page" : undefined}
        variant="text"
        sx={{
          px: 1.5,
          py: 0.75,
          minHeight: 34,
          borderRadius: "calc(var(--lh-radius-control) - 3px)",
          fontWeight: currentLane === "student" ? 700 : 600,
          color: currentLane === "student" ? "var(--lh-action-primary)" : "text.secondary",
          bgcolor: currentLane === "student" ? "background.paper" : "transparent",
          boxShadow: currentLane === "student" ? 1 : 0,
          textTransform: "none",
          "&:hover": {
            bgcolor: currentLane === "student" ? "background.paper" : "action.hover",
          },
        }}
      >
        {studentLabel}
      </Button>
    </Box>
  );
}
