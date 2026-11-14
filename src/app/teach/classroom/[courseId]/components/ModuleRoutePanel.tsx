"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { StackIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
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

/** Số module hiện sẵn khi thu gọn. */
export const ROUTE_WINDOW = 5;

const pctOf = (m: ModuleRow, totalStudents: number) =>
  totalStudents > 0 && m.totalLessons > 0
    ? Math.round((m.completedUsers / totalStudents) * 100)
    : 0;

/**
 * Điểm nghẽn = module tụt sâu nhất so với module liền trước VÀ dưới 50%. Chỉ lấy một
 * module: đánh dấu ba bốn chỗ thì không còn là chỉ dấu nữa. Module cuối tự nhiên luôn
 * thấp hơn module đầu (lớp chưa học tới), nên nếu chỉ xét "thấp nhất" thì lúc nào cũng
 * trỏ vào module cuối và chẳng nói lên điều gì. Trả về chỉ số, hoặc -1 khi không có.
 */
export function findBottleneck(modules: ModuleRow[], totalStudents: number): number {
  let index = -1;
  let worstDrop = 0;
  modules.forEach((m, i) => {
    if (i === 0 || m.totalLessons === 0) return;
    const drop = pctOf(modules[i - 1], totalStudents) - pctOf(m, totalStudents);
    if (drop > worstDrop && pctOf(m, totalStudents) < 50) {
      worstDrop = drop;
      index = i;
    }
  });
  return index;
}

/**
 * Cửa sổ `size` module để hiện khi thu gọn, giữ nguyên thứ tự gốc. Có điểm nghẽn thì
 * cửa sổ ôm lấy nó (1 module trước nó + các module sau) — điểm nghẽn ở module 12 mà
 * chỉ hiện 5 module đầu thì panel nói dối rằng lớp ổn.
 */
export function routeWindow(total: number, bottleneckIndex: number, size = ROUTE_WINDOW) {
  if (total <= size) return { start: 0, end: total };
  const wanted = bottleneckIndex < 0 ? 0 : bottleneckIndex - 1;
  const start = Math.min(Math.max(0, wanted), total - size);
  return { start, end: start + size };
}

/**
 * "Lộ trình lớp" — các module nối nhau thành một đường dọc; mỗi nút là tỉ lệ học sinh
 * đã hoàn thành trọn module. Các module đúng là một chuỗi nên số thứ tự ở đây có nghĩa.
 */
export default function ModuleRoutePanel({
  modules,
  totalStudents,
}: {
  modules: ModuleRow[];
  totalStudents: number;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const bottleneck = findBottleneck(modules, totalStudents);
  const { start, end } = expanded
    ? { start: 0, end: modules.length }
    : routeWindow(modules.length, bottleneck);
  const canToggle = modules.length > ROUTE_WINDOW;

  return (
    <ModernPanel
      title={t("teach.hub.overview.route")}
      action={
        modules.length === 0 ? undefined : bottleneck >= 0 ? (
          <ModernChip size="small" tone="warning" label={t("teach.hub.overview.bottleneck")} />
        ) : (
          <ModernChip size="small" tone="success" label={t("teach.hub.overview.noBottleneck")} />
        )
      }
      bodyPadding={false}
      sx={{
        display: "flex",
        flexDirection: "column",
        // Thân panel giãn ra để chân panel nằm đáy, ngang với panel bên cạnh.
        "& > :last-child": { flex: 1, display: "flex", flexDirection: "column" },
      }}
    >
      {modules.length === 0 ? (
        <Box sx={{ p: 2.5 }}>
          <ModernEmptyState
            icon={<StackIcon size={32} />}
            description={t("teach.hub.overview.noModules")}
          />
        </Box>
      ) : (
        <>
          <Box
            component="ol"
            sx={{ listStyle: "none", m: 0, px: { xs: 2, sm: 2.5 }, pt: 2, pb: 0.5 }}
          >
            {modules.slice(start, end).map((m, i) => {
              const n = start + i;
              const value = pctOf(m, totalStudents);
              const isBottleneck = n === bottleneck;
              const isLast = n === end - 1;
              return (
                <Box
                  key={m.moduleId}
                  component="li"
                  sx={{
                    display: "grid",
                    gridTemplateColumns: "30px 1fr",
                    columnGap: 1.5,
                    position: "relative",
                    pb: 2,
                    // Đường nối xuống nút kế; nút cuối của cửa sổ không nối vào hư không.
                    "&::before": isLast
                      ? undefined
                      : {
                          content: '""',
                          position: "absolute",
                          left: 14,
                          top: 30,
                          bottom: -2,
                          width: 2,
                          backgroundColor: "divider",
                        },
                  }}
                >
                  <Box
                    aria-hidden
                    sx={{
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      display: "grid",
                      placeItems: "center",
                      position: "relative",
                      zIndex: 1,
                      fontFamily: "var(--font-display)",
                      fontWeight: 700,
                      fontSize: "var(--lh-text-sm)",
                      color: isBottleneck ? "warning.contrastText" : "primary.dark",
                      backgroundColor: isBottleneck
                        ? "warning.main"
                        : (theme) =>
                            `rgba(${(theme.vars || theme).palette.primary.mainChannel} / 0.12)`,
                    }}
                  >
                    {n + 1}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Stack
                      direction="row"
                      sx={{ justifyContent: "space-between", gap: 1, alignItems: "baseline" }}
                    >
                      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                        {m.title}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ fontVariantNumeric: "tabular-nums", flexShrink: 0 }}
                      >
                        {t("teach.hub.overview.moduleDone", {
                          done: m.completedUsers,
                          total: totalStudents,
                        })}
                      </Typography>
                    </Stack>
                    <LinearProgress
                      variant="determinate"
                      value={value}
                      color={isBottleneck ? "warning" : "success"}
                      sx={{ height: 6, borderRadius: 3, mt: 0.75 }}
                    />
                    {isBottleneck ? (
                      <Typography
                        variant="caption"
                        sx={{
                          display: "block",
                          mt: 0.75,
                          px: 1,
                          py: 0.5,
                          borderRadius: 1,
                          color: "warning.dark",
                          backgroundColor: (theme) =>
                            `rgba(${(theme.vars || theme).palette.warning.mainChannel} / 0.14)`,
                        }}
                      >
                        {t("teach.hub.overview.bottleneckWhy", {
                          done: m.completedUsers,
                          total: totalStudents,
                        })}
                      </Typography>
                    ) : null}
                  </Box>
                </Box>
              );
            })}
          </Box>
          {canToggle ? (
            <Stack
              direction="row"
              sx={{
                mt: "auto",
                justifyContent: "center",
                px: 2,
                py: 1.25,
                borderTop: "1px solid",
                borderColor: "divider",
              }}
            >
              <ModernButton
                size="small"
                buttonVariant="secondary"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded
                  ? t("teach.hub.overview.collapseModules")
                  : t("teach.hub.overview.showAllModules", { count: modules.length })}
              </ModernButton>
            </Stack>
          ) : null}
        </>
      )}
    </ModernPanel>
  );
}
