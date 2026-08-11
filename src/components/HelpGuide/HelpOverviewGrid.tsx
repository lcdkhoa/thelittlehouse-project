"use client";

import { Box } from "@mui/material";
import HelpGroupCard from "./HelpGroupCard";
import type { HelpGroupMeta } from "@/lib/help-content";
import { useAuth } from "@/contexts/AuthContext";

interface HelpOverviewGridProps {
  teacherGroups: HelpGroupMeta[];
  studentGroups: HelpGroupMeta[];
}

export default function HelpOverviewGrid({
  teacherGroups,
  studentGroups,
}: HelpOverviewGridProps) {
  const { user } = useAuth();
  const isStudent = user?.role === "student";
  const groups = isStudent ? studentGroups : teacherGroups;

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "1fr",
          sm: "repeat(2, 1fr)",
          md: "repeat(3, 1fr)",
          xl: "repeat(3, 1fr)",
        },
        gap: 2.5,
      }}
    >
      {groups.map((group) => (
        <HelpGroupCard key={group.slug} group={group} />
      ))}
    </Box>
  );
}
