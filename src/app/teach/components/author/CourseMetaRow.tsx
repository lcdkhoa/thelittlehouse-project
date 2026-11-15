"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import ModernCopyButton from "@/components/Buttons/ModernCopyButton";
import { useTranslation } from "@/contexts/LocaleContext";

export interface CourseMetaRowProps {
  slug: string;
  modules: number;
  lessons: number;
  locked: number;
  minutes: number;
  readiness: { ready: number; total: number } | null;
  activeClassCount: number;
}

export default function CourseMetaRow({
  slug,
  modules,
  lessons,
  locked,
  minutes,
  readiness,
  activeClassCount,
}: CourseMetaRowProps) {
  const { t } = useTranslation();
  const slugPath = `/courses/${slug}`;
  const completionPct =
    readiness && readiness.total > 0 ? Math.round((readiness.ready / readiness.total) * 100) : 0;

  return (
    <Stack
      direction="row"
      sx={{
        flexWrap: "wrap",
        alignItems: "center",
        gap: "6px 16px",
        fontSize: "var(--lh-text-sm)",
        color: "text.secondary",
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, minWidth: 0 }}>
        <Box
          component="code"
          title={slugPath}
          sx={{
            fontFamily: "var(--font-mono)",
            fontSize: "var(--lh-text-xs)",
            bgcolor: "background.body",
            color: "text.primary",
            px: 1,
            py: 0.25,
            borderRadius: "var(--lh-radius-sm)",
            maxWidth: 340,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {slugPath}
        </Box>
        <ModernCopyButton value={slugPath} />
      </Stack>

      {modules > 0 ? (
        <>
          <Typography
            component="span"
            variant="body2"
            sx={{ fontSize: "inherit", color: "inherit" }}
          >
            {t("teach.course.metaModules", { count: modules })}
          </Typography>

          <Typography
            component="span"
            variant="body2"
            sx={{ fontSize: "inherit", color: "inherit" }}
          >
            {t("teach.course.metaLessons", { count: lessons })}
          </Typography>

          {locked > 0 ? (
            <Typography
              component="span"
              variant="body2"
              sx={{ fontSize: "inherit", color: "inherit" }}
            >
              {t("teach.course.metaLocked", { count: locked })}
            </Typography>
          ) : null}

          {minutes > 0 ? (
            <Typography
              component="span"
              variant="body2"
              sx={{ fontSize: "inherit", color: "inherit" }}
            >
              {t("teach.builder.minutes", { count: minutes })}
            </Typography>
          ) : null}

          {readiness && lessons > 0 ? (
            <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
              <LinearProgress
                variant="determinate"
                value={completionPct}
                color={completionPct === 100 ? "success" : "primary"}
                sx={{ width: 72, height: 6, borderRadius: "var(--lh-radius-pill)" }}
              />
              <Typography
                component="span"
                variant="body2"
                sx={{
                  fontSize: "inherit",
                  fontWeight: 600,
                  color: completionPct === 100 ? "success.main" : "text.primary",
                }}
              >
                {t("teach.course.completenessDetail", {
                  ready: readiness.ready,
                  total: readiness.total,
                })}
              </Typography>
            </Stack>
          ) : null}
        </>
      ) : null}

      {activeClassCount > 0 ? (
        <Typography component="span" variant="body2" sx={{ fontSize: "inherit", color: "inherit" }}>
          {t("teach.author.activeClasses", { count: activeClassCount })}
        </Typography>
      ) : null}
    </Stack>
  );
}
