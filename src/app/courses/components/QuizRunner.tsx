"use client";

import {
  Box,
  Checkbox,
  CircularProgress,
  Paper,
  Radio,
  Stack,
  Typography,
  Fade,
  Collapse,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import NumberBadge from "@/components/NumberBadge";
import MathText from "@/components/BlockEditor/render/MathText";
import ChartInteractive, { type ChartPartState } from "@/components/quiz/ChartInteractive";
import PieBuilder from "@/components/quiz/ChartInteractive/PieBuilder";
import QuizFieldMedia from "@/components/quiz/QuizFieldMedia";
import { CheckCircleIcon, XIcon, ClockIcon, MedalIcon, InfoIcon } from "@/components/icons";
import { radius } from "@/styles/brand.config";
import {
  encodeChartAnswerPart,
  parseChartAnswerPart,
  stripChart,
  type ChartData,
  type ChartKind,
  type PublicChartData,
} from "@/lib/chart-question";
import MatchingField from "./MatchingField";
import ClassificationField from "./ClassificationField";
import GroupField from "./GroupField";
import {
  parseClassificationAnswers,
  type PublicClassificationData,
} from "@/lib/classification-question";
import {
  groupAnswerKey,
  stripLeaf,
  type GroupChild,
  type LeafResult,
  type PublicGroupChild,
  type PublicGroupData,
} from "@/lib/group-question";
import { useRouter } from "nextjs-toploader/app";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useQuizTimer } from "@/contexts/QuizTimerContext";
import { useLimit } from "@/contexts/EntitlementContext";
import { FEATURES } from "@/configs/features";
import { apiFetch } from "@/lib/api-fetch";
import { useQuizProctor } from "@/hooks/useQuizProctor";
import type { ProctorPolicy } from "@/lib/quiz-proctor";
import PledgeOverlay from "./PledgeOverlay";

// Media on a quiz prompt/answer/pair (quiz_media, D-140).
type Media = { url: string; kind: "IMAGE" | "VIDEO" };
interface Option {
  id: string;
  text: string;
  mediaUrl?: string | null;
  mediaKind?: string | null;
}
// Type-specific payload sent by the API. For learners the answer key is stripped
// (FILL_BLANK → blankCount; MATCHING → lefts + shuffled rights, with parallel
// *Media arrays). Owner preview may receive the authoring shape (blanks/pairs)
// instead — handled by normalize below.
interface QuestionData {
  blankCount?: number;
  lefts?: string[];
  rights?: string[];
  leftsMedia?: (Media | null)[];
  rightsMedia?: (Media | null)[];
  blanks?: { accept: string[] }[];
  pairs?: { left: string; right: string; leftMedia?: Media | null; rightMedia?: Media | null }[];
  // CHART (D-141): learners get the stripped public shape; owner preview gets
  // the full authoring payload (normalized by publicChart below).
  chart?: PublicChartData | ChartData;
  // CLASSIFICATION / GROUP (D-175): learners get the stripped public shape.
  classification?: PublicClassificationData;
  group?: PublicGroupData;
}
interface Question {
  id: string;
  prompt: string;
  type: string;
  points: number;
  mediaUrl?: string | null;
  mediaKind?: string | null;
  options: Option[];
  data?: QuestionData | null;
}
interface Quiz {
  passingScore: number;
  questions: Question[];
  // Exam settings (Phase 12). Present → the learner must `start` an attempt to
  // draw the served question set, and (when timed) a countdown applies.
  timeLimitSeconds?: number | null;
  poolSize?: number | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  // Proctoring policy (D-182). null = this course is not proctored.
  proctor?: ProctorPolicy | null;
  userProgress?: {
    status: string;
    score: number | null;
    completedAt: string | null;
  } | null;
}
interface QResult {
  questionId: string;
  correct: boolean;
  earned?: number;
  points?: number;
  correctOptionIds: string[];
  correctBlanks?: string[][];
  correctPairs?: { left: string; right: string }[];
  correctChart?: {
    kind: ChartKind;
    series: { label: string; values: number[] }[];
    xLabels: string[] | null;
    tolerance: number;
  };
  // CLASSIFICATION answer key: each card's correct category.
  correctClassification?: {
    categories: { id: string; label: string }[];
    cards: { id: string; categoryId: string }[];
  };
  // GROUP: per-child grading detail.
  group?: { children: LeafResult[] };
  explanation: string | null;
}

/** Trim a points value to at most 2 decimals (matching partial credit). */
const fmtPoints = (n: number) => Math.round(n * 100) / 100;

/** Normalize the API `data` (learner-stripped or owner-preview shape) for rendering. */
function normalizeData(data: QuestionData | null | undefined) {
  const blankCount = data?.blankCount ?? data?.blanks?.length ?? 0;
  const lefts = data?.lefts ?? data?.pairs?.map((p) => p.left) ?? [];
  const rights = data?.rights ?? data?.pairs?.map((p) => p.right) ?? [];
  // Parallel media arrays (learner shape carries them explicitly; owner-preview
  // shape derives them from the authoring pairs).
  const leftsMedia = data?.leftsMedia ?? data?.pairs?.map((p) => p.leftMedia ?? null) ?? [];
  const rightsMedia = data?.rightsMedia ?? data?.pairs?.map((p) => p.rightMedia ?? null) ?? [];
  return { blankCount, lefts, rights, leftsMedia, rightsMedia };
}

