"use client";

import { Avatar, Box, Stack, Typography } from "@mui/material";
import { formatDistanceToNow } from "date-fns";
import { vi as viLocale } from "date-fns/locale";
import { useRouter } from "nextjs-toploader/app";
import type { ReactNode } from "react";
import { ClipboardCheckIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import HubRow, { MetaDot } from "./HubRow";

/** Bản đã tuần tự hoá của `QueueItem` (Date → ISO) để qua được ranh giới server/client. */
export interface QueueRow {
  submissionId: string;
  status: "SUBMITTED" | "RETURNED";
  submittedAt: string;
  student: { id: string; name: string; image: string | null };
  lessonId: string;
  lessonTitle: string;
  courseId: string;
  courseTitle: string;
  questionCount: number;
  attachmentCount: number;
}

/**
 * Panel "Cần chấm" — việc BẮT BUỘC phải làm, tách khỏi "Cần chú ý".
 * Cũ nhất trước: bài chờ lâu nhất là bài đang chặn một học sinh lâu nhất.
 */
export default function GradingQueue({
  items,
  total,
  title,
  footer,
}: {
  items: QueueRow[];
  /** Tổng số việc tồn đọng, có thể lớn hơn số dòng đang hiện. */
  total: number;
  /** Đổi tiêu đề khi panel này nhúng trong tab Tổng quan của một lớp. */
  title?: string;
  /** Thay dòng "đang hiện X trên Y" bằng một chân panel riêng (vd. link sang tab). */
  footer?: ReactNode;
}) {
  const router = useRouter();
  const { t, locale } = useTranslation();

  const open = (row: QueueRow) =>
    router.push(
      `/teach/classroom/${row.courseId}/lessons/${row.lessonId}?submission=${row.submissionId}`,
    );

  return (
    <ModernPanel
      title={title ?? t("teach.hub.queue.title")}
      count={total || undefined}
      action={<ModernChip tone="neutral" size="small" label={t("teach.hub.queue.oldestFirst")} />}
      bodyPadding={items.length === 0}
    >
      {items.length === 0 ? (
        <ModernEmptyState
          icon={<ClipboardCheckIcon size={28} />}
          description={t("teach.hub.queue.empty")}
        />
      ) : (
        <>
          {items.map((row) => (
            <HubRow
              key={row.submissionId}
              tone={row.status === "RETURNED" ? "warning" : "info"}
              onOpen={() => open(row)}
              avatar={
                <Avatar src={row.student.image ?? undefined} sx={{ width: 32, height: 32 }}>
                  {row.student.name[0]?.toUpperCase()}
                </Avatar>
              }
              title={`${row.student.name} — ${row.lessonTitle}`}
              meta={
                <>
                  <span>{row.courseTitle}</span>
                  {row.questionCount > 0 ? (
                    <>
                      <MetaDot />
                      <span>{t("teach.hub.queue.questions", { count: row.questionCount })}</span>
                    </>
                  ) : null}
                  {row.attachmentCount > 0 ? (
                    <>
                      <MetaDot />
                      <span>
                        {t("teach.hub.queue.attachments", { count: row.attachmentCount })}
                      </span>
                    </>
                  ) : null}
                  <MetaDot />
                  <ModernChip
                    size="small"
                    tone={row.status === "RETURNED" ? "warning" : "info"}
                    label={t(`teach.hub.queue.status${row.status}`)}
                  />
                </>
              }
              side={
                <>
                  <Typography variant="caption" color="text.disabled" sx={{ whiteSpace: "nowrap" }}>
                    {formatDistanceToNow(new Date(row.submittedAt), {
                      addSuffix: true,
                      locale: locale === "vi" ? viLocale : undefined,
                    })}
                  </Typography>
                  <ModernButton
                    size="small"
                    buttonVariant={row.status === "RETURNED" ? "secondary" : "primary"}
                    onClick={(e) => {
                      // Dòng cha cũng bắt click — nếu không chặn thì điều hướng hai lần.
                      e.stopPropagation();
                      open(row);
                    }}
                  >
                    {row.status === "RETURNED"
                      ? t("teach.hub.queue.view")
                      : t("teach.hub.queue.grade")}
                  </ModernButton>
                </>
              }
            />
          ))}
          {footer ??
            (total > items.length ? (
              <Stack
                direction="row"
                sx={{
                  justifyContent: "flex-end",
                  px: { xs: 2, sm: 2.5 },
                  py: 1.25,
                  borderTop: "1px solid",
                  borderColor: "divider",
                }}
              >
                {/* Đợt 1 chưa có trang danh sách đầy đủ. Nói thẳng đang hiện bao
                  nhiêu trên tổng bao nhiêu, thay vì một nút dẫn tới chỗ chưa có. */}
                <Box component="span" sx={{ fontSize: "0.8125rem", color: "text.secondary" }}>
                  {t("teach.hub.queue.viewAll", { shown: items.length, count: total })}
                </Box>
              </Stack>
            ) : null)}
        </>
      )}
    </ModernPanel>
  );
}
