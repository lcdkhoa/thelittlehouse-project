"use client";

import { CheckCircle, Cancel } from "@mui/icons-material";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  Paper,
  Radio,
  Stack,
  Typography,
} from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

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
}: {
  lessonId: string;
  isAuthenticated: boolean;
  preview: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/quiz`);
      const json = await res.json();
      if (!res.ok || !json.success)
        throw new Error(json.error ?? t("courses.quiz.loadError"));
      setQuiz(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("courses.quiz.loadErrorShort"));
    } finally {
      setLoading(false);
    }
  }, [lessonId, t]);

  useEffect(() => {
    load();
  }, [load]);

  const select = (q: Question, optionId: string) => {
    setAnswers((prev) => {
      const current = prev[q.id] ?? [];
      if (q.type === "MULTIPLE_CHOICE") {
        return {
          ...prev,
          [q.id]: current.includes(optionId)
            ? current.filter((x) => x !== optionId)
            : [...current, optionId],
        };
      }
      return { ...prev, [q.id]: [optionId] };
    });
  };

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      // Preview: grade on the server but don't persist (no progress recorded).
      const res = await fetch(
        `/api/lessons/${lessonId}/quiz/submit${preview ? "?preview=1" : ""}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers }),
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
  };

  const retake = () => {
    setResult(null);
    setAnswers({});
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!quiz)
    return <ModernAlert severity="info">{t("courses.quiz.noQuestions")}</ModernAlert>;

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

      {quiz.questions.map((q, qi) => {
        const r = resultFor(q.id);
        const selected = answers[q.id] ?? [];
        return (
          <Paper key={q.id} variant="outlined" sx={{ p: 2, borderRadius: "14px" }}>
            <Stack direction="row" sx={{ gap: 1, mb: 1 }}>
              <Typography variant="body1" sx={{ flex: 1, fontWeight: 600 }}>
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
              {q.options.map((o) => {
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
                      ...(isAnswerKey
                        ? {
                            "& .MuiFormControlLabel-label": {
                              fontWeight: 700,
                              color: "success.main",
                            },
                          }
                        : {}),
                    }}
                  />
                );
              })}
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

      <Box>
        {result ? (
          <Button variant="outlined" onClick={retake}>
            {t("courses.quiz.retake")}
          </Button>
        ) : (
          <Button variant="contained" onClick={submit} disabled={submitting || !isAuthenticated}>
            {submitting ? t("courses.quiz.submitting") : t("courses.quiz.submit")}
          </Button>
        )}
      </Box>
    </Stack>
  );
}