/**
 * Normalize GROUP children for rendering.
 *
 * Learner path delivers `PublicGroupChild[]` (with `payload`); owner-preview
 * delivers raw `GroupChild[]` (with `data`/`options`, no `payload`).  Detect the
 * shape and convert when needed so the rest of the component always works with
 * the public shape.
 */
function normalizeGroupChildren(
  children: (PublicGroupChild | GroupChild)[] | undefined,
): PublicGroupChild[] {
  if (!children) return [];
  return children.map((c) => {
    // Already in public shape?
    if ("payload" in c && c.payload !== undefined) return c as PublicGroupChild;
    // Raw authoring shape → convert via stripLeaf.
    const raw = c as GroupChild;
    return {
      id: raw.id,
      type: raw.type,
      prompt: raw.prompt,
      points: raw.points,
      payload: stripLeaf(raw),
    };
  });
}

/** CHART data → public shape (owner preview carries the full authoring payload). */
function publicChart(data: QuestionData | null | undefined): PublicChartData | null {
  const c = data?.chart;
  if (!c) return null;
  if ("partCount" in c) return c;
  return c.series?.length ? stripChart(c) : null;
}

/** Starting parts for an untouched CHART question (mirrors `initial`). */
function initialChartParts(pub: PublicChartData): ChartPartState[] {
  const nx = pub.kind === "AREA" ? Math.max(1, pub.xLabels?.length ?? 1) : 1;
  const n = pub.partCount;
  const startVal = (i: number): number => {
    if (pub.initial === "zero") return 0;
    if (pub.kind === "BAR") return 50;
    // Equal split summing to exactly 100 (last part absorbs rounding drift).
    const base = Math.floor(10000 / n) / 100;
    return i === n - 1 ? Math.round((100 - base * (n - 1)) * 100) / 100 : base;
  };
  return Array.from({ length: n }, (_, i) => ({
    label: pub.tasks.labels ? null : (pub.fixedLabels?.[i] ?? null),
    values: pub.fixedValues?.[i] ?? Array.from({ length: nx }, () => startVal(i)),
  }));
}

