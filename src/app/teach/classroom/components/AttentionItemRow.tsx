"use client";

import { useState } from "react";
import { Box, Typography } from "@mui/material";
import { differenceInCalendarDays } from "date-fns";
import { useRouter } from "nextjs-toploader/app";
import { AlertIcon, ClockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiFetch } from "@/lib/api-fetch";
import HubRow, { MetaDot } from "./HubRow";

export interface AttentionRow {
  kind: "INTEGRITY" | "OVERDUE";
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  count: number;
  totalStudents?: number;
  /** ISO; chỉ có với OVERDUE. */
  dueAt?: string | null;
  awayCount?: number;
  copyCount?: number;
  /** Id các lượt cảnh báo chưa xem mà server đã dựng cho dòng này (chỉ INTEGRITY). */
  attemptIds?: string[];
}

/** Ô tròn thay avatar cho các dòng không gắn với một học sinh cụ thể. */
function KindBadge({ tone, children }: { tone: "error" | "warning"; children: React.ReactNode }) {
  return (
    <Box
      sx={(theme) => ({
        width: 32,
        height: 32,
        borderRadius: "50%",
        display: "grid",
        placeItems: "center",
        backgroundColor: `rgba(${(theme.vars || theme).palette[tone].mainChannel} / 0.14)`,
        color: `${tone}.dark`,
      })}
    >
      {children}
    </Box>
  );
}

/** Một dòng "cần chú ý": INTEGRITY → sổ điểm; OVERDUE → trang bài học. */
export default function AttentionItemRow({ row }: { row: AttentionRow }) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [reviewPending, setReviewPending] = useState(false);
  const integrity = row.kind === "INTEGRITY";
  const days = row.dueAt ? differenceInCalendarDays(new Date(), new Date(row.dueAt)) : null;
  const href = integrity
    ? `/teach/classroom/${row.courseId}/gradebook`
    : `/teach/grading/${row.lessonId}`;

  /** Đánh dấu đã xem cảnh báo của bài thi này — không mở dòng (stopPropagation). */
  async function handleMarkReviewed(e: React.MouseEvent) {
    e.stopPropagation();
    setReviewPending(true);
    try {
      const res = await apiFetch(`/api/lessons/${row.lessonId}/integrity-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptIds: row.attemptIds }),
      });
      if (res.ok) router.refresh();
      else if (res.status === 403) snackbar.error(t("errors.forbidden"));
      else snackbar.error(t("errors.network"));
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setReviewPending(false);
    }
  }

  return (
    <HubRow
      tone={integrity ? "error" : "warning"}
      onOpen={() => router.push(href)}
      avatar={
        <KindBadge tone={integrity ? "error" : "warning"}>
          {integrity ? <AlertIcon size={17} /> : <ClockIcon size={17} />}
        </KindBadge>
      }
      title={
        integrity
          ? t("teach.hub.attention.integrityTitle", { count: row.count })
          : t("teach.hub.attention.overdueTitle", {
              lesson: row.lessonTitle,
              count: row.count,
              total: row.totalStudents ?? 0,
            })
      }
      meta={
        <>
          <span>{integrity ? `${row.courseTitle} — ${row.lessonTitle}` : row.courseTitle}</span>
          <MetaDot />
          {integrity ? (
            <span>
              {t("teach.hub.attention.integrityBody", {
                away: row.awayCount ?? 0,
                copy: row.copyCount ?? 0,
              })}
            </span>
          ) : (
            <Typography
              component="span"
              variant="caption"
              color="error.main"
              sx={{ fontWeight: 600 }}
            >
              {t("teach.hub.attention.overdueDays", { days: days ?? 0 })}
            </Typography>
          )}
        </>
      }
      side={
        integrity ? (
          <>
            <ModernChip size="small" tone="error" label={t("teach.hub.attention.riskHigh")} />
            {/* Chỉ đánh dấu được khi server đã gửi kèm id của các lượt cảnh báo. */}
            {row.attemptIds?.length ? (
              <ModernButton
                size="small"
                buttonVariant="ghost"
                loading={reviewPending}
                onClick={(e) => void handleMarkReviewed(e)}
              >
                {t("teach.hub.attention.markAllReviewed")}
              </ModernButton>
            ) : null}
            <ModernButton
              size="small"
              buttonVariant="secondary"
              onClick={(e) => {
                e.stopPropagation();
                router.push(href);
              }}
            >
              {t("teach.hub.queue.view")}
            </ModernButton>
          </>
        ) : (
          <ModernButton
            size="small"
            buttonVariant="secondary"
            onClick={(e) => {
              e.stopPropagation();
              router.push(href);
            }}
          >
            {t("teach.hub.attention.seeMissing")}
          </ModernButton>
        )
      }
    />
  );
}
