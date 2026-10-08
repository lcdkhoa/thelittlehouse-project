"use client";

import { Box, Stack, Typography } from "@mui/material";
import { CheckCircleIcon } from "@/components/icons";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import HubLinkButton from "../../components/HubLinkButton";

/**
 * "Hôm nay ở lớp này": tối đa hai dòng việc, mỗi dòng đúng một nút đi tới danh sách
 * đã lọc. Thay 4 ô số liệu tô màu — "chờ chấm" là việc thường ngày, không phải lỗi.
 */
export default function TodayPanel({
  toGrade,
  behind,
  gradeHref,
  behindHref,
}: {
  toGrade: number;
  behind: number;
  gradeHref: string;
  behindHref: string;
}) {
  const { t } = useTranslation();
  const rows = [
    toGrade > 0
      ? {
          key: "grade",
          text: t("teach.hub.overview.todayGrade", { count: toGrade }),
          cta: t("teach.hub.overview.todayGradeCta"),
          href: gradeHref,
          primary: true,
        }
      : null,
    behind > 0
      ? {
          key: "behind",
          text: t("teach.hub.overview.todayBehind", { count: behind }),
          cta: t("teach.hub.overview.todayBehindCta"),
          href: behindHref,
          primary: false,
        }
      : null,
  ].filter((r): r is NonNullable<typeof r> => r != null);

  return (
    <ModernPanel
      title={t("teach.hub.overview.today")}
      bodyPadding={rows.length === 0}
      sx={{ mb: 2 }}
    >
      {rows.length === 0 ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, color: "text.secondary" }}>
          <CheckCircleIcon size={20} />
          <Typography variant="body2">{t("teach.hub.overview.todayClear")}</Typography>
        </Stack>
      ) : (
        rows.map((r) => (
          <Box
            key={r.key}
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
              px: { xs: 2, sm: 2.5 },
              py: 1.5,
              borderBottom: "1px solid",
              borderColor: "divider",
              "&:last-of-type": { borderBottom: 0 },
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {r.text}
            </Typography>
            <HubLinkButton
              href={r.href}
              buttonVariant={r.primary ? "primary" : "secondary"}
              size="small"
            >
              {r.cta}
            </HubLinkButton>
          </Box>
        ))
      )}
    </ModernPanel>
  );
}

/** "Chỉ số lớp": hai con số nền trung tính, không icon màu. */
export function ClassMetricsPanel({
  avgProgress,
  avgScore,
}: {
  avgProgress: number;
  avgScore: number | null;
}) {
  const { t } = useTranslation();
  const items = [
    { label: t("teach.hub.overview.avgProgress"), value: `${avgProgress}%` },
    { label: t("teach.hub.overview.avgScore"), value: avgScore != null ? `${avgScore}%` : "—" },
  ];
  return (
    <ModernPanel title={t("teach.hub.overview.metrics")}>
      <Stack spacing={1}>
        {items.map((i) => (
          <Stack key={i.label} direction="row" sx={{ justifyContent: "space-between" }}>
            <Typography variant="body2" color="text.secondary">
              {i.label}
            </Typography>
            <Typography
              variant="body2"
              sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
            >
              {i.value}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </ModernPanel>
  );
}
