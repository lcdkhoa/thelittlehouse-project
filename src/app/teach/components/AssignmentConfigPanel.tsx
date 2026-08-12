"use client";

import {
  Box,
  Collapse,
  Divider,
  IconButton,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronIcon, ExternalLinkIcon, LockIcon, PlusIcon, TrashIcon } from "@/components/icons";
import {
  MAX_ASSIGNMENT_QUESTIONS,
  parseQuestions,
  questionPointsSum,
  type AssignmentQuestion,
} from "@/lib/assignment-questions";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import { FieldLabel } from "@/components/ModernFormDrawer";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { FEATURES } from "@/configs/features";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { tokens } from "@/styles/color";
import { serverErrorMessage } from "@/lib/resolve-field-error";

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
  /** Writing questions (D-256). Empty = the legacy single free-form box. */
  questions: AssignmentQuestion[];
}

const DEFAULT_CONFIG: AssignmentConfig = {
  maxPoints: 100,
  dueAt: null,
  allowLate: true,
  submissionTypes: ["TEXT"],
  maxFileSizeMB: 10,
  maxFiles: 3,
  rubric: null,
  questions: [],
};

/**
 * Assignment settings panel shown under the instructions editor for ASSIGNMENT
 * lessons: max points, due date, submission types, file limits and (premium+)
 * a grading rubric. Loads/saves its own config through the assignment API and
 * reports its dirty state to the parent editor so the leave-guard fires.
 */
