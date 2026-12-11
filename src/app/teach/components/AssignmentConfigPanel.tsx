"use client";

import {
  Box,
  CircularProgress,
  Divider,
  Grid,
  IconButton,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ExternalLinkIcon, LockIcon, PlusIcon, TrashIcon } from "@/components/icons";
import {
  MAX_ASSIGNMENT_QUESTIONS,
  MAX_CHOICE_TEXT_CHARS,
  MIN_CHOICE_OPTIONS,
  parseQuestions,
  questionPointsSum,
  type AssignmentChoiceConfig,
  type AssignmentChoiceOption,
  type AssignmentQuestion,
} from "@/lib/assignment-questions";
import ModernLoadingOverlay from "@/components/ModernLoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernField from "@/components/ModernField";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import AssignmentQuestionList from "./AssignmentQuestionList";
import AssignmentQuestionEditor from "./AssignmentQuestionEditor";
import { FEATURES } from "@/configs/features";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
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
  askRevisionReason: boolean;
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
  askRevisionReason: false,
  submissionTypes: ["TEXT"],
  maxFileSizeMB: 10,
  maxFiles: 3,
  rubric: null,
  questions: [],
};

// Trả về chỉ số tiêu chí trùng tên (đã trim) với một tiêu chí ĐỨNG TRƯỚC.
// Tiêu đề rỗng không tính là trùng — để luật "bắt buộc nhập tên" xử lý.
function duplicateCriterionIndexes(criteria: { title: string }[]): number[] {
  const seen = new Set<string>();
  const duplicates: number[] = [];
  criteria.forEach((criterion, index) => {
    const title = criterion.title.trim();
    if (!title) return;
    if (seen.has(title)) duplicates.push(index);
    else seen.add(title);
  });
  return duplicates;
}

/**
 * Assignment settings panel shown under the instructions editor for ASSIGNMENT
 * lessons: max points, due date, submission types, file limits and (premium+)
 * a grading rubric. Loads/saves its own config through the assignment API and
 * reports its dirty state to the parent editor so the leave-guard fires.
 */
