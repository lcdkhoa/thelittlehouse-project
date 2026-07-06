import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { parsePageSize } from "@/components/ModernTable/constants";
import CourseBackupLogsToolbar from "./CourseBackupLogsToolbar";
import CourseBackupLogsTable from "./CourseBackupLogsTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.courseBackupLogs.title");
}

type SearchParams = Promise<{ action?: string; page?: string; pageSize?: string }>;

// Admin-only viewer for the course backup/restore audit trail (D-155).
// Guarded by the admin layout's AuthGuard.
export default async function AdminCourseBackupLogsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const t = await getT();
  const sp = await searchParams;
  const action = sp.action === "DOWNLOAD" || sp.action === "RESTORE" ? sp.action : "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const pageSize = parsePageSize(sp.pageSize);

  const where: Prisma.CourseBackupAuditLogWhereInput = action ? { action } : {};

  const [logs, total] = await Promise.all([
    prisma.courseBackupAuditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.courseBackupAuditLog.count({ where }),
  ]);

  return (
    <PageContainer tier="wide">
      <PageHeader
        title={t("admin.courseBackupLogs.title")}
        subtitle={t("admin.courseBackupLogs.subtitle")}
      />
      <CourseBackupLogsToolbar initialAction={action} />
      <CourseBackupLogsTable
        logs={logs.map((l) => ({
          id: l.id,
          courseId: l.courseId,
          courseTitle: l.courseTitle,
          actorEmail: l.actorEmail,
          action: l.action as "DOWNLOAD" | "RESTORE",
          detail: l.detail as Record<string, number> | null,
          createdAt: l.createdAt.toISOString(),
        }))}
        page={page}
        total={total}
        pageSize={pageSize}
        action={action}
      />
    </PageContainer>
  );
}
