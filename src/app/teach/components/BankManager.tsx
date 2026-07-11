"use client";

import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  MenuItem,
  Pagination,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { LockIcon, PencilIcon, PlusIcon, TrashIcon, UploadIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { QuestionTypeIcon } from "@/components/quiz/questionTypeMeta";
import { useCallback, useEffect, useRef, useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { DrawerSection, FieldLabel } from "@/components/ModernFormDrawer";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature, useLimit } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import type { ChartData } from "@/lib/chart-question";
import { QUESTION_TYPES } from "@/lib/validation";
import { tokens } from "@/styles/color";
import ChartQuestionFields, {
  chartDraftIssues,
  emptyChartData,
  normalizeChartData,
  toWireChart,
} from "./ChartQuestionFields";

// The bank editor does not yet author CLASSIFICATION/GROUP (D-175) — those are
// created directly inside a quiz. Hide them from the bank type pickers.
const BANK_TYPES = QUESTION_TYPES.filter((t) => t !== "CLASSIFICATION" && t !== "GROUP");

interface Option {
  text: string;
  isCorrect: boolean;
}
interface BankQuestion {
  id: string;
  prompt: string;
  type: string;
  points: number;
  explanation: string | null;
  tags: string[];
  options: Option[];
  data?: { chart?: unknown } | null;
}
const PAGE_SIZE = 20;
const CHOICE_TYPES = ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"];

export default function BankManager() {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const limit = useLimit(FEATURES.QUESTION_BANK_SIZE);
  const { allowed: canImportDocx } = useFeature(FEATURES.QUIZ_IMPORT_DOCX);
  const { openUpgrade } = useEntitlements();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);

  const [rows, setRows] = useState<BankQuestion[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Editor dialog state.
  const [editing, setEditing] = useState<BankQuestion | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q.trim()) params.set("q", q.trim());
      if (typeFilter) params.set("type", typeFilter);
      const res = await fetch(`/api/bank/questions?${params}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setRows(json.data.items);
      setTotal(json.data.total);
    } catch {
      setError(t("teach.common.genericError"));
    } finally {
      setLoading(false);
    }
  }, [page, q, typeFilter, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () =>
    setEditing({
      id: "",
      prompt: "",
      type: "SINGLE_CHOICE",
      points: 1,
      explanation: "",
      tags: [],
      options: [
        { text: "", isCorrect: true },
        { text: "", isCorrect: false },
      ],
      data: null,
    });
  useEffect(() => {
    if (editing) setDialogOpen(true);
  }, [editing]);

  const importDocx = async (file: File | null) => {
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/bank/questions/import-docx", { method: "POST", body });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.bank.importError"));
      snackbar.success(t("teach.bank.imported", { count: json.data.count }));
      setPage(1);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.bank.importError"));
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const remove = async () => {
    if (!deleteId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/bank/questions/${deleteId}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      snackbar.success(t("teach.bank.deleted"));
      setDeleteId(null);
      await load();
    } catch {
      setError(t("teach.common.genericError"));
    } finally {
      setBusy(false);
    }
  };

  const pageCount = Math.ceil(total / PAGE_SIZE);

  return (
    <Box
      sx={{ maxWidth: tokens.layout.wide, mx: "auto", px: { xs: 2, md: 3 }, py: { xs: 3, md: 5 } }}
    >
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1.5, mb: 1 }}
      >
        <Box>
          <Typography
            component="span"
            sx={{
              display: "block",
              fontSize: 11,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "secondary.dark",
            }}
          >
            {t("teach.bank.eyebrow")}
          </Typography>
          <Typography variant="h4">{t("teach.bank.title")}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 640 }}>
            {t("teach.bank.subtitle")}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <ModernChip
            tone={total >= limit ? "warning" : "neutral"}
            label={t("teach.bank.usage", { used: total, limit })}
          />
          <ModernButton
            buttonVariant="secondary"
            startIcon={canImportDocx ? <UploadIcon size={18} /> : <LockIcon size={18} />}
            disabled={importing}
            onClick={() =>
              canImportDocx ? fileInputRef.current?.click() : openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)
            }
          >
            {t("teach.bank.importDocx")}
          </ModernButton>
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            hidden
            onChange={(e) => importDocx(e.target.files?.[0] ?? null)}
          />
          <ModernButton
            buttonVariant="primary"
            startIcon={<PlusIcon size={18} />}
            onClick={openCreate}
            disabled={total >= limit}
          >
            {t("teach.bank.newQuestion")}
          </ModernButton>
        </Stack>
      </Stack>

      {error ? (
        <ModernAlert severity="error" sx={{ my: 2 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ my: 2 }}>
        <ModernTextField
          size="small"
          placeholder={t("teach.bank.search")}
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
          sx={{ flex: 1 }}
        />
        <ModernTextField
          select
          size="small"
          label={t("teach.bank.filterType")}
          value={typeFilter}
          onChange={(e) => {
            setPage(1);
            setTypeFilter(e.target.value);
          }}
          sx={{ minWidth: 200 }}
        >
          <MenuItem value="">{t("teach.bank.allTypes")}</MenuItem>
          {BANK_TYPES.map((qt) => (
            <MenuItem key={qt} value={qt}>
              {t(`teach.quiz.types.${qt}`)}
            </MenuItem>
          ))}
        </ModernTextField>
      </Stack>

      {loading ? (
        <LoadingOverlay open />
      ) : rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
          {t("teach.bank.empty")}
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {rows.map((r) => (
            <Paper
              key={r.id}
              elevation={0}
              sx={{
                p: 1.5,
                borderRadius: `${tokens.radius.md}px`,
                border: "1px solid",
                borderColor: "divider",
                transition: "border-color 0.15s ease",
                "&:hover": { borderColor: "primary.light" },
                "&:focus-within": { borderColor: "primary.main" },
                "& .bank-card-actions": { opacity: 0, transition: "opacity 0.15s ease" },
                "&:hover .bank-card-actions, &:focus-within .bank-card-actions": { opacity: 1 },
                "@media (hover: none)": { "& .bank-card-actions": { opacity: 1 } },
              }}
            >
              <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-start" }}>
                <QuestionTypeIcon type={r.type} size={38} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {r.prompt.length > 120 ? `${r.prompt.slice(0, 120)}…` : r.prompt}
                  </Typography>
                  <Stack
                    direction="row"
                    sx={{ gap: 0.5, mt: 0.5, flexWrap: "wrap", alignItems: "center" }}
                  >
                    <Typography variant="caption" color="text.secondary">
                      {t(`teach.quiz.types.${r.type}`)} · {r.points} {t("teach.bank.points")}
                    </Typography>
                    {r.tags.map((tag) => (
                      <ModernChip key={tag} tone="neutral" label={tag} sx={{ height: 20 }} />
                    ))}
                  </Stack>
                </Box>
                <Stack direction="row" className="bank-card-actions" sx={{ flexShrink: 0 }}>
                  <IconButton size="small" onClick={() => setEditing(r)} aria-label="edit">
                    <PencilIcon size={18} />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    onClick={() => setDeleteId(r.id)}
                    aria-label="delete"
                  >
                    <TrashIcon size={18} />
                  </IconButton>
                </Stack>
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}
      {pageCount > 1 ? (
        <Stack sx={{ alignItems: "center", mt: 2 }}>
          <Pagination
            count={pageCount}
            page={page}
            onChange={(_, p) => setPage(p)}
            color="primary"
            shape="rounded"
          />
        </Stack>
      ) : null}

      {editing ? (
        <QuestionDialog
          open={dialogOpen}
          question={editing}
          busy={busy}
          onClose={() => {
            setDialogOpen(false);
            setEditing(null);
          }}
          onSaved={async () => {
            setDialogOpen(false);
            setEditing(null);
            await load();
          }}
          setBusy={setBusy}
        />
      ) : null}

      <ModernDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        maxWidth="xs"
        title={t("teach.bank.deleteConfirm")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setDeleteId(null)} disabled={busy}>
              {t("common.cancel")}
            </ModernButton>
            <Button variant="contained" color="error" onClick={remove} disabled={busy}>
              {t("common.delete")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">{t("teach.bank.deleteConfirm")}</Typography>
      </ModernDialog>
    </Box>
  );
}

/** Create/edit dialog for a bank question (choice-type answer editor). */
function QuestionDialog({
  open,
  question,
  busy,
  onClose,
  onSaved,
  setBusy,
}: {
  open: boolean;
  question: BankQuestion;
  busy: boolean;
  onClose: () => void;
  onSaved: () => void;
  setBusy: (b: boolean) => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { allowed: canChart } = useFeature(FEATURES.INTERACTIVE_CHART);
  const { openUpgrade } = useEntitlements();
  const [prompt, setPrompt] = useState(question.prompt);
  const [type, setType] = useState(question.type);
  const [points, setPoints] = useState(question.points);
  const [explanation, setExplanation] = useState(question.explanation ?? "");
  const [tags, setTags] = useState<string[]>(question.tags);
  const [tagInput, setTagInput] = useState("");
  const [options, setOptions] = useState<Option[]>(
    question.options.length
      ? question.options
      : [
          { text: "", isCorrect: true },
          { text: "", isCorrect: false },
        ],
  );
  const [chart, setChart] = useState<ChartData>(() =>
    question.data?.chart ? normalizeChartData(question.data.chart) : emptyChartData(),
  );
  const [err, setErr] = useState<string | null>(null);

  const isChoice = CHOICE_TYPES.includes(type);
  const isChart = type === "CHART";
  const isEdit = !!question.id;

  const addTag = () => {
    const v = tagInput.trim();
    if (v && !tags.includes(v)) setTags([...tags, v]);
    setTagInput("");
  };

  const save = async () => {
    setErr(null);
    if (isChoice) {
      const filled = options.filter((o) => o.text.trim());
      if (filled.length < 2) return setErr(t("teach.bank.needTwoOptions"));
      if (!filled.some((o) => o.isCorrect)) return setErr(t("teach.bank.needCorrect"));
    }
    if (isChart && chartDraftIssues(chart).length > 0)
      return setErr(t("teach.quiz.chart.fixChart"));
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        prompt,
        type,
        points,
        explanation: explanation.trim() || undefined,
        tags,
      };
      if (isChoice) body.options = options.filter((o) => o.text.trim());
      if (isChart) {
        body.options = [];
        body.data = { chart: toWireChart(chart) };
      }
      const res = await fetch(
        isEdit ? `/api/bank/questions/${question.id}` : "/api/bank/questions",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.bank.saveError"));
      snackbar.success(t("teach.bank.saved"));
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("teach.bank.saveError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth={isChart ? "md" : "sm"}
      title={isEdit ? t("teach.bank.editTitle") : t("teach.bank.createTitle")}
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={save} disabled={busy}>
            {t("teach.bank.save")}
          </ModernButton>
        </>
      }
    >
      <LoadingOverlay open={busy} />
      {err ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {err}
        </ModernAlert>
      ) : null}
      <Stack spacing={2}>
        <Box>
          <FieldLabel label={t("teach.bank.prompt")} required />
          <ModernTextField
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            fullWidth
            multiline
            minRows={2}
          />
        </Box>
        <Stack direction="row" spacing={2}>
          <Box sx={{ flex: 1 }}>
            <FieldLabel label={t("teach.bank.type")} />
            <ModernTextField
              select
              value={type}
              onChange={(e) => {
                // CHART is Ultra-only (interactive_chart): open the upgrade
                // modal instead of switching.
                if (e.target.value === "CHART" && !canChart) {
                  openUpgrade(FEATURES.INTERACTIVE_CHART);
                  return;
                }
                setType(e.target.value);
              }}
              fullWidth
            >
              {BANK_TYPES.map((qt) => (
                <MenuItem key={qt} value={qt}>
                  {qt === "CHART" && !canChart ? (
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
                      <LockIcon size={15} sx={{ color: "warning.main" }} />
                      {t(`teach.quiz.types.${qt}`)}
                    </Stack>
                  ) : (
                    t(`teach.quiz.types.${qt}`)
                  )}
                </MenuItem>
              ))}
            </ModernTextField>
          </Box>
          <Box sx={{ width: 120 }}>
            <FieldLabel label={t("teach.bank.points")} />
            <ModernTextField
              type="number"
              value={points}
              onChange={(e) => setPoints(Math.max(1, Number(e.target.value)))}
              fullWidth
            />
          </Box>
        </Stack>

        {isChoice ? (
          <Box>
            <FieldLabel label={t("teach.bank.options")} />
            <Stack spacing={1}>
              {options.map((o, i) => (
                <Stack key={i} direction="row" sx={{ alignItems: "center", gap: 1 }}>
                  <FormControlLabel
                    sx={{ m: 0 }}
                    control={
                      <Checkbox
                        checked={o.isCorrect}
                        onChange={(e) =>
                          setOptions((os) =>
                            os.map((x, idx) =>
                              idx === i ? { ...x, isCorrect: e.target.checked } : x,
                            ),
                          )
                        }
                      />
                    }
                    label=""
                  />
                  <ModernTextField
                    value={o.text}
                    placeholder={t("teach.bank.optionText")}
                    onChange={(e) =>
                      setOptions((os) =>
                        os.map((x, idx) => (idx === i ? { ...x, text: e.target.value } : x)),
                      )
                    }
                    fullWidth
                    size="small"
                  />
                  <IconButton
                    size="small"
                    onClick={() => setOptions((os) => os.filter((_, idx) => idx !== i))}
                    disabled={options.length <= 2}
                  >
                    <TrashIcon size={18} />
                  </IconButton>
                </Stack>
              ))}
              <ModernButton
                buttonVariant="ghost"
                size="small"
                startIcon={<PlusIcon size={18} />}
                onClick={() => setOptions((os) => [...os, { text: "", isCorrect: false }])}
                sx={{ alignSelf: "flex-start" }}
              >
                {t("teach.bank.addOption")}
              </ModernButton>
            </Stack>
          </Box>
        ) : isChart ? (
          <ChartQuestionFields chart={chart} onChange={setChart} t={t} />
        ) : (
          <ModernAlert severity="info">{t("teach.bank.complexTypeNote")}</ModernAlert>
        )}

        <Box>
          <FieldLabel label={t("teach.bank.explanation")} />
          <ModernTextField
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            fullWidth
            multiline
            minRows={1}
          />
        </Box>

        <DrawerSection title={t("teach.bank.tags")}>
          <Stack direction="row" sx={{ gap: 0.5, flexWrap: "wrap", mb: 1 }}>
            {tags.map((tag) => (
              <ModernChip
                key={tag}
                tone="neutral"
                label={tag}
                onDelete={() => setTags(tags.filter((x) => x !== tag))}
              />
            ))}
          </Stack>
          <ModernTextField
            size="small"
            placeholder={t("teach.bank.tagsPlaceholder")}
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTag();
              }
            }}
            fullWidth
          />
        </DrawerSection>
      </Stack>
    </ModernDialog>
  );
}
