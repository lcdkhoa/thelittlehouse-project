"use client";

import { Avatar, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { UsersIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import HubRow, { MetaDot } from "./HubRow";

export interface StudentResultRow {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  courseId: string;
  courseTitle: string;
  currentLesson: string | null;
  completed: number;
  totalLessons: number;
}

/**
 * Kết quả tra cứu học viên trên mọi lớp (D-283). Một em học hai lớp sẽ có hai
 * dòng — cố ý: mỗi dòng dẫn tới trang chi tiết của em đó TRONG một lớp cụ thể,
 * và tiến độ chỉ có nghĩa khi gắn với lớp.
 */
export default function StudentResults({
  rows,
  query,
}: {
  rows: StudentResultRow[];
  query: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();

  const open = (row: StudentResultRow) =>
    router.push(`/teach/classroom/${row.courseId}/students/${row.userId}`);

  return (
    <ModernPanel
      title={t("teach.hub.studentSearch.resultsTitle", { query })}
      count={rows.length || undefined}
      bodyPadding={rows.length === 0}
    >
      {rows.length === 0 ? (
        <ModernEmptyState
          icon={<UsersIcon size={32} />}
          description={t("teach.hub.studentSearch.empty", { query })}
        />
      ) : (
        rows.map((row) => (
          <HubRow
            key={`${row.courseId}:${row.userId}`}
            tone="info"
            onOpen={() => open(row)}
            avatar={
              <Avatar src={row.image ?? undefined} sx={{ width: 32, height: 32 }}>
                {row.name[0]?.toUpperCase()}
              </Avatar>
            }
            title={row.name}
            meta={
              <>
                <span>{row.email}</span>
                <MetaDot />
                <span>{row.courseTitle}</span>
                {row.currentLesson ? (
                  <>
                    <MetaDot />
                    <span>
                      {t("teach.hub.studentSearch.currentLesson", { lesson: row.currentLesson })}
                    </span>
                  </>
                ) : null}
              </>
            }
            side={
              <>
                <Typography variant="caption" color="text.disabled" sx={{ whiteSpace: "nowrap" }}>
                  {t("teach.hub.studentSearch.progress", {
                    completed: row.completed,
                    total: row.totalLessons,
                  })}
                </Typography>
                <ModernButton
                  size="small"
                  buttonVariant="secondary"
                  onClick={(e) => {
                    // Dòng cha cũng bắt click — không chặn thì điều hướng hai lần.
                    e.stopPropagation();
                    open(row);
                  }}
                >
                  {t("teach.hub.studentSearch.view")}
                </ModernButton>
              </>
            }
          />
        ))
      )}
    </ModernPanel>
  );
}