export default function AssignmentConfigPanel({
  courseId: _courseId,
  lessonId,
  onDirtyChange,
  onSaved,
}: {
  /** Needed to link into the classroom hub, which is course-scoped. */
  courseId: string;
  lessonId: string;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  // D-219 / D-487: server giải cổng này trên tier CHỦ KHOÁ cho owner và
  // co-teacher (`api/lessons/[id]/assignment/route.ts` gọi
  // `requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC, { isAdmin })`),
  // còn admin được vượt cổng qua `buildOwnerSnapshot` — nên client phải dùng
  // `useOwnerFeature`. Với `useFeature` (tier actor), một co-teacher lệch tier
  // với chủ khoá thấy sai ổ khoá: mở rồi 403 khi lưu, hoặc khoá dù server sẽ nhận.
  // `useOwnerFeature` trả boolean trần, không `{ allowed }`.
  const canRubric = useOwnerFeature(FEATURES.GRADING_RUBRIC);
  const { openUpgrade } = useEntitlements();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initial, setInitial] = useState<string>("");
  const [cfg, setCfg] = useState<AssignmentConfig>(DEFAULT_CONFIG);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [criterionErrors, setCriterionErrors] = useState<Record<number, string>>({});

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
              askRevisionReason: a.askRevisionReason ?? false,
              submissionTypes: a.submissionTypes?.length ? a.submissionTypes : ["TEXT"],
              maxFileSizeMB: a.maxFileSizeMB,
              maxFiles: a.maxFiles,
              rubric: a.rubric ?? null,
              questions: parseQuestions(a.questions) ?? [],
            }
          : DEFAULT_CONFIG;
        setCfg(next);
        setInitial(JSON.stringify(next));
        setSelectedId(next.questions[0]?.id ?? null);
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
  // Đưa ô tiêu chí lỗi vào tầm nhìn và focus để giáo viên sửa ngay.
  const focusCriterion = (index: number) => {
    const input = document.getElementById(`assignment-criterion-${index}-title`);
    if (!input) return;
    input.focus();
    input.scrollIntoView?.({ block: "center", behavior: "smooth" });
  };

  const rubricSum = cfg.rubric?.criteria.reduce((s, c) => s + (c.maxPoints || 0), 0) ?? 0;
  const rubricValid = !cfg.rubric || rubricSum === cfg.maxPoints;
  const hasFile = cfg.submissionTypes.includes("FILE");

  // Writing questions (D-256, D-425). When questions exist, totalPoints is
  // auto-calculated from the sum of question points (no manual mismatch).
  const hasQuestions = cfg.questions.length > 0;
  const questionSum = questionPointsSum(cfg.questions);
  const effectiveMaxPoints = hasQuestions ? questionSum : cfg.maxPoints;
  const questionIds = cfg.questions.map((q) => q.id);
  const questionIdsUnique = new Set(questionIds).size === questionIds.length;
  const selectedIndex = cfg.questions.findIndex((q) => q.id === selectedId);
  const selected = selectedIndex >= 0 ? cfg.questions[selectedIndex] : null;

  const save = async () => {
    setCriterionErrors({});
    if (!hasQuestions && cfg.rubric && !rubricValid) {
      setError(t("teach.assignment.rubricSumError", { max: cfg.maxPoints }));
      return;
    }
    if (cfg.submissionTypes.length === 0) {
      setError(t("teach.assignment.pickAtLeastOne"));
      return;
    }
    if (hasQuestions && questionSum < 1) {
      setError(t("teach.assignment.questionSumZero"));
      return;
    }
    if (hasQuestions) {
      const blank = cfg.questions.findIndex((q) => !q.prompt.trim());
      if (blank >= 0) {
        setSelectedId(cfg.questions[blank].id);
        setError(t("teach.assignment.questionPromptRequired"));
        return;
      }
      const badChoice = cfg.questions.findIndex(
        (q) =>
          q.inputKind === "CHOICE" &&
          (!q.choice ||
            q.choice.options.length < MIN_CHOICE_OPTIONS ||
            q.choice.options.some((o) => !o.text.trim())),
      );
      if (badChoice >= 0) {
        setSelectedId(cfg.questions[badChoice].id);
        setError(t("teach.assignment.choiceOptionsInvalid", { index: badChoice + 1 }));
        return;
      }
      const badExplain = cfg.questions.findIndex(
        (q) =>
          q.inputKind === "CHOICE" &&
          q.choice?.explainLabel !== undefined &&
          !q.choice.explainLabel.trim(),
      );
      if (badExplain >= 0) {
        setSelectedId(cfg.questions[badExplain].id);
        setError(t("teach.assignment.choiceExplainLabelRequired", { index: badExplain + 1 }));
        return;
      }
      // Mirrors the zod rule: the submit route caps a CHOICE explanation (D-422).
      const badChars = cfg.questions.findIndex(
        (q) =>
          q.inputKind === "CHOICE" &&
          !!q.choice?.explainLabel &&
          ((q.minChars ?? 0) > MAX_CHOICE_TEXT_CHARS || (q.maxChars ?? 0) > MAX_CHOICE_TEXT_CHARS),
      );
      if (badChars >= 0) {
        setSelectedId(cfg.questions[badChars].id);
        setError(
          t("teach.assignment.choiceCharsTooHigh", {
            index: badChars + 1,
            max: MAX_CHOICE_TEXT_CHARS,
          }),
        );
        return;
      }
    }
    // Chặn trùng tên tiêu chí ngay trên client để lỗi nằm đúng ô nhập,
    // không để server trả 400 rồi chỉ hiện banner chung.
    if (!hasQuestions && cfg.rubric) {
      // Tiêu đề rỗng do luật "bắt buộc nhập tên" xử lý, không báo trùng.
      const duplicates = duplicateCriterionIndexes(cfg.rubric.criteria);
      if (duplicates.length > 0) {
        const message = t("errors.rubric.duplicateCriterion");
        const next: Record<number, string> = {};
        duplicates.forEach((i) => {
          next[i] = message;
        });
        setCriterionErrors(next);
        setError(null);
        focusCriterion(duplicates[0]);
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/assignment`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...cfg,
          maxPoints: effectiveMaxPoints,
          // A question-graded assignment has no rubric — the route rejects both
          // together, and the panel already told the teacher the rubric is unused.
          rubric: hasQuestions ? null : cfg.rubric,
          dueAt: cfg.dueAt ? new Date(cfg.dueAt).toISOString() : null,
          // null (not []) clears the questions server-side. `choice` only travels
          // on CHOICE questions — zod rejects it anywhere else (D-420).
          questions: cfg.questions.length
            ? cfg.questions.map((q) => (q.inputKind === "CHOICE" ? q : { ...q, choice: undefined }))
            : null,
        }),
      });
      const json = await res.json();
      // Lỗi field từ server phải nằm đúng ô tiêu chí, không biến thành banner chung.
      if (!res.ok) {
        const fields = json?.fields as Record<string, string> | undefined;
        const next: Record<number, string> = {};
        if (fields) {
          Object.entries(fields).forEach(([key, value]) => {
            const match = /^rubric\.criteria\.(\d+)\.title$/.exec(key);
            if (!match) return;
            const index = Number(match[1]);
            const translated = t(value);
            next[index] = translated === value ? t("errors.validation") : translated;
          });
        }
        const indexes = Object.keys(next).map(Number);
        if (indexes.length > 0) {
          setCriterionErrors(next);
          focusCriterion(Math.min(...indexes));
          return;
        }
      }
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.assignment.saveError"));
      const saved: AssignmentConfig = {
        maxPoints: json.data.maxPoints,
        dueAt: json.data.dueAt ?? null,
        allowLate: json.data.allowLate,
        askRevisionReason: json.data.askRevisionReason ?? false,
        submissionTypes: json.data.submissionTypes,
        maxFileSizeMB: json.data.maxFileSizeMB,
        maxFiles: json.data.maxFiles,
        rubric: json.data.rubric ?? null,
        questions: parseQuestions(json.data.questions) ?? [],
      };
      setCfg(saved);
      setInitial(JSON.stringify(saved));
      setSelectedId((prev) =>
        saved.questions.some((q) => q.id === prev) ? prev : (saved.questions[0]?.id ?? null),
      );
      snackbar.success(t("teach.assignment.saved"));
      onSaved?.();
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
    setSelectedId(id);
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

  const newOption = (): AssignmentChoiceOption => ({ id: crypto.randomUUID(), text: "" });

  // Switching away from CHOICE keeps the options in state (a mis-click back
  // and forth loses nothing); `save()` strips them from non-CHOICE questions.
  const setInputKind = (i: number, kind: AssignmentQuestion["inputKind"]) =>
    setCfg((c) => ({
      ...c,
      questions: c.questions.map((q, idx) =>
        idx !== i
          ? q
          : {
              ...q,
              inputKind: kind,
              choice:
                kind === "CHOICE" && !q.choice
                  ? { multiple: false, options: [newOption(), newOption()], allowOther: false }
                  : q.choice,
            },
      ),
    }));

  const patchChoice = (i: number, fn: (choice: AssignmentChoiceConfig) => AssignmentChoiceConfig) =>
    setCfg((c) => ({
      ...c,
      questions: c.questions.map((q, idx) =>
        idx === i && q.choice ? { ...q, choice: fn(q.choice) } : q,
      ),
    }));

  const patchOption = (i: number, j: number, p: Partial<AssignmentChoiceOption>) =>
    patchChoice(i, (ch) => ({
      ...ch,
      options: ch.options.map((o, k) => (k === j ? { ...o, ...p } : o)),
    }));

  const removeQuestion = (i: number) => {
    const remaining = cfg.questions.filter((_, idx) => idx !== i);
    setCfg((c) => ({ ...c, questions: remaining }));
    if (cfg.questions[i]?.id === selectedId) {
      setSelectedId(remaining[Math.min(i, remaining.length - 1)]?.id ?? null);
    }
  };

  const moveQuestion = (i: number, dir: -1 | 1) =>
    setCfg((c) => {
      const j = i + dir;
      if (j < 0 || j >= c.questions.length) return c;
      const questions = [...c.questions];
      [questions[i], questions[j]] = [questions[j], questions[i]];
      return { ...c, questions };
    });

  // Never show DEFAULT_CONFIG as if it were the saved one: it read "100 points"
  // until the GET landed, and anything typed meanwhile was overwritten.
  if (loading) {
    return (
      <Paper
        variant="outlined"
        sx={{
          p: { xs: 2, md: 3 },
          borderRadius: "var(--lh-radius-lg)",
          display: "flex",
          justifyContent: "center",
        }}
      >
        <CircularProgress size={28} aria-label={t("common.loading")} />
      </Paper>
    );
  }

  return (
    <Paper
      variant="outlined"
      sx={{ p: { xs: 2, md: 3 }, borderRadius: "var(--lh-radius-lg)", position: "relative" }}
    >
      <ModernLoadingOverlay open={busy} />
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
          href={`/teach/grading/${lessonId}`}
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
        <Grid container spacing={2} columns={{ xs: 1, md: 3 }}>
          {/* Cột 1: Tổng điểm / Điểm tối đa */}
          <Grid size={{ xs: 1, md: 1 }}>
            {hasQuestions ? (
              <ModernField
                id="assignment-total-points"
                sx={{ gap: 0.75 }} // same label→box gap as ModernTextField "above"
                label={t("teach.assignment.totalPoints")}
                helperText={t("teach.assignment.totalPointsAuto", { count: cfg.questions.length })}
              >
                <Box
                  data-testid="assignment-total-points-box"
                  sx={{
                    height: 40,
                    px: 1.75,
                    display: "flex",
                    alignItems: "center",
                    bgcolor: "action.hover",
                    borderRadius: "var(--lh-radius-sm)",
                    fontWeight: 600,
                  }}
                >
                  {t("courses.assignment.facts.points", { count: questionSum })}
                </Box>
              </ModernField>
            ) : (
              <ModernTextField
                id="assignment-max-points"
                label={t("teach.assignment.maxPoints")}
                labelPlacement="above"
                required
                type="number"
                size="small"
                fullWidth
                value={cfg.maxPoints}
                onChange={(e) => patch({ maxPoints: Math.max(1, Number(e.target.value)) })}
              />
            )}
          </Grid>
          {/* Cột 2: Hạn nộp */}
          <Grid size={{ xs: 1, md: 1 }}>
            <ModernDateTimePicker
              id="assignment-due-at"
              label={t("teach.assignment.dueAt")}
              labelPlacement="above"
              size="small"
              mode="datetime"
              fullWidth
              value={cfg.dueAt ? new Date(cfg.dueAt) : null}
              onChange={(v) => patch({ dueAt: v ? (v as Date).toISOString() : null })}
            />
          </Grid>
          {/* Cột 3: Nộp muộn */}
          <Grid size={{ xs: 1, md: 1 }}>
            <ModernField
              id="assignment-allow-late-field"
              label={t("teach.assignment.lateTitle")}
              sx={{ gap: 0.75 }}
            >
              <Box sx={{ minHeight: 40, display: "flex", alignItems: "center" }}>
                <ModernToggle
                  id="assignment-allow-late"
                  checked={cfg.allowLate}
                  onChange={(e) => patch({ allowLate: e.target.checked })}
                  label={t("teach.assignment.lateAccept")}
                />
              </Box>
            </ModernField>
            <ModernField
              id="assignment-ask-revision-reason-field"
              label={t("teach.assignment.revisionReasonTitle")}
              helperText={t("teach.assignment.revisionReasonHelp")}
              sx={{ gap: 0.75 }}
            >
              <Box sx={{ minHeight: 40, display: "flex", alignItems: "center" }}>
                <ModernToggle
                  id="assignment-ask-revision-reason"
                  checked={cfg.askRevisionReason}
                  onChange={(e) => patch({ askRevisionReason: e.target.checked })}
                  label={t("teach.assignment.revisionReasonAsk")}
                />
              </Box>
            </ModernField>
          </Grid>
        </Grid>

        <ModernField
          id="assignment-submission-types"
          label={t("teach.assignment.submissionTypes")}
          required
        >
          <ToggleButtonGroup
            value={cfg.submissionTypes}
            onChange={(_, v: SubmissionType[]) => patch({ submissionTypes: v })}
            size="small"
            color="primary"
          >
            <ToggleButton value="TEXT">{t("teach.assignment.typeText")}</ToggleButton>
            <ToggleButton value="FILE">{t("teach.assignment.typeFile")}</ToggleButton>
          </ToggleButtonGroup>
        </ModernField>

        {hasFile ? (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <Box sx={{ flex: 1 }}>
              <ModernTextField
                id="assignment-max-file-size"
                label={t("teach.assignment.maxFileSizeMB")}
                labelPlacement="above"
                type="number"
                fullWidth
                value={cfg.maxFileSizeMB}
                onChange={(e) => patch({ maxFileSizeMB: Math.max(1, Number(e.target.value)) })}
              />
            </Box>
            <Box sx={{ flex: 1 }}>
              <ModernTextField
                id="assignment-max-files"
                label={t("teach.assignment.maxFiles")}
                labelPlacement="above"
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
          <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, mb: 0.5, flexWrap: "wrap" }}>
            <Typography variant="subtitle2" sx={{ flex: 1 }}>
              {t("teach.assignment.questionsTitle")}
            </Typography>
            {hasQuestions ? (
              <Typography variant="caption" sx={{ fontWeight: 600, color: "primary.main" }}>
                {t("teach.assignment.questionsSummary", {
                  count: cfg.questions.length,
                  points: questionSum,
                })}
              </Typography>
            ) : null}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t("teach.assignment.questionsHint")}
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 3, alignItems: "flex-start" }}>
            <Box sx={{ flex: "1 1 220px", maxWidth: { md: 280 } }}>
              <AssignmentQuestionList
                questions={cfg.questions}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onAdd={addQuestion}
                canAdd={cfg.questions.length < MAX_ASSIGNMENT_QUESTIONS}
              />
            </Box>
            {selected ? (
              <Box sx={{ flex: "999 1 480px", minWidth: 0 }}>
                <AssignmentQuestionEditor
                  key={selected.id}
                  question={selected}
                  index={selectedIndex}
                  total={cfg.questions.length}
                  onPatch={(p) => patchQuestion(selectedIndex, p)}
                  onSetInputKind={(k) => setInputKind(selectedIndex, k)}
                  onPatchChoice={(fn) => patchChoice(selectedIndex, fn)}
                  onPatchOption={(j, p) => patchOption(selectedIndex, j, p)}
                  onNewOption={newOption}
                  onMove={(dir) => moveQuestion(selectedIndex, dir)}
                  onRemove={() => removeQuestion(selectedIndex)}
                />
              </Box>
            ) : null}
          </Box>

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
                  onChange={(e) => {
                    setCriterionErrors({});
                    patch({
                      rubric: e.target.checked
                        ? { criteria: [{ title: "", maxPoints: cfg.maxPoints }] }
                        : null,
                    });
                  }}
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
                  // Hàng LẶP: mỗi hàng là một nhóm có tên ("Tiêu chí N") để
                  // screen reader biết đang ở hàng nào, còn nhãn từng ô giữ gọn.
                  // `id` mang chỉ số vì id trùng là HTML sai.
                  <Stack
                    key={i}
                    role="group"
                    aria-label={t("teach.assignment.criterionRow", { n: i + 1 })}
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "flex-start" }}
                  >
                    <ModernTextField
                      id={`assignment-criterion-${i}-title`}
                      aria-label={t("teach.assignment.criterionTitle")}
                      placeholder={t("teach.assignment.criterionTitle")}
                      value={cr.title}
                      error={!!criterionErrors[i]}
                      helperText={criterionErrors[i]}
                      onChange={(e) => {
                        const title = e.target.value;
                        updateCriterion(i, { title });
                        // Sau lần lưu đầu, ô đang đỏ phải được kiểm tra lại trên TOÀN BỘ
                        // danh sách (không chỉ xoá lỗi của ô đang gõ): sửa ô khác có thể
                        // làm ô này hết trùng.
                        if (Object.keys(criterionErrors).length > 0) {
                          const criteria = (cfg.rubric?.criteria ?? []).map((cr, idx) =>
                            idx === i ? { ...cr, title } : cr,
                          );
                          const duplicates = duplicateCriterionIndexes(criteria);
                          const message = t("errors.rubric.duplicateCriterion");
                          const next: Record<number, string> = {};
                          duplicates.forEach((index) => {
                            next[index] = message;
                          });
                          setCriterionErrors(next);
                        }
                      }}
                      sx={{ flex: 2 }}
                    />
                    <ModernTextField
                      id={`assignment-criterion-${i}-desc`}
                      aria-label={t("teach.assignment.criterionDesc")}
                      placeholder={t("teach.assignment.criterionDesc")}
                      value={cr.description ?? ""}
                      onChange={(e) => updateCriterion(i, { description: e.target.value })}
                      sx={{ flex: 3 }}
                    />
                    <ModernTextField
                      id={`assignment-criterion-${i}-points`}
                      aria-label={t("teach.assignment.criterionPoints")}
                      type="number"
                      placeholder={t("teach.assignment.criterionPoints")}
                      value={cr.maxPoints}
                      onChange={(e) => updateCriterion(i, { maxPoints: Number(e.target.value) })}
                      sx={{ width: 96 }}
                    />
                    <IconButton
                      // Trước đây là chuỗi "remove" hardcode tiếng Anh — vi phạm
                      // luật i18n, và không nói rõ xoá hàng nào.
                      aria-label={t("teach.assignment.removeCriterion", { n: i + 1 })}
                      onClick={() => {
                        setCriterionErrors({});
                        setCfg((c) => {
                          /* v8 ignore next -- defensive: this button only renders inside the
                           cfg.rubric-truthy block, so c.rubric is always set here. */
                          if (!c.rubric) return c;
                          return {
                            ...c,
                            rubric: { criteria: c.rubric.criteria.filter((_, idx) => idx !== i) },
                          };
                        });
                      }}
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
                    onClick={() => {
                      setCriterionErrors({});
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
                      });
                    }}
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
            disabled={busy || loading || !dirty || !questionIdsUnique}
          >
            {t("teach.assignment.save")}
          </ModernButton>
        </Box>
      </Stack>
    </Paper>
  );
}
