"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  List,
  ListItem,
  ListItemText,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { LockIcon, DownloadIcon, RestoreIcon, AlertIcon } from "@/components/icons";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

interface DiffEntry {
  id: string;
  title: string;
}
interface DiffBucket {
  added: DiffEntry[];
  updated: DiffEntry[];
  removed: DiffEntry[];
}
interface CourseBackupDiff {
  modules: DiffBucket;
  lessons: DiffBucket;
}

const MAX_LISTED = 8;

function Bucket({ label, entries }: { label: string; entries: DiffEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <Box>
      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
        {label} ({entries.length})
      </Typography>
      <List dense disablePadding>
        {entries.slice(0, MAX_LISTED).map((e) => (
          <ListItem key={e.id} disableGutters sx={{ py: 0 }}>
            <ListItemText primary={e.title} slotProps={{ primary: { variant: "body2" } }} />
          </ListItem>
        ))}
        {entries.length > MAX_LISTED ? (
          <Typography variant="caption" color="text.secondary">
            +{entries.length - MAX_LISTED}
          </Typography>
        ) : null}
      </List>
    </Box>
  );
}

export default function CourseBackupSettings({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { allowed } = useFeature(FEATURES.COURSE_BACKUP_RESTORE);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [downloading, setDownloading] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [diff, setDiff] = useState<CourseBackupDiff | null>(null);

  if (!allowed) {
    return (
      <Paper
        variant="outlined"
        sx={{ p: 4, borderRadius: "16px", textAlign: "center", borderStyle: "dashed" }}
      >
        <LockIcon size={44} sx={{ color: "warning.main", mb: 1.5 }} />
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {t("teach.backup.lockedTitle")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
          {t("teach.backup.lockedBody")}
        </Typography>
        <ModernButton buttonVariant="primary" component={Link} href="/pricing">
          {t("teach.backup.upgradeCta")}
        </ModernButton>
      </Paper>
    );
  }

  async function readError(res: Response, fallback: string): Promise<string> {
    const json = await res.json().catch(() => null);
    if (json?.error === "COURSE_ID_MISMATCH") return t("teach.backup.errorMismatch");
    return json?.error ?? fallback;
  }

  async function handleDownload() {
    setDownloading(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/backup`);
      if (!res.ok) throw new Error(await readError(res, t("teach.backup.downloadFailed")));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const date = new Date().toISOString().slice(0, 10);
      a.download = `course-${courseId}-backup-${date}.json`;
      a.click();
      URL.revokeObjectURL(url);
      snackbar.success(t("teach.backup.downloadOk"));
    } catch (err) {
      snackbar.error(err instanceof Error ? err.message : t("teach.backup.downloadFailed"));
    } finally {
      setDownloading(false);
    }
  }

  function handlePickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!file) return;
    void handlePreview(file);
  }

  async function handlePreview(file: File) {
    setPreviewing(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(`/api/courses/${courseId}/backup/restore/preview`, {
        method: "POST",
        body: form,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(await readError(res, t("teach.backup.previewFailed")));
      setPendingFile(file);
      setDiff(json.data.diff as CourseBackupDiff);
    } catch (err) {
      snackbar.error(err instanceof Error ? err.message : t("teach.backup.previewFailed"));
    } finally {
      setPreviewing(false);
    }
  }

  async function handleConfirmRestore() {
    /* v8 ignore next -- defensive guard: the confirm button only renders inside
     * the Dialog, which is gated on `diff`, and `diff`/`pendingFile` are always
     * set and cleared together in handlePreview/handleConfirmRestore — this
     * branch is unreachable through the UI. */
    if (!pendingFile) return;
    setRestoring(true);
    try {
      const form = new FormData();
      form.set("file", pendingFile);
      const res = await fetch(`/api/courses/${courseId}/backup/restore`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) throw new Error(await readError(res, t("teach.backup.restoreFailed")));
      snackbar.success(t("teach.backup.restoreOk"));
      setDiff(null);
      setPendingFile(null);
    } catch (err) {
      snackbar.error(err instanceof Error ? err.message : t("teach.backup.restoreFailed"));
    } finally {
      setRestoring(false);
    }
  }

  const hasRemovals = (diff?.modules.removed.length ?? 0) + (diff?.lessons.removed.length ?? 0) > 0;

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        {t("teach.backup.intro")}
      </Typography>

      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap" }}>
        <ModernButton
          buttonVariant="secondary"
          startIcon={downloading ? <CircularProgress size={16} /> : <DownloadIcon size={18} />}
          disabled={downloading}
          onClick={handleDownload}
        >
          {t("teach.backup.download")}
        </ModernButton>
        <ModernButton
          buttonVariant="secondary"
          startIcon={previewing ? <CircularProgress size={16} /> : <RestoreIcon size={18} />}
          disabled={previewing}
          onClick={() => fileInputRef.current?.click()}
        >
          {t("teach.backup.restore")}
        </ModernButton>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          hidden
          onChange={handlePickFile}
        />
      </Stack>

      <Alert severity="info" variant="outlined">
        {t("teach.backup.rateLimitNote")}
      </Alert>

      <Dialog
        open={!!diff}
        onClose={() => (!restoring ? setDiff(null) : undefined)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{t("teach.backup.confirmTitle")}</DialogTitle>
        <DialogContent dividers>
          {hasRemovals ? (
            <Alert severity="warning" icon={<AlertIcon size={22} />} sx={{ mb: 2 }}>
              {t("teach.backup.confirmWarning")}
            </Alert>
          ) : null}
          {diff ? (
            <Stack spacing={2}>
              <Box>
                <ModernChip
                  tone="neutral"
                  size="small"
                  label={t("teach.backup.modulesLabel")}
                  sx={{ mb: 1 }}
                />
                <Bucket label={t("teach.backup.added")} entries={diff.modules.added} />
                <Bucket label={t("teach.backup.removed")} entries={diff.modules.removed} />
                <Typography variant="caption" color="text.secondary">
                  {t("teach.backup.updatedCount", { count: diff.modules.updated.length })}
                </Typography>
              </Box>
              <Divider />
              <Box>
                <ModernChip
                  tone="neutral"
                  size="small"
                  label={t("teach.backup.lessonsLabel")}
                  sx={{ mb: 1 }}
                />
                <Bucket label={t("teach.backup.added")} entries={diff.lessons.added} />
                <Bucket label={t("teach.backup.removed")} entries={diff.lessons.removed} />
                <Typography variant="caption" color="text.secondary">
                  {t("teach.backup.updatedCount", { count: diff.lessons.updated.length })}
                </Typography>
              </Box>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <ModernButton buttonVariant="ghost" disabled={restoring} onClick={() => setDiff(null)}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton
            buttonVariant={hasRemovals ? "straw" : "primary"}
            disabled={restoring}
            startIcon={restoring ? <CircularProgress size={16} /> : undefined}
            onClick={handleConfirmRestore}
          >
            {t("teach.backup.confirmRestore")}
          </ModernButton>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
