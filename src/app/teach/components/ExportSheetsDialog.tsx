"use client";

import { useEffect, useState } from "react";
import { Box, Checkbox, FormControlLabel, MenuItem, Stack, Typography } from "@mui/material";
import { CheckSquareIcon, DownloadIcon, XIcon } from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  DEFAULT_EXPORT_SHEETS,
  EXPORT_SHEET_IDS,
  isExportSheetId,
  type ExportSheetId,
} from "@/lib/export-sheets";

export const EXPORT_SHEETS_STORAGE_KEY = "lh.gradebookExportSheets";
export const finalModuleStorageKey = (courseId: string) =>
  `lh.gradebookExportFinalModule.${courseId}`;

export type ExportModuleOption = { id: string; title: string };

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

function readStoredFinalModule(courseId: string, modules: readonly ExportModuleOption[]): string {
  if (typeof window === "undefined" || !courseId) return "";
  try {
    const raw = window.localStorage.getItem(finalModuleStorageKey(courseId));
    if (!raw) return "";
    return modules.some((m) => m.id === raw) ? raw : "";
  } catch {
    return "";
  }
}

export default function ExportSheetsDialog({
  open,
  onClose,
  onExport,
  loading,
  modules = [],
  courseId = "",
}: {
  open: boolean;
  onClose(): void;
  onExport(sheets: ExportSheetId[], finalModuleId: string | null): void;
  loading: boolean;
  modules?: readonly ExportModuleOption[];
  courseId?: string;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<ExportSheetId[]>([...DEFAULT_EXPORT_SHEETS]);
  const [finalModuleId, setFinalModuleId] = useState<string>("");
  const [emptyError, setEmptyError] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelected(readStoredSelection());
    setFinalModuleId(readStoredFinalModule(courseId, modules));
    setEmptyError(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      if (courseId && selectedSet.has("progress")) {
        if (finalModuleId) {
          window.localStorage.setItem(finalModuleStorageKey(courseId), finalModuleId);
        } else {
          window.localStorage.removeItem(finalModuleStorageKey(courseId));
        }
      }
    } catch {
      // Storage can be unavailable (private mode); exporting still works.
    }
    const exportedFinalModuleId =
      selectedSet.has("progress") && finalModuleId ? finalModuleId : null;
    onExport(ordered, exportedFinalModuleId);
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
          {selectedSet.has("progress") && modules.length > 0 ? (
            <Box sx={{ mt: 1.5, pl: 4 }}>
              <ModernTextField
                id="export-final-module"
                label={t("teach.gradebook.exportDialog.finalModule.label")}
                helperText={t("teach.gradebook.exportDialog.finalModule.helper")}
                labelPlacement="above"
                select
                slotProps={{ select: { displayEmpty: true } }}
                value={finalModuleId}
                onChange={(e) => setFinalModuleId(e.target.value)}
                fullWidth
                size="small"
              >
                <MenuItem value="">{t("teach.gradebook.exportDialog.finalModule.none")}</MenuItem>
                {modules.map((m, idx) => (
                  <MenuItem key={m.id} value={m.id}>
                    {idx + 1}. {m.title}
                  </MenuItem>
                ))}
              </ModernTextField>
            </Box>
          ) : null}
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
