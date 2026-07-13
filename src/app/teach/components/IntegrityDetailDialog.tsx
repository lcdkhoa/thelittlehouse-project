"use client";

import { Box, Divider, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import type { RiskLevel } from "@/lib/quiz-proctor";
import type { GradebookCell } from "@/lib/gradebook";

const TONE: Record<RiskLevel, "success" | "warning" | "error"> = {
  low: "success",
  medium: "warning",
  high: "error",
};

/** "1p 20s" / "45s" — durations here are short, so minutes+seconds is enough. */
export function fmtDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}p ${s}s` : `${s}s`;
}

/**
 * The proctoring report for one learner's latest attempt (D-182).
 *
 * The disclaimer is not decoration: a teacher acting on this must know it is a
 * signal, not proof — a second device leaves no trace here at all.
 */
export default function IntegrityDetailDialog({
  open,
  onClose,
  studentName,
  quizTitle,
  cell,
}: {
  open: boolean;
  onClose: () => void;
  studentName: string;
  quizTitle: string;
  cell: GradebookCell | null;
}) {
  const { t, locale } = useTranslation();
  const report = cell?.integrity ?? null;
  if (!report) return null;

  const times = Object.entries(cell?.questionTimes ?? {});

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      showClose
      maxWidth="sm"
      title={`${t("teach.gradebook.integrity.title")} — ${studentName}`}
    >
      <Stack spacing={2}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Typography variant="body2" color="text.secondary">
            {quizTitle}
          </Typography>
          <ModernChip
            tone={TONE[report.risk]}
            label={t(`teach.gradebook.integrity.${report.risk}`)}
          />
        </Stack>

        <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
          <ModernChip
            tone="neutral"
            label={t("teach.gradebook.integrity.away", {
              count: report.awayCount,
              duration: fmtDuration(report.awayTotalMs),
            })}
          />
          <ModernChip
            tone="neutral"
            label={t("teach.gradebook.integrity.pledges", { count: report.pledgeCount })}
          />
          <ModernChip
            tone="neutral"
            label={t("teach.gradebook.integrity.copies", { count: report.copyCount })}
          />
        </Stack>

        <Divider />

        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            {t("teach.gradebook.integrity.timeline")}
          </Typography>
          {report.awayEvents.length === 0 ? (
            <Typography variant="body2" color="text.disabled">
              {t("teach.gradebook.integrity.noEvents")}
            </Typography>
          ) : (
            <Stack spacing={0.5}>
              {report.awayEvents.map((e, i) => (
                <Stack
                  key={`${e.at}-${i}`}
                  direction="row"
                  sx={{ justifyContent: "space-between", gap: 2 }}
                >
                  <Typography variant="body2" color="text.secondary">
                    {new Date(e.at).toLocaleTimeString(locale === "vi" ? "vi-VN" : "en-US")}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {fmtDuration(e.ms)}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          )}
        </Box>

        {times.length > 0 ? (
          <>
            <Divider />
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                {t("teach.gradebook.integrity.perQuestion")}
              </Typography>
              <Stack spacing={0.5}>
                {times.map(([qid, ms], i) => (
                  <Stack key={qid} direction="row" sx={{ justifyContent: "space-between", gap: 2 }}>
                    <Typography variant="body2" color="text.secondary">
                      {t("teach.gradebook.integrity.question", { index: i + 1 })}
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {fmtDuration(ms)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Box>
          </>
        ) : null}

        <ModernAlert severity="info">{t("teach.gradebook.integrity.disclaimer")}</ModernAlert>
      </Stack>
    </ModernDialog>
  );
}
