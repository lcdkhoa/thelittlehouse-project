"use client";

import {
  Box,
  Checkbox,
  CircularProgress,
  MenuItem,
  Pagination,
  Stack,
  Typography,
} from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { useCallback, useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { QUESTION_TYPES } from "@/lib/validation";
import { tokens } from "@/styles/color";

// Media attached to a bank question/answer (quiz_media, D-140; AUDIO added D-192).
type BankMedia = { url: string; kind: "IMAGE" | "VIDEO" | "AUDIO" } | null;

export interface BankQuestionFull {
  id: string;
  prompt: string;
  type: string;
  points: number;
  explanation: string | null;
  tags: string[];
  mediaUrl?: string | null;
  mediaKind?: string | null;
  options: {
    text: string;
    isCorrect: boolean;
    mediaUrl?: string | null;
    mediaKind?: string | null;
  }[];
  data?: {
    /** `distractors` = the dropdown's wrong answers (D-253); copied on use. */
    blanks?: { accept: string[]; distractors?: string[] }[];
    blankPartial?: boolean;
    pairs?: { left: string; right: string; leftMedia?: BankMedia; rightMedia?: BankMedia }[];
    matchPartial?: boolean;
    /** MATCHING distractors + answer style (D-249). */
    extraRights?: string[];
    matchStyle?: "connect" | "dropdown";
    chart?: unknown;
  } | null;
}

const PAGE_SIZE = 20;

/**
 * Multi-select picker over the teacher's question bank. Returns the full chosen
 * questions so the caller can copy them into a quiz (snapshot). Copying is free
 * (only randomized draws are gated).
 */
export default function BankPickerDialog({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (questions: BankQuestionFull[]) => void;
}) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<BankQuestionFull[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Record<string, BankQuestionFull>>({});
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q.trim()) params.set("q", q.trim());
      if (typeFilter) params.set("type", typeFilter);
      const res = await fetch(`/api/bank/questions?${params}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error("");
      setRows(json.data.items);
      setTotal(json.data.total);
    } catch {
      setErr(t("teach.bank.saveError"));
    } finally {
      setLoading(false);
    }
  }, [page, q, typeFilter, t]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const toggle = (row: BankQuestionFull) =>
    setSelected((s) => {
      const next = { ...s };
      if (next[row.id]) delete next[row.id];
      else next[row.id] = row;
      return next;
    });

  const count = Object.keys(selected).length;
  const pageCount = Math.ceil(total / PAGE_SIZE);

  const confirm = () => {
    if (count === 0) return setErr(t("teach.quiz.fromBank.none"));
    onAdd(Object.values(selected));
    setSelected({});
    onClose();
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      title={t("teach.quiz.fromBank.title")}
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={confirm} disabled={count === 0}>
            {t("teach.quiz.fromBank.add", { count })}
          </ModernButton>
        </>
      }
    >
      {err ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setErr(null)}>
          {err}
        </ModernAlert>
      ) : null}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2 }}>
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
          sx={{ minWidth: 180 }}
        >
          <MenuItem value="">{t("teach.bank.allTypes")}</MenuItem>
          {QUESTION_TYPES.map((qt) => (
            <MenuItem key={qt} value={qt}>
              {t(`teach.quiz.types.${qt}`)}
            </MenuItem>
          ))}
        </ModernTextField>
      </Stack>

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
          <CircularProgress size={24} />
        </Box>
      ) : rows.length === 0 ? (
        <ModernAlert severity="info">{t("teach.bank.empty")}</ModernAlert>
      ) : (
        <Stack spacing={1}>
          {rows.map((row) => (
            <Stack
              key={row.id}
              direction="row"
              onClick={() => toggle(row)}
              sx={{
                alignItems: "flex-start",
                gap: 1,
                p: 1.25,
                borderRadius: `${tokens.radius.sm}px`,
                border: "1px solid",
                borderColor: selected[row.id] ? "primary.main" : "divider",
                cursor: "pointer",
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Checkbox checked={!!selected[row.id]} sx={{ p: 0.5, mt: -0.25 }} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {row.prompt.length > 140 ? `${row.prompt.slice(0, 140)}…` : row.prompt}
                </Typography>
                <Stack direction="row" sx={{ gap: 0.5, mt: 0.5, flexWrap: "wrap" }}>
                  <ModernChip
                    tone="neutral"
                    label={t(`teach.quiz.types.${row.type}`)}
                    sx={{ height: 20 }}
                  />
                  {row.tags.map((tag) => (
                    <ModernChip key={tag} tone="neutral" label={tag} sx={{ height: 20 }} />
                  ))}
                </Stack>
              </Box>
            </Stack>
          ))}
          {pageCount > 1 ? (
            <Stack sx={{ alignItems: "center", pt: 1 }}>
              <Pagination
                count={pageCount}
                page={page}
                onChange={(_, p) => setPage(p)}
                size="small"
              />
            </Stack>
          ) : null}
        </Stack>
      )}
    </ModernDialog>
  );
}
