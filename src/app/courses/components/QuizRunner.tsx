"use client";

import { Box, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import Link from "next/link";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { ClockIcon, MedalIcon, InfoIcon } from "@/components/icons";
import { encodeChartAnswerPart } from "@/lib/chart-question";
import QuizConfetti from "./QuizConfetti";
import QuizQuestionItem, {
  initialChartParts,
  publicChart,
  unansweredKey,
  type QResult,
  type Question,
  type SubmitResult,
} from "./QuizQuestionItem";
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
  // Attempt history for the completed-quiz review card (D-220).
  attemptsCount?: number;
  bestScore?: number | null;
  lastAttempt?: {
    id: string;
    score: number | null;
    passed: boolean | null;
    createdAt: string;
    answers: Record<string, string[]>;
    results: QResult[];
  } | null;
}
export default function QuizRunner({
  lessonId,
  isAuthenticated,
  preview,
  status,
  durationMinutes,
  nextHref,
}: {
  lessonId: string;
  isAuthenticated: boolean;
  preview: boolean;
  status?: string;
  durationMinutes?: number | null;
  /** Link to the next lesson for the completed-quiz "keep going" CTA (D-220). */
  nextHref?: string | null;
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
  // Completed-quiz review card (D-220). `reviewing` reveals the per-question review;
  // `celebrate` fires the confetti once, only on a fresh pass (never on reopen).
  const [reviewing, setReviewing] = useState(false);
  const [celebrate, setCelebrate] = useState(false);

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

  const {
    isActive,
    isStarted,
    isExpired,
    initTimer,
    startTimer,
    startExamTimer,
    stopTimer,
    registerSubmit,
  } = useQuizTimer();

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
  // `submit` is registered to the timer context and fired by its auto-submit, so
  // read the proctor through a ref rather than closing over it.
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
          // `trueFalseVal` is only ever "true"/"false" — QuizQuestionItem's
          // TRUE_FALSE radios always pass one of the two literal values from
          // (["true","false"] as const).map(...); the empty-string arm of the
          // type (falling through both checks below) is unreachable from the
          // UI (select is not exported), so the whole else-if is ignored.
          /* v8 ignore else -- unreachable: select() is only ever called with trueFalseVal "true" or "false" */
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
      let gradeQuestions: Question[];
      if (examMode) {
        // examMode only becomes true once quiz has loaded (isExam derives from
        // quiz), and handleExamStart sets examServed in the same batch that
        // arms the timer — so submit (click or the timer's own auto-fire) can
        // never run while examMode is true and examServed is still null.
        /* v8 ignore next -- unreachable: examMode implies examServed is already set */
        gradeQuestions = examServed ?? [];
      } else {
        // The Submit button only renders once `quiz` has loaded (the `!quiz`
        // early-return above gates the whole page), and the timer's auto-fire
        // always uses the submit closure captured after quiz loaded (initTimer,
        // which arms the timer, itself requires quiz truthy) — so quiz is never
        // null here either.
        /* v8 ignore next -- unreachable: submit never runs before quiz has loaded */
        gradeQuestions = quiz?.questions ?? [];
      }
      if (!force && quiz) {
        for (const q of gradeQuestions) {
          // Per-type completeness lives in unansweredKey, shared with the in-video
          // checkpoint dialog so both agree on what counts as "answered".
          const missing = unansweredKey(q, currentAnswers);
          if (missing) {
            setError(t(missing));
            return;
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
        // A fresh submission carries full per-question results, so reveal the
        // review inline right away and celebrate a pass (D-220).
        setReviewing(true);
        if (json.data.passed) setCelebrate(true);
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


  // Enter/leave the per-question review. On reopen the summary result carries no
  // per-question detail (results: []), so hydrate it from the persisted last
  // attempt (D-220); a fresh submission already has full results in state.
  const toggleReview = () => {
    if (reviewing) {
      setReviewing(false);
      return;
    }
    if ((!result || result.results.length === 0) && quiz?.lastAttempt) {
      const la = quiz.lastAttempt;
      setAnswers(la.answers);
      setResult({
        score: la.score ?? 0,
        passed: !!la.passed,
        passingScore: quiz.passingScore,
        results: la.results,
      });
    }
    setReviewing(true);
  };

  const retake = () => {
    setResult(null);
    setAnswers({});
    setReviewing(false);
    setCelebrate(false);
    if (examMode) {
      // Reset the exam so the learner re-starts (draws a fresh served set + attempt).
      // Clear the shared timer too so the header countdown resets.
      stopTimer();
      setExamServed(null);
      setExamAttemptId(null);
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
      // Drive the shared player timer (header countdown) with the server's exact
      // limit — same path the teacher preview uses. No student-only in-body clock.
      if (json.data.timeLimitSeconds) startExamTimer(lessonId, json.data.timeLimitSeconds);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("courses.quiz.submitErrorShort"));
    } finally {
      setExamStarting(false);
    }
  };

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
  // Exam gate: a learner must start the attempt before seeing the served set.
  const showExamGate = examMode && !examServed && !result;
  // Completed-quiz review card (D-220). With a result, the questions stay hidden
  // behind the summary card until the learner opts into review; taking mode always
  // shows them. Review is offered whenever per-question detail is available now (a
  // fresh submit) or can be hydrated from the persisted last attempt.
  const showQuestions = !result || reviewing;
  const canReview = reviewing || (!!result && result.results.length > 0) || !!quiz.lastAttempt;
  // The timed-quiz blur overlay below only ever renders when isActive is true
  // (isActive && !isStarted), which — per the initTimer effect — requires a
  // truthy, non-exam `durationMinutes` (duration===0 forces isActive false;
  // exam mode arms isStarted=true in the same commit as isActive, so it never
  // shows this gate). So `durationMinutes` is always set whenever this reads,
  // making the `?? 0` fallback unreachable defensive code.
  /* v8 ignore next -- unreachable: isActive implies durationMinutes is already a truthy number (see initTimer effect) */
  const gateMinutes = durationMinutes ?? 0;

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

      {/* The exam countdown renders in the player header (PlayerShell) via the
          shared QuizTimerContext — the same place a teacher preview shows it. */}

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

      {result ? (
        <>
          <QuizConfetti active={celebrate} onDone={() => setCelebrate(false)} />
          <CompletedCard
            result={result}
            bestScore={quiz.bestScore ?? null}
            attemptsCount={quiz.attemptsCount ?? 0}
            canReview={canReview}
            reviewing={reviewing}
            onToggleReview={toggleReview}
            onRetake={retake}
            nextHref={nextHref ?? null}
            t={t}
          />
        </>
      ) : null}

      {isActive && isStarted && isExpired && !result && (
        <ModernAlert severity="warning">{t("courses.quiz.timeExpired")}</ModernAlert>
      )}

      <Box
        // Proctoring listens for copy/cut/paste inside the question area only
        // (D-182) — copying the page chrome isn't interesting.
        ref={proctor.containerRef}
        sx={{
          position: "relative",
          display: showExamGate || !showQuestions ? "none" : "block",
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
              bgcolor: (theme) => {
                // The app only ever renders a single `cssVariables: true` MUI
                // theme (D-157, light-only), so `theme.vars` is always present;
                // the bare-`theme` fallback is unreachable in this app.
                /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
                const p = (theme.vars || theme).palette;
                return `rgba(${p.background.paperChannel} / 0.8)`;
              },
              backdropFilter: "blur(2px)",
              p: 4,
              textAlign: "center",
              borderRadius: "14px",
            }}
          >
            <Stack spacing={3} sx={{ maxWidth: 450, alignItems: "center" }}>
              <GateTile icon={<ClockIcon size={28} />} />
              <Typography variant="h5">
                {t("courses.quiz.timeLimitTitle", { minutes: gateMinutes })}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t("courses.quiz.quizTimeLimit", { minutes: gateMinutes })}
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

      {/* Taking mode: Submit lives at the bottom. Once there's a result, all
          actions (review / retake / next) move into the summary card above. */}
      {!showExamGate && !result ? (
        <Box>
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
        </Box>
      ) : null}
    </Stack>
  );
}

const EMPTY_ANSWERS: string[] = [];

type TFn = (key: string, params?: Record<string, string | number>) => string;

/**
 * The completed-quiz summary card (D-220). Shown once a quiz has a result — a
 * fresh submission or a reopened, already-completed lesson. Celebrates the score,
 * surfaces best-score / attempts, and carries every post-result action (review,
 * retake, next lesson) so the questions below can stay hidden until asked for.
 */
function CompletedCard({
  result,
  bestScore,
  attemptsCount,
  canReview,
  reviewing,
  onToggleReview,
  onRetake,
  nextHref,
  t,
}: {
  result: SubmitResult;
  bestScore: number | null;
  attemptsCount: number;
  canReview: boolean;
  reviewing: boolean;
  onToggleReview: () => void;
  onRetake: () => void;
  nextHref: string | null;
  t: TFn;
}) {
  const passed = result.passed;
  return (
    <Box
      sx={{
        position: "relative",
        overflow: "hidden",
        p: { xs: 2.5, sm: 3 },
        borderRadius: "20px",
        border: "1px solid",
        borderColor: passed ? "success.main" : "warning.main",
        background: (theme) => {
          /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
          const p = (theme.vars || theme).palette;
          const tone = passed ? p.success : p.warning;
          return `linear-gradient(135deg, rgba(${tone.mainChannel} / 0.20), ${p.background.paper} 70%)`;
        },
      }}
    >
      {/* Signature: a soft ring "burst" behind the medal — the one lively flourish,
          decorative only. */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          top: -46,
          right: -46,
          width: 150,
          height: 150,
          borderRadius: "50%",
          background: (theme) => {
            /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
            const p = (theme.vars || theme).palette;
            const tone = passed ? p.success : p.warning;
            return `radial-gradient(circle, rgba(${tone.mainChannel} / 0.18), transparent 70%)`;
          },
          pointerEvents: "none",
        }}
      />

      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { xs: "stretch", sm: "center" }, gap: 2.5, position: "relative" }}
      >
        <Box
          sx={{
            display: "grid",
            placeItems: "center",
            width: 60,
            height: 60,
            borderRadius: "18px",
            flexShrink: 0,
            bgcolor: passed ? "success.main" : "warning.main",
            color: passed ? "success.contrastText" : "warning.contrastText",
          }}
        >
          {passed ? <MedalIcon size={32} /> : <InfoIcon size={32} />}
        </Box>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            variant="h5"
            sx={{ fontFamily: "var(--font-display)", mb: 0.25, lineHeight: 1.15 }}
          >
            {passed ? t("courses.quiz.completedTitle") : t("courses.quiz.completedNotPassed")}
          </Typography>
          <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, flexWrap: "wrap" }}>
            <Typography
              component="span"
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: "2.25rem",
                lineHeight: 1,
                fontVariantNumeric: "tabular-nums",
                color: passed ? "success.dark" : "warning.dark",
              }}
            >
              {result.score}%
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {passed
                ? t("courses.quiz.passed")
                : t("courses.quiz.failed", { score: result.passingScore })}
            </Typography>
          </Stack>

          {/* Best score + attempts — the "lively" stats the owner asked for. */}
          {attemptsCount > 0 ? (
            <Stack
              direction="row"
              sx={{ mt: 1, gap: 2, flexWrap: "wrap", alignItems: "center" }}
              divider={
                <Box
                  aria-hidden
                  sx={{ width: 4, height: 4, borderRadius: "50%", bgcolor: "text.disabled" }}
                />
              }
            >
              {bestScore != null ? (
                <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 600 }}>
                  {t("courses.quiz.bestScore")}:{" "}
                  <Box component="span" sx={{ color: "text.primary", fontVariantNumeric: "tabular-nums" }}>
                    {bestScore}%
                  </Box>
                </Typography>
              ) : null}
              <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 600 }}>
                {t("courses.quiz.attemptsMade", { n: attemptsCount })}
              </Typography>
            </Stack>
          ) : null}
        </Box>
      </Stack>

      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ mt: 2.5, gap: 1, flexWrap: "wrap", position: "relative" }}
      >
        {canReview ? (
          <ModernButton buttonVariant={reviewing ? "ghost" : "secondary"} onClick={onToggleReview}>
            {reviewing ? t("courses.quiz.hideReview") : t("courses.quiz.reviewAnswers")}
          </ModernButton>
        ) : null}
        <ModernButton buttonVariant="secondary" onClick={onRetake}>
          {t("courses.quiz.retake")}
        </ModernButton>
        {passed && nextHref ? (
          <ModernButton component={Link} href={nextHref} withArrow sx={{ ml: { sm: "auto" } }}>
            {t("courses.quiz.nextLesson")}
          </ModernButton>
        ) : null}
      </Stack>
    </Box>
  );
}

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
