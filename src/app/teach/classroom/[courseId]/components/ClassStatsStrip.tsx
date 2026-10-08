"use client";

import { Box, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

/** Dải ba con số của lớp — nền trung tính, không icon màu. */
export default function ClassStatsStrip({
  avgProgress,
  avgScore,
  students,
}: {
  avgProgress: number;
  avgScore: number | null;
  students: number;
}) {
  const { t } = useTranslation();
  const items = [
    { value: `${avgProgress}%`, label: t("teach.hub.overview.statProgress") },
    { value: avgScore != null ? `${avgScore}%` : "—", label: t("teach.hub.overview.statScore") },
    { value: String(students), label: t("teach.hub.overview.statStudents") },
  ];
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: "repeat(3, 1fr)",
        backgroundColor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 2,
        mb: 2,
      }}
    >
      {items.map((i, idx) => (
        <Box
          key={i.label}
          sx={{
            px: { xs: 1.5, sm: 2.5 },
            py: 1.5,
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: { xs: "flex-start", sm: "baseline" },
            gap: { xs: 0, sm: 1.25 },
            borderRight: idx < items.length - 1 ? "1px solid" : 0,
            borderColor: "divider",
          }}
        >
          <Typography
            component="span"
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 800,
              fontSize: { xs: "1.35rem", sm: "1.75rem" },
              lineHeight: 1.1,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {i.value}
          </Typography>
          <Typography component="span" variant="body2" color="text.secondary">
            {i.label}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
