"use client";

import { Box, Stack, Typography } from "@mui/material";
import { LockIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { StackIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

export interface JourneyRow {
  moduleId: string;
  title: string;
  totalLessons: number;
  completedLessons: number;
  locked: boolean;
  state: "DONE" | "CURRENT" | "AHEAD";
}

const NODE_SX = {
  DONE: { backgroundColor: "success.main", borderColor: "success.main" },
  CURRENT: { backgroundColor: "warning.main", borderColor: "warning.main" },
  AHEAD: { backgroundColor: "background.paper", borderColor: "divider" },
} as const;

/**
 * "Đường đi trong khóa" của một học sinh.
 *
 * Module bị khoá hiện chip ổ khoá thay vì chip tiến độ: nếu không, giáo viên sẽ
 * đọc nhầm "em này lười" trong khi thực ra em ấy chưa được mở khoá.
 */
export default function StudentJourney({
  modules,
  completed,
  total,
}: {
  modules: JourneyRow[];
  completed: number;
  total: number;
}) {
  const { t } = useTranslation();

  return (
    <ModernPanel
      title={t("teach.hub.student.journeyTitle")}
      action={<ModernChip size="small" tone="success" label={`${completed}/${total}`} />}
    >
      {modules.length === 0 ? (
        <ModernEmptyState
          icon={<StackIcon size={28} />}
          description={t("teach.hub.overview.noModules")}
        />
      ) : (
        <Stack>
          {modules.map((m) => (
            <Stack
              key={m.moduleId}
              direction="row"
              sx={{
                alignItems: "center",
                gap: 1.5,
                py: 1.25,
                borderBottom: "1px solid",
                borderColor: "divider",
                "&:last-of-type": { borderBottom: 0 },
              }}
            >
              <Box
                sx={{
                  width: 11,
                  height: 11,
                  borderRadius: "50%",
                  border: "2px solid",
                  flexShrink: 0,
                  ...NODE_SX[m.state],
                  ...(m.state === "CURRENT"
                    ? { boxShadow: (theme) => `0 0 0 3px ${theme.palette.warning.light}` }
                    : {}),
                }}
              />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" noWrap>
                  {m.title}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t("teach.hub.student.moduleSub", {
                    completed: m.completedLessons,
                    total: m.totalLessons,
                  })}
                </Typography>
              </Box>
              {m.locked ? (
                <ModernChip
                  size="small"
                  tone="neutral"
                  icon={<LockIcon size={13} />}
                  label={t("teach.hub.student.moduleLocked")}
                />
              ) : (
                <ModernChip
                  size="small"
                  tone={
                    m.state === "DONE" ? "success" : m.state === "CURRENT" ? "warning" : "neutral"
                  }
                  label={
                    m.state === "DONE"
                      ? t("teach.hub.student.moduleDone")
                      : m.state === "CURRENT"
                        ? t("teach.hub.student.moduleHere")
                        : t("teach.hub.student.moduleAhead")
                  }
                />
              )}
            </Stack>
          ))}
        </Stack>
      )}
    </ModernPanel>
  );
}
