"use client";

import { MenuItem, Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

/** Action-type filter for the course backup/restore audit log. */
export default function CourseBackupLogsToolbar({ initialAction }: { initialAction: string }) {
  const router = useRouter();
  const { t } = useTranslation();

  const push = (action: string) => {
    const params = new URLSearchParams();
    if (action) params.set("action", action);
    const qs = params.toString();
    router.push(qs ? `/admin/course-backup-logs?${qs}` : "/admin/course-backup-logs");
  };

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2 }}>
      <ModernTextField
        select
        label={t("admin.courseBackupLogs.actionFilter")}
        value={initialAction}
        onChange={(e) => push(e.target.value)}
        size="small"
        sx={{ minWidth: 200 }}
      >
        <MenuItem value="">{t("admin.courseBackupLogs.allActions")}</MenuItem>
        <MenuItem value="DOWNLOAD">{t("admin.courseBackupLogs.actionDownload")}</MenuItem>
        <MenuItem value="RESTORE">{t("admin.courseBackupLogs.actionRestore")}</MenuItem>
      </ModernTextField>
    </Stack>
  );
}
