"use client";

import { Box, CircularProgress, Divider, Stack, Typography } from "@mui/material";
import Link from "next/link";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import {
  ClockIcon,
  MedalIcon,
  InfoIcon,
  StackIcon,
  HourglassIcon,
  TargetIcon,
  CheckCircleIcon,
} from "@/components/icons";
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
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useQuizTimer } from "@/contexts/QuizTimerContext";
import { useSimulationSessionContext } from "@/contexts/SimulationSessionContext";
import { apiFetch } from "@/lib/api-fetch";
import { useQuizProctor } from "@/hooks/useQuizProctor";
import type { ProctorPolicy } from "@/lib/quiz-proctor";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import { prefix } from "@/hooks/useSimulationSession";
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
  // Teacher-set attempt cap (D-226). null = unlimited. Enforced server-side; the
  // banner reads it here for display (replaces the old quiz_retries plan limit).
  maxAttempts?: number | null;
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
  // Time-taken (seconds) of the most recent attempt, shown on a reopened
  // completed card (D-225). null when never attempted / pre-tracking.
  lastDurationSeconds?: number | null;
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
  courseId,
  userId,
  isAuthenticated,
  preview,
  simulate = false,
  isGuest = false,
  shareToken = null,
  onGuestScore,
  status,
  optional,
  durationMinutes,
  nextHref,
}: {
  lessonId: string;
  courseId?: string;
  userId?: string | null;
  /** Lesson title. Accepted for compatibility but no longer rendered inside the
   *  quiz banner — the pinned lesson header carries it now, like every other type
   *  (D-244, partial revert of D-228). */
  title?: string;
  isAuthenticated: boolean;
  preview: boolean;
  /** Mô phỏng học sinh chặt (D-349) — trần lượt làm được dựng lại trong phiên. */
  simulate?: boolean;
  /** Guest mode (D-233): grades ephemerally (like preview) with the share token;
   *  no server refresh, and the score is reported up via onGuestScore. */
  isGuest?: boolean;
  shareToken?: string | null;
  onGuestScore?: (lessonId: string, score: { score: number; total: number }) => void;
  status?: string;
  /** Optional lessons don't require passing, so their review stays available even
   *  on a fail. A required quiz hides the answer review until the learner passes
   *  (D-228). */
  optional?: boolean;
  durationMinutes?: number | null;
  /** Link to the next lesson for the completed-quiz "keep going" CTA (D-220). */
  nextHref?: string | null;
}) {
  const router = useRouter();
  // Phiên ephemeral (D-233/349) — nguồn đếm lượt làm khi mô phỏng.
  const session = useSimulationSessionContext();
  // Ephemeral = grade without persisting: owner preview OR anonymous guest.
  const ephemeral = preview || isGuest;
  // Build a quiz endpoint URL carrying the preview/guest query params. Stable so
  // the submit/start callbacks don't need to re-create on every render.
  const withQuery = useCallback(
    (base: string) => {
      const params = new URLSearchParams();
      if (preview) params.set("preview", "1");
      if (simulate) params.set("simulate", "1");
      if (isGuest && shareToken) params.set("share", shareToken);
      const qs = params.toString();
      return qs ? `${base}?${qs}` : base;
    },
    [preview, simulate, isGuest, shareToken],
  );
  const draftKey = useMemo(() => {
    if (isGuest) {
      const pfx = prefix(session?.mode === "trial" || !shareToken ? "trial" : session?.mode);
      return `${pfx}-quiz-draft:${courseId ?? "default"}:${lessonId}`;
    }
    if (userId) {
      return `quiz_answers_${userId}_${lessonId}`;
    }
    return null;
  }, [isGuest, session?.mode, shareToken, courseId, userId, lessonId]);
  const attemptKey = `${prefix(session?.mode === "trial" || (isGuest && !shareToken) ? "trial" : session?.mode)}-quiz-attempt:${lessonId}`;
  const { t } = useTranslation();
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
  // Every quiz now opens on a start gate (D-225): questions stay hidden until the
  // learner opts in. `started` gates plain (untimed, non-exam) quizzes — timed
  // quizzes use the timer's `isStarted`, exams use `examServed`.
  const [started, setStarted] = useState(false);
  // Wall-clock start of the current attempt, used to report time-taken on submit
  // for legacy (non-exam) quizzes — exams are timed server-side from `startedAt`.
  const startTimeRef = useRef<number | null>(null);

  // ── Exam mode (Phase 12): timed/pooled/shuffled quizzes ──
  // The learner must `start` an attempt to draw the served question set. A
  // full-simulation preview (D-227) walks the same path so the author experiences
  // it — the server draws without persisting (?preview=1), so no attempt is used.
  const isExam = !!(
    quiz &&
    (quiz.timeLimitSeconds || quiz.poolSize || quiz.shuffleQuestions || quiz.shuffleOptions)
  );
  const examMode = isExam;
  const [examAttemptId, setExamAttemptId] = useState<string | null>(null);
  const [examServed, setExamServed] = useState<Question[] | null>(null);
  const [guestTicket, setGuestTicket] = useState<string | null>(null);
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

  // A quiz is "timed" when it carries a non-exam duration (prop-derived, so it's
  // stable across the initTimer effect — unlike the timer's own `isActive`).
  const isTimed = !examMode && !!durationMinutes && durationMinutes > 0;
  // Every quiz opens on a start gate (D-225). What "started" means depends on kind:
  //  · exam  → the served set has been drawn (`examServed`)
  //  · timed → the shared countdown is running (`isStarted`)
  //  · plain → the learner clicked start (`started`)
  // A full-simulation preview (D-227) goes through the SAME gate so the author
  // experiences the learner flow, not a shortcut to the raw questions.
  const hasStarted = examMode ? !!examServed : isTimed ? isStarted : started;

  // ── Proctoring (D-182) ──
  // Armed whenever the course enables it — including a full-simulation preview
  // (D-227) so the author sees exactly what the learner is told and experiences
  // (client-side deterrence only; the preview submit persists nothing). Deterrence
  // + evidence, not prevention: it records signals and makes copying cost time.
  //
  // Armed by the ATTEMPT, not by the page: the notice shows on the start gate, but
  // nothing is watched until the learner starts, and watching stops the moment a
  // result exists. Arming on load fired the inescapable pledge overlay on a quiz
  // nobody had opened, and counted pre-start absences into the integrity report.
  const { user } = useAuth();
  const proctorPolicy = quiz?.proctor ?? null;
  const proctorActive = hasStarted && !result;
  const proctor = useQuizProctor({
    policy: proctorPolicy,
    studentName: user?.name ?? user?.email ?? "",
    studentEmail: user?.email ?? "",
    active: proctorActive,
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
      // Đường ĐỌC ĐỀ phải mang đúng bộ tham số như `start`/`submit` (D-398):
      // `share` để server nhận khách vô danh (thiếu ⇒ 404 và `if (!quiz)` dịch
      // thành "chưa có câu hỏi"), `simulate` để server TẮT `staffBypass` khi chủ
      // khoá mô phỏng học sinh (thiếu ⇒ họ nhận payload nhân sự, ORDERING hiện
      // sẵn đúng thứ tự đáp án — D-349).
      const res = await fetch(withQuery(`/api/lessons/${lessonId}/quiz`));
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
      } else if (isGuest) {
        try {
          const raw = localStorage.getItem(attemptKey);
          if (raw) {
            const saved = JSON.parse(raw);
            setResult({
              score: saved.score ?? 0,
              passed: !!saved.passed,
              passingScore: saved.passingScore ?? json.data?.passingScore ?? 70,
              results: [],
            });
          }
        } catch {
          /* ignore */
        }
      }
    } catch (e) {
      setError(serverErrorMessage(t, e, t("courses.quiz.loadErrorShort")));
    } finally {
      setLoading(false);
    }
  }, [lessonId, t, status, withQuery, isGuest, attemptKey]);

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

        if (isActive && draftKey) {
          localStorage.setItem(draftKey, JSON.stringify(updated));
        }

        return updated;
      });
    },
    [isActive, draftKey],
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
        if (isActive && draftKey) {
          localStorage.setItem(draftKey, JSON.stringify(updated));
        }
        return updated;
      });
    },
    [isActive, draftKey],
  );

  // Replace the whole answer array stored under an arbitrary key. CHART/
  // CLASSIFICATION serialize all parts at once (key = question id); GROUP children
  // use the composite key "<qid>::<childId>".
  const setByKey = useCallback(
    (key: string, values: string[]) => {
      setAnswers((prev) => {
        const updated = { ...prev, [key]: values };
        if (isActive && draftKey) {
          localStorage.setItem(draftKey, JSON.stringify(updated));
        }
        return updated;
      });
    },
    [isActive, draftKey],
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

        // Time-taken for the completed card (D-225). Sent for legacy attempts and
        // for a preview exam (which has no persisted attempt) — the server computes
        // it authoritatively from `startedAt` for a REAL exam, ignoring this. Guard
        // against a never-armed ref (shouldn't happen behind the start gate).
        const elapsedSeconds =
          (!examMode || ephemeral) && startTimeRef.current != null
            ? Math.round((Date.now() - startTimeRef.current) / 1000)
            : null;

        // Preview/guest: grade on the server but don't persist (no progress
        // recorded). apiFetch so a 403 FEATURE_LOCKED (retry limit) opens the modal.
        const res = await apiFetch(withQuery(`/api/lessons/${lessonId}/quiz/submit`), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: cleanedAnswers,
            ...(examMode && examAttemptId ? { attemptId: examAttemptId } : {}),
            // Preview/guest exam has no persisted attempt: echo the served ids so
            // the server grades only what was shown (D-227/233).
            ...(examMode && ephemeral && examServed
              ? { servedQuestionIds: examServed.map((q) => q.id) }
              : {}),
            ...(elapsedSeconds != null ? { durationSeconds: elapsedSeconds } : {}),
            ...(isGuest && guestTicket ? { guestTicket } : {}),
            ...(collected ?? {}),
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("courses.quiz.submitError"));
        setResult(json.data);
        // The answer review stays HIDDEN by default after submitting (D-228) —
        // the completed card shows the score, and the learner opts into the
        // per-question review via its button (only allowed once passed, or when
        // the quiz is optional). Still celebrate a fresh pass.
        if (json.data.passed) setCelebrate(true);
        if (draftKey) {
          try {
            localStorage.removeItem(draftKey);
          } catch {
            /* ignore */
          }
        }
        // A guest records the score in localStorage (nothing server-side, D-233, D-443 #12, D-444 R2-M1).
        if (isGuest) {
          try {
            localStorage.setItem(
              attemptKey,
              JSON.stringify({
                score: json.data.score ?? 0,
                passed: Boolean(json.data.passed),
                passingScore: quiz?.passingScore ?? 70,
                results: json.data.results ?? [],
                answers: cleanedAnswers,
              }),
            );
          } catch {
            /* ignore */
          }
          onGuestScore?.(lessonId, { score: json.data.score ?? 0, total: 100 });
        }
        if (!ephemeral) router.refresh(); // reflect completion in the rail/progress
      } catch (e) {
        setError(serverErrorMessage(t, e, t("courses.quiz.submitErrorShort")));
      } finally {
        setSubmitting(false);
      }
    },
    [
      lessonId,
      ephemeral,
      isGuest,
      onGuestScore,
      withQuery,
      t,
      router,
      stopTimer,
      quiz,
      examMode,
      examServed,
      examAttemptId,
      guestTicket,
      proctorPolicy,
      draftKey,
      attemptKey,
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
    if (!result || result.results.length === 0) {
      let la = quiz?.lastAttempt;
      if (!la && isGuest) {
        try {
          const raw = localStorage.getItem(attemptKey);
          if (raw) {
            const saved = JSON.parse(raw);
            la = {
              id: "guest-attempt",
              createdAt: new Date().toISOString(),
              score: saved.score ?? null,
              passed: saved.passed ?? null,
              results: saved.results ?? [],
              answers: saved.answers ?? {},
            };
          }
        } catch {
          /* ignore */
        }
      }
      if (la) {
        setAnswers(la.answers);
        setResult({
          score: la.score ?? 0,
          passed: !!la.passed,
          passingScore: quiz?.passingScore ?? 70,
          results: la.results,
        });
      }
    }
    setReviewing(true);
  };

  const retake = () => {
    setResult(null);
    setAnswers({});
    setReviewing(false);
    setCelebrate(false);
    setStarted(false);
    startTimeRef.current = null;
    if (draftKey) {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* ignore */
      }
    }
    if (isGuest) {
      try {
        localStorage.removeItem(attemptKey);
      } catch {
        /* ignore */
      }
      setGuestTicket(null);
    }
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
    startTimeRef.current = Date.now();
    try {
      // Preview/guest draw the served set without persisting (D-227/233).
      const res = await apiFetch(withQuery(`/api/lessons/${lessonId}/quiz/start`), {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("courses.quiz.submitError"));
      setExamAttemptId(json.data.attemptId);
      setExamServed(json.data.questions);
      if (json.data.guestTicket) setGuestTicket(json.data.guestTicket);
      setAnswers({});
      // Drive the shared player timer (header countdown) with the server's exact
      // limit — same path the teacher preview uses. No student-only in-body clock.
      if (json.data.timeLimitSeconds) startExamTimer(lessonId, json.data.timeLimitSeconds);
      // Ghi lượt SAU khi rút đề thành công — rút hỏng thì không được đốt lượt.
      if (simulate || isGuest) session?.noteQuizAttempt(lessonId);
    } catch (e) {
      setError(serverErrorMessage(t, e, t("courses.quiz.submitErrorShort")));
    } finally {
      setExamStarting(false);
    }
  };

  // Register submit function to context for auto-submission (D-443 B4)
  useEffect(() => {
    // submit signature matches context's force-aware type
    registerSubmit(submit, draftKey);
  }, [submit, registerSubmit, draftKey]);

  // Restore saved answers from localStorage on mount/lesson change (D-443 #16, C2)
  useEffect(() => {
    // If student has a userId, clean up legacy un-namespaced key without loading it
    if (userId) {
      const legacyKey = `quiz_answers_${lessonId}`;
      try {
        if (localStorage.getItem(legacyKey) !== null) {
          localStorage.removeItem(legacyKey);
        }
      } catch {
        /* ignore */
      }
    }

    if (!draftKey) {
      setAnswers({});
      return;
    }

    try {
      const storedAnswersStr = localStorage.getItem(draftKey);
      if (storedAnswersStr) {
        setAnswers(JSON.parse(storedAnswersStr));
      } else {
        setAnswers({});
      }
    } catch (e) {
      console.error(e);
      setAnswers({});
    }
  }, [lessonId, draftKey, userId]);

  // Timed (legacy) quiz: arm the countdown and the time-taken clock together.
  const handleStart = () => {
    startTimeRef.current = Date.now();
    startTimer();
    if (simulate || isGuest) session?.noteQuizAttempt(lessonId);
  };

  // Plain (untimed, non-exam) quiz: reveal the questions and start the clock.
  const beginPlain = () => {
    startTimeRef.current = Date.now();
    setStarted(true);
    if (simulate || isGuest) session?.noteQuizAttempt(lessonId);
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

  // Teacher-set attempt cap (D-226). null = unlimited; the server enforces it.
  const maxAttempts = quiz.maxAttempts ?? null;
  // Khi MÔ PHỎNG (D-349) & KHÁCH (D-443 #17), server không tạo attempt nên không có gì để nó đếm —
  // phiên ephemeral đếm thay. Đây là bản dựng lại phía client của một luật do
  // server áp: nó cho người dùng THẤY đúng cái học sinh gặp, không kiểm chứng
  // được server. "Bắt đầu lại" trong banner xem thử là cách reset.
  const guestOrSim = simulate || isGuest;
  const simAttemptsUsed = guestOrSim ? (session?.quizAttemptsUsed[lessonId] ?? 0) : 0;
  const simCapReached = guestOrSim && maxAttempts != null && simAttemptsUsed >= maxAttempts;

  // `isTimed` / `hasStarted` are declared above the proctor hook — proctoring is
  // armed by the attempt, so it needs them before the early returns.
  //
  // The gate shows before starting (never once a result exists). Questions show
  // while taking, or when reviewing a completed attempt (D-220).
  const showGate = !result && !hasStarted;
  const showQuestions = reviewing || (!result && hasStarted);
  // Reviewing the answer key is only offered once the learner has PASSED — unless
  // the quiz is optional (no pass requirement), where review is always available
  // (D-228). A required quiz that was failed hides the review entirely so retries
  // stay fair. `reviewing` is only ever set through this same gate, so an open
  // review never outlives the permission.
  const reviewAllowed = !!result?.passed || !!optional;
  const canReview =
    reviewAllowed &&
    (reviewing ||
      (!!result && result.results.length > 0) ||
      !!quiz.lastAttempt ||
      (isGuest && typeof window !== "undefined" && Boolean(localStorage.getItem(attemptKey))));

  // ── Start-gate content (D-225). One frame, three flavours. ──
  const timeLimitMinutes = quiz.timeLimitSeconds
    ? Math.round(quiz.timeLimitSeconds / 60)
    : isTimed
      ? (durationMinutes ?? 0)
      : null;
  // Show the teacher-set cap the same way the learner sees it — including in a
  // full-simulation preview (D-227), so the banner matches the student view.
  // Khi mô phỏng, hiện luôn số lượt ĐÃ dùng trong phiên — nếu chỉ hiện trần thì
  // giáo viên bấm mãi không được mà không hiểu vì sao (D-349).
  const attemptsFactValue =
    maxAttempts == null
      ? t("courses.quiz.facts.unlimited")
      : guestOrSim
        ? t("courses.player.simulate.attemptsUsed", { used: simAttemptsUsed, max: maxAttempts })
        : t("courses.quiz.facts.upTo", { n: maxAttempts });
  const gateFacts: FactItem[] = [
    {
      icon: <ClockIcon size={17} />,
      label: t("courses.quiz.facts.time"),
      value: timeLimitMinutes
        ? t("courses.quiz.facts.minutesPerAttempt", { minutes: timeLimitMinutes })
        : t("courses.quiz.facts.unlimited"),
      tone: timeLimitMinutes ? "warning" : "info",
    },
    {
      icon: <StackIcon size={17} />,
      label: t("courses.quiz.facts.attempts"),
      value: attemptsFactValue,
      tone: "primary",
    },
    {
      icon: <TargetIcon size={17} />,
      label: t("courses.quiz.facts.passScore"),
      value: optional
        ? t("courses.quiz.facts.passOptional")
        : t("courses.quiz.facts.passFrom", { score: quiz.passingScore }),
      tone: "success",
    },
  ];
  const gateHeading =
    examMode && !quiz.timeLimitSeconds
      ? t("courses.quiz.examStartTitle")
      : timeLimitMinutes
        ? t("courses.quiz.timeLimitTitle", { minutes: timeLimitMinutes })
        : t("courses.quiz.readyTitle");
  const gateBody =
    examMode && !quiz.timeLimitSeconds
      ? t("courses.quiz.examStartBody")
      : timeLimitMinutes
        ? t("courses.quiz.quizTimeLimit", { minutes: timeLimitMinutes })
        : t("courses.quiz.readyBody");
  const gateOnStart = examMode ? handleExamStart : isTimed ? handleStart : beginPlain;
  const gateBusy = examMode && examStarting;

  return (
    <Stack spacing={2}>
      {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
      {!isAuthenticated && !isGuest ? (
        <ModernAlert severity="info">{t("courses.quiz.signInToTake")}</ModernAlert>
      ) : null}

      {/* Learners must be TOLD they are being recorded. Not optional (D-182). */}
      {proctorPolicy && !result ? (
        <ModernAlert severity="info">{t("courses.quiz.proctor.notice")}</ModernAlert>
      ) : null}

      {/* The exam countdown renders in the player header (PlayerShell) via the
          shared QuizTimerContext — the same place a teacher preview shows it. */}

      {/* Start gate — one bright hero for every quiz kind (plain / timed / exam),
          D-225. Exams draw the served set on start; plain/timed just reveal the
          questions. Hidden in preview (authors inspect questions directly). */}
      {showGate ? (
        <QuizGateHero
          heading={gateHeading}
          body={gateBody}
          ctaLabel={gateBusy ? t("courses.quiz.loading") : t("courses.quiz.start")}
          onStart={gateOnStart}
          busy={gateBusy}
          disabled={simCapReached}
          facts={gateFacts}
          factsTitle={t("courses.quiz.facts.title")}
        />
      ) : null}

      {result ? (
        <>
          <QuizConfetti active={celebrate} onDone={() => setCelebrate(false)} />
          <CompletedCard
            result={result}
            bestScore={quiz.bestScore ?? null}
            attemptsCount={quiz.attemptsCount ?? 0}
            durationSeconds={result.durationSeconds ?? quiz.lastDurationSeconds ?? null}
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

      {/* The container is ALWAYS mounted so the proctor's copy/cut/paste listener
          (attached to this ref on mount, D-182) is live before the learner starts.
          The questions themselves render only while taking (or reviewing), so the
          set never sits in the DOM behind the start gate (D-225). */}
      <Box ref={proctor.containerRef} sx={{ display: showQuestions ? "block" : "none" }}>
        {showQuestions ? (
          <Stack spacing={2}>
            {displayQuestions.map((q, qi) => {
              const r = resultFor(q.id);
              const selected = answers[q.id] ?? EMPTY_ANSWERS;
              const item = (
                <QuizQuestionItem
                  q={q}
                  qi={qi}
                  selected={selected}
                  r={r}
                  disabled={!!result || (!isAuthenticated && !isGuest) || submitting}
                  select={select}
                  setIndexed={setIndexed}
                  setWhole={setWhole}
                  setByKey={setByKey}
                  answers={answers}
                  t={t}
                  result={result}
                  // Server-counted audio plays (D-250): the budget is claimed per
                  // lesson + question, scoped to this exam attempt when there is one.
                  lessonId={lessonId}
                  attemptId={examMode ? examAttemptId : null}
                  shareToken={shareToken}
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
        ) : null}
      </Box>

      {proctorPolicy ? (
        <PledgeOverlay
          // `proctorActive` is belt-and-braces: the hook already releases the
          // pledge when the attempt ends. It keeps the "no attempt ⇒ no modal"
          // rule visible at the render site.
          open={proctorActive && proctor.pledgeRequired}
          pledgeText={proctorPolicy.pledgeText}
          onSubmit={proctor.submitPledge}
        />
      ) : null}

      {/* Taking mode: Submit lives at the bottom, only while questions are shown
          (never on the start gate or once a result exists). Post-result actions
          (review / retake / next) live in the summary card above. */}
      {showQuestions && !result ? (
        <Box>
          <Stack spacing={0.5} sx={{ alignItems: { xs: "stretch", sm: "flex-end" } }}>
            <ModernButton
              onClick={() => submit()}
              disabled={!isAuthenticated && !isGuest}
              loading={submitting}
              loadingPosition="start"
              sx={{ width: { xs: "100%", sm: "auto" } }}
            >
              {submitting ? t("courses.quiz.submitting") : t("courses.quiz.submit")}
            </ModernButton>
            {maxAttempts != null && (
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

// ─── Bright quiz hero (Coursera-inspired, D-225) ──────────────────────────────
// One two-band frame — a tinted top band (heading · CTA/score · illustration) over
// a white band (short description + an "about this quiz" facts box) — reused by the
// start gate and the completed card. Every colour resolves through the theme
// palette (no hardcoded hues), so it re-skins with the course owner's theme.

type HeroTone = "primary" | "success" | "warning" | "info";

type FactItem = {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone?: HeroTone;
  /** Colour the value in the tone (used to make the best score pop). */
  highlight?: boolean;
};

/** "3 min 12 sec" / "12 sec" — drops the minutes segment under a minute. */
function formatDuration(totalSeconds: number, t: TFn): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return m > 0
    ? t("courses.quiz.facts.durationMin", { m, s: sec })
    : t("courses.quiz.facts.durationSec", { s: sec });
}

/** The bordered "about this quiz" / "your results" panel of icon rows. */
function FactsBox({ title, facts }: { title: string; facts: FactItem[] }) {
  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: "divider",
        borderRadius: "16px",
        p: { xs: 1.75, sm: 2 },
        bgcolor: "background.default",
      }}
    >
      <Typography
        variant="overline"
        sx={{
          display: "block",
          color: "text.disabled",
          fontWeight: 700,
          letterSpacing: "0.1em",
          mb: 0.5,
        }}
      >
        {title}
      </Typography>
      <Stack divider={<Divider sx={{ borderStyle: "dashed" }} />}>
        {facts.map((f, i) => (
          <Stack key={i} direction="row" sx={{ alignItems: "center", gap: 1.25, py: 0.9 }}>
            <Box
              aria-hidden
              sx={{
                flexShrink: 0,
                width: 34,
                height: 34,
                display: "grid",
                placeItems: "center",
                borderRadius: "10px",
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                color: `${f.tone ?? "info"}.main`,
              }}
            >
              {f.icon}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="caption"
                sx={{ display: "block", color: "text.disabled", fontWeight: 600, lineHeight: 1.25 }}
              >
                {f.label}
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 600,
                  fontVariantNumeric: "tabular-nums",
                  color: f.highlight ? `${f.tone ?? "primary"}.dark` : "text.primary",
                }}
              >
                {f.value}
              </Typography>
            </Box>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}

/** The shared two-band hero frame. `main`/`actions` sit in the tinted band; the
 *  white band carries the description and (optionally) the facts box. */
function HeroFrame({
  tone,
  eyebrow,
  main,
  actions,
  art,
  description,
  facts,
  factsTitle,
}: {
  tone: HeroTone;
  eyebrow?: React.ReactNode;
  main: React.ReactNode;
  actions: React.ReactNode;
  art: React.ReactNode;
  description: string;
  facts: FactItem[];
  factsTitle: string;
}) {
  return (
    <Box
      sx={{
        borderRadius: "22px",
        border: "1px solid",
        borderColor: "divider",
        overflow: "hidden",
        bgcolor: "background.paper",
        boxShadow: 1,
      }}
    >
      {/* Tinted top band. */}
      <Box
        sx={{
          p: { xs: 3, sm: 4 },
          background: (theme) => {
            /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
            const p = (theme.vars || theme).palette;
            return `linear-gradient(180deg, rgba(${p[tone].mainChannel} / 0.14), ${p.background.paper})`;
          },
        }}
      >
        <Stack
          direction={{ xs: "column-reverse", sm: "row" }}
          sx={{ alignItems: "center", gap: 2 }}
        >
          <Box sx={{ flex: 1, minWidth: 0, width: "100%" }}>
            {eyebrow}
            {main}
            <Box sx={{ mt: 2.25 }}>{actions}</Box>
          </Box>
          <Box
            aria-hidden
            sx={{ flexShrink: 0, color: `${tone}.main`, width: { xs: 96, sm: 132 } }}
          >
            {art}
          </Box>
        </Stack>
      </Box>

      {/* White band: description + facts. */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: facts.length ? "1fr 264px" : "1fr" },
          gap: { xs: 2, sm: 3 },
          p: { xs: 2.5, sm: 3 },
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography variant="body2" sx={{ color: "text.secondary", maxWidth: "46ch" }}>
          {description}
        </Typography>
        {facts.length ? <FactsBox title={factsTitle} facts={facts} /> : null}
      </Box>
    </Box>
  );
}

/** Line-art motif for the start gate — a house-shaped quiz card (Nhà Nhỏ) with a
 *  check badge. Single-tone via `currentColor`, set by the frame's art slot. */
function GateArt() {
  return (
    <svg
      viewBox="0 0 140 132"
      width="100%"
      height="auto"
      fill="none"
      stroke="currentColor"
      role="presentation"
    >
      <path
        d="M30 48 70 22 110 48"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <rect x="36" y="48" width="68" height="66" rx="11" strokeWidth="2.5" opacity="0.9" />
      <circle cx="70" cy="13" r="3.2" fill="currentColor" stroke="none" opacity="0.75" />
      <line x1="50" y1="68" x2="82" y2="68" strokeWidth="4" strokeLinecap="round" opacity="0.3" />
      <line x1="50" y1="82" x2="90" y2="82" strokeWidth="4" strokeLinecap="round" opacity="0.3" />
      <line x1="50" y1="96" x2="70" y2="96" strokeWidth="4" strokeLinecap="round" opacity="0.3" />
      <g transform="translate(86 76)">
        <circle cx="20" cy="20" r="19" strokeWidth="2.5" fill="currentColor" fillOpacity="0.08" />
        <path
          d="M12 20 18 26 29 14"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

/** Line-art medal for the completed card — a check for a pass, an "aim higher"
 *  chevron for a miss. */
function ResultArt({ passed }: { passed: boolean }) {
  return (
    <svg
      viewBox="0 0 140 132"
      width="100%"
      height="auto"
      fill="none"
      stroke="currentColor"
      role="presentation"
    >
      <path
        d="M58 80 46 118 62 110"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <path
        d="M82 80 94 118 78 110"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <circle cx="70" cy="54" r="34" strokeWidth="2.5" fill="currentColor" fillOpacity="0.08" />
      <circle cx="70" cy="54" r="23" strokeWidth="2" opacity="0.55" />
      {passed ? (
        <path
          d="M59 54 67 62 82 46"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M70 66 V44 M61 53 70 44 79 53"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/** Small status pill above the heading (eyebrow). */
function HeroEyebrow({
  icon,
  label,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  tone: HeroTone;
}) {
  return (
    <Stack
      direction="row"
      component="span"
      sx={{
        alignItems: "center",
        gap: 0.75,
        mb: 0.75,
        color: `${tone}.dark`,
        fontWeight: 700,
        fontSize: "var(--lh-text-xs)",
        letterSpacing: "0.09em",
        textTransform: "uppercase",
      }}
    >
      {icon}
      {label}
    </Stack>
  );
}

/**
 * The start gate (D-225). One bright hero for plain / timed / exam quizzes — the
 * heading + CTA vary by kind, the frame does not. Questions stay hidden until the
 * learner starts (exams draw their served set on the CTA).
 */
function QuizGateHero({
  heading,
  body,
  ctaLabel,
  onStart,
  busy,
  disabled = false,
  facts,
  factsTitle,
}: {
  heading: string;
  body: string;
  ctaLabel: string;
  onStart: () => void;
  busy: boolean;
  /** Hết lượt trong phiên mô phỏng (D-349) — nút tắt, học sinh cũng gặp y vậy. */
  disabled?: boolean;
  facts: FactItem[];
  factsTitle: string;
}) {
  return (
    <HeroFrame
      tone="primary"
      art={<GateArt />}
      main={
        <Typography
          variant="h5"
          sx={{ fontFamily: "var(--font-display)", fontWeight: 700, lineHeight: 1.15 }}
        >
          {heading}
        </Typography>
      }
      actions={
        <ModernButton
          size="large"
          onClick={onStart}
          loading={busy}
          loadingPosition="start"
          disabled={disabled}
        >
          {ctaLabel}
        </ModernButton>
      }
      description={body}
      facts={facts}
      factsTitle={factsTitle}
    />
  );
}

/**
 * The completed-quiz summary card (D-220, revamped D-225). Shown once a quiz has a
 * result — a fresh submission or a reopened, already-completed lesson. Celebrates
 * the score, surfaces best-score / time-taken / attempts, and carries every
 * post-result action (review, retake, next) so the questions stay hidden until asked.
 */
function CompletedCard({
  result,
  bestScore,
  attemptsCount,
  durationSeconds,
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
  durationSeconds: number | null;
  canReview: boolean;
  reviewing: boolean;
  onToggleReview: () => void;
  onRetake: () => void;
  nextHref: string | null;
  t: TFn;
}) {
  const passed = result.passed;
  const tone: HeroTone = passed ? "success" : "warning";

  const facts: FactItem[] = [];
  if (bestScore != null) {
    facts.push({
      icon: <MedalIcon size={17} />,
      label: t("courses.quiz.bestScore"),
      value: `${bestScore}%`,
      tone,
      highlight: true,
    });
  }
  if (durationSeconds != null) {
    facts.push({
      icon: <HourglassIcon size={17} />,
      label: t("courses.quiz.facts.timeTaken"),
      value: formatDuration(durationSeconds, t),
      tone: "info",
    });
  }
  if (attemptsCount > 0) {
    facts.push({
      icon: <StackIcon size={17} />,
      label: t("courses.quiz.facts.attempts"),
      value: t("courses.quiz.attemptsMade", { n: attemptsCount }),
      tone: "primary",
    });
  }

  return (
    <HeroFrame
      tone={tone}
      art={<ResultArt passed={passed} />}
      eyebrow={
        <HeroEyebrow
          tone={tone}
          icon={passed ? <CheckCircleIcon size={15} /> : <InfoIcon size={15} />}
          label={passed ? t("courses.quiz.statusDone") : t("courses.quiz.statusNotPassed")}
        />
      }
      main={
        <>
          <Typography
            variant="h5"
            sx={{ fontFamily: "var(--font-display)", fontWeight: 700, lineHeight: 1.15, mb: 0.5 }}
          >
            {passed ? t("courses.quiz.completedTitle") : t("courses.quiz.completedNotPassed")}
          </Typography>
          <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, flexWrap: "wrap" }}>
            <Typography
              component="span"
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 800,
                fontSize: "2.75rem",
                lineHeight: 1,
                fontVariantNumeric: "tabular-nums",
                color: `${tone}.dark`,
              }}
            >
              {result.score}%
            </Typography>
            <Box
              component="span"
              sx={{
                display: "inline-flex",
                alignItems: "center",
                fontSize: "var(--lh-text-sm)",
                fontWeight: 700,
                px: 1.25,
                py: 0.5,
                borderRadius: "999px",
                bgcolor: passed ? "success.main" : "warning.100",
                color: passed ? "success.contrastText" : "warning.dark",
              }}
            >
              {passed
                ? t("courses.quiz.passed")
                : t("courses.quiz.failed", { score: result.passingScore })}
            </Box>
          </Stack>
        </>
      }
      actions={
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1, flexWrap: "wrap" }}>
          {canReview ? (
            <ModernButton
              buttonVariant={reviewing ? "ghost" : "secondary"}
              onClick={onToggleReview}
            >
              {reviewing ? t("courses.quiz.hideReview") : t("courses.quiz.reviewAnswers")}
            </ModernButton>
          ) : null}
          <ModernButton buttonVariant="ghost" onClick={onRetake}>
            {t("courses.quiz.retake")}
          </ModernButton>
          {passed && nextHref ? (
            <ModernButton component={Link} href={nextHref} withArrow sx={{ ml: { sm: "auto" } }}>
              {t("courses.quiz.nextLesson")}
            </ModernButton>
          ) : null}
        </Stack>
      }
      description={
        passed
          ? t("courses.quiz.passedBody")
          : t("courses.quiz.failedBody", { score: result.passingScore })
      }
      facts={facts}
      factsTitle={t("courses.quiz.facts.resultTitle")}
    />
  );
}
