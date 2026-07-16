"use client";

import { LinearProgress, Stack, Typography } from "@mui/material";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import { useTranslation } from "@/contexts/LocaleContext";
import RemoveStudentButton from "./RemoveStudentButton";

export interface StudentRow {
  id: string;
  userId: string;
  courseId: string;
  name: string;
  email: string;
  courseTitle: string;
  currentLesson: string | null;
  completed: number;
  total: number;
}

/**
 * Teacher/admin student roster table. Client component because ModernTable is a
 * client component (URL-driven pager + interactive row actions); the server page
 * does the scoped data fetch and hands plain, serializable rows here.
 */
export default function StudentsTable({
  rows,
  page,
  total,
  pageSize,
  params,
  flush = false,
}: {
  rows: StudentRow[];
  page: number;
  total: number;
  pageSize: number;
  params: Record<string, string>;
  /** Drop the table's own frame so it sits flush inside a ModernPanel (D-189). */
  flush?: boolean;
}) {
  const { t } = useTranslation();

  const columns: ModernTableColumn<StudentRow>[] = [
    {
      key: "student",
      title: t("teach.students.colStudent"),
      renderFn: (row) => (
        <>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {row.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {row.email}
          </Typography>
        </>
      ),
    },
    {
      key: "courseTitle",
      title: t("teach.students.colCourse"),
      renderFn: (row) => <Typography variant="body2">{row.courseTitle}</Typography>,
    },
    {
      key: "currentLesson",
      title: t("teach.students.colCurrent"),
      renderFn: (row) => (
        <Typography variant="body2" color={row.currentLesson ? "text.primary" : "text.secondary"}>
          {row.currentLesson ?? t("teach.students.notStarted")}
        </Typography>
      ),
    },
    {
      key: "progress",
      title: t("teach.students.colProgress"),
      width: "180px",
      renderFn: (row) => {
        const pct = row.total > 0 ? Math.round((row.completed / row.total) * 100) : 0;
        return (
          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
            <LinearProgress
              variant="determinate"
              value={pct}
              sx={{ flex: 1, height: 6, borderRadius: 3 }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ minWidth: 56 }}>
              {row.completed}/{row.total}
            </Typography>
          </Stack>
        );
      },
    },
    {
      key: "actions",
      title: t("teach.students.colActions"),
      align: "right",
      renderFn: (row) => (
        <RemoveStudentButton
          courseId={row.courseId}
          studentId={row.userId}
          studentName={row.name}
          courseTitle={row.courseTitle}
        />
      ),
    },
  ];

  return (
    <ModernTable
      columns={columns}
      data={rows}
      rowKey="id"
      page={page}
      total={total}
      pageSize={pageSize}
      basePath="/teach/students"
      params={params}
      emptyMessage={t("teach.students.empty")}
      flush={flush}
    />
  );
}
