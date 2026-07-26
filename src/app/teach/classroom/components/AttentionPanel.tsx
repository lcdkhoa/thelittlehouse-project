"use client";

import { Box, Typography } from "@mui/material";
import { differenceInCalendarDays } from "date-fns";
import { useRouter } from "nextjs-toploader/app";
import { AlertIcon, CheckCircleIcon, ClockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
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
}

/** Ô vuông thay avatar cho các dòng không gắn với một học sinh cụ thể. */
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

/**
 * Panel "Cần chú ý" — cố ý TÁCH khỏi hàng đợi chấm bài.
 *
 * Mục "quá hạn chưa nộp" không bao giờ tự biến mất (không có cơ chế "đã bỏ qua"
 * trong `Submission`): trộn nó vào hàng đợi thì con số kia không bao giờ về 0 và
 * giáo viên sẽ thôi tin vào nó.
 */
export default function AttentionPanel({ items }: { items: AttentionRow[] }) {
  const router = useRouter();
  const { t } = useTranslation();

  const total = items.reduce((s, i) => s + i.count, 0);

  return (
    <ModernPanel
      title={t("teach.hub.attention.title")}
      count={total || undefined}
      action={
        <ModernChip tone="neutral" size="small" label={t("teach.hub.attention.notRequired")} />
      }
      bodyPadding={items.length === 0}
    >
      {items.length === 0 ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={28} />}
          description={t("teach.hub.attention.empty")}
        />
      ) : (
        items.map((row) => {
          const integrity = row.kind === "INTEGRITY";
          const days = row.dueAt ? differenceInCalendarDays(new Date(), new Date(row.dueAt)) : null;
          const href = integrity
            ? `/teach/classroom/${row.courseId}/gradebook`
            : `/teach/classroom/${row.courseId}/lessons/${row.lessonId}`;
          return (
            <HubRow
              key={`${row.kind}-${row.lessonId}`}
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
                  <span>
                    {integrity ? `${row.courseTitle} — ${row.lessonTitle}` : row.courseTitle}
                  </span>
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
                    <ModernChip
                      size="small"
                      tone="error"
                      label={t("teach.hub.attention.riskHigh")}
                    />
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
        })
      )}
    </ModernPanel>
  );
}
