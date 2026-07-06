"use client";

import { Chip, Typography } from "@mui/material";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatDate } from "@/utils/format";

interface Row {
  id: string;
  courseId: string;
  courseTitle: string;
  actorEmail: string;
  action: "DOWNLOAD" | "RESTORE";
  detail: Record<string, number> | null;
  createdAt: string;
}

function detailSummary(detail: Row["detail"]): string {
  if (!detail) return "—";
  return Object.entries(detail)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
}

export default function CourseBackupLogsTable({
  logs,
  page,
  total,
  pageSize,
  action,
}: {
  logs: Row[];
  page: number;
  total: number;
  pageSize: number;
  action: string;
}) {
  const { t, locale } = useTranslation();

  const columns: ModernTableColumn<Row>[] = [
    {
      key: "courseTitle",
      title: t("admin.courseBackupLogs.colCourse"),
      renderFn: (row) => (
        <>
          <Typography variant="body2">{row.courseTitle}</Typography>
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", fontFamily: "var(--font-mono)" }}
          >
            {row.courseId}
          </Typography>
        </>
      ),
    },
    { key: "actorEmail", title: t("admin.courseBackupLogs.colActor") },
    {
      key: "action",
      title: t("admin.courseBackupLogs.colAction"),
      renderFn: (row) => (
        <Chip
          size="small"
          color={row.action === "RESTORE" ? "warning" : "default"}
          label={
            row.action === "RESTORE"
              ? t("admin.courseBackupLogs.actionRestore")
              : t("admin.courseBackupLogs.actionDownload")
          }
        />
      ),
    },
    {
      key: "detail",
      title: t("admin.courseBackupLogs.colDetail"),
      renderFn: (row) => (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {detailSummary(row.detail)}
        </Typography>
      ),
    },
    {
      key: "createdAt",
      title: t("admin.courseBackupLogs.colCreatedAt"),
      renderFn: (row) => (
        <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
          {formatDate(row.createdAt, locale, { withTime: true })}
        </Typography>
      ),
    },
  ];

  return (
    <ModernTable
      columns={columns}
      data={logs}
      rowKey="id"
      page={page}
      total={total}
      pageSize={pageSize}
      basePath="/admin/course-backup-logs"
      params={action ? { action } : {}}
      emptyMessage={t("admin.courseBackupLogs.empty")}
    />
  );
}