export default function AssignmentConfigPanel({
  courseId,
  lessonId,
  onDirtyChange,
}: {
  /** Needed to link into the classroom hub, which is course-scoped. */
  courseId: string;
  lessonId: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  // D-219: server giải cổng này trên tier CHỦ KHOÁ —
  // `api/lessons/[id]/assignment/route.ts:62` gọi
  // `requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC)` — nên client
  // phải dùng `useOwnerFeature`. Với `useFeature` (tier actor), một co-teacher
  // lệch tier với chủ khoá thấy sai ổ khoá: mở rồi 403 khi lưu, hoặc khoá dù
  // server sẽ nhận. `useOwnerFeature` trả boolean trần, không `{ allowed }`.
  const canRubric = useOwnerFeature(FEATURES.GRADING_RUBRIC);
  const { openUpgrade } = useEntitlements();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initial, setInitial] = useState<string>("");
  const [cfg, setCfg] = useState<AssignmentConfig>(DEFAULT_CONFIG);
  // Question cards start collapsed (D-258), like the quiz editor: a long writing
  // assignment is a wall of textareas otherwise. Keyed by the question's stable id
  // so reordering or deleting never reopens the wrong card.
  const [expandedQuestions, setExpandedQuestions] = useState<Set<string>>(() => new Set());

  const toggleQuestion = (id: string) =>
    setExpandedQuestions((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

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
              questions: parseQuestions(a.questions) ?? [],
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

  // Writing questions (D-256). They replace the rubric as the grading breakdown,
  // so their points must add up to the assignment's max exactly the same way.
  const hasQuestions = cfg.questions.length > 0;
  const questionSum = questionPointsSum(cfg.questions);
  const questionsValid = !hasQuestions || questionSum === cfg.maxPoints;
  const questionIds = cfg.questions.map((q) => q.id);
  const questionIdsUnique = new Set(questionIds).size === questionIds.length;

  const save = async () => {
    if (cfg.rubric && !rubricValid) {
      setError(t("teach.assignment.rubricSumError", { max: cfg.maxPoints }));
      return;
    }
    if (cfg.submissionTypes.length === 0) {
      setError(t("teach.assignment.pickAtLeastOne"));
      return;
    }
    if (hasQuestions && !questionsValid) {
      setError(t("teach.assignment.questionSumError", { max: cfg.maxPoints }));
      return;
    }
    if (hasQuestions && cfg.questions.some((q) => !q.prompt.trim())) {
      // The server rejects a blank prompt anyway; catching it here points at the
      // real problem instead of surfacing a raw zod message.
      setError(t("teach.assignment.questionPromptRequired"));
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
          // null (not []) clears the questions server-side.
          questions: cfg.questions.length ? cfg.questions : null,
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
        questions: parseQuestions(json.data.questions) ?? [],
      };
      setCfg(saved);
      setInitial(JSON.stringify(saved));
      snackbar.success(t("teach.assignment.saved"));
    } catch (e) {
      setError(serverErrorMessage(t, e, t("teach.assignment.saveError")));
    } finally {
      setBusy(false);
    }
  };

  const updateCriterion = (i: number, p: Partial<Criterion>) => {
    setCfg((c) => {
      /* v8 ignore next -- defensive: the criterion fields that call this only render
         when cfg.rubric is already set (canRubric && cfg.rubric block below), so
         c.rubric is always truthy by the time this functional updater runs. */
      if (!c.rubric) return c;
      const criteria = c.rubric.criteria.map((cr, idx) => (idx === i ? { ...cr, ...p } : cr));
      return { ...c, rubric: { criteria } };
    });
  };

  const addQuestion = () => {
    // The id must never change once students have answered — it keys their work in
    // R2 and their per-question score.
    const id = crypto.randomUUID();
    setExpandedQuestions((prev) => new Set(prev).add(id));
    setCfg((c) => ({
      ...c,
      questions: [...c.questions, { id, prompt: "", inputKind: "LONG" as const, maxPoints: 0 }],
    }));
  };

  const patchQuestion = (i: number, p: Partial<AssignmentQuestion>) =>
    setCfg((c) => ({
      ...c,
      questions: c.questions.map((q, idx) => (idx === i ? { ...q, ...p } : q)),
    }));

  const removeQuestion = (i: number) =>
    setCfg((c) => ({ ...c, questions: c.questions.filter((_, idx) => idx !== i) }));

  const moveQuestion = (i: number, dir: -1 | 1) =>
    setCfg((c) => {
      const j = i + dir;
      if (j < 0 || j >= c.questions.length) return c;
      const questions = [...c.questions];
      [questions[i], questions[j]] = [questions[j], questions[i]];
      return { ...c, questions };
    });

  /** Empty input → clear the limit rather than storing 0/NaN. */
  const numOrUndefined = (raw: string) => {
    const n = Number(raw);
    return raw.trim() === "" || Number.isNaN(n) ? undefined : Math.max(0, n);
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
        <ModernButton
          component={Link}
          href={`/teach/classroom/${courseId}/lessons/${lessonId}`}
          size="small"
          buttonVariant="secondary"
          endIcon={<ExternalLinkIcon size={18} />}
        >
          {t("teach.assignment.viewSubmissions")}
        </ModernButton>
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
            <ModernDateTimePicker
              mode="datetime"
              fullWidth
              value={cfg.dueAt ? new Date(cfg.dueAt) : null}
              onChange={(v) => patch({ dueAt: v ? (v as Date).toISOString() : null })}
            />
          </Box>
        </Stack>

        <ModernToggle
          checked={cfg.allowLate}
          onChange={(e) => patch({ allowLate: e.target.checked })}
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

        {/* Writing questions (D-256) — each one becomes its own answer box for
            the student, and its own score box for the teacher. */}
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
            {t("teach.assignment.questionsTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t("teach.assignment.questionsHint")}
          </Typography>

          {cfg.questions.length > 0 ? (
            <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 0.5, mb: 1 }}>
              <ModernButton
                size="small"
                buttonVariant="ghost"
                onClick={() => setExpandedQuestions(new Set(cfg.questions.map((q) => q.id)))}
              >
                {t("teach.assignment.expandAll")}
              </ModernButton>
              <ModernButton
                size="small"
                buttonVariant="ghost"
                onClick={() => setExpandedQuestions(new Set())}
              >
                {t("teach.assignment.collapseAll")}
              </ModernButton>
            </Stack>
          ) : null}

          <Stack spacing={2}>
            {cfg.questions.map((q, i) => {
              const expanded = expandedQuestions.has(q.id);
              const preview = q.prompt.trim();
              return (
                <Paper
                  key={q.id}
                  variant="outlined"
                  sx={{ p: 2, borderRadius: `${tokens.radius.md}px` }}
                >
                  <Stack
                    direction="row"
                    sx={{
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1,
                      mb: expanded ? 1 : 0,
                    }}
                  >
                    <Box
                      role="button"
                      tabIndex={0}
                      aria-expanded={expanded}
                      onClick={() => toggleQuestion(q.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleQuestion(q.id);
                        }
                      }}
                      sx={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                    >
                      <Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>
                        {t("teach.assignment.questionIndex", { index: i + 1 })}
                      </Typography>
                      {!expanded ? (
                        <Typography
                          variant="body2"
                          noWrap
                          sx={{ color: preview ? "text.secondary" : "text.disabled" }}
                        >
                          {preview || t("teach.assignment.promptEmpty")}
                        </Typography>
                      ) : null}
                    </Box>
                    <Stack direction="row" spacing={0.5}>
                      <IconButton
                        size="small"
                        aria-label={t("teach.assignment.moveUp")}
                        disabled={i === 0}
                        onClick={() => moveQuestion(i, -1)}
                      >
                        <ChevronIcon size={18} sx={{ transform: "rotate(90deg)" }} />
                      </IconButton>
                      <IconButton
                        size="small"
                        aria-label={t("teach.assignment.moveDown")}
                        disabled={i === cfg.questions.length - 1}
                        onClick={() => moveQuestion(i, 1)}
                      >
                        <ChevronIcon size={18} sx={{ transform: "rotate(-90deg)" }} />
                      </IconButton>
                      <IconButton
                        size="small"
                        color="error"
                        aria-label={t("teach.assignment.removeQuestion")}
                        onClick={() => removeQuestion(i)}
                      >
                        <TrashIcon size={18} />
                      </IconButton>
                      <IconButton
                        size="small"
                        aria-label={
                          expanded
                            ? t("teach.assignment.collapseQuestion")
                            : t("teach.assignment.expandQuestion")
                        }
                        onClick={() => toggleQuestion(q.id)}
                      >
                        <ChevronIcon
                          size={18}
                          sx={{
                            transition: "transform 150ms",
                            transform: expanded ? "rotate(180deg)" : "none",
                          }}
                        />
                      </IconButton>
                    </Stack>
                  </Stack>

                  <Collapse in={expanded} mountOnEnter unmountOnExit>
                    <FieldLabel label={t("teach.assignment.questionPrompt")} required />
                    <ModernTextField
                      fullWidth
                      multiline
                      minRows={2}
                      value={q.prompt}
                      onChange={(e) => patchQuestion(i, { prompt: e.target.value })}
                    />

                    <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mt: 1.5 }}>
                      <Box>
                        <FieldLabel label={t("teach.assignment.questionInputKind")} />
                        <ToggleButtonGroup
                          exclusive
                          size="small"
                          color="primary"
                          value={q.inputKind}
                          onChange={(_, v: AssignmentQuestion["inputKind"] | null) =>
                            v ? patchQuestion(i, { inputKind: v }) : undefined
                          }
                        >
                          <ToggleButton value="SHORT">
                            {t("teach.assignment.inputKindShort")}
                          </ToggleButton>
                          <ToggleButton value="LONG">
                            {t("teach.assignment.inputKindLong")}
                          </ToggleButton>
                        </ToggleButtonGroup>
                      </Box>
                      <Box sx={{ width: 110 }}>
                        <FieldLabel label={t("teach.assignment.minWords")} />
                        <ModernTextField
                          type="number"
                          fullWidth
                          value={q.minWords ?? ""}
                          onChange={(e) =>
                            patchQuestion(i, { minWords: numOrUndefined(e.target.value) })
                          }
                        />
                      </Box>
                      <Box sx={{ width: 110 }}>
                        <FieldLabel label={t("teach.assignment.maxWords")} />
                        <ModernTextField
                          type="number"
                          fullWidth
                          value={q.maxWords ?? ""}
                          onChange={(e) =>
                            patchQuestion(i, { maxWords: numOrUndefined(e.target.value) })
                          }
                        />
                      </Box>
                      <Box sx={{ width: 110 }}>
                        <FieldLabel label={t("teach.assignment.questionPoints")} required />
                        <ModernTextField
                          type="number"
                          fullWidth
                          value={q.maxPoints}
                          onChange={(e) =>
                            patchQuestion(i, {
                              maxPoints: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                        />
                      </Box>
                    </Stack>

                    <Box sx={{ mt: 1.5 }}>
                      <FieldLabel label={t("teach.assignment.questionSample")} />
                      <ModernTextField
                        fullWidth
                        multiline
                        minRows={2}
                        placeholder={t("teach.assignment.questionSamplePlaceholder")}
                        value={q.sample ?? ""}
                        onChange={(e) => patchQuestion(i, { sample: e.target.value || undefined })}
                      />
                    </Box>
                    <Box sx={{ mt: 1.5 }}>
                      <FieldLabel label={t("teach.assignment.questionExplanation")} />
                      <ModernTextField
                        fullWidth
                        multiline
                        minRows={2}
                        value={q.explanation ?? ""}
                        onChange={(e) =>
                          patchQuestion(i, { explanation: e.target.value || undefined })
                        }
                      />
                    </Box>
                  </Collapse>
                </Paper>
              );
            })}
          </Stack>

          <Stack
            direction="row"
            sx={{ alignItems: "center", justifyContent: "space-between", mt: 1.5, gap: 1 }}
          >
            <ModernButton
              size="small"
              buttonVariant="ghost"
              startIcon={<PlusIcon size={18} />}
              disabled={cfg.questions.length >= MAX_ASSIGNMENT_QUESTIONS}
              onClick={addQuestion}
            >
              {t("teach.assignment.addQuestion")}
            </ModernButton>
            {hasQuestions ? (
              <Typography
                variant="caption"
                sx={{ color: questionsValid ? "text.secondary" : "error.main", fontWeight: 600 }}
              >
                {t("teach.assignment.questionSum", { sum: questionSum, max: cfg.maxPoints })}
              </Typography>
            ) : null}
          </Stack>

          {!questionIdsUnique ? (
            <ModernAlert severity="error" sx={{ mt: 1.5 }}>
              {t("teach.assignment.duplicateQuestionIds")}
            </ModernAlert>
          ) : null}
        </Box>

        <Divider />

        {/* Rubric — premium+ (grading_rubric). Hidden once the assignment has
            questions: they already ARE the grading breakdown, and the server
            rejects a payload carrying both. */}
        {hasQuestions ? (
          <ModernAlert severity="info">{t("teach.assignment.rubricHiddenByQuestions")}</ModernAlert>
        ) : (
          <Box>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 0.5 }}>
              <Typography variant="subtitle2">{t("teach.assignment.rubric")}</Typography>
              {canRubric ? (
                <ModernToggle
                  size="small"
                  labelSx={{ ml: 1 }}
                  checked={!!cfg.rubric}
                  onChange={(e) =>
                    patch({
                      rubric: e.target.checked
                        ? { criteria: [{ title: "", maxPoints: cfg.maxPoints }] }
                        : null,
                    })
                  }
                  label={t("teach.assignment.enableRubric")}
                />
              ) : (
                <ModernButton
                  size="small"
                  buttonVariant="ghost"
                  startIcon={<LockIcon size={16} />}
                  onClick={() => openUpgrade(FEATURES.GRADING_RUBRIC)}
                  sx={{ color: "text.secondary" }}
                >
                  {t("teach.assignment.rubricLocked")}
                </ModernButton>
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
                        setCfg((c) => {
                          /* v8 ignore next -- defensive: this button only renders inside the
                           cfg.rubric-truthy block, so c.rubric is always set here. */
                          if (!c.rubric) return c;
                          return {
                            ...c,
                            rubric: { criteria: c.rubric.criteria.filter((_, idx) => idx !== i) },
                          };
                        })
                      }
                    >
                      <TrashIcon size={20} />
                    </IconButton>
                  </Stack>
                ))}
                <Stack
                  direction="row"
                  sx={{ alignItems: "center", justifyContent: "space-between" }}
                >
                  <ModernButton
                    size="small"
                    buttonVariant="ghost"
                    startIcon={<PlusIcon size={18} />}
                    onClick={() =>
                      setCfg((c) => {
                        /* v8 ignore next -- defensive: this button only renders inside the
                         cfg.rubric-truthy block, so c.rubric is always set here. */
                        if (!c.rubric) return c;
                        return {
                          ...c,
                          rubric: {
                            criteria: [...c.rubric.criteria, { title: "", maxPoints: 0 }],
                          },
                        };
                      })
                    }
                  >
                    {t("teach.assignment.addCriterion")}
                  </ModernButton>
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
        )}

        <Box sx={{ textAlign: "right" }}>
          <ModernButton
            buttonVariant="primary"
            onClick={save}
            disabled={busy || loading || !dirty || !questionsValid || !questionIdsUnique}
          >
            {t("teach.assignment.save")}
          </ModernButton>
        </Box>
      </Stack>
    </Paper>
  );
}
