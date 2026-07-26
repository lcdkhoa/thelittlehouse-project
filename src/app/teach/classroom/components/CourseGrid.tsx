"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { BookIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

export interface CourseCardRow {
  id: string;
  title: string;
  /** false = tôi là co-teacher chứ không phải chủ khóa. */
  isOwner: boolean;
  students: number;
  avgPercent: number;
  pending: number;
  alerts: number;
}

/** Lưới "Các lớp đang dạy" — cửa vào tầng 2. */
export default function CourseGrid({ courses }: { courses: CourseCardRow[] }) {
  const { t } = useTranslation();

  return (
    <ModernPanel title={t("teach.hub.courses.title")} count={courses.length || undefined}>
      {courses.length === 0 ? (
        <ModernEmptyState
          icon={<BookIcon size={28} />}
          description={t("teach.hub.courses.empty")}
        />
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(268px, 1fr))",
            gap: 1.5,
          }}
        >
          {courses.map((c) => (
            <Box
              key={c.id}
              component={Link}
              href={`/teach/classroom/${c.id}`}
              sx={{
                display: "flex",
                flexDirection: "column",
                gap: 1.25,
                p: 2,
                borderRadius: `${tokens.radius.md}px`,
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: "background.paper",
                textDecoration: "none",
                color: "inherit",
                transition: (theme) =>
                  theme.transitions.create(["border-color", "transform"], {
                    duration: theme.transitions.duration.shorter,
                  }),
                "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)" },
                "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
                "@media (prefers-reduced-motion: reduce)": {
                  "&:hover": { transform: "none" },
                },
              }}
            >
              <Typography
                sx={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "0.98rem" }}
              >
                {c.title}
              </Typography>
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", color: "text.secondary" }}
              >
                <Typography variant="caption">
                  {t("teach.hub.courses.students", { count: c.students })}
                </Typography>
                <Typography variant="caption">
                  {t("teach.hub.courses.classProgress", { percent: c.avgPercent })}
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={c.avgPercent}
                sx={{ height: 6, borderRadius: `${tokens.radius.pill}px` }}
              />
              <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
                {c.pending > 0 ? (
                  <ModernChip
                    size="small"
                    tone="warning"
                    label={t("teach.hub.courses.pendingChip", { count: c.pending })}
                  />
                ) : null}
                {c.alerts > 0 ? (
                  <ModernChip
                    size="small"
                    tone="error"
                    label={t("teach.hub.courses.alertChip", { count: c.alerts })}
                  />
                ) : null}
                {c.pending === 0 && c.alerts === 0 ? (
                  <ModernChip size="small" tone="success" label={t("teach.hub.courses.clear")} />
                ) : null}
                {!c.isOwner ? (
                  <ModernChip
                    size="small"
                    tone="neutral"
                    label={t("teach.hub.courses.coTeacher")}
                  />
                ) : null}
              </Stack>
            </Box>
          ))}
        </Box>
      )}
    </ModernPanel>
  );
}
