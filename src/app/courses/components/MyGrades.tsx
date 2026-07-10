"use client";

import { Box, CircularProgress, Divider, Paper, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import LessonTypeIcon from "@/components/LessonTypeIcon";
import ModernAlert from "@/components/ModernAlert";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import type { GradebookItem } from "@/lib/gradebook";

interface Cell {
  score: number | null;
  status?: "SUBMITTED" | "GRADED" | "RETURNED";
}

/**
 * Student "My grades" pane inside the course player: the learner's own row of
 * the gradebook — one line per graded item (quiz best score / assignment grade)
 * plus an overall average. See Phase 11 / D-135.
 */
export default function MyGrades({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [items, setItems] = useState<GradebookItem[]>([]);
  const [cells, setCells] = useState<Record<string, Cell>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/courses/${courseId}/gradebook`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error();
        if (cancelled) return;
        setItems(json.data.items ?? []);
        setCells(json.data.student?.cells ?? {});
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  const pcts = items
    .map((i) => {
      const c = cells[i.lessonId];
      return c?.score != null && i.max > 0 ? (c.score / i.max) * 100 : null;
    })
    .filter((v): v is number => v != null);
  const average = pcts.length ? Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length) : null;

  return (
    <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <Box sx={{ maxWidth: 760, mx: "auto", p: { xs: 3, md: 6 } }}>
        <Typography
          component="p"
          sx={{
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: "primary.main",
            mb: 0.75,
          }}
        >
          {t("courses.grades.subtitle")}
        </Typography>
        <Typography variant="h2" sx={{ fontSize: { xs: "1.5rem", md: "2rem" }, mb: 3 }}>
          {t("courses.grades.title")}
        </Typography>

        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
            <CircularProgress size={28} />
          </Box>
        ) : error ? (
          <ModernAlert severity="error">{t("courses.assignment.submitError")}</ModernAlert>
        ) : items.length === 0 ? (
          <ModernAlert severity="info">{t("courses.grades.empty")}</ModernAlert>
        ) : (
          <Paper
            variant="outlined"
            sx={{ borderRadius: `${tokens.radius.lg}px`, overflow: "hidden" }}
          >
            {items.map((item, i) => {
              const cell = cells[item.lessonId];
              const graded = cell?.score != null;
              const pct = graded && item.max > 0 ? (cell.score! / item.max) * 100 : 0;
              const color = !graded
                ? "text.disabled"
                : pct >= 70
                  ? "success.main"
                  : pct >= 50
                    ? "warning.main"
                    : "error.main";
              return (
                <Box key={item.lessonId}>
                  {i > 0 ? <Divider /> : null}
                  <Stack
                    direction="row"
                    sx={{ alignItems: "center", gap: 1.5, px: { xs: 2, md: 3 }, py: 1.75 }}
                  >
                    <LessonTypeIcon
                      type={item.type === "QUIZ" ? "QUIZ" : "ASSIGNMENT"}
                      tile={false}
                      size={20}
                    />
                    <Typography variant="body2" sx={{ flex: 1, fontWeight: 500 }}>
                      {item.title}
                    </Typography>
                    {graded ? (
                      <Typography
                        component="span"
                        sx={{
                          fontFamily: "var(--font-display)",
                          fontWeight: 700,
                          fontSize: "1.15rem",
                          lineHeight: 1,
                          fontVariantNumeric: "tabular-nums",
                          color,
                        }}
                      >
                        {cell.score}
                        <Typography component="span" variant="caption" color="text.secondary">
                          /{item.max}
                        </Typography>
                      </Typography>
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        {cell?.status === "SUBMITTED" || cell?.status === "RETURNED"
                          ? t("courses.grades.notGraded")
                          : t("courses.grades.notDone")}
                      </Typography>
                    )}
                  </Stack>
                </Box>
              );
            })}
            {average != null ? (
              <>
                <Divider />
                <Stack
                  direction="row"
                  sx={{
                    alignItems: "center",
                    px: { xs: 2, md: 3 },
                    py: 1.75,
                    bgcolor: "action.selected",
                  }}
                >
                  <Typography variant="body2" sx={{ flex: 1, fontWeight: 700 }}>
                    {t("courses.grades.average")}
                  </Typography>
                  <Typography
                    component="span"
                    sx={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 700,
                      fontSize: "1.15rem",
                      lineHeight: 1,
                      fontVariantNumeric: "tabular-nums",
                      color: "primary.main",
                    }}
                  >
                    {average}%
                  </Typography>
                </Stack>
              </>
            ) : null}
          </Paper>
        )}
      </Box>
    </Box>
  );
}
