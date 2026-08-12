"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import { StackIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";

export interface ModuleRow {
  moduleId: string;
  title: string;
  totalLessons: number;
  completedUsers: number;
}

/**
 * "Lớp đang tắc ở đâu" — tỉ lệ học sinh đã hoàn thành trọn vẹn từng module.
 *
 * Điểm nghẽn = module tụt sâu nhất so với module liền trước VÀ dưới 50%. Chỉ lấy
 * một module: đánh dấu ba bốn chỗ thì không còn là chỉ dấu nữa. Module cuối tự
 * nhiên luôn thấp hơn module đầu (lớp chưa học tới), nên nếu chỉ xét "thấp nhất"
 * thì lúc nào cũng trỏ vào module cuối và chẳng nói lên điều gì.
 */
export default function ModuleProgressPanel({
  modules,
  totalStudents,
}: {
  modules: ModuleRow[];
  totalStudents: number;
}) {
  const { t } = useTranslation();

  const pct = (m: ModuleRow) =>
    totalStudents > 0 && m.totalLessons > 0
      ? Math.round((m.completedUsers / totalStudents) * 100)
      : 0;

  let bottleneckId: string | null = null;
  let worstDrop = 0;
  modules.forEach((m, i) => {
    if (i === 0 || m.totalLessons === 0) return;
    const drop = pct(modules[i - 1]) - pct(m);
    if (drop > worstDrop && pct(m) < 50) {
      worstDrop = drop;
      bottleneckId = m.moduleId;
    }
  });

  return (
    <ModernPanel
      title={t("teach.hub.overview.bottleneckTitle")}
      action={
        <ModernChip tone="neutral" size="small" label={t("teach.hub.overview.bottleneckHint")} />
      }
    >
      {modules.length === 0 ? (
        <ModernEmptyState
          icon={<StackIcon size={32} />}
          description={t("teach.hub.overview.noModules")}
        />
      ) : (
        <Stack spacing={1.75}>
          {modules.map((m) => {
            const value = pct(m);
            const isBottleneck = m.moduleId === bottleneckId;
            return (
              <Box key={m.moduleId}>
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, mb: 0.5 }}
                >
                  <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {m.title}
                    </Typography>
                    {isBottleneck ? (
                      <ModernChip
                        size="small"
                        tone="warning"
                        label={t("teach.hub.overview.bottleneck")}
                      />
                    ) : null}
                  </Stack>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontVariantNumeric: "tabular-nums", flexShrink: 0 }}
                  >
                    {m.completedUsers}/{totalStudents}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={value}
                  color={isBottleneck ? "warning" : "success"}
                  sx={{ height: 6, borderRadius: 3 }}
                />
              </Box>
            );
          })}
        </Stack>
      )}
    </ModernPanel>
  );
}
