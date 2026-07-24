"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Preview for a JSON question import (D-248). Shared by the question bank and
 * the lesson quiz editor: both hand it the same report shape and decide for
 * themselves what "confirm" does (persist vs. append a draft).
 *
 * Presentation only — it never fetches. Issue codes are translated here so the
 * server can stay language-free.
 */

export type JsonImportIssueView = {
  index: number;
  code: string;
  params?: Record<string, string | number>;
};

export type JsonImportReportView = {
  total: number;
  validCount: number;
  usesMedia: boolean;
  errors: JsonImportIssueView[];
  warnings: JsonImportIssueView[];
};

/** File-level codes a caller may translate directly off a failed response. */
export const JSON_IMPORT_FILE_ERROR_CODES = new Set([
  "MISSING_FILE",
  "EMPTY_FILE",
  "FILE_TOO_LARGE",
  "BAD_FILE_TYPE",
  "INVALID_JSON",
  "NOT_AN_ARRAY",
  "NO_QUESTIONS",
  "TOO_MANY_ITEMS",
  "NO_VALID_QUESTIONS",
]);

interface Props {
  open: boolean;
  fileName: string;
  report: JsonImportReportView | null;
  /** Context line under the counts: bank usage, or "adds to N existing". */
  note?: string;
  /** Show the "owner needs a higher plan for media" caution. */
  mediaWarning?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function JsonImportPreviewDialog({
  open,
  fileName,
  report,
  note,
  mediaWarning = false,
  busy = false,
  onCancel,
  onConfirm,
}: Props) {
  const { t } = useTranslation();
  if (!report) return null;

  const line = (kind: "err" | "warn", issue: JsonImportIssueView) =>
    `${t("teach.quiz.importJson.itemPrefix", { index: issue.index })} — ${t(
      `teach.quiz.importJson.${kind}.${issue.code}`,
      issue.params,
    )}`;

  const canConfirm = report.validCount > 0 && !busy;

  return (
    <ModernDialog
      open={open}
      onClose={onCancel}
      maxWidth="sm"
      showClose
      title={t("teach.quiz.importJson.dialogTitle")}
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onCancel} disabled={busy}>
            {t("teach.quiz.importJson.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={onConfirm} disabled={!canConfirm}>
            {t("teach.quiz.importJson.confirm", { count: report.validCount })}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={1.5}>
        <Typography variant="body2">
          {t("teach.quiz.importJson.summary", { total: report.total, file: fileName })}
        </Typography>

        <Stack direction="row" spacing={2} sx={{ flexWrap: "wrap" }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            ✅ {t("teach.quiz.importJson.validCount", { count: report.validCount })}
          </Typography>
          {report.errors.length > 0 ? (
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              ❌ {t("teach.quiz.importJson.errorCount", { count: report.errors.length })}
            </Typography>
          ) : null}
          {report.warnings.length > 0 ? (
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              ⚠️ {t("teach.quiz.importJson.warningCount", { count: report.warnings.length })}
            </Typography>
          ) : null}
        </Stack>

        {note ? (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {note}
          </Typography>
        ) : null}

        {mediaWarning ? (
          <ModernAlert severity="warning">{t("teach.quiz.importJson.mediaWarning")}</ModernAlert>
        ) : null}

        {report.validCount === 0 ? (
          <ModernAlert severity="error">{t("teach.quiz.importJson.noValid")}</ModernAlert>
        ) : null}

        {report.errors.length > 0 || report.warnings.length > 0 ? (
          <Box sx={{ maxHeight: 260, overflowY: "auto", pr: 1 }}>
            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
              {report.errors.map((e, i) => (
                <li key={`e${i}`}>
                  <Typography variant="body2" sx={{ color: "error.main" }}>
                    {line("err", e)}
                  </Typography>
                </li>
              ))}
              {report.warnings.map((w, i) => (
                <li key={`w${i}`}>
                  <Typography variant="body2" sx={{ color: "warning.main" }}>
                    {line("warn", w)}
                  </Typography>
                </li>
              ))}
            </Box>
          </Box>
        ) : null}
      </Stack>
    </ModernDialog>
  );
}
