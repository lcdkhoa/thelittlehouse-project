"use client";

import { CheckCircle, Cancel, TimerOutlined } from "@mui/icons-material";
import {
  alpha,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  MenuItem,
  Paper,
  Radio,
  Stack,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import ModernAlert from "@/components/ModernAlert";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { useQuizTimer } from "@/contexts/QuizTimerContext";

interface Option {
  id: string;
  text: string;
}
interface Question {
  id: string;
  prompt: string;
  type: string;
  points: number;
  options: Option[];
}
interface Quiz {
  passingScore: number;
  questions: Question[];
  userProgress?: {
    status: string;
    score: number | null;
    completedAt: string | null;
  } | null;
}
interface QResult {
  questionId: string;
  correct: boolean;
  correctOptionIds: string[];
  explanation: string | null;
}
interface SubmitResult {
  score: number;
  passed: boolean;
  passingScore: number;
  results: QResult[];
}

export default function QuizRunner({
  lessonId,
  isAuthenticated,
  preview,
  status,
  durationMinutes,
}: {
  lessonId: string;
  isAuthenticated: boolean;
  preview: boolean;
  status?: string;
  durationMinutes?: number | null;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    isActive,
    isStarted,
    remainingSeconds,
    initTimer,
    startTimer,
    stopTimer,
    registerSubmit,
  } = useQuizTimer();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/quiz`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("courses.quiz.loadError"));
      setQuiz(json.data);

      if (json.data?.userProgress?.status === "COMPLETED") {
        setResult({
          score: json.data.userProgress.score ?? 0,
          passed: true,
          passingScore: json.data.passingScore,
          results: [],
        });
      } else if (status === "COMPLETED" && json.data) {
        setResult({
          score: 100,
          passed: true,
          passingScore: json.data.passingScore,
          results: [],
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("courses.quiz.loadErrorShort"));
    } finally {
      setLoading(false);
    }
  }, [lessonId, t, status]);

  useEffect(() => {
    load();
  }, [load]);

  const select = (q: Question, optionId: string) => {
    setAnswers((prev) => {
      const current = prev[q.id] ?? [];
      let updated;
      if (q.type === "MULTIPLE_CHOICE") {
        updated = {
          ...prev,
          [q.id]: current.includes(optionId)
            ? current.filter((x) => x !== optionId)
            : [...current, optionId],
        };
      } else {
        updated = { ...prev, [q.id]: [optionId] };
      }

      if (isActive) {
        localStorage.setItem(`quiz_answers_${lessonId}`, JSON.stringify(updated));
      }

      return updated;
    });
  };

  const submit = useCallback(
    async (currentAnswers = answers, force = false) => {
      // Skip client-side validation when timer auto-submits (force=true)
      if (!force && quiz) {
        for (const q of quiz.questions) {
          const selected = currentAnswers[q.id] ?? [];
          if (q.type === "TRUE_FALSE") {
            const allAnswered = q.options.every(
              (o) => selected.includes(o.id) || selected.includes(o.id + ":false"),
            );
            if (!allAnswered) {
              setError(t("courses.quiz.unansweredTrueFalseError"));
              return;
            }
          } else {
            if (selected.length === 0) {
              setError(t("courses.quiz.unansweredError"));
              return;
            }
          }
        }
      }

      setSubmitting(true);
      setError(null);
      stopTimer();
      try {
        const cleanedAnswers: Record<string, string[]> = {};
        for (const [qid, opts] of Object.entries(currentAnswers)) {
          cleanedAnswers[qid] = opts.filter((opt) => !opt.endsWith(":false"));
        }

        // Preview: grade on the server but don't persist (no progress recorded).
        const res = await fetch(
          `/api/lessons/${lessonId}/quiz/submit${preview ? "?preview=1" : ""}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ answers: cleanedAnswers }),
          },
        );
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("courses.quiz.submitError"));
        setResult(json.data);
        if (!preview) router.refresh(); // reflect completion in the rail/progress
      } catch (e) {
        setError(e instanceof Error ? e.message : t("courses.quiz.submitErrorShort"));
      } finally {
        setSubmitting(false);
      }
    },
    [lessonId, preview, answers, t, router, stopTimer, quiz],
  );

  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);

  const retake = () => {
    setResult(null);
    setAnswers({});
    stopTimer();
    initTimer(lessonId, durationMinutes ?? 0, false);
  };

  // Sync with QuizTimerContext
  useEffect(() => {
    if (quiz) {
      initTimer(
        lessonId,
        durationMinutes ?? 0,
        status === "COMPLETED" || quiz.userProgress?.status === "COMPLETED",
      );
    }
  }, [lessonId, durationMinutes, status, quiz, initTimer]);

  // Register submit function to context for auto-submission
  useEffect(() => {
    // submit signature matches context's force-aware type
    registerSubmit(submit);
  }, [submit, registerSubmit]);

  // Restore saved answers from localStorage on mount/lesson change
  useEffect(() => {
    if (isAuthenticated) {
      const storedAnswersStr = localStorage.getItem(`quiz_answers_${lessonId}`);
      if (storedAnswersStr) {
        try {
          setAnswers(JSON.parse(storedAnswersStr));
        } catch (e) {
          console.error(e);
        }
      }
    } else {
      setAnswers({});
    }
  }, [lessonId, isAuthenticated]);

  const handleStart = () => {
    startTimer();
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!quiz) return <ModernAlert severity="info">{t("courses.quiz.noQuestions")}</ModernAlert>;

  const resultFor = (qid: string) => result?.results.find((r) => r.questionId === qid);

  return (
    <Stack spacing={2}>
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
      {!isAuthenticated ? (
        <ModernAlert severity="info">{t("courses.quiz.signInToTake")}</ModernAlert>
      ) : null}

      {result ? (
        <ModernAlert severity={result.passed ? "success" : "warning"}>
          {t("courses.quiz.yourScore")} <b>{result.score}%</b> —{" "}
          {result.passed
            ? t("courses.quiz.passed")
            : t("courses.quiz.failed", { score: result.passingScore })}
        </ModernAlert>
      ) : null}

      {isActive && isStarted && remainingSeconds <= 0 && !result && (
        <ModernAlert severity="warning">{t("courses.quiz.timeExpired")}</ModernAlert>
      )}

      <Box
        sx={{
          position: "relative",
          ...(isActive && !isStarted
            ? {
                maxHeight: { xs: "400px", sm: "450px", md: "500px" },
                overflow: "hidden",
                borderRadius: "14px",
              }
            : {}),
        }}
      >
        {isActive && !isStarted && (
          <Paper
            elevation={0}
            sx={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 10,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              bgcolor: (theme) => alpha(theme.palette.background.paper, 0.8),
              backdropFilter: "blur(2px)",
              p: 4,
              textAlign: "center",
              borderRadius: "14px",
            }}
          >
            <Stack spacing={3} sx={{ maxWidth: 450, alignItems: "center" }}>
              <TimerOutlined sx={{ fontSize: 60, color: "primary.main" }} />
              <Typography variant="h5" sx={{ fontWeight: 600 }}>
                {t("courses.quiz.timeLimitTitle", { minutes: durationMinutes ?? 0 })}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t("courses.quiz.quizTimeLimit", { minutes: durationMinutes ?? 0 })}
              </Typography>
              <Button
                variant="contained"
                size="large"
                onClick={handleStart}
                sx={{ px: 4, py: 1.5, borderRadius: "10px", fontWeight: 600 }}
              >
                {t("courses.quiz.start")}
              </Button>
            </Stack>
          </Paper>
        )}

        <Stack
          spacing={2}
          sx={{
            filter: isActive && !isStarted ? "blur(8px)" : "none",
            pointerEvents: isActive && !isStarted ? "none" : "auto",
            userSelect: isActive && !isStarted ? "none" : "auto",
            transition: "filter 0.3s ease",
          }}
        >
          {quiz.questions.map((q, qi) => {
            const r = resultFor(q.id);
            const selected = answers[q.id] ?? [];
            return (
              <Paper key={q.id} variant="outlined" sx={{ p: 2, borderRadius: "14px" }}>
                <Stack direction="row" sx={{ gap: 1, mb: 1 }}>
                  <Typography variant="body1" sx={{ flex: 1, fontWeight: 600, fontSize: { xs: "0.9375rem", sm: "1rem", md: "1.0625rem" } }}>
                    {qi + 1}. {q.prompt}
                  </Typography>
                  {r ? (
                    <Chip
                      size="small"
                      color={r.correct ? "success" : "error"}
                      icon={r.correct ? <CheckCircle /> : <Cancel />}
                      label={r.correct ? t("courses.quiz.correct") : t("courses.quiz.incorrect")}
                    />
                  ) : null}
                </Stack>
                <Stack>
                  {q.type === "TRUE_FALSE" ? (
                    <Stack spacing={2} sx={{ mt: 1 }}>
                      {q.options.map((o) => {
                        const isAnswerKeyTrue = r?.correctOptionIds.includes(o.id);
                        let currentValue = "";
                        if (selected.includes(o.id)) {
                          currentValue = "true";
                        } else if (selected.includes(o.id + ":false")) {
                          currentValue = "false";
                        }

                        const isSubCorrect = r ? (
                          (currentValue === "true" && isAnswerKeyTrue) ||
                          (currentValue === "false" && !isAnswerKeyTrue)
                        ) : null;

                        return (
                          <Stack
                            key={o.id}
                            direction={{ xs: "column", sm: "row" }}
                            sx={{
                              justifyContent: "space-between",
                              alignItems: { xs: "stretch", sm: "center" },
                              gap: { xs: 1, sm: 2 },
                              py: 1,
                              borderBottom: "1px dashed",
                              borderColor: "divider",
                            }}
                          >
                            <Box sx={{ flex: 1 }}>
                              <Typography variant="body2" sx={{ fontSize: { xs: "0.875rem", sm: "0.9375rem", md: "1rem" } }}>{o.text}</Typography>
                              {r ? (
                                <Typography
                                  variant="caption"
                                  sx={{
                                    fontWeight: 600,
                                    color: isSubCorrect ? "success.main" : "error.main",
                                    display: "block",
                                    mt: 0.5,
                                  }}
                                >
                                  {isSubCorrect
                                    ? "✓"
                                    : `✗ (Đáp án đúng: ${isAnswerKeyTrue ? t("courses.quiz.true") : t("courses.quiz.false")})`}
                                </Typography>
                              ) : null}
                            </Box>
                            <ModernTextField
                              select
                              value={currentValue}
                              disabled={!!result || !isAuthenticated}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAnswers((prev) => {
                                  const cur = prev[q.id] ?? [];
                                  const filtered = cur.filter(
                                    (x) => x !== o.id && x !== o.id + ":false"
                                  );
                                  if (val === "true") {
                                    filtered.push(o.id);
                                  } else if (val === "false") {
                                    filtered.push(o.id + ":false");
                                  }
                                  const updated = { ...prev, [q.id]: filtered };
                                  if (isActive) {
                                    localStorage.setItem(
                                      `quiz_answers_${lessonId}`,
                                      JSON.stringify(updated)
                                    );
                                  }
                                  return updated;
                                });
                              }}
                              sx={{ minWidth: 120 }}
                              size="small"
                              slotProps={{
                                select: {
                                  displayEmpty: true,
                                  renderValue: (val) => {
                                    if (!val) {
                                      return (
                                        <span style={{ opacity: 0.5 }}>
                                          {t("courses.quiz.selectPlaceholder")}
                                        </span>
                                      );
                                    }
                                    return val === "true"
                                      ? t("courses.quiz.true")
                                      : t("courses.quiz.false");
                                  },
                                },
                              }}
                            >
                              <MenuItem value="">{t("courses.quiz.selectPlaceholder")}</MenuItem>
                              <MenuItem value="true">{t("courses.quiz.true")}</MenuItem>
                              <MenuItem value="false">{t("courses.quiz.false")}</MenuItem>
                            </ModernTextField>
                          </Stack>
                        );
                      })}
                    </Stack>
                  ) : (
                    q.options.map((o) => {
                      const checked = selected.includes(o.id);
                      const isAnswerKey = r?.correctOptionIds.includes(o.id);
                      return (
                        <FormControlLabel
                          key={o.id}
                          control={
                            q.type === "MULTIPLE_CHOICE" ? (
                              <Checkbox
                                checked={checked}
                                disabled={!!result || !isAuthenticated}
                                onChange={() => select(q, o.id)}
                              />
                            ) : (
                              <Radio
                                checked={checked}
                                disabled={!!result || !isAuthenticated}
                                onChange={() => select(q, o.id)}
                              />
                            )
                          }
                          label={o.text}
                          sx={{
                            "& .MuiFormControlLabel-label": {
                              fontSize: { xs: "0.875rem", sm: "0.9375rem", md: "1rem" },
                              ...(isAnswerKey && {
                                fontWeight: 700,
                                color: "success.main",
                              }),
                            },
                          }}
                        />
                      );
                    })
                  )}
                </Stack>
                {r?.explanation ? (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 1, fontStyle: "italic" }}
                  >
                    {r.explanation}
                  </Typography>
                ) : null}
              </Paper>
            );
          })}
        </Stack>
      </Box>

      <Box>
        {result ? (
          <Button variant="outlined" onClick={retake} sx={{ width: { xs: "100%", sm: "auto" } }}>
            {t("courses.quiz.retake")}
          </Button>
        ) : (
          <Button
            variant="contained"
            onClick={() => submit()}
            disabled={submitting || !isAuthenticated || (isActive && !isStarted)}
            sx={{ width: { xs: "100%", sm: "auto" } }}
          >
            {submitting ? t("courses.quiz.submitting") : t("courses.quiz.submit")}
          </Button>
        )}
      </Box>
    </Stack>
  );
}
