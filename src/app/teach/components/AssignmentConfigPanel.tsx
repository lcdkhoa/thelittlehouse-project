"use client";

import { AddOutlined, DeleteOutlined, LockOutlined, OpenInNew } from "@mui/icons-material";
import {
  Box,
  Button,
  Divider,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import { FieldLabel } from "@/components/ModernFormDrawer";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { tokens } from "@/styles/color";

type SubmissionType = "TEXT" | "FILE";
interface Criterion {
  title: string;
  description?: string;
  maxPoints: number;
}
interface AssignmentConfig {
  maxPoints: number;
  dueAt: string | null;
  allowLate: boolean;
  submissionTypes: SubmissionType[];
  maxFileSizeMB: number;
  maxFiles: number;
  rubric: { criteria: Criterion[] } | null;
}

const DEFAULT_CONFIG: AssignmentConfig = {
  maxPoints: 100,
  dueAt: null,
  allowLate: true,
  submissionTypes: ["TEXT"],
  maxFileSizeMB: 10,
  maxFiles: 3,
  rubric: null,
};

/** ISO → value for <input type="datetime-local"> (local time, no seconds/tz). */
function isoToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Assignment settings panel shown under the instructions editor for ASSIGNMENT
 * lessons: max points, due date, submission types, file limits and (premium+)
 * a grading rubric. Loads/saves its own config through the assignment API and
 * reports its dirty state to the parent editor so the leave-guard fires.
 */
export default function AssignmentConfigPanel({
  lessonId,
  onDirtyChange,
}: {
  lessonId: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { allowed: canRubric } = useFeature(FEATURES.GRADING_RUBRIC);
  const { openUpgrade } = useEntitlements();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initial, setInitial] = useState<string>("");
  const [cfg, setCfg] = useState<AssignmentConfig>(DEFAULT_CONFIG);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${lessonId}/assignment`);
        const json = await res.json();
        if (cancelled) return;
        const a = json?.data;
        const next: AssignmentConfig = a
          ? {
              maxPoints: a.maxPoints,
              dueAt: a.dueAt ?? null,
              allowLate: a.allowLate,
              submissionTypes: a.submissionTypes?.length ? a.submissionTypes : ["TEXT"],
              maxFileSizeMB: a.maxFileSizeMB,
              maxFiles: a.maxFiles,
              rubric: a.rubric ?? null,
            }
          : DEFAULT_CONFIG;
        setCfg(next);
        setInitial(JSON.stringify(next));
      } catch {
        if (!cancelled) setError(t("teach.assignment.saveError"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lessonId, t]);

  const dirty = !loading && JSON.stringify(cfg) !== initial;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const patch = useCallback((p: Partial<AssignmentConfig>) => setCfg((c) => ({ ...c, ...p })), []);

  const rubricSum = cfg.rubric?.criteria.reduce((s, c) => s + (c.maxPoints || 0), 0) ?? 0;
  const rubricValid = !cfg.rubric || rubricSum === cfg.maxPoints;
  const hasFile = cfg.submissionTypes.includes("FILE");

  const save = async () => {
    if (cfg.rubric && !rubricValid) {
      setError(t("teach.assignment.rubricSumError", { max: cfg.maxPoints }));
      return;
    }
    if (cfg.submissionTypes.length === 0) {
      setError(t("teach.assignment.pickAtLeastOne"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/assignment`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...cfg,
          dueAt: cfg.dueAt ? new Date(cfg.dueAt).toISOString() : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.assignment.saveError"));
      const saved: AssignmentConfig = {
        maxPoints: json.data.maxPoints,
        dueAt: json.data.dueAt ?? null,
        allowLate: json.data.allowLate,
        submissionTypes: json.data.submissionTypes,
        maxFileSizeMB: json.data.maxFileSizeMB,
        maxFiles: json.data.maxFiles,
        rubric: json.data.rubric ?? null,
      };
      setCfg(saved);
      setInitial(JSON.stringify(saved));
      snackbar.success(t("teach.assignment.saved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.assignment.saveError"));
    } finally {
      setBusy(false);
    }
  };

  const updateCriterion = (i: number, p: Partial<Criterion>) => {
    setCfg((c) => {
      if (!c.rubric) return c;
      const criteria = c.rubric.criteria.map((cr, idx) => (idx === i ? { ...cr, ...p } : cr));
      return { ...c, rubric: { criteria } };
    });
  };

  return (
    <Paper
      variant="outlined"
      sx={{ p: { xs: 2, md: 3 }, borderRadius: `${tokens.radius.lg}px`, position: "relative" }}
    >
      <LoadingOverlay open={busy} />
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          justifyContent: "space-between",
          mb: 2,
          flexWrap: "wrap",
          gap: 1,
        }}
      >
        <Typography variant="h6">{t("teach.assignment.configTitle")}</Typography>
        <Button
          component={Link}
          href={`/teach/lessons/${lessonId}/submissions`}
          size="small"
          variant="outlined"
          endIcon={<OpenInNew />}
        >
          {t("teach.assignment.viewSubmissions")}
        </Button>
      </Stack>

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      <Stack spacing={2.5}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <Box sx={{ flex: 1 }}>
            <FieldLabel label={t("teach.assignment.maxPoints")} required />
            <ModernTextField
              type="number"
              fullWidth
              value={cfg.maxPoints}
              onChange={(e) => patch({ maxPoints: Math.max(1, Number(e.target.value)) })}
            />
          </Box>
          <Box sx={{ flex: 1 }}>
            <FieldLabel label={t("teach.assignment.dueAt")} />
            <ModernTextField
              type="datetime-local"
              fullWidth
              value={isoToLocalInput(cfg.dueAt)}
              onChange={(e) => patch({ dueAt: e.target.value || null })}
            />
          </Box>
        </Stack>

        <FormControlLabel
          control={
            <Switch
              checked={cfg.allowLate}
              onChange={(e) => patch({ allowLate: e.target.checked })}
            />
          }
          label={t("teach.assignment.allowLate")}
        />

        <Box>
          <FieldLabel label={t("teach.assignment.submissionTypes")} required />
          <ToggleButtonGroup
            value={cfg.submissionTypes}
            onChange={(_, v: SubmissionType[]) => patch({ submissionTypes: v })}
            size="small"
            color="primary"
          >
            <ToggleButton value="TEXT">{t("teach.assignment.typeText")}</ToggleButton>
            <ToggleButton value="FILE">{t("teach.assignment.typeFile")}</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {hasFile ? (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <Box sx={{ flex: 1 }}>
              <FieldLabel label={t("teach.assignment.maxFileSizeMB")} />
              <ModernTextField
                type="number"
                fullWidth
                value={cfg.maxFileSizeMB}
                onChange={(e) => patch({ maxFileSizeMB: Math.max(1, Number(e.target.value)) })}
              />
            </Box>
            <Box sx={{ flex: 1 }}>
              <FieldLabel label={t("teach.assignment.maxFiles")} />
              <ModernTextField
                type="number"
                fullWidth
                value={cfg.maxFiles}
                onChange={(e) => patch({ maxFiles: Math.max(1, Number(e.target.value)) })}
              />
            </Box>
          </Stack>
        ) : null}

        <Divider />

        {/* Rubric — premium+ (grading_rubric). */}
        <Box>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 0.5 }}>
            <Typography variant="subtitle2">{t("teach.assignment.rubric")}</Typography>
            {canRubric ? (
              <FormControlLabel
                sx={{ ml: 1 }}
                control={
                  <Switch
                    size="small"
                    checked={!!cfg.rubric}
                    onChange={(e) =>
                      patch({
                        rubric: e.target.checked
                          ? { criteria: [{ title: "", maxPoints: cfg.maxPoints }] }
                          : null,
                      })
                    }
                  />
                }
                label={t("teach.assignment.enableRubric")}
              />
            ) : (
              <Button
                size="small"
                startIcon={<LockOutlined sx={{ fontSize: 16 }} />}
                onClick={() => openUpgrade(FEATURES.GRADING_RUBRIC)}
                sx={{ color: "text.secondary" }}
              >
                {t("teach.assignment.rubricLocked")}
              </Button>
            )}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t("teach.assignment.rubricHint")}
          </Typography>

          {canRubric && cfg.rubric ? (
            <Stack spacing={1.5}>
              {cfg.rubric.criteria.map((cr, i) => (
                <Stack key={i} direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
                  <ModernTextField
                    placeholder={t("teach.assignment.criterionTitle")}
                    value={cr.title}
                    onChange={(e) => updateCriterion(i, { title: e.target.value })}
                    sx={{ flex: 2 }}
                  />
                  <ModernTextField
                    placeholder={t("teach.assignment.criterionDesc")}
                    value={cr.description ?? ""}
                    onChange={(e) => updateCriterion(i, { description: e.target.value })}
                    sx={{ flex: 3 }}
                  />
                  <ModernTextField
                    type="number"
                    placeholder={t("teach.assignment.criterionPoints")}
                    value={cr.maxPoints}
                    onChange={(e) => updateCriterion(i, { maxPoints: Number(e.target.value) })}
                    sx={{ width: 96 }}
                  />
                  <IconButton
                    aria-label="remove"
                    onClick={() =>
                      setCfg((c) =>
                        c.rubric
                          ? {
                              ...c,
                              rubric: { criteria: c.rubric.criteria.filter((_, idx) => idx !== i) },
                            }
                          : c,
                      )
                    }
                  >
                    <DeleteOutlined />
                  </IconButton>
                </Stack>
              ))}
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
                <Button
                  size="small"
                  startIcon={<AddOutlined />}
                  onClick={() =>
                    setCfg((c) =>
                      c.rubric
                        ? {
                            ...c,
                            rubric: {
                              criteria: [...c.rubric.criteria, { title: "", maxPoints: 0 }],
                            },
                          }
                        : c,
                    )
                  }
                >
                  {t("teach.assignment.addCriterion")}
                </Button>
                <Typography
                  variant="caption"
                  sx={{ color: rubricValid ? "text.secondary" : "error.main", fontWeight: 600 }}
                >
                  {t("teach.assignment.rubricSum", { sum: rubricSum, max: cfg.maxPoints })}
                </Typography>
              </Stack>
            </Stack>
          ) : null}
        </Box>

        <Box sx={{ textAlign: "right" }}>
          <Button variant="contained" onClick={save} disabled={busy || loading || !dirty}>
            {t("teach.assignment.save")}
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
}
