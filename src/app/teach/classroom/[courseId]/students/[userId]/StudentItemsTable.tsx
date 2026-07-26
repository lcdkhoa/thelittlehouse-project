"use client";

import { Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import { useTranslation } from "@/contexts/LocaleContext";

export type ItemStatus = "GRADED" | "SUBMITTED" | "RETURNED" | "MISSING" | "LOCKED";

export interface StudentItem {
  lessonId: string;
  title: string;
  type: "QUIZ" | "ASSIGNMENT";
  max: number;
  score: number | null;
  status: ItemStatus;
}

const STATUS_TONE: Record<ItemStatus, "success" | "info" | "warning" | "neutral"> = {
  GRADED: "success",
  SUBMITTED: "info",
  RETURNED: "warning",
  MISSING: "warning",
  LOCKED: "neutral",
};

/** Bảng "Bài chấm điểm được" của một học sinh, theo thứ tự khóa học. */
export default function StudentItemsTable({
  courseId,
  userId,
  items,
}: {
  courseId: string;
  userId: string;
  items: StudentItem[];
}) {
  const router = useRouter();
  const { t } = useTranslation();

  const openWork = (lessonId: string) =>
    router.push(`/teach/classroom/${courseId}/lessons/${lessonId}?student=${userId}`);

  const columns: ModernTableColumn<StudentItem>[] = [
    {
      key: "title",
      title: t("teach.hub.student.colItem"),
      renderFn: (r) => (
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {r.title}
        </Typography>
      ),
    },
    {
      key: "status",
      title: t("teach.hub.student.colStatus"),
      renderFn: (r) => (
        <ModernChip
          size="small"
          tone={STATUS_TONE[r.status]}
          label={t(`teach.hub.student.status${r.status}`)}
        />
      ),
    },
    {
      key: "score",
      title: t("teach.hub.student.colScore"),
      align: "center",
      renderFn: (r) =>
        r.score == null ? (
          <Typography variant="body2" color="text.disabled">
            —
          </Typography>
        ) : (
          <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
            {r.score}
            <Typography component="span" variant="caption" color="text.secondary">
              /{r.max}
            </Typography>
          </Typography>
        ),
    },
    {
      key: "action",
      title: "",
      align: "right",
      renderFn: (r) => {
        // Chỉ bài tự luận mới có màn xem/chấm bài làm của học sinh. Bài trắc
        // nghiệm chưa có màn xem lại (spec §6.7) nên không vẽ nút dẫn đi đâu cả.
        if (r.type !== "ASSIGNMENT") return null;
        if (r.status === "SUBMITTED" || r.status === "RETURNED") {
          return (
            <ModernButton
              size="small"
              buttonVariant="primary"
              onClick={(e) => {
                e.stopPropagation();
                openWork(r.lessonId);
              }}
            >
              {t("teach.hub.queue.grade")}
            </ModernButton>
          );
        }
        if (r.status === "GRADED") {
          return (
            <ModernButton
              size="small"
              buttonVariant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                openWork(r.lessonId);
              }}
            >
              {t("teach.hub.student.viewWork")}
            </ModernButton>
          );
        }
        return null;
      },
    },
  ];

  return (
    <ModernPanel
      title={t("teach.hub.student.itemsTitle")}
      action={
        <ModernChip size="small" tone="neutral" label={t("teach.hub.student.inCourseOrder")} />
      }
      bodyPadding={false}
    >
      <ModernTable
        columns={columns}
        data={items}
        rowKey="lessonId"
        paginated={false}
        emptyMessage={t("teach.hub.lessons.empty")}
        flush
      />
    </ModernPanel>
  );
}