/** Current CHART parts from the wire answers (falls back to the initial state). */
function chartPartsFrom(pub: PublicChartData, selected: string[]): ChartPartState[] {
  const init = initialChartParts(pub);
  if (!selected.length) return init;
  return init.map((p, i) => {
    const parsed = selected[i] != null ? parseChartAnswerPart(selected[i]) : null;
    return parsed
      ? { label: parsed.label ?? null, values: parsed.values?.length ? parsed.values : p.values }
      : p;
  });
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
  const maxAttempts = useLimit(FEATURES.QUIZ_RETRIES);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const answersRef = useRef(answers);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const [result, setResult] = useState<SubmitResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Exam mode (Phase 12): timed/pooled/shuffled quizzes ──
  // The learner must `start` an attempt to draw the served question set; owner
  // preview keeps the full-question path.
  const isExam = !!(
    quiz &&
    (quiz.timeLimitSeconds || quiz.poolSize || quiz.shuffleQuestions || quiz.shuffleOptions)
  );
  const examMode = isExam && !preview;
  const [examAttemptId, setExamAttemptId] = useState<string | null>(null);
  const [examServed, setExamServed] = useState<Question[] | null>(null);
  const [examStarting, setExamStarting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const { isActive, isStarted, isExpired, initTimer, startTimer, stopTimer, registerSubmit } =
    useQuizTimer();

  // ── Proctoring (D-182) ──
  // Armed only when the course enables it AND this is a real attempt (never in
  // owner preview). Deterrence + evidence, not prevention: it records signals and
  // makes copying cost time. It cannot stop screenshots or a second device.
  const { user } = useAuth();
  const proctorPolicy = !preview ? (quiz?.proctor ?? null) : null;
  const proctor = useQuizProctor({
    policy: proctorPolicy,
    studentName: user?.name ?? user?.email ?? "",
    studentEmail: user?.email ?? "",
  });
  // `submit` is cached in submitRef and fired by the timer's auto-submit, so read
  // the proctor through a ref rather than closing over it.
  const proctorRef = useRef(proctor);
  useEffect(() => {
    proctorRef.current = proctor;
  }, [proctor]);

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

  const select = useCallback(
    (q: Question, optionId: string, trueFalseVal?: "true" | "false" | "") => {
      setAnswers((prev) => {
        const current = prev[q.id] ?? [];
        let updated;
        if (q.type === "TRUE_FALSE") {
          const filtered = current.filter((x) => x !== optionId && x !== optionId + ":false");
          if (trueFalseVal === "true") {
            filtered.push(optionId);
          } else if (trueFalseVal === "false") {
            filtered.push(optionId + ":false");
          }
          updated = { ...prev, [q.id]: filtered };
        } else if (q.type === "MULTIPLE_CHOICE") {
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
    },
    [isActive, lessonId],
  );

  // Indexed answers for FILL_BLANK (per blank) and MATCHING (per left item):
  // answers[q.id][index] = the typed text / chosen right.
  const setIndexed = useCallback(
    (q: Question, index: number, value: string) => {
      setAnswers((prev) => {
        const current = [...(prev[q.id] ?? [])];
        while (current.length <= index) current.push("");
        current[index] = value;
        const updated = { ...prev, [q.id]: current };
        if (isActive) {
          localStorage.setItem(`quiz_answers_${lessonId}`, JSON.stringify(updated));
        }
        return updated;
      });
    },
    [isActive, lessonId],
  );

  // Replace the whole answer array stored under an arbitrary key. CHART/
  // CLASSIFICATION serialize all parts at once (key = question id); GROUP children
  // use the composite key "<qid>::<childId>".
  const setByKey = useCallback(
    (key: string, values: string[]) => {
      setAnswers((prev) => {
        const updated = { ...prev, [key]: values };
        if (isActive) {
          localStorage.setItem(`quiz_answers_${lessonId}`, JSON.stringify(updated));
        }
        return updated;
      });
    },
    [isActive, lessonId],
  );
  const setWhole = useCallback(
    (q: Question, values: string[]) => setByKey(q.id, values),
    [setByKey],
  );

  const submit = useCallback(
    async (currentAnswers = answersRef.current, force = false) => {
      // Skip client-side validation when timer auto-submits (force=true)
      const gradeQuestions = examMode ? (examServed ?? []) : (quiz?.questions ?? []);
      if (!force && quiz) {
        for (const q of gradeQuestions) {
          const selected = currentAnswers[q.id] ?? [];
          if (q.type === "TRUE_FALSE") {
            const allAnswered = q.options.every(
              (o) => selected.includes(o.id) || selected.includes(o.id + ":false"),
            );
            if (!allAnswered) {
              setError(t("courses.quiz.unansweredTrueFalseError"));
              return;
            }
          } else if (q.type === "FILL_BLANK") {
            const { blankCount } = normalizeData(q.data);
            const filled = Array.from({ length: blankCount }).every(
              (_, i) => (selected[i] ?? "").trim() !== "",
            );
            if (!filled) {
              setError(t("courses.quiz.unansweredError"));
              return;
            }
          } else if (q.type === "MATCHING") {
            const { lefts } = normalizeData(q.data);
            const allMatched = lefts.every((_, i) => (selected[i] ?? "") !== "");
            if (!allMatched) {
              setError(t("courses.quiz.unansweredError"));
              return;
            }
          } else if (q.type === "CHART") {
            // Values always carry a state; only an unfinished labels task blocks.
            const pub = publicChart(q.data);
            if (pub?.tasks.labels) {
              const parts = chartPartsFrom(pub, selected);
              if (parts.some((p) => !p.label)) {
                setError(t("courses.quiz.unansweredError"));
                return;
              }
            }
          } else if (q.type === "CLASSIFICATION") {
            const total = q.data?.classification?.cards.length ?? 0;
            if (parseClassificationAnswers(selected).size < total) {
              setError(t("courses.quiz.unansweredError"));
              return;
            }
          } else if (q.type === "GROUP") {
            const kids = normalizeGroupChildren(q.data?.group?.children);
            for (const child of kids) {
              const sub = currentAnswers[groupAnswerKey(q.id, child.id)] ?? [];
              let done = true;
              if (child.type === "FILL_BLANK") {
                const n = child.payload.blankCount ?? 0;
                done = Array.from({ length: n }).every((_, i) => (sub[i] ?? "").trim() !== "");
              } else if (child.type === "MATCHING") {
                done = (child.payload.lefts ?? []).every((_, i) => (sub[i] ?? "") !== "");
              } else if (child.type === "CLASSIFICATION") {
                const total = child.payload.classification?.cards.length ?? 0;
                done = parseClassificationAnswers(sub).size >= total;
              } else {
                done = sub.length > 0;
              }
              if (!done) {
                setError(t("courses.quiz.unansweredError"));
                return;
              }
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
        // An untouched CHART answer still IS an answer (the starting chart):
        // serialize its current parts so grading sees them.
        for (const q of gradeQuestions) {
          if (q.type !== "CHART" || (cleanedAnswers[q.id] ?? []).length > 0) continue;
          const pub = publicChart(q.data);
          if (pub) cleanedAnswers[q.id] = initialChartParts(pub).map(encodeChartAnswerPart);
        }

        // Proctoring signals ride along with the answers (D-182). The server ignores
        // them unless the course really is proctored, and recomputes `risk` itself.
        const collected = proctorPolicy ? proctorRef.current.collect() : null;

        // Preview: grade on the server but don't persist (no progress recorded).
        // apiFetch so a 403 FEATURE_LOCKED (retry limit reached) opens the modal.
        const res = await apiFetch(
          `/api/lessons/${lessonId}/quiz/submit${preview ? "?preview=1" : ""}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              answers: cleanedAnswers,
              ...(examMode && examAttemptId ? { attemptId: examAttemptId } : {}),
              ...(collected ?? {}),
            }),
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
    [
      lessonId,
      preview,
      t,
      router,
      stopTimer,
      quiz,
      examMode,
      examServed,
      examAttemptId,
      proctorPolicy,
    ],
  );

  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);

  const retake = () => {
    setResult(null);
    setAnswers({});
    if (examMode) {
      // Reset the exam so the learner re-starts (draws a fresh served set + attempt).
      setExamServed(null);
      setExamAttemptId(null);
      setSecondsLeft(null);
      return;
    }
    stopTimer();
    initTimer(lessonId, durationMinutes ?? 0, false);
  };

  // Sync with QuizTimerContext. Exam quizzes run their own countdown (driven by
  // the server's timeLimitSeconds after `start`), so disable the estimatedMinutes
  // timer for them (init 0).
  useEffect(() => {
    if (quiz) {
      initTimer(
        lessonId,
        examMode ? 0 : (durationMinutes ?? 0),
        status === "COMPLETED" || quiz.userProgress?.status === "COMPLETED",
      );
    }
  }, [lessonId, durationMinutes, status, quiz, initTimer, examMode]);

  // Exam start: draw the served set + open the attempt, then begin the countdown.
  const handleExamStart = async () => {
    setExamStarting(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/lessons/${lessonId}/quiz/start`, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("courses.quiz.submitError"));
      setExamAttemptId(json.data.attemptId);
      setExamServed(json.data.questions);
      setAnswers({});
      if (json.data.timeLimitSeconds) setSecondsLeft(json.data.timeLimitSeconds);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("courses.quiz.submitErrorShort"));
    } finally {
      setExamStarting(false);
    }
  };

  // Local exam countdown (server time wins at submit). Auto-submits at zero.
  useEffect(() => {
    if (secondsLeft == null || result) return;
    if (secondsLeft <= 0) {
      void submitRef.current(answersRef.current, true);
      return;
    }
    const id = setTimeout(() => setSecondsLeft((s) => (s == null ? s : s - 1)), 1000);
    return () => clearTimeout(id);
  }, [secondsLeft, result]);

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
  const displayQuestions = examMode ? (examServed ?? []) : quiz.questions;
  const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  // Exam gate: a learner must start the attempt before seeing the served set.
  const showExamGate = examMode && !examServed && !result;

  return (
    <Stack spacing={2}>
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
      {!isAuthenticated ? (
        <ModernAlert severity="info">{t("courses.quiz.signInToTake")}</ModernAlert>
      ) : null}

      {/* Learners must be TOLD they are being recorded. Not optional (D-182). */}
      {proctorPolicy && !result ? (
        <ModernAlert severity="info">{t("courses.quiz.proctor.notice")}</ModernAlert>
      ) : null}

      {/* Exam countdown chip (server time wins at submit). */}
      {examMode && examServed && !result && secondsLeft != null ? (
        <ModernChip
          tone={secondsLeft <= 30 ? "error" : "warning"}
          icon={<ClockIcon size={15} />}
          label={t("courses.quiz.timeRemaining", { time: fmtTime(secondsLeft) })}
          sx={{ alignSelf: "flex-start" }}
        />
      ) : null}

      {/* Exam start gate — draws the served question set on start. */}
      {showExamGate && isAuthenticated ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: "center", borderRadius: "14px" }}>
          <Stack spacing={3} sx={{ maxWidth: 460, mx: "auto", alignItems: "center" }}>
            <GateTile icon={<ClockIcon size={28} />} />
            <Typography variant="h5">
              {quiz.timeLimitSeconds
                ? t("courses.quiz.timeLimitTitle", {
                    minutes: Math.round(quiz.timeLimitSeconds / 60),
                  })
                : t("courses.quiz.examStartTitle")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {quiz.timeLimitSeconds
                ? t("courses.quiz.quizTimeLimit", {
                    minutes: Math.round(quiz.timeLimitSeconds / 60),
                  })
                : t("courses.quiz.examStartBody")}
            </Typography>
            <ModernButton size="large" onClick={handleExamStart} disabled={examStarting}>
              {examStarting ? t("courses.quiz.submitting") : t("courses.quiz.start")}
            </ModernButton>
          </Stack>
        </Paper>
      ) : null}

      <Collapse in={!!result} timeout={400}>
        {result && (
          <Box
            sx={{
              p: 2.5,
              borderRadius: "18px",
              border: "1px solid",
              borderColor: result.passed ? "success.main" : "warning.main",
              background: (theme) => {
                const p = (theme.vars || theme).palette;
                const tone = result.passed ? p.success : p.warning;
                return `linear-gradient(135deg, rgba(${tone.mainChannel} / 0.22), ${p.background.paper})`;
              },
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              alignItems: { xs: "stretch", sm: "center" },
              gap: 2,
            }}
          >
            <Box
              sx={{
                display: "grid",
                placeItems: "center",
                width: 52,
                height: 52,
                borderRadius: "14px",
                bgcolor: result.passed ? "success.main" : "warning.main",
                color: result.passed ? "success.contrastText" : "warning.contrastText",
                flexShrink: 0,
              }}
            >
              {result.passed ? <MedalIcon size={28} /> : <InfoIcon size={28} />}
            </Box>
            <Box sx={{ flex: 1 }}>
              <Typography
                component="p"
                sx={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: result.passed ? "success.dark" : "warning.dark",
                  mb: 0.25,
                }}
              >
                {t("courses.quiz.yourScore")}
              </Typography>
              <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, flexWrap: "wrap" }}>
                <Typography
                  component="span"
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: "2rem",
                    lineHeight: 1,
                    fontVariantNumeric: "tabular-nums",
                    color: result.passed ? "success.dark" : "warning.dark",
                  }}
                >
                  {result.score}%
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {result.passed
                    ? t("courses.quiz.passed")
                    : t("courses.quiz.failed", { score: result.passingScore })}
                </Typography>
              </Stack>
            </Box>
          </Box>
        )}
      </Collapse>

      {isActive && isStarted && isExpired && !result && (
        <ModernAlert severity="warning">{t("courses.quiz.timeExpired")}</ModernAlert>
      )}

      <Box
        // Proctoring listens for copy/cut/paste inside the question area only
        // (D-182) — copying the page chrome isn't interesting.
        ref={proctor.containerRef}
        sx={{
          position: "relative",
          display: showExamGate ? "none" : "block",
          ...(isActive && !isStarted
            ? {
                // Fixed height so the "start" overlay (title + text + button)
                // always fits, even when the quiz behind it is short.
                minHeight: { xs: "440px", sm: "470px", md: "500px" },
                maxHeight: { xs: "440px", sm: "470px", md: "500px" },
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
              bgcolor: (theme) =>
                `rgba(${(theme.vars || theme).palette.background.paperChannel} / 0.8)`,
              backdropFilter: "blur(2px)",
              p: 4,
              textAlign: "center",
              borderRadius: "14px",
            }}
          >
            <Stack spacing={3} sx={{ maxWidth: 450, alignItems: "center" }}>
              <GateTile icon={<ClockIcon size={28} />} />
              <Typography variant="h5">
                {t("courses.quiz.timeLimitTitle", { minutes: durationMinutes ?? 0 })}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t("courses.quiz.quizTimeLimit", { minutes: durationMinutes ?? 0 })}
              </Typography>
              <ModernButton size="large" onClick={handleStart}>
                {t("courses.quiz.start")}
              </ModernButton>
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
          {displayQuestions.map((q, qi) => {
            const r = resultFor(q.id);
            const selected = answers[q.id] ?? EMPTY_ANSWERS;
            const item = (
              <QuizQuestionItem
                q={q}
                qi={qi}
                selected={selected}
                r={r}
                disabled={!!result || !isAuthenticated || submitting}
                select={select}
                setIndexed={setIndexed}
                setWhole={setWhole}
                setByKey={setByKey}
                answers={answers}
                t={t}
                result={result}
              />
            );
            // All questions render on one page, so "which question am I on" is
            // whichever the learner last engaged with — by click or by keyboard.
            return proctorPolicy ? (
              <Box
                key={q.id}
                onFocusCapture={() => proctor.setActiveQuestion(q.id)}
                onPointerDownCapture={() => proctor.setActiveQuestion(q.id)}
              >
                {item}
              </Box>
            ) : (
              <React.Fragment key={q.id}>{item}</React.Fragment>
            );
          })}
        </Stack>
      </Box>

      {proctorPolicy ? (
        <PledgeOverlay
          open={proctor.pledgeRequired}
          pledgeText={proctorPolicy.pledgeText}
          onSubmit={proctor.submitPledge}
        />
      ) : null}

      {!showExamGate ? (
        <Box>
          {result ? (
            <ModernButton
              buttonVariant="secondary"
              onClick={retake}
              sx={{ width: { xs: "100%", sm: "auto" } }}
            >
              {t("courses.quiz.retake")}
            </ModernButton>
          ) : (
            <Stack spacing={0.5} sx={{ alignItems: { xs: "stretch", sm: "flex-end" } }}>
              <ModernButton
                onClick={() => submit()}
                disabled={submitting || !isAuthenticated || (isActive && !isStarted)}
                sx={{ width: { xs: "100%", sm: "auto" } }}
              >
                {submitting ? t("courses.quiz.submitting") : t("courses.quiz.submit")}
              </ModernButton>
              {!preview && maxAttempts > 0 && maxAttempts < 999 && (
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  {t("courses.quiz.maxAttempts", { n: maxAttempts })}
                </Typography>
              )}
            </Stack>
          )}
        </Box>
      ) : null}
    </Stack>
  );
}

const EMPTY_ANSWERS: string[] = [];

/** The soft-tinted lake tile fronting a quiz start / exam-start gate. */
function GateTile({ icon }: { icon: React.ReactNode }) {
  return (
    <Box
      sx={{
        display: "grid",
        placeItems: "center",
        width: 56,
        height: 56,
        borderRadius: "16px",
        bgcolor: "info.50",
        color: "info.main",
      }}
    >
      {icon}
    </Box>
  );
}

/** An inline fill-in blank: a small "(n)" marker + an underline text input that
 *  grows with its content. Colours green/red once results are in. */
function InlineBlank({
  n,
  value,
  disabled,
  state,
  onChange,
}: {
  n: number;
  value: string;
  disabled: boolean;
  state?: "correct" | "wrong";
  onChange: (v: string) => void;
}) {
  const borderColor =
    state === "correct" ? "success.main" : state === "wrong" ? "error.main" : "primary.main";
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "baseline",
        gap: 0.25,
        mx: 0.5,
        whiteSpace: "nowrap",
      }}
    >
      <Box
        component="span"
        sx={{ fontSize: "0.62em", fontWeight: 700, color: "primary.main", lineHeight: 1 }}
      >
        ({n})
      </Box>
      <Box
        component="input"
        type="text"
        value={value}
        disabled={disabled}
        aria-label={`blank ${n}`}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        sx={{
          font: "inherit",
          fontWeight: 400,
          textAlign: "center",
          // Short underline by default; grows modestly with the typed answer.
          width: `${Math.min(20, Math.max(4, value.length + 1))}ch`,
          border: "none",
          borderBottom: "2px solid",
          borderColor,
          bgcolor: "transparent",
          outline: "none",
          color: "text.primary",
          WebkitTextFillColor: "currentColor",
          px: 0.5,
          // Lift the underline closer to the text baseline.
          transform: "translateY(-3px)",
          "&:focus": { borderColor: "primary.dark" },
        }}
      />
    </Box>
  );
}

