"use client";

import { Add, DeleteOutlined, UploadFileOutlined } from "@mui/icons-material";
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import ModernDialog from "@/components/ModernDialog";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { QUESTION_TYPES } from "@/lib/validation";

type Option = { text: string; isCorrect: boolean };
type Question = {
  prompt: string;
  type: string;
  points: number;
  explanation: string;
  // In-video checkpoint timestamp (seconds). "" = end-of-lesson question.
  atSeconds: string;
  options: Option[];
};

const emptyQuestion = (): Question => ({
  prompt: "",
  type: "SINGLE_CHOICE",
  points: 1,
  explanation: "",
  atSeconds: "",
  options: [
    { text: "", isCorrect: true },
    { text: "", isCorrect: false },
  ],
});

const QuestionEditorItem = memo(
  ({
    q,
    qi,
    totalQuestions,
    videoMode,
    updateQuestion,
    deleteQuestion,
    setOption,
    t,
  }: {
    q: Question;
    qi: number;
    totalQuestions: number;
    videoMode: boolean;
    updateQuestion: (qi: number, patch: Partial<Question>) => void;
    deleteQuestion: (qi: number) => void;
    setOption: (qi: number, oi: number, patch: Partial<Option>) => void;
    t: (key: string, params?: Record<string, string | number>) => string;
  }) => {
    return (
      <Paper variant="outlined" sx={{ p: 2, borderRadius: "14px" }}>
        <Stack direction="row" sx={{ alignItems: "center", mb: 1 }}>
          <Typography variant="caption" sx={{ flex: 1, color: "text.secondary" }}>
            {t("teach.quiz.questionNumber", { number: qi + 1 })}
          </Typography>
          <IconButton
            size="small"
            color="error"
            disabled={totalQuestions === 1}
            onClick={() => deleteQuestion(qi)}
          >
            <DeleteOutlined fontSize="small" />
          </IconButton>
        </Stack>
        <Stack spacing={1.5}>
          <ModernTextField
            label={t("teach.quiz.prompt")}
            value={q.prompt}
            onChange={(e) => updateQuestion(qi, { prompt: e.target.value })}
            required
            fullWidth
            kind="textarea"
            minRows={2}
          />
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <ModernTextField
              select
              label={t("teach.quiz.questionType")}
              value={q.type}
              onChange={(e) => {
                const newType = e.target.value;
                const patch: Partial<Question> = { type: newType };
                if (newType === "TRUE_FALSE") {
                  patch.options = [
                    { text: "", isCorrect: true },
                    { text: "", isCorrect: false },
                  ];
                } else if (q.type === "TRUE_FALSE") {
                  patch.options = [
                    { text: "", isCorrect: true },
                    { text: "", isCorrect: false },
                  ];
                }
                updateQuestion(qi, patch);
              }}
              sx={{ minWidth: 180 }}
            >
              {QUESTION_TYPES.map((type) => (
                <MenuItem key={type} value={type}>
                  {t(`teach.quiz.types.${type}`)}
                </MenuItem>
              ))}
            </ModernTextField>
            <ModernTextField
              label={t("teach.quiz.points")}
              type="number"
              value={q.points}
              onChange={(e) => updateQuestion(qi, { points: Math.max(1, Number(e.target.value)) })}
              sx={{ width: 120 }}
            />
            {videoMode ? (
              <ModernTextField
                label={t("teach.quiz.atSeconds")}
                type="number"
                value={q.atSeconds}
                onChange={(e) => updateQuestion(qi, { atSeconds: e.target.value })}
                placeholder={t("teach.quiz.atSecondsPlaceholder")}
                sx={{ width: 160 }}
              />
            ) : null}
          </Stack>

          <Divider textAlign="left">
            <Typography variant="caption">{t("teach.quiz.optionsLabel")}</Typography>
          </Divider>
          {q.type === "TRUE_FALSE" ? (
            <Stack spacing={1.5} sx={{ py: 1 }}>
              {q.options.map((o, oi) => (
                <Stack key={oi} direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
                  <ModernTextField
                    select
                    value={o.isCorrect ? "true" : "false"}
                    onChange={(e) => setOption(qi, oi, { isCorrect: e.target.value === "true" })}
                    sx={{ minWidth: 100 }}
                    size="small"
                  >
                    <MenuItem value="true">{t("teach.quiz.true")}</MenuItem>
                    <MenuItem value="false">{t("teach.quiz.false")}</MenuItem>
                  </ModernTextField>
                  <ModernTextField
                    value={o.text}
                    onChange={(e) => setOption(qi, oi, { text: e.target.value })}
                    placeholder={t("teach.quiz.optionPlaceholder", { number: oi + 1 })}
                    required
                    fullWidth
                    size="small"
                    kind="textarea"
                    minRows={1}
                  />
                  <IconButton
                    size="small"
                    color="error"
                    disabled={q.options.length <= 1}
                    onClick={() =>
                      updateQuestion(qi, { options: q.options.filter((_, j) => j !== oi) })
                    }
                  >
                    <DeleteOutlined fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
              <Box>
                <Button
                  size="small"
                  startIcon={<Add />}
                  onClick={() =>
                    updateQuestion(qi, { options: [...q.options, { text: "", isCorrect: false }] })
                  }
                >
                  {t("teach.quiz.addOption")}
                </Button>
              </Box>
            </Stack>
          ) : (
            <>
              {q.options.map((o, oi) => (
                <Stack key={oi} direction="row" sx={{ alignItems: "center", gap: 1 }}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={o.isCorrect}
                        onChange={(e) => setOption(qi, oi, { isCorrect: e.target.checked })}
                      />
                    }
                    label=""
                    sx={{ m: 0 }}
                  />
                  <ModernTextField
                    value={o.text}
                    onChange={(e) => setOption(qi, oi, { text: e.target.value })}
                    placeholder={t("teach.quiz.optionPlaceholder", { number: oi + 1 })}
                    required
                    fullWidth
                    size="small"
                    kind="textarea"
                    minRows={1}
                  />
                  <IconButton
                    size="small"
                    color="error"
                    disabled={q.options.length <= 2}
                    onClick={() =>
                      updateQuestion(qi, { options: q.options.filter((_, j) => j !== oi) })
                    }
                  >
                    <DeleteOutlined fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
              <Box>
                <Button
                  size="small"
                  startIcon={<Add />}
                  onClick={() =>
                    updateQuestion(qi, { options: [...q.options, { text: "", isCorrect: false }] })
                  }
                >
                  {t("teach.quiz.addOption")}
                </Button>
              </Box>
            </>
          )}

          <ModernTextField
            label={t("teach.quiz.explanation")}
            value={q.explanation}
            onChange={(e) => updateQuestion(qi, { explanation: e.target.value })}
            fullWidth
            kind="textarea"
            minRows={1}
          />
        </Stack>
      </Paper>
    );
  },
);
QuestionEditorItem.displayName = "QuestionEditorItem";

// Memoized for the same reason as BlockEditor: avoid re-rendering the quiz
// builder on every metadata keystroke in the parent lesson editor.
function QuizEditor({
  lessonId,
  videoMode = false,
  onDirtyChange,
  onStats,
  passingScore: passingScoreProp,
  onPassingScoreChange,
}: {
  lessonId: string;
  videoMode?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  /** Reports quiz stats (active question count, passing score) to the parent. */
  onStats?: (stats: { questions: number; passingScore: number }) => void;
  /**
   * Controlled passing score. When `onPassingScoreChange` is provided the score
   * is owned by the parent (the lesson editor moves it into the completion
   * criteria) and the inline passing-score input is hidden here.
   */
  passingScore?: number;
  onPassingScoreChange?: (v: number) => void;
}) {
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Passing score: internal by default, or controlled by the parent (QUIZ
  // lessons surface it in the completion-criteria section of the info drawer).
  const [internalScore, setInternalScore] = useState(70);
  const controlled = onPassingScoreChange != null;
  const passingScore = controlled ? (passingScoreProp ?? 70) : internalScore;
  const setPassingScore = (v: number) => {
    const clamped = Math.max(0, Math.min(100, v));
    if (onPassingScoreChange) onPassingScoreChange(clamped);
    else setInternalScore(clamped);
  };
  const [required, setRequired] = useState(true);
  const [questions, setQuestions] = useState<Question[]>([emptyQuestion()]);
  // Master switch (video lessons only): whether this video uses in-video
  // questions at all. QUIZ lessons are always "on" (the quiz IS the lesson).
  // Default off for video until we load an existing quiz with questions, so a
  // teacher who doesn't want questions sees an uncluttered, opt-in builder.
  const [enabled, setEnabled] = useState(!videoMode);

  const [initialData, setInitialData] = useState<{
    passingScore: number;
    required: boolean;
    enabled: boolean;
    questions: Question[];
  } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  // ─── .docx import ───────────────────────────────────────────────────────────
  // Teachers can seed the builder from a Word test. The server parses the file
  // and returns a reviewable draft; nothing is saved until the teacher hits Save.
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [warnings, setWarnings] = useState<
    { code: string; params?: Record<string, string | number> }[]
  >([]);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${lessonId}/quiz`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.quiz.loadError"));
        if (active) {
          let loadedScore = 70;
          let loadedRequired = true;
          let loadedEnabled = !videoMode;
          let loadedQuestions = [emptyQuestion()];

          if (json.data) {
            loadedScore = json.data.passingScore ?? 70;
            loadedRequired = json.data.required ?? true;
            if (videoMode) loadedEnabled = (json.data.questions?.length ?? 0) > 0;
            loadedQuestions = json.data.questions.map(
              (q: {
                prompt: string;
                type: string;
                points: number;
                explanation: string | null;
                atSeconds: number | null;
                options: Option[];
              }) => ({
                prompt: q.prompt,
                type: q.type,
                points: q.points,
                explanation: q.explanation ?? "",
                atSeconds: q.atSeconds != null ? String(q.atSeconds) : "",
                options: q.options.map((o) => ({ text: o.text, isCorrect: Boolean(o.isCorrect) })),
              }),
            );

            if (loadedQuestions.length === 0) {
              loadedQuestions = [emptyQuestion()];
            }
          }

          setPassingScore(loadedScore);
          setRequired(loadedRequired);
          if (videoMode) setEnabled(loadedEnabled);
          setQuestions(loadedQuestions);
          setInitialData({
            passingScore: loadedScore,
            required: loadedRequired,
            enabled: loadedEnabled,
            questions: loadedQuestions,
          });
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : t("teach.quiz.loadErrorShort"));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // `t` is only used in error fallbacks; refetch on lessonId only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId]);

  const isDirty = () => {
    if (!initialData) return false;

    if (videoMode) {
      const currentEnabled = enabled;
      const initialEnabled = initialData.enabled;
      if (!currentEnabled && !initialEnabled) return false;
      if (currentEnabled !== initialEnabled) return true;
    }

    if (required !== initialData.required) return true;
    if (required && passingScore !== initialData.passingScore) return true;

    if (questions.length !== initialData.questions.length) return true;

    for (let i = 0; i < questions.length; i++) {
      const q1 = questions[i];
      const q2 = initialData.questions[i];
      if (q1.prompt !== q2.prompt) return true;
      if (q1.type !== q2.type) return true;
      if (q1.points !== q2.points) return true;
      if (q1.explanation !== q2.explanation) return true;
      if (videoMode && q1.atSeconds !== q2.atSeconds) return true;

      if (q1.options.length !== q2.options.length) return true;
      for (let j = 0; j < q1.options.length; j++) {
        if (q1.options[j].text !== q2.options[j].text) return true;
        if (q1.options[j].isCorrect !== q2.options[j].isCorrect) return true;
      }
    }

    return false;
  };

  const dirty = isDirty();

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Report stats once content has loaded so the parent can show a stats bar.
  // In video mode the quiz only counts when it's enabled.
  useEffect(() => {
    if (loading || !onStats) return;
    const active = videoMode ? enabled : true;
    onStats({ questions: active ? questions.length : 0, passingScore });
  }, [loading, onStats, videoMode, enabled, questions, passingScore]);

  const updateQuestion = useCallback((qi: number, patch: Partial<Question>) => {
    setQuestions((qs) => qs.map((q, i) => (i === qi ? { ...q, ...patch } : q)));
  }, []);

  const deleteQuestion = useCallback((qi: number) => {
    setQuestions((qs) => qs.filter((_, i) => i !== qi));
  }, []);

  const setOption = useCallback((qi: number, oi: number, patch: Partial<Option>) => {
    setQuestions((qs) =>
      qs.map((q, i) => {
        if (i !== qi) return q;
        const single = q.type !== "MULTIPLE_CHOICE" && q.type !== "TRUE_FALSE";
        const options = q.options.map((o, j) => {
          if (j === oi) return { ...o, ...patch };
          // single-answer types: turning one correct unsets the others
          if (single && patch.isCorrect) return { ...o, isCorrect: false };
          return o;
        });
        return { ...q, options };
      }),
    );
  }, []);

  // True when the builder holds real content (not just the blank default), so we
  // only confirm before clobbering work the teacher has actually entered.
  const hasContent = questions.some(
    (q) => q.prompt.trim() !== "" || q.options.some((o) => o.text.trim() !== ""),
  );

  const doImport = useCallback(
    async (file: File) => {
      setImporting(true);
      setError(null);
      setWarnings([]);
      try {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch(`/api/lessons/${lessonId}/quiz/import-docx`, {
          method: "POST",
          body,
        });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.quiz.import.error"));

        const imported: Question[] = json.data.questions.map(
          (q: {
            prompt: string;
            type: string;
            points: number;
            explanation: string;
            options: Option[];
          }) => ({
            prompt: q.prompt,
            type: q.type,
            points: q.points,
            explanation: q.explanation ?? "",
            atSeconds: "",
            options: q.options.map((o) => ({ text: o.text, isCorrect: Boolean(o.isCorrect) })),
          }),
        );

        setQuestions(imported.length > 0 ? imported : [emptyQuestion()]);
        setWarnings(json.data.warnings ?? []);
        snackbar.success(t("teach.quiz.import.success", { count: imported.length }));
      } catch (e) {
        setError(e instanceof Error ? e.message : t("teach.quiz.import.error"));
      } finally {
        setImporting(false);
      }
    },
    [lessonId, snackbar, t],
  );

  const onFilePicked = (file: File | null) => {
    if (!file) return;
    if (hasContent) setPendingFile(file);
    else void doImport(file);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      // Video quiz turned off → remove any existing quiz (idempotent).
      if (videoMode && !enabled) {
        const res = await fetch(`/api/lessons/${lessonId}/quiz`, { method: "DELETE" });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.quiz.saveError"));
        snackbar.success(t("teach.quiz.removed"));
        setInitialData({
          passingScore,
          required,
          enabled: false,
          questions,
        });
        setSavedAt(new Date().toLocaleTimeString());
        return;
      }
      const res = await fetch(`/api/lessons/${lessonId}/quiz`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passingScore,
          required,
          questions: questions.map((q) => ({
            prompt: q.prompt,
            type: q.type,
            points: q.points,
            explanation: q.explanation || undefined,
            atSeconds: videoMode && q.atSeconds !== "" ? Number(q.atSeconds) : null,
            options: q.options,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.quiz.saveError"));
      snackbar.success(t("teach.quiz.saved"));
      setInitialData({
        passingScore,
        required,
        enabled: videoMode ? enabled : true,
        questions: questions.map((q) => ({
          ...q,
          options: q.options.map((o) => ({ ...o })),
        })),
      });
      setSavedAt(new Date().toLocaleTimeString());
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.quiz.saveErrorShort"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Stack spacing={2}>
      <LoadingOverlay open={saving || importing} />
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}

      {/* Master switch: opt in/out of in-video questions to declutter the UI. */}
      {videoMode ? (
        <Box>
          <FormControlLabel
            control={<Switch checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />}
            label={t("teach.quiz.useQuiz")}
          />
          {!enabled ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
              {t("teach.quiz.useQuizHintOff")}
            </Typography>
          ) : null}
        </Box>
      ) : null}

      {enabled ? (
        <>
          {/* Import-from-.docx toolbar: seed the builder from a Word test. */}
          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
            <Button
              variant="outlined"
              startIcon={<UploadFileOutlined />}
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
            >
              {importing ? t("teach.quiz.import.importing") : t("teach.quiz.import.button")}
            </Button>
            <ModernHelpTooltip
              title={t("teach.quiz.import.hint")}
              html
              ariaLabel={t("teach.quiz.import.button")}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              hidden
              onChange={(e) => {
                onFilePicked(e.target.files?.[0] ?? null);
                e.target.value = ""; // allow re-selecting the same file
              }}
            />
          </Stack>

          {warnings.length > 0 ? (
            <ModernAlert severity="warning" onClose={() => setWarnings([])}>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                {t("teach.quiz.import.warningsTitle", { count: warnings.length })}
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                {warnings.map((w, i) => (
                  <li key={i}>
                    <Typography variant="body2">
                      {t(`teach.quiz.import.warn.${w.code}`, w.params)}
                    </Typography>
                  </li>
                ))}
              </Box>
            </ModernAlert>
          ) : null}

          {videoMode ? (
            <Box>
              <FormControlLabel
                control={
                  <Switch checked={required} onChange={(e) => setRequired(e.target.checked)} />
                }
                label={t("teach.quiz.requiredToPass")}
              />
              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                {required ? t("teach.quiz.requiredHint") : t("teach.quiz.optionalHint")}
              </Typography>
            </Box>
          ) : null}

          {/* Passing score only matters when the questions gate completion.
              For QUIZ lessons it's controlled by the parent (shown in the
              completion criteria), so the inline input is hidden. */}
          {required && !controlled ? (
            <ModernTextField
              label={t("teach.quiz.passingScore")}
              type="number"
              value={passingScore}
              onChange={(e) => setPassingScore(Number(e.target.value))}
              sx={{ width: 160 }}
            />
          ) : null}

          {questions.map((q, qi) => (
            <QuestionEditorItem
              key={qi}
              q={q}
              qi={qi}
              totalQuestions={questions.length}
              videoMode={videoMode}
              updateQuestion={updateQuestion}
              deleteQuestion={deleteQuestion}
              setOption={setOption}
              t={t}
            />
          ))}

          <Box>
            <Button
              startIcon={<Add />}
              onClick={() => setQuestions((qs) => [...qs, emptyQuestion()])}
            >
              {t("teach.quiz.addQuestion")}
            </Button>
          </Box>
        </>
      ) : null}

      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          gap: 2,
          pt: 2,
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Button variant="contained" onClick={save} disabled={saving || loading || !dirty}>
          {saving ? t("common.saving") : t("teach.quiz.save")}
        </Button>
        <Typography variant="caption" color="text.secondary">
          {dirty
            ? t("editor.block.unsaved")
            : savedAt
              ? t("editor.block.savedAt", { time: savedAt })
              : t("editor.block.synced")}
        </Typography>
      </Stack>

      {/* Confirm before replacing existing questions with the imported set. */}
      <ModernDialog
        open={pendingFile !== null}
        onClose={() => setPendingFile(null)}
        title={t("teach.quiz.import.dialogTitle")}
        footer={
          <>
            <Button onClick={() => setPendingFile(null)}>{t("teach.quiz.import.cancel")}</Button>
            <Button
              variant="contained"
              color="warning"
              onClick={() => {
                const f = pendingFile;
                setPendingFile(null);
                if (f) void doImport(f);
              }}
            >
              {t("teach.quiz.import.confirm")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">
          {t("teach.quiz.import.dialogBody", { count: questions.length })}
        </Typography>
      </ModernDialog>
    </Stack>
  );
}

export default memo(QuizEditor);
