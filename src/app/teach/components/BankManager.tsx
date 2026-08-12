"use client";

import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  MenuItem,
  Pagination,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircleIcon,
  FileIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
} from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernImportButton from "@/components/ModernImportButton";
import { QuestionTypeIcon } from "@/components/quiz/questionTypeMeta";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernPanel from "@/components/ModernPanel";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
import JsonImportPreviewDialog, {
  JSON_IMPORT_FILE_ERROR_CODES,
  type JsonImportReportView,
} from "@/components/quiz/JsonImportPreviewDialog";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { DrawerSection } from "@/components/ModernFormDrawer";
import ModernField from "@/components/ModernField";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature, useLimit } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import type { ChartData } from "@/lib/chart-question";
import { apiFilterParams, type FilterValues } from "@/lib/filter-params";
import { formatDate } from "@/utils/format";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import ChartQuestionFields, {
  chartDraftIssues,
  emptyChartData,
  normalizeChartData,
  toWireChart,
} from "./ChartQuestionFields";

import { BANK_TYPES } from "./bank-types";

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
  updatedAt?: string;
}
const PAGE_SIZE = 20;
const CHOICE_TYPES = ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"];

export default function BankManager() {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const limit = useLimit(FEATURES.QUESTION_BANK_SIZE);
  const { allowed: canImportDocx } = useFeature(FEATURES.QUIZ_IMPORT_DOCX);
  const { openUpgrade } = useEntitlements();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);

  // JSON import (D-248): phase 1 previews, phase 2 commits the same file.
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonFile, setJsonFile] = useState<File | null>(null);
  const [jsonReport, setJsonReport] = useState<
    (JsonImportReportView & { bankUsed: number; bankLimit: number }) | null
  >(null);

  const [rows, setRows] = useState<BankQuestion[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<FilterValues>({});
  const [tagFacet, setTagFacet] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Editor dialog state.
  const [editing, setEditing] = useState<BankQuestion | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const filterConfig: FilterGroup[] = [
    {
      name: "type",
      label: t("teach.bank.filterType"),
      type: "multiselect",
      searchable: true,
      options: BANK_TYPES.map((qt) => ({ value: qt, label: t(`teach.quiz.types.${qt}`) })),
    },
    {
      name: "tag",
      label: t("teach.bank.filterTag"),
      type: "multiselect",
      searchable: true,
      // Facet is computed on the whole bank, not the current page.
      options: tagFacet.map((tag) => ({ value: tag, label: tag })),
    },
  ];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q.trim()) params.set("q", q.trim());
      // Đường đi API ⇒ `apiFilterParams` (nhóm ngày sẽ tự thành `from`/`to`).
      // Chỉ những nơi GHI VÀO URL mới dùng `serializeFilters`, vì URL cần đúng
      // tên nhóm để `parseFilters` đọc ngược lại được.
      for (const [key, val] of Object.entries(apiFilterParams(filters, filterConfig))) {
        params.set(key, val);
      }
      const res = await fetch(`/api/bank/questions?${params}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "");
      setRows(json.data.items);
      setTotal(json.data.total);
      setTagFacet(json.data.facets?.tags ?? []);
    } catch {
      setError(t("teach.common.genericError"));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterConfig only needs group names/types
  }, [page, q, filters, t]);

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
      setError(serverErrorMessage(t, e, t("teach.bank.importError")));
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  /** Translate a failed-response `error` string: a known code, else generic. */
  const jsonErrorText = (code: unknown) =>
    typeof code === "string" && JSON_IMPORT_FILE_ERROR_CODES.has(code)
      ? t(`teach.quiz.importJson.err.${code}`)
      : t("teach.quiz.importJson.error");

  /** Phase 1: parse + gate on the server, show the preview. Writes nothing. */
  const previewJson = async (file: File | null) => {
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/bank/questions/import-json", { method: "POST", body });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(jsonErrorText(json.error));
      setJsonFile(file);
      setJsonReport(json.data);
    } catch (e) {
      setError(serverErrorMessage(t, e, t("teach.quiz.importJson.error")));
    } finally {
      setImporting(false);
    }
  };

  /** Phase 2: re-send the same file; the server re-parses and persists. */
  const commitJson = async () => {
    if (!jsonFile) return;
    setImporting(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", jsonFile);
      body.append("commit", "true");
      const res = await fetch("/api/bank/questions/import-json", { method: "POST", body });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(jsonErrorText(json.error));
      snackbar.success(t("teach.quiz.importJson.success", { count: json.data.count }));
      setJsonReport(null);
      setJsonFile(null);
      setPage(1);
      await load();
    } catch (e) {
      setError(serverErrorMessage(t, e, t("teach.quiz.importJson.error")));
    } finally {
      setImporting(false);
    }
  };

  const remove = async () => {
    /* v8 ignore next -- remove() is only reachable from the confirm-delete
       Button, which only exists in the DOM while the ModernDialog it lives in
       is open (open={!!deleteId}); deleteId is therefore always truthy here. */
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

  // Management table columns (design_philosophy §7.2 list standard, D-190).
  // Ordered like a Moodle/Canvas question bank: type · question · correct
  // answer · points · tags · updated · actions.
  const columns: ModernTableColumn<BankQuestion>[] = [
    {
      key: "type",
      title: t("teach.bank.type"),
      width: "170px",
      renderFn: (r) => (
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
          <QuestionTypeIcon type={r.type} size={30} />
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            {t(`teach.quiz.types.${r.type}`)}
          </Typography>
        </Stack>
      ),
    },
    {
      key: "prompt",
      title: t("teach.bank.question"),
      renderFn: (r) => (
        <Typography
          variant="body2"
          sx={{
            maxWidth: 340,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {r.prompt}
        </Typography>
      ),
    },
    {
      key: "answer",
      title: t("teach.bank.colAnswer"),
      renderFn: (r) => {
        const correct = CHOICE_TYPES.includes(r.type)
          ? r.options
              .filter((o) => o.isCorrect)
              .map((o) => o.text.trim())
              .filter(Boolean)
          : [];
        if (correct.length === 0) {
          return <Typography sx={{ color: "text.disabled" }}>—</Typography>;
        }
        return (
          <Stack
            direction="row"
            spacing={0.75}
            sx={{ alignItems: "center", color: "success.main", maxWidth: 260, minWidth: 0 }}
          >
            <CheckCircleIcon size={15} sx={{ flexShrink: 0 }} />
            <Typography
              variant="body2"
              sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            >
              {correct.join(", ")}
            </Typography>
          </Stack>
        );
      },
    },
    {
      key: "points",
      title: t("teach.bank.points"),
      align: "center",
      width: "80px",
      renderFn: (r) => (
        <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {r.points}
        </Typography>
      ),
    },
    {
      key: "tags",
      title: t("teach.bank.tags"),
      width: "190px",
      renderFn: (r) =>
        r.tags.length === 0 ? (
          <Typography sx={{ color: "text.disabled" }}>—</Typography>
        ) : (
          <Stack direction="row" sx={{ gap: 0.5, flexWrap: "wrap", alignItems: "center" }}>
            {r.tags.slice(0, 3).map((tag) => (
              <ModernChip key={tag} tone="neutral" label={tag} sx={{ height: 20 }} />
            ))}
            {r.tags.length > 3 ? (
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                +{r.tags.length - 3}
              </Typography>
            ) : null}
          </Stack>
        ),
    },
    {
      key: "updatedAt",
      title: t("teach.bank.colUpdated"),
      width: "130px",
      renderFn: (r) => (
        <Typography variant="body2" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
          {r.updatedAt ? formatDate(r.updatedAt, locale) : "—"}
        </Typography>
      ),
    },
    {
      key: "actions",
      title: t("teach.bank.colActions"),
      align: "right",
      width: "104px",
      renderFn: (r) => (
        <Stack direction="row" sx={{ justifyContent: "flex-end" }}>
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
      ),
    },
  ];

  return (
    <PageContainer tier="wide">
      <PageHeader
        eyebrow={t("teach.bank.eyebrow")}
        title={t("teach.bank.title")}
        subtitle={t("teach.bank.subtitle")}
        action={
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}
          >
            <ModernChip
              tone={total >= limit ? "warning" : "neutral"}
              label={t("teach.bank.usage", { used: total, limit })}
            />
            <ModernImportButton
              label={t("common.import")}
              disabled={importing}
              startIcon={canImportDocx ? <UploadIcon size={18} /> : <LockIcon size={18} />}
              options={[
                {
                  id: "docx",
                  label: t("teach.bank.importDocx"),
                  icon: <FileIcon size={18} />,
                  locked: !canImportDocx,
                  onClick: () =>
                    canImportDocx
                      ? fileInputRef.current?.click()
                      : openUpgrade(FEATURES.QUIZ_IMPORT_DOCX),
                },
                {
                  id: "json",
                  label: t("teach.bank.importJson"),
                  icon: <FileIcon size={18} />,
                  locked: !canImportDocx,
                  onClick: () =>
                    canImportDocx
                      ? jsonInputRef.current?.click()
                      : openUpgrade(FEATURES.QUIZ_IMPORT_DOCX),
                },
              ]}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              hidden
              onChange={(e) => importDocx(e.target.files?.[0] ?? null)}
            />
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                void previewJson(e.target.files?.[0] ?? null);
                e.target.value = ""; // allow re-selecting the same file
              }}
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
        }
      />

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      <ModernPanel
        title={t("teach.bank.listTitle")}
        count={total || undefined}
        toolbar={
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <ModernTextField
              size="small"
              kind="search"
              // Nhãn ẩn: hàng công cụ cố ý không có nhãn nhìn thấy, và
              // `placeholder` biến mất khi gõ nên không phải tên khả truy cập.
              aria-label={t("teach.bank.search")}
              placeholder={t("teach.bank.search")}
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
              onClear={() => {
                setPage(1);
                setQ("");
              }}
              sx={{ flex: 1 }}
            />
            <ModernFilter
              config={filterConfig}
              value={filters}
              onApply={(next) => {
                setPage(1);
                setFilters(next);
              }}
            />
          </Stack>
        }
        bodyPadding={false}
      >
        <ModernTable<BankQuestion>
          columns={columns}
          data={rows}
          rowKey="id"
          paginated={false}
          loading={loading}
          emptyMessage={t("teach.bank.empty")}
          flush
        />
        {pageCount > 1 ? (
          <Stack sx={{ alignItems: "center", py: 2 }}>
            <Pagination
              count={pageCount}
              page={page}
              onChange={(_, p) => setPage(p)}
              color="primary"
              shape="rounded"
            />
          </Stack>
        ) : null}
      </ModernPanel>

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
            <Button variant="contained" color="error" onClick={remove} loading={busy}>
              {t("common.delete")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">{t("teach.bank.deleteConfirm")}</Typography>
      </ModernDialog>

      <JsonImportPreviewDialog
        open={jsonReport !== null}
        fileName={jsonFile?.name ?? ""}
        report={jsonReport}
        note={
          jsonReport
            ? t("teach.quiz.importJson.bankUsage", {
                used: jsonReport.bankUsed + jsonReport.validCount,
                limit: jsonReport.bankLimit,
              })
            : undefined
        }
        busy={importing}
        onCancel={() => {
          setJsonReport(null);
          setJsonFile(null);
        }}
        onConfirm={() => void commitJson()}
      />
    </PageContainer>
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
      setErr(serverErrorMessage(t, e, t("teach.bank.saveError")));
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
          <ModernButton buttonVariant="primary" onClick={save} loading={busy}>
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
          <ModernTextField
            id="bank-prompt"
            label={t("teach.bank.prompt")}
            labelPlacement="above"
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            fullWidth
            multiline
            minRows={2}
          />
        </Box>
        <Stack direction="row" spacing={2}>
          <Box sx={{ flex: 1 }}>
            {/* `select`: ModernTextField nối nhãn bằng slotProps.select.labelId,
                vì MUI dựng combobox là một <div> mà <label htmlFor> không nối
                được (đo được: getByLabelText ném lỗi "non-labellable"). */}
            <ModernTextField
              id="bank-type"
              label={t("teach.bank.type")}
              labelPlacement="above"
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
            <ModernTextField
              id="bank-points"
              label={t("teach.bank.points")}
              labelPlacement="above"
              type="number"
              value={points}
              onChange={(e) => setPoints(Math.max(1, Number(e.target.value)))}
              fullWidth
            />
          </Box>
        </Stack>

        {isChoice ? (
          <ModernField id="bank-options" label={t("teach.bank.options")}>
            <Stack spacing={1}>
              {options.map((o, i) => (
                <Stack key={i} direction="row" sx={{ alignItems: "center", gap: 1 }}>
                  <FormControlLabel
                    sx={{ m: 0 }}
                    control={
                      <Checkbox
                        // `label=""` ở FormControlLabel nghĩa là ô này VÔ DANH —
                        // đo được, và nó là 1 trong 2 ca mà bộ quét của tôi từng
                        // xếp nhầm thành "có nhãn vì bọc FormControlLabel".
                        // Tên phải mang chỉ số, không thì mọi hàng cùng một tên.
                        // `slotProps.input`, KHÔNG `inputProps`: đo được là
                        // `inputProps` bị MUI 9 bỏ qua hoàn toàn (ra null).
                        slotProps={{
                          input: { "aria-label": t("teach.bank.optionCorrect", { n: i + 1 }) },
                        }}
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
                    aria-label={t("teach.bank.optionItem", { n: i + 1 })}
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
          </ModernField>
        ) : isChart ? (
          <ChartQuestionFields chart={chart} onChange={setChart} t={t} />
        ) : (
          <ModernAlert severity="info">{t("teach.bank.complexTypeNote")}</ModernAlert>
        )}

        <Box>
          <ModernTextField
            id="bank-explanation"
            label={t("teach.bank.explanation")}
            labelPlacement="above"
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
          {/* Ô duy nhất trong DrawerSection "Tags" ⇒ nhãn nhìn thấy sẽ trùng
              tiêu đề section. Nhãn ẩn, tái dùng đúng khoá đó — không thêm khoá
              i18n mới cho một chuỗi đã có. */}
          <ModernTextField
            id="bank-tag-input"
            aria-label={t("teach.bank.tags")}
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