// QuizQuestionItem memoized component
const QuizQuestionItem = React.memo(function QuizQuestionItem({
  q,
  qi,
  selected,
  r,
  disabled,
  select,
  setIndexed,
  setWhole,
  setByKey,
  answers,
  t,
  result,
}: {
  q: Question;
  qi: number;
  selected: string[];
  r: QResult | undefined;
  disabled: boolean;
  select: (q: Question, optionId: string, trueFalseVal?: "true" | "false" | "") => void;
  setIndexed: (q: Question, index: number, value: string) => void;
  setWhole: (q: Question, values: string[]) => void;
  setByKey: (key: string, values: string[]) => void;
  answers: Record<string, string[]>;
  t: (key: string, values?: Record<string, string | number>) => string;
  result: SubmitResult | null;
}) {
  const { blankCount, lefts, rights, leftsMedia, rightsMedia } = normalizeData(q.data);
  // Fill-in-the-blank: when the prompt contains <n> markers, render the sentence
  // inline with the blanks in place (e.g. "… <1> …" → "… ⁽¹⁾____ …").
  const hasInlineBlanks = q.type === "FILL_BLANK" && /<\d+>/.test(q.prompt);
  const fillParts = () =>
    q.prompt.split(/(<\d+>)/g).map((part, idx) => {
      const m = part.match(/^<(\d+)>$/);
      if (!m) return <MathText key={idx} text={part} />;
      const n = Number(m[1]);
      const bi = n - 1;
      const val = selected[bi] ?? "";
      const accepted = r?.correctBlanks?.[bi];
      const state: "correct" | "wrong" | undefined = accepted
        ? accepted.some((a) => a.trim().toLowerCase() === val.trim().toLowerCase())
          ? "correct"
          : "wrong"
        : undefined;
      return (
        <InlineBlank
          key={idx}
          n={n}
          value={val}
          disabled={disabled}
          state={state}
          onChange={(v) => setIndexed(q, bi, v)}
        />
      );
    });

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: "14px" }}>
      <Stack direction="row" sx={{ gap: 1.5, mb: 1, alignItems: "flex-start" }}>
        <NumberBadge n={qi + 1} sx={{ mt: 0.25 }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {/* Editorial eyebrow: question type · points (earned/total after grading). */}
          <Typography
            component="p"
            sx={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "primary.main",
              mb: 0.5,
            }}
          >
            {t(`teach.quiz.types.${q.type}`)} ·{" "}
            {r ? `${fmtPoints(r.earned ?? 0)}/${r.points ?? q.points}` : q.points}{" "}
            {t("courses.quiz.points")}
          </Typography>
          <Typography
            component="div"
            variant="body1"
            sx={{
              fontWeight: 600,
              fontSize: { xs: "0.9375rem", sm: "1rem", md: "1.0625rem" },
              ...(hasInlineBlanks ? { lineHeight: 2 } : {}),
            }}
          >
            {hasInlineBlanks ? fillParts() : <MathText text={q.prompt} />}
          </Typography>
        </Box>
        {r ? (
          <Fade in={!!result} timeout={500}>
            <Box sx={{ flexShrink: 0, display: "inline-flex" }}>
              <ModernChip
                tone={r.correct ? "success" : "error"}
                icon={r.correct ? <CheckCircleIcon size={15} /> : <XIcon size={15} />}
                label={r.correct ? t("courses.quiz.correct") : t("courses.quiz.incorrect")}
              />
            </Box>
          </Fade>
        ) : null}
      </Stack>
      {/* Prompt media (image/video), shown under the question text. */}
      <QuizFieldMedia media={{ mediaUrl: q.mediaUrl, mediaKind: q.mediaKind }} />
      {/* spacing only takes effect for MULTIPLE_CHOICE/SINGLE_CHOICE, whose
          option cards map in as this Stack's direct children; every other
          branch renders a single (already-spaced) child, so it's unaffected. */}
      <Stack spacing={1.25}>
        {q.type === "FILL_BLANK" ? (
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            {/* Fallback (no <n> markers): stacked, numbered inputs below. */}
            {!hasInlineBlanks
              ? Array.from({ length: blankCount }).map((_, bi) => (
                  <Stack key={bi} direction="row" sx={{ alignItems: "center", gap: 1 }}>
                    <Typography variant="body2" sx={{ minWidth: 88, color: "text.secondary" }}>
                      {t("courses.quiz.blankLabel", { number: bi + 1 })}
                    </Typography>
                    <ModernTextField
                      value={selected[bi] ?? ""}
                      disabled={disabled}
                      onChange={(e) => setIndexed(q, bi, e.target.value)}
                      placeholder={t("courses.quiz.fillPlaceholder")}
                      size="small"
                      fullWidth
                    />
                  </Stack>
                ))
              : null}
          </Stack>
        ) : q.type === "MATCHING" ? (
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            <MatchingField
              lefts={lefts}
              rights={rights}
              leftsMedia={leftsMedia}
              rightsMedia={rightsMedia}
              value={selected}
              disabled={disabled}
              onSet={(li, val) => setIndexed(q, li, val)}
              correctPairs={r?.correctPairs}
            />
          </Stack>
        ) : q.type === "CHART" ? (
          <Box sx={{ mt: 1 }}>
            {(() => {
              const pub = publicChart(q.data);
              if (!pub) return null;
              // Mockup "pie builder": PIE + both tasks → slider/dropdown layout with a
              // student-chosen slice count and no forced total. Every other config
              // keeps the shared ChartInteractive widget.
              if (pub.kind === "PIE" && pub.tasks.values && pub.tasks.labels) {
                const chips = pub.labelChips ?? [];
                const parts: ChartPartState[] = selected.length
                  ? selected.map((s) => {
                      const p = parseChartAnswerPart(s);
                      return {
                        label: p?.label ?? null,
                        values: p?.values?.length ? p.values : [0],
                      };
                    })
                  : initialChartParts(pub);
                return (
                  <PieBuilder
                    parts={parts}
                    title={pub.title}
                    labelChips={chips}
                    step={pub.step}
                    minParts={2}
                    maxParts={Math.max(2, Math.min(12, Math.max(pub.partCount, chips.length)))}
                    review={!!r}
                    tolerance={r?.correctChart?.tolerance ?? 2}
                    expected={r?.correctChart?.series ?? null}
                    disabled={disabled}
                    onChange={(next) => setWhole(q, next.map(encodeChartAnswerPart))}
                  />
                );
              }
              const parts = chartPartsFrom(pub, selected);
              return (
                <ChartInteractive
                  mode={r ? "review" : "answer"}
                  kind={pub.kind}
                  title={pub.title}
                  tasks={pub.tasks}
                  step={pub.step}
                  tolerance={r?.correctChart?.tolerance ?? 2}
                  xLabels={pub.xLabels}
                  axis={pub.axis}
                  parts={parts}
                  labelChips={pub.labelChips}
                  expected={r?.correctChart?.series ?? null}
                  disabled={disabled}
                  onChange={(next) => setWhole(q, next.map(encodeChartAnswerPart))}
                />
              );
            })()}
          </Box>
        ) : q.type === "CLASSIFICATION" ? (
          q.data?.classification ? (
            <ClassificationField
              categories={q.data.classification.categories}
              cards={q.data.classification.cards}
              value={selected}
              disabled={disabled}
              onChange={(vals) => setWhole(q, vals)}
              correctCards={r?.correctClassification?.cards ?? null}
              t={t}
            />
          ) : null
        ) : q.type === "GROUP" ? (
          q.data?.group ? (
            <GroupField
              groupId={q.id}
              stimulus={q.data.group.stimulus}
              childrenList={normalizeGroupChildren(q.data.group.children)}
              answers={answers}
              disabled={disabled}
              setByKey={setByKey}
              childResults={r?.group?.children ?? null}
              t={t}
            />
          ) : null
        ) : q.type === "TRUE_FALSE" ? (
          <Stack spacing={2} sx={{ mt: 1 }}>
            {q.options.map((o) => {
              const isAnswerKeyTrue = r?.correctOptionIds.includes(o.id);
              let currentValue = "";
              if (selected.includes(o.id)) {
                currentValue = "true";
              } else if (selected.includes(o.id + ":false")) {
                currentValue = "false";
              }

              const isSubCorrect = r
                ? (currentValue === "true" && isAnswerKeyTrue) ||
                  (currentValue === "false" && !isAnswerKeyTrue)
                : null;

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
                    <Typography
                      variant="body2"
                      sx={{ fontSize: { xs: "0.875rem", sm: "0.9375rem", md: "1rem" } }}
                    >
                      <MathText text={o.text} />
                    </Typography>
                    <QuizFieldMedia
                      media={{ mediaUrl: o.mediaUrl, mediaKind: o.mediaKind }}
                      maxHeight={160}
                    />
                    {r ? (
                      <Fade in={!!result} timeout={500}>
                        <Typography
                          variant="caption"
                          sx={{
                            fontWeight: 600,
                            color: isSubCorrect ? "success.main" : "error.main",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 0.25,
                            mt: 0.5,
                          }}
                        >
                          {isSubCorrect ? <CheckCircleIcon size={15} /> : <XIcon size={15} />}
                          {isSubCorrect ? t("courses.quiz.accurate") : t("courses.quiz.inaccurate")}
                        </Typography>
                      </Fade>
                    ) : null}
                  </Box>
                  <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                    {(["true", "false"] as const).map((val) => {
                      const isSelected = currentValue === val;
                      const pickState =
                        r && isSelected ? (isSubCorrect ? "correct" : "wrong") : undefined;
                      return (
                        <Box
                          key={val}
                          component="label"
                          sx={(theme) => {
                            const p = (theme.vars || theme).palette;
                            const edge =
                              pickState === "correct"
                                ? p.success.main
                                : pickState === "wrong"
                                  ? p.error.main
                                  : isSelected
                                    ? p.primary.main
                                    : p.divider;
                            const tint =
                              pickState === "correct"
                                ? `rgba(${p.success.mainChannel} / 0.08)`
                                : pickState === "wrong"
                                  ? `rgba(${p.error.mainChannel} / 0.08)`
                                  : isSelected
                                    ? `rgba(${p.primary.mainChannel} / 0.06)`
                                    : "transparent";
                            return {
                              display: "flex",
                              alignItems: "center",
                              gap: 0.5,
                              px: 1.25,
                              py: 0.75,
                              minWidth: 84,
                              justifyContent: "center",
                              border: "1.5px solid",
                              borderColor: edge,
                              borderRadius: `${radius.sm}px`,
                              bgcolor: tint,
                              cursor: disabled ? "default" : "pointer",
                              transition: "border-color 0.15s ease, background-color 0.15s ease",
                              "&:hover":
                                disabled || pickState || isSelected
                                  ? undefined
                                  : { bgcolor: "action.hover", borderColor: p.text.disabled },
                            };
                          }}
                        >
                          <Radio
                            checked={isSelected}
                            disabled={disabled}
                            onChange={() => select(q, o.id, val)}
                            name={`tf-${o.id}`}
                            sx={{ p: 0 }}
                          />
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: 600,
                              ...(pickState && {
                                color: pickState === "correct" ? "success.main" : "error.main",
                              }),
                            }}
                          >
                            {val === "true" ? t("courses.quiz.true") : t("courses.quiz.false")}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Stack>
                </Stack>
              );
            })}
          </Stack>
        ) : (
          q.options.map((o) => {
            const checked = selected.includes(o.id);
            // After grading, mark the learner's OWN picks right/wrong — without
            // revealing the answer key (un-picked options stay neutral).
            const pickState =
              r && checked ? (r.correctOptionIds.includes(o.id) ? "correct" : "wrong") : undefined;
            // Clickable "card" option (Playful-Editorial §6): the whole card is
            // the click target (wrapped in <label>) so the native Radio/Checkbox
            // still drives keyboard + AT selection. Selected/graded state paints
            // the border + a soft tint; the reveal check self-draws.
            return (
              <Box
                key={o.id}
                component="label"
                sx={(theme) => {
                  const p = (theme.vars || theme).palette;
                  const edge =
                    pickState === "correct"
                      ? p.success.main
                      : pickState === "wrong"
                        ? p.error.main
                        : checked
                          ? p.primary.main
                          : p.divider;
                  const tint =
                    pickState === "correct"
                      ? `rgba(${p.success.mainChannel} / 0.08)`
                      : pickState === "wrong"
                        ? `rgba(${p.error.mainChannel} / 0.08)`
                        : checked
                          ? `rgba(${p.primary.mainChannel} / 0.06)`
                          : "transparent";
                  return {
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    p: 1.25,
                    border: "1.5px solid",
                    borderColor: edge,
                    borderRadius: `${radius.sm}px`,
                    bgcolor: tint,
                    cursor: disabled ? "default" : "pointer",
                    transition: "border-color 0.15s ease, background-color 0.15s ease",
                    "&:hover":
                      disabled || pickState || checked
                        ? undefined
                        : { bgcolor: "action.hover", borderColor: p.text.disabled },
                  };
                }}
              >
                {q.type === "MULTIPLE_CHOICE" ? (
                  <Checkbox
                    checked={checked}
                    disabled={disabled}
                    onChange={() => select(q, o.id)}
                    sx={{ p: 0 }}
                  />
                ) : (
                  <Radio
                    checked={checked}
                    disabled={disabled}
                    onChange={() => select(q, o.id)}
                    sx={{ p: 0 }}
                  />
                )}
                <Box
                  sx={{
                    flex: 1,
                    fontSize: { xs: "0.875rem", sm: "0.9375rem", md: "1rem" },
                    ...(pickState && {
                      fontWeight: 600,
                      color: pickState === "correct" ? "success.main" : "error.main",
                    }),
                  }}
                >
                  <MathText text={o.text} />
                  <QuizFieldMedia
                    media={{ mediaUrl: o.mediaUrl, mediaKind: o.mediaKind }}
                    maxHeight={160}
                  />
                </Box>
                {pickState === "correct" ? (
                  <CheckCircleIcon size={18} animate="draw" sx={{ color: "success.main" }} />
                ) : pickState === "wrong" ? (
                  <XIcon size={18} sx={{ color: "error.main" }} />
                ) : null}
              </Box>
            );
          })
        )}
      </Stack>
      <Collapse in={!!result} timeout={500}>
        {r?.explanation ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1, fontStyle: "italic" }}>
            <MathText text={r.explanation} />
          </Typography>
        ) : null}
      </Collapse>
    </Paper>
  );
});
