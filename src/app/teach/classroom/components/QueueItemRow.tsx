"use client";

import { Avatar, Typography } from "@mui/material";
import { formatDistanceToNow } from "date-fns";
import { vi as viLocale } from "date-fns/locale";
import { useRouter } from "nextjs-toploader/app";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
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

/** Một dòng bài nộp: bấm dòng hoặc nút để mở màn chấm. */
export default function QueueItemRow({ row }: { row: QueueRow }) {
  const router = useRouter();
  const { t, locale } = useTranslation();

  const open = () =>
    router.push(
      `/teach/classroom/${row.courseId}/lessons/${row.lessonId}?submission=${row.submissionId}`,
    );

  return (
    <HubRow
      tone={row.status === "RETURNED" ? "warning" : "info"}
      onOpen={open}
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
              <span>{t("teach.hub.queue.attachments", { count: row.attachmentCount })}</span>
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
              open();
            }}
          >
            {row.status === "RETURNED" ? t("teach.hub.queue.view") : t("teach.hub.queue.grade")}
          </ModernButton>
        </>
      }
    />
  );
}
