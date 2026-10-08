"use client";

import { Box, Stack, Typography } from "@mui/material";
import { differenceInCalendarDays, format } from "date-fns";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import { useTranslation } from "@/contexts/LocaleContext";

export interface LessonStatRow {
  lessonId: string;
  title: string;
  type: "QUIZ" | "ASSIGNMENT";
  moduleTitle: string;
  questionCount: number;
  submitted: number;
  totalStudents: number;
  ungraded: number;
  missing: number | null;
  avgPercent: number | null;
  /** ISO hoặc null. */
  dueAt: string | null;
  highRisk: number;
}

/** Cùng ngưỡng màu điểm với sổ điểm, để hai chỗ không nói hai kiểu. */
function scoreColor(pct: number) {
  return pct >= 70 ? "success.main" : pct >= 50 ? "warning.main" : "error.main";
}

export default function LessonStatsTable({
  courseId,
  rows,
  initialFilter,
}: {
  courseId: string;
  rows: LessonStatRow[];
  /** Mở sẵn bộ lọc từ link `?filter=need-grading`. Không truyền = hiện tất cả. */
  initialFilter?: "needGrading";
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [onlyPending, setOnlyPending] = useState(false);
  const [onlyGrading, setOnlyGrading] = useState(initialFilter === "needGrading");

  const data = rows.filter(
    (r) =>
      (!onlyGrading || r.ungraded > 0) &&
      (!onlyPending || r.ungraded > 0 || (r.missing ?? 0) > 0 || r.highRisk > 0),
  );

  const columns: ModernTableColumn<LessonStatRow>[] = [
    {
      key: "title",
      title: t("teach.hub.lessons.colLesson"),
      renderFn: (r) => (
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {r.title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {r.moduleTitle}
            {r.questionCount > 0
              ? ` · ${t("teach.hub.queue.questions", { count: r.questionCount })}`
              : ""}
          </Typography>
        </Box>
      ),
    },
    {
      key: "type",
      title: t("teach.hub.lessons.colType"),
      renderFn: (r) => (
        <ModernChip
          size="small"
          tone={r.type === "ASSIGNMENT" ? "brand" : "info"}
          label={
            r.type === "ASSIGNMENT"
              ? t("teach.hub.lessons.typeAssignment")
              : t("teach.hub.lessons.typeQuiz")
          }
        />
      ),
    },
    {
      key: "submitted",
      title: t("teach.hub.lessons.colSubmitted"),
      align: "center",
      renderFn: (r) => (
        <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {r.submitted}
          <Typography component="span" variant="caption" color="text.secondary">
            /{r.totalStudents}
          </Typography>
        </Typography>
      ),
    },
    {
      key: "ungraded",
      title: t("teach.hub.lessons.colUngraded"),
      align: "center",
      // Quiz để chữ "tự chấm" chứ KHÔNG để số 0: 0 hàm ý có việc phải làm mà chưa
      // làm, trong khi máy đã chấm xong rồi.
      renderFn: (r) =>
        r.type === "QUIZ" ? (
          <ModernChip size="small" tone="neutral" label={t("teach.hub.lessons.autoGraded")} />
        ) : r.ungraded > 0 ? (
          <ModernChip size="small" tone="warning" label={String(r.ungraded)} />
        ) : (
          <ModernChip size="small" tone="success" label="0" />
        ),
    },
    {
      key: "missing",
      title: t("teach.hub.lessons.colMissing"),
      align: "center",
      // null = bài không đặt hạn hoặc chưa tới hạn ⇒ để trống, không hiện 0.
      renderFn: (r) =>
        r.missing == null ? (
          <Typography variant="body2" color="text.disabled">
            —
          </Typography>
        ) : r.missing > 0 ? (
          <ModernChip size="small" tone="error" label={String(r.missing)} />
        ) : (
          <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
            0
          </Typography>
        ),
    },
    {
      key: "avg",
      title: t("teach.hub.lessons.colAvg"),
      align: "center",
      renderFn: (r) =>
        r.avgPercent == null ? (
          <Typography variant="body2" color="text.disabled">
            —
          </Typography>
        ) : (
          <Typography
            variant="body2"
            sx={{
              fontWeight: 700,
              color: scoreColor(r.avgPercent),
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {r.avgPercent}%
          </Typography>
        ),
    },
    {
      key: "due",
      title: t("teach.hub.lessons.colDue"),
      renderFn: (r) => {
        if (!r.dueAt)
          return (
            <Typography variant="body2" color="text.disabled">
              —
            </Typography>
          );
        const due = new Date(r.dueAt);
        const days = differenceInCalendarDays(new Date(), due);
        return days > 0 ? (
          <Typography variant="caption" color="error.main" sx={{ fontWeight: 600 }}>
            {t("teach.hub.attention.overdueDays", { days })}
          </Typography>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {format(due, "dd/MM")}
          </Typography>
        );
      },
    },
    {
      key: "action",
      title: "",
      align: "right",
      renderFn: (r) =>
        r.ungraded > 0 ? (
          <ModernButton
            size="small"
            buttonVariant="primary"
            onClick={(e) => {
              e.stopPropagation();
              router.push(`/teach/classroom/${courseId}/lessons/${r.lessonId}`);
            }}
          >
            {t("teach.hub.lessons.gradeN", { count: r.ungraded })}
          </ModernButton>
        ) : r.highRisk > 0 ? (
          <ModernChip
            size="small"
            tone="error"
            label={t("teach.hub.lessons.alertsN", { count: r.highRisk })}
          />
        ) : null,
    },
  ];

  return (
    <ModernPanel
      title={t("teach.hub.lessons.title")}
      count={rows.length || undefined}
      action={
        <Stack direction="row" sx={{ gap: 0.75 }}>
          <ModernChip
            size="small"
            tone={onlyGrading ? "warning" : "neutral"}
            label={t("teach.hub.lessons.onlyGrading")}
            onClick={() => setOnlyGrading((v) => !v)}
            sx={{ cursor: "pointer" }}
          />
          <ModernChip
            size="small"
            tone={onlyPending ? "warning" : "neutral"}
            label={t("teach.hub.lessons.onlyPending")}
            onClick={() => setOnlyPending((v) => !v)}
            sx={{ cursor: "pointer" }}
          />
        </Stack>
      }
      bodyPadding={false}
    >
      <ModernTable
        columns={columns}
        data={data}
        rowKey="lessonId"
        paginated={false}
        emptyMessage={t("teach.hub.lessons.empty")}
        onRowClick={(r) => router.push(`/teach/classroom/${courseId}/lessons/${r.lessonId}`)}
        flush
      />
    </ModernPanel>
  );
}
