"use client";

import { useEffect, useState } from "react";
import { Box, Checkbox, FormControlLabel, Stack, Typography } from "@mui/material";
import { CheckSquareIcon, DownloadIcon, XIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  DEFAULT_EXPORT_SHEETS,
  EXPORT_SHEET_IDS,
  isExportSheetId,
  type ExportSheetId,
} from "@/lib/export-sheets";

export const EXPORT_SHEETS_STORAGE_KEY = "lh.gradebookExportSheets";

const GRADEBOOK_SHEETS: ExportSheetId[] = ["gradebook", "progress", "attempts"];
const RESEARCH_SHEETS: ExportSheetId[] = [
  "video",
  "discussion",
  "catalog",
  "itemProgress",
  "quizAttempts",
  "quizQuestions",
  "submissions",
  "perItem",
];

function readStoredSelection(): ExportSheetId[] {
  if (typeof window === "undefined") return [...DEFAULT_EXPORT_SHEETS];
  try {
    const raw = window.localStorage.getItem(EXPORT_SHEETS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_EXPORT_SHEETS];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_EXPORT_SHEETS];
    const valid = new Set(parsed.filter(isExportSheetId));
    const picked = EXPORT_SHEET_IDS.filter((id) => valid.has(id));
    return picked.length > 0 ? picked : [...DEFAULT_EXPORT_SHEETS];
  } catch {
    return [...DEFAULT_EXPORT_SHEETS];
  }
}

export default function ExportSheetsDialog({
  open,
  onClose,
  onExport,
  loading,
}: {
  open: boolean;
  onClose(): void;
  onExport(sheets: ExportSheetId[]): void;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<ExportSheetId[]>([...DEFAULT_EXPORT_SHEETS]);
  const [emptyError, setEmptyError] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelected(readStoredSelection());
    setEmptyError(false);
  }, [open]);

  const selectedSet = new Set(selected);
  const slow = selectedSet.has("submissions") || selectedSet.has("perItem");

  function toggle(id: ExportSheetId, checked: boolean) {
    setSelected((prev) => {
      const next = checked ? [...prev, id] : prev.filter((sheet) => sheet !== id);
      return EXPORT_SHEET_IDS.filter((sheet) => next.includes(sheet));
    });
    if (checked) setEmptyError(false);
  }

  function selectAll() {
    setSelected([...EXPORT_SHEET_IDS]);
    setEmptyError(false);
  }

  function selectNone() {
    setSelected([]);
  }

  function submit() {
    if (selected.length === 0) {
      setEmptyError(true);
      return;
    }
    const ordered = EXPORT_SHEET_IDS.filter((id) => selectedSet.has(id));
    try {
      window.localStorage.setItem(EXPORT_SHEETS_STORAGE_KEY, JSON.stringify(ordered));
    } catch {
      // Storage can be unavailable (private mode); exporting still works.
    }
    onExport(ordered);
  }

  function renderSheet(id: ExportSheetId) {
    const research = RESEARCH_SHEETS.includes(id);
    return (
      <FormControlLabel
        key={id}
        sx={{ alignItems: "flex-start", mx: 0 }}
        control={
          <Checkbox
            checked={selectedSet.has(id)}
            onChange={(event) => toggle(id, event.target.checked)}
            slotProps={{ input: { id: `export-sheet-${id}` } }}
          />
        }
        label={
          <Box>
            <Typography variant="body2">{t(`teach.gradebook.exportDialog.sheet.${id}`)}</Typography>
            {research ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                {t(`teach.gradebook.exportDialog.hint.${id}`)}
              </Typography>
            ) : null}
          </Box>
        }
      />
    );
  }

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      title={t("teach.gradebook.exportDialog.title")}
      icon={<DownloadIcon size={20} />}
      footer={
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, width: "100%" }}>
          <Stack direction="row" sx={{ gap: 1, mr: "auto", flexWrap: "wrap" }}>
            <ModernButton
              buttonVariant="ghost"
              startIcon={<CheckSquareIcon size={18} />}
              onClick={selectAll}
            >
              {t("teach.gradebook.exportDialog.selectAll")}
            </ModernButton>
            <ModernButton
              buttonVariant="ghost"
              startIcon={<XIcon size={18} />}
              onClick={selectNone}
            >
              {t("teach.gradebook.exportDialog.selectNone")}
            </ModernButton>
          </Stack>
          <ModernButton buttonVariant="secondary" startIcon={<XIcon size={18} />} onClick={onClose}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton
            buttonVariant="primary"
            startIcon={<DownloadIcon size={18} />}
            loading={loading}
            onClick={submit}
          >
            {t("teach.gradebook.exportDialog.submit")}
          </ModernButton>
        </Stack>
      }
    >
      <Stack spacing={2}>
        {emptyError ? (
          <ModernAlert severity="error">{t("errors.gradebookExport.noSheets")}</ModernAlert>
        ) : null}
        {slow ? (
          <ModernAlert severity="info">{t("teach.gradebook.exportDialog.slowHint")}</ModernAlert>
        ) : null}

        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            {t("teach.gradebook.exportDialog.groupGradebook")}
          </Typography>
          <Stack>{GRADEBOOK_SHEETS.map(renderSheet)}</Stack>
        </Box>

        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            {t("teach.gradebook.exportDialog.groupResearch")}
          </Typography>
          <Stack>{RESEARCH_SHEETS.map(renderSheet)}</Stack>
        </Box>
      </Stack>
    </ModernDialog>
  );
}
