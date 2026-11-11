"use client";

import { Box, Stack, Fade } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import AudioControls, { type AbLoop } from "./AudioControls";
import QualityMenu from "./QualityMenu";
import { encodeChartAnswerPart } from "@/lib/chart-question";
import { groupAnswerKey } from "@/lib/group-question";
import { useTranslation } from "@/contexts/LocaleContext";
import { attachHls, isHlsUrl } from "@/utils/attach-hls";
import { apiFetch } from "@/lib/api-fetch";
import { serverErrorText } from "@/lib/resolve-field-error";
import QuizQuestionItem, {
  initialChartParts,
  normalizeGroupChildren,
  publicChart,
  unansweredKey,
  type Question,
  type QResult,
} from "./QuizQuestionItem";

// Grace applied to the watch threshold so a "100%" target is actually reachable:
// sampled player time lags the true duration by a few tenths of a second.
const WATCH_THRESHOLD_TOLERANCE_PCT = 1;

// ── Anti-seek (D-143) ──
// Max believable advance between two ticks (poll = 400 ms; SDK events can be
// sparser) — a larger jump is a seek, not playback, so it never advances the
// furthest-watched marker.
const CONTINUOUS_STEP_SEC = 2;
// Forward-seek grace past the furthest watched point before snapping back.
const SEEK_FORWARD_GRACE_SEC = 2;
// "Xem lại video" on a required checkpoint rewinds this far before the
// question mark, so playback doesn't instantly re-trigger the same dialog.
const CHECKPOINT_REWIND_SEC = 10;
// localStorage key persisting the furthest watched position per lesson so a
// refresh doesn't reset genuine progress (enforcement is client-only, D-143).
const maxWatchedKey = (lessonId: string) => `lh:maxWatched:${lessonId}`;

// ── Source detection ──────────────────────────────────────────────────────────
type VideoKind = "youtube" | "vimeo" | "direct" | "hls";
function youTubeId(url: string): string | null {
  for (const re of [
    /youtube\.com\/watch\?v=([^&?/\s]+)/,
    /youtu\.be\/([^&?/\s]+)/,
    /youtube\.com\/embed\/([^&?/\s]+)/,
    /youtube\.com\/shorts\/([^&?/\s]+)/,
  ]) {
    const m = url.match(re);
    if (m) return m[1];
  }
  return null;
}
function vimeoId(url: string): string | null {
  const m = url.match(/vimeo\.com\/(\d+)/);
  return m ? m[1] : null;
}
function kindOf(url: string): VideoKind {
  if (youTubeId(url)) return "youtube";
  if (vimeoId(url)) return "vimeo";
  // Bunny Stream (and any HLS) plays through a native <video> + hls.js (D-193).
  if (isHlsUrl(url)) return "hls";
  return "direct";
}

// ── Minimal typings for the externally-loaded player SDKs ──────────────────────
interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  pauseVideo(): void;
  playVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  destroy(): void;
}
interface VimeoPlayer {
  pause(): Promise<unknown>;
  play(): Promise<unknown>;
  setCurrentTime(seconds: number): Promise<unknown>;
  on(event: string, cb: (data: { seconds: number; duration: number }) => void): void;
  destroy(): Promise<unknown>;
}
type WindowWithSdks = Window & {
  YT?: { Player: new (el: Element, cfg: unknown) => YTPlayer; PlayerState: { ENDED: number } };
  onYouTubeIframeAPIReady?: () => void;
  Vimeo?: { Player: new (el: Element, cfg: unknown) => VimeoPlayer };
};

/** Fisher–Yates shuffle (reshuffles options after a wrong checkpoint answer). */
function shuffleArr<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function loadScriptOnce(src: string, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.getElementById(id)) return resolve();
    const s = document.createElement("script");
    s.id = id;
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`failed to load ${src}`));
    document.head.appendChild(s);
  });
}

/**
 * Playback surface handed to the parent via `onControllerReady` (D-145 —
 * timestamped notes). A subset of the internal Controller: no destroy.
 */
export interface PlayerControls {
  getTime(): number;
  getDuration(): number;
  pause(): void;
  play(): void;
  seekTo(seconds: number): void;
}

/** Unified playback controller across the three source kinds. */
interface Controller extends PlayerControls {
  destroy(): void;
}

/**
 * An in-video checkpoint question. The shape is the shared `Question` (rendered by
 * the shared QuizQuestionItem, so media / MathText / every question type work here
 * exactly as on the quiz page) plus the timestamp that makes it a checkpoint.
 */
type CheckpointQuestion = Question & { atSeconds: number | null };

interface SubmitResult {
  score: number;
  passed: boolean;
  passingScore: number;
  /**
   * Per-question grading detail (owner directive, opt 3): `/quiz/submit`
   * already returns this for VIDEO lessons — see the review section rendered
   * below the score alert once the quiz is finalized. Empty for the
   * already-passed-before branch (hydrated from GET /quiz's `userProgress`,
   * which carries no per-question detail).
   */
  results: QResult[];
}

/** Stable empty array so the memoized item doesn't see a new `selected` each render. */
const EMPTY_ANSWERS: string[] = [];

/** Types whose widgets (drag-and-drop, charts, matching grids) need a wider dialog. */
const RICH_TYPES = new Set(["MATCHING", "CHART", "CLASSIFICATION", "ORDERING", "GROUP"]);

/**
 * One question's answers in wire form: the `:false` markers stripped (a UI-only
 * encoding for an unticked true/false statement — the grader reads absence as false),
 * and an untouched CHART serialized from its starting parts, since the initial chart
 * IS the learner's answer unless they move it.
 */
function answersFor(q: Question, answers: Record<string, string[]>): string[] {
  const own = (answers[q.id] ?? []).filter((a) => !a.endsWith(":false"));
  if (q.type === "CHART" && own.length === 0) {
    const pub = publicChart(q.data);
    if (pub) return initialChartParts(pub).map(encodeChartAnswerPart);
  }
  return own;
}

/** A GROUP's children answer under "<qid>::<childId>" — collect them for the wire. */
function groupAnswersFor(q: Question, answers: Record<string, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const child of normalizeGroupChildren(q.data?.group?.children)) {
    const key = groupAnswerKey(q.id, child.id);
    /* v8 ignore next -- the "Answer" button's disabled state uses the same
       unansweredKey() check, which already requires every child's key to be
       populated in `answers` before confirmAnswer (and thus this) can run. */
    out[key] = (answers[key] ?? []).filter((a) => !a.endsWith(":false"));
  }
  return out;
}

/**
 * Video lesson player with watch tracking + in-video questions across YouTube,
 * Vimeo and direct uploads. A shared tick reads the current time (so seeking the
 * scrubber to the threshold still counts — Coursera-style), pauses at each
 * checkpoint to ask its question, and grades via the existing /quiz/submit.
 */
export default function VideoLessonPlayer({
  lessonId,
  url,
  title,
  watchThresholdPct,
  watchEnforced,
  completed,
  isAuthenticated,
  preview,
  simulate = false,
  isGuest = false,
  shareToken = null,
  onWatchedEnough,
  onRequiredQuizChange,
  onControllerReady,
  mediaTag = "video",
}: {
  lessonId: string;
  url: string;
  title: string;
  watchThresholdPct: number;
  /** WATCH_END + completionEnforced — turns on anti-seek while incomplete (D-143). */
  watchEnforced: boolean;
  /** Lesson already COMPLETED — re-watching seeks freely. */
  completed: boolean;
  isAuthenticated: boolean;
  preview: boolean;
  /** Mô phỏng học sinh chặt (D-349): chống tua bật lại dù đang ở chế độ xem thử. */
  simulate?: boolean;
  /** Guest mode (D-233): the end-of-video quiz submit carries the share token
   *  and grades ephemerally (no server refresh). */
  isGuest?: boolean;
  shareToken?: string | null;
  onWatchedEnough: () => void;
  /** Tells the parent whether completion is gated by required in-video questions. */
  onRequiredQuizChange?: (hasRequiredQuiz: boolean) => void;
  /** Hands playback controls to the parent (null on teardown) — D-145 notes. */
  onControllerReady?: (controls: PlayerControls | null) => void;
  /** Render an <audio> element instead of <video> (AUDIO lessons, D-192). Default "video". */
  mediaTag?: "video" | "audio";
}) {
  const router = useRouter();
  const { t } = useTranslation();
  // AUDIO lessons drive playback through a plain <audio> element, which exposes
  // the same native media API as the "direct" video branch — so the whole
  // checkpoint/anti-seek/notes engine below is reused unchanged (D-192).
  const kind: VideoKind = mediaTag === "audio" ? "direct" : kindOf(url);

  // Strict playback: block forward seeks past the furthest genuinely watched
  // point. Off for teacher preview and once the lesson is complete — nhưng BẬT
  // LẠI khi giáo viên xin mô phỏng học sinh chặt (D-349): họ phải cảm nhận đúng
  // cái hàng rào mình vừa dựng, nếu không thì xem thử không kiểm chứng được gì.
  const strict = watchEnforced && !completed && (!preview || simulate);
  const strictRef = useRef(strict);
  useEffect(() => {
    strictRef.current = strict;
  }, [strict]);

  const hostRef = useRef<HTMLDivElement | null>(null);
  // Both <video> and <audio> are HTMLMediaElement — one ref serves the direct
  // (video) and audio branches (currentTime/duration/play/pause all resolve).
  const videoRef = useRef<HTMLMediaElement | null>(null);
  const controllerRef = useRef<Controller | null>(null);

  // Keep the latest callback without re-running the player setup effect.
  const onControllerReadyRef = useRef(onControllerReady);
  useEffect(() => {
    onControllerReadyRef.current = onControllerReady;
  }, [onControllerReady]);

  const [questions, setQuestions] = useState<CheckpointQuestion[]>([]);
  const [required, setRequired] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [answered, setAnswered] = useState<Set<string>>(new Set());
  const [activeQ, setActiveQ] = useState<CheckpointQuestion | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [quizPassed, setQuizPassed] = useState(false);

  // Mirror state into refs so the long-lived poll/SDK callbacks read fresh values.
  const questionsRef = useRef(questions);
  const requiredRef = useRef(required);
  const answeredRef = useRef(answered);
  const activeQRef = useRef(activeQ);
  const resultRef = useRef(result);
  const answersRef = useRef(answers);
  const watchedFired = useRef(false);
  // Removes the one-shot bandwidth-metering `play` listener (D-272) when the
  // media effect tears down before the user ever pressed play.
  const playMeterCleanupRef = useRef<(() => void) | null>(null);
  const quizPassedRef = useRef(quizPassed);
  const isExamRef = useRef(false);
  const guestTicketRef = useRef<string | null>(null);

  // Anti-seek tracking (D-143): furthest continuously watched position, the
  // last sampled time (to tell playback from jumps), the last persisted mark,
  // and the duration (for the ENDED guard, where no tick args are available).
  const maxWatchedRef = useRef(0);
  const lastTimeRef = useRef(0);
  // Set while a "rewatch" rewind is in flight: SDK seeks are async, so a poll
  // tick can still read the pre-seek time (>= the checkpoint) and would
  // instantly re-open the dialog we just closed. Cleared once the reported
  // time lands at the target, or after a timeout in case the seek failed
  // (fail-safe: the checkpoint re-triggers rather than being skippable).
  const rewatchGuardRef = useRef<{ target: number; until: number } | null>(null);
  const lastPersistRef = useRef(0);
  const durationRef = useRef(0);
  const [seekBlocked, setSeekBlocked] = useState(false);
  const seekBlockedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A-B segment loop (audio only, D-192). Owned here so the long-lived tick can
  // read the latest A/B via a ref and seek back to A when playback passes B.
  const [abLoop, setAbLoop] = useState<AbLoop | null>(null);
  const abLoopRef = useRef(abLoop);
  useEffect(() => {
    abLoopRef.current = abLoop;
  }, [abLoop]);

  // ── Fullscreen ↔ checkpoint dialog (z-index/top-layer) ──
  // The browser paints a fullscreen video in the "top layer", ABOVE every
  // portaled element regardless of z-index — so the checkpoint dialog (rendered
  // into document.body) is hidden behind a fullscreen video. Fix: drop out of
  // fullscreen while a question shows, remembering which element was fullscreen
  // so playback can return to it once the learner resumes.
  const fullscreenElRef = useRef<Element | null>(null);
  const [fsExited, setFsExited] = useState(false);
  const fsExitedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(maxWatchedKey(lessonId));
      if (raw) maxWatchedRef.current = Math.max(0, Number(raw) || 0);
    } catch {
      /* storage unavailable (private mode) → session-only tracking */
    }
  }, [lessonId]);

  useEffect(
    () => () => {
      if (seekBlockedTimer.current) clearTimeout(seekBlockedTimer.current);
      if (fsExitedTimer.current) clearTimeout(fsExitedTimer.current);
    },
    [],
  );

  const notifySeekBlocked = useCallback(() => {
    setSeekBlocked(true);
    if (seekBlockedTimer.current) clearTimeout(seekBlockedTimer.current);
    seekBlockedTimer.current = setTimeout(() => setSeekBlocked(false), 3000);
  }, []);

  // Leave fullscreen so the checkpoint dialog isn't hidden behind the top-layer
  // video. Records the element so restoreFullscreen() can re-enter it, and shows
  // a brief notice so the learner understands why fullscreen dropped.
  const exitFullscreenForCheckpoint = useCallback(() => {
    /* v8 ignore next -- SSR guard: this "use client" component only runs
       these callbacks once mounted in the browser, so `document` is never
       undefined in practice. */
    if (typeof document === "undefined") return;
    const el = document.fullscreenElement;
    if (!el) return;
    fullscreenElRef.current = el;
    setFsExited(true);
    if (fsExitedTimer.current) clearTimeout(fsExitedTimer.current);
    fsExitedTimer.current = setTimeout(() => setFsExited(false), 4000);
    const p = document.exitFullscreen?.();
    if (p) p.catch(() => {});
  }, []);

  // Re-enter the fullscreen we left for a checkpoint. Best-effort: browsers
  // require a user gesture, and this runs from the Answer/Continue/Rewatch
  // click — but after an awaited grade the activation may have lapsed, so a
  // rejection is swallowed (the learner just re-clicks fullscreen).
  const restoreFullscreen = useCallback(() => {
    const el = fullscreenElRef.current;
    fullscreenElRef.current = null;
    setFsExited(false);
    if (fsExitedTimer.current) clearTimeout(fsExitedTimer.current);
    if (!el || typeof document === "undefined") return;
    if (document.fullscreenElement || !document.contains(el)) return;
    const p = (el as HTMLElement).requestFullscreen?.();
    if (p) p.catch(() => {});
  }, []);

  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);
  useEffect(() => {
    requiredRef.current = required;
  }, [required]);
  useEffect(() => {
    answeredRef.current = answered;
  }, [answered]);
  useEffect(() => {
    activeQRef.current = activeQ;
  }, [activeQ]);
  useEffect(() => {
    resultRef.current = result;
  }, [result]);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    quizPassedRef.current = quizPassed;
  }, [quizPassed]);

  // Fetch in-video questions (works for any source — the timestamps drive pauses).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // Cùng bộ tham số như đường nộp bài dưới (D-398): `share` để server nhận
        // khách vô danh, `simulate` để nó TẮT `staffBypass` khi chủ khoá mô phỏng
        // học sinh (D-349). Thiếu `share`, server trả 404 và catch dưới nuốt lỗi
        // ⇒ khách xem hết video mà KHÔNG gặp câu chốt nào, không một thông báo.
        const params = new URLSearchParams();
        if (preview) params.set("preview", "1");
        if (simulate) params.set("simulate", "1");
        if (isGuest && shareToken) params.set("share", shareToken);
        const query = params.toString();
        const res = await fetch(`/api/lessons/${lessonId}/quiz${query ? `?${query}` : ""}`);
        const json = await res.json();
        if (active && res.ok && json.success && json.data) {
          isExamRef.current = Boolean(
            json.data.timeLimitSeconds ||
            json.data.poolSize ||
            json.data.shuffleQuestions ||
            json.data.shuffleOptions,
          );
          const qs: CheckpointQuestion[] = [...json.data.questions].sort(
            (a, b) => (a.atSeconds ?? Infinity) - (b.atSeconds ?? Infinity),
          );
          setQuestions(qs);
          setRequired(json.data.required ?? true);

          const userProgress = json.data.userProgress;
          const passingScore = json.data.passingScore ?? 70;
          if (userProgress && userProgress.score >= passingScore) {
            setQuizPassed(true);
            quizPassedRef.current = true;

            // Mark all questions as answered so they don't get paused on checkpoints again
            const passedQIds = new Set<string>(qs.map((q) => q.id));
            setAnswered(passedQIds);
            answeredRef.current = passedQIds;

            // Also show the passed result box
            setResult({
              score: userProgress.score,
              passed: true,
              passingScore,
              results: [],
            });
          }
        }
      } catch {
        /* no questions → plain watch tracking */
      }
    })();
    return () => {
      active = false;
    };
  }, [lessonId, preview, simulate, isGuest, shareToken]);

  // Surface "this video is gated by required questions" to the parent so the
  // single mark-complete hint can be accurate (watch-to-end vs answer-questions).
  useEffect(() => {
    onRequiredQuizChange?.(questions.length > 0 && required);
  }, [questions, required, onRequiredQuizChange]);

  const finalize = useCallback(async () => {
    setSubmitting(true);
    try {
      const cleanedAnswers: Record<string, string[]> = {};
      for (const [qid, opts] of Object.entries(answersRef.current)) {
        cleanedAnswers[qid] = opts.filter((opt) => !opt.endsWith(":false"));
      }
      // An untouched CHART answer still IS an answer (the starting chart):
      // serialize its current parts so grading sees them.
      for (const q of questionsRef.current) {
        if (q.type !== "CHART" || (cleanedAnswers[q.id] ?? []).length > 0) continue;
        const pub = publicChart(q.data);
        if (pub) cleanedAnswers[q.id] = initialChartParts(pub).map(encodeChartAnswerPart);
      }

      // Guest exam mode (D-443 #20/#21 / C4, D-444): if quiz is an exam and user is a guest,
      // call /start to obtain guestTicket before submitting (ticket doesn't require shareToken for trial guest)
      let ticket = guestTicketRef.current;
      if (isGuest && isExamRef.current && !ticket) {
        try {
          const startQs = shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
          const startRes = await fetch(`/api/lessons/${lessonId}/quiz/start${startQs}`, {
            method: "POST",
          });
          const startJson = await startRes.json();
          if (startRes.ok && startJson.success && startJson.data?.guestTicket) {
            ticket = startJson.data.guestTicket;
            guestTicketRef.current = ticket;
          }
        } catch {
          /* best effort; submit will handle ticket validation */
        }
      }

      // Ephemeral (preview/guest) grades without persisting; a guest carries the
      // share token so the server admits them (D-227/233).
      const ephemeral = preview || isGuest;
      const qs = new URLSearchParams();
      if (preview) qs.set("preview", "1");
      if (isGuest && shareToken) qs.set("share", shareToken);
      const query = qs.toString();
      const res = await fetch(`/api/lessons/${lessonId}/quiz/submit${query ? `?${query}` : ""}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers: cleanedAnswers,
          ...(ticket ? { guestTicket: ticket } : {}),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setResult(json.data);
        if (json.data.passed) {
          setQuizPassed(true);
          quizPassedRef.current = true;
          if (watchedFired.current) {
            onWatchedEnough();
          }
          if (!ephemeral) router.refresh();
        }
        return true;
      } else {
        // Temporary until quiz flows are retrofitted to useFormErrors (Phase 2+).
        // handleApiError now returns i18n keys — never show the raw key.
        setDialogError(serverErrorText(t, json.error, t("courses.quiz.submitError")));
        return false;
      }
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : t("courses.quiz.submitErrorShort"));
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [lessonId, preview, isGuest, shareToken, router, onWatchedEnough, t]);

  const nextUnanswered = useCallback(
    (ans: Set<string>) => questionsRef.current.find((q) => !ans.has(q.id)) ?? null,
    [],
  );

  // Shared per-frame logic. Reads refs only, so it's safe in SDK callbacks.
  const tick = useCallback(
    (time: number, duration: number) => {
      const qs = questionsRef.current;
      // Questions gate completion only when the quiz is marked required.
      const gated = qs.length > 0 && requiredRef.current;
      if (duration > 0) durationRef.current = duration;

      // A-B loop (audio, D-192): once playback passes B, jump back to A. This is
      // a backward seek, so it never advances the anti-seek marker below.
      const loop = abLoopRef.current;
      if (loop && loop.b != null && time >= loop.b) {
        controllerRef.current?.seekTo(loop.a);
        lastTimeRef.current = loop.a;
        return;
      }

      // Anti-seek (D-143): only continuous playback advances the furthest-
      // watched marker; a forward jump past it (+grace) snaps back. Rewinding
      // and re-seeking forward up to the marker stay free.
      if (strictRef.current) {
        const delta = time - lastTimeRef.current;
        if (delta > 0 && delta <= CONTINUOUS_STEP_SEC) {
          if (time > maxWatchedRef.current) {
            maxWatchedRef.current = time;
            if (time - lastPersistRef.current > 3) {
              lastPersistRef.current = time;
              try {
                localStorage.setItem(maxWatchedKey(lessonId), String(Math.floor(time)));
              } catch {
                /* storage unavailable */
              }
            }
          }
        } else if (time > maxWatchedRef.current + SEEK_FORWARD_GRACE_SEC) {
          lastTimeRef.current = maxWatchedRef.current;
          controllerRef.current?.seekTo(maxWatchedRef.current);
          notifySeekBlocked();
          // The jumped-to time must not trip checkpoints or the threshold.
          return;
        }
        lastTimeRef.current = time;
      } else {
        lastTimeRef.current = time;
      }

      // Show the next due checkpoint — required or not (engagement either way).
      if (qs.length > 0 && !activeQRef.current && !resultRef.current) {
        const guard = rewatchGuardRef.current;
        if (guard) {
          if (time <= guard.target + 1 || Date.now() > guard.until) {
            rewatchGuardRef.current = null;
          } else {
            // Rewind still in flight — don't re-trigger the checkpoint off
            // the stale pre-seek time.
            return;
          }
        }
        const due = qs.find(
          (q) => q.atSeconds != null && time >= q.atSeconds && !answeredRef.current.has(q.id),
        );
        if (due) {
          controllerRef.current?.pause();
          exitFullscreenForCheckpoint();
          activeQRef.current = due;
          setActiveQ(due);
        }
      }

      // Watch-to-end completes the lesson when watch threshold is met,
      // but if a quiz is required, it must also be passed.
      // Legacy (non-strict) counts the current position, so seeking to the
      // threshold still satisfies it (Coursera-style); strict mode counts only
      // the genuinely watched extent. The small tolerance matters for a 100%
      // threshold: YouTube/Vimeo's sampled currentTime rarely equals the exact
      // duration, so an exact `>=` would never trip (see also handleEnded).
      const progress = strictRef.current ? maxWatchedRef.current : time;
      if (
        !watchedFired.current &&
        duration > 0 &&
        (progress / duration) * 100 >= watchThresholdPct - WATCH_THRESHOLD_TOLERANCE_PCT
      ) {
        watchedFired.current = true;
        if (!gated || quizPassedRef.current) {
          onWatchedEnough();
        }
      }
    },
    [watchThresholdPct, onWatchedEnough, lessonId, notifySeekBlocked, exitFullscreenForCheckpoint],
  );

  const handleEnded = useCallback(() => {
    // Strict mode: reaching ENDED via a seek the poll didn't catch must not
    // count as watching — snap back to the furthest watched point instead.
    const dur = durationRef.current;
    if (strictRef.current && dur > 0) {
      const pct = (maxWatchedRef.current / dur) * 100;
      if (pct < watchThresholdPct - WATCH_THRESHOLD_TOLERANCE_PCT) {
        lastTimeRef.current = maxWatchedRef.current;
        controllerRef.current?.seekTo(maxWatchedRef.current);
        notifySeekBlocked();
        return;
      }
    }
    // Reaching the end satisfies a watch-to-end threshold (esp. 100%, which the
    // sampled currentTime may never quite reach, or which is missed when the
    // poll stops on pause/ended) — but if a quiz is required, it must also be passed.
    const gated = questionsRef.current.length > 0 && requiredRef.current;
    if (!watchedFired.current) {
      watchedFired.current = true;
      if (!gated || quizPassedRef.current) {
        onWatchedEnough();
      }
    }
    // Only required questions gate completion (and thus need grading at the end).
    if (!requiredRef.current || questionsRef.current.length === 0 || resultRef.current) return;
    const next = nextUnanswered(answeredRef.current);
    if (next) {
      exitFullscreenForCheckpoint();
      activeQRef.current = next;
      setActiveQ(next);
    } else {
      void finalize();
    }
  }, [
    nextUnanswered,
    finalize,
    onWatchedEnough,
    watchThresholdPct,
    notifySeekBlocked,
    exitFullscreenForCheckpoint,
  ]);

  // The player-setup effect must NOT depend on tick/handleEnded identity, or an
  // unstable `onWatchedEnough` (or any parent re-render — settings change, the
  // completion milestone itself calling setCriteriaMet, router.refresh) would
  // tear down and recreate the YouTube/Vimeo player, restarting playback from 0.
  // So we read the latest callbacks through refs and key the setup effect only
  // on [kind, url].
  const tickRef = useRef(tick);
  const handleEndedRef = useRef(handleEnded);
  useEffect(() => {
    tickRef.current = tick;
  }, [tick]);
  useEffect(() => {
    handleEndedRef.current = handleEnded;
  }, [handleEnded]);

  // hls.js instance for the current HLS source, exposed only so `QualityMenu`
  // can read `.levels`/drive `.currentLevel` — playback itself doesn't need it
  // in state (see the `hls` local var captured by the controller's `destroy`).
  const [hlsInstance, setHlsInstance] = useState<import("hls.js").default | null>(null);

  // ── Set up the player + a polling loop for the current time ──
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;
    const w = window as WindowWithSdks;

    const startPolling = () => {
      interval = setInterval(() => {
        const c = controllerRef.current;
        /* v8 ignore next -- `c` is only null in the sliver between an
           in-flight interval callback and this same effect's teardown
           (which also clearInterval()s), not deterministically reproducible. */
        if (c) tickRef.current(c.getTime(), c.getDuration());
      }, 400);
    };

    if (kind === "direct" || kind === "hls") {
      const v = videoRef.current;
      /* v8 ignore next -- the <video>/<audio> ref is attached by React before
         this effect ever runs (it depends on [kind, url], not layout timing),
         so `v` is always set for this kind. */
      if (v) {
        // HLS (Bunny, D-193): Safari plays it natively; elsewhere attach hls.js.
        // Either way playback runs through the same native <video>, so the whole
        // checkpoint/anti-seek/notes engine below is reused unchanged.
        let hls: import("hls.js").default | null = null;
        if (kind === "hls") {
          // Bunny HLS: attached via the shared helper, which re-signs every
          // sub-request (D-194). Playback stays on this same <video>, so the
          // checkpoint/anti-seek/notes engine below is reused unchanged.
          void attachHls(v, url).then((instance) => {
            if (cancelled) {
              instance?.destroy();
              return;
            }
            hls = instance;
            setHlsInstance(instance);
          });
        }
        // `direct` (and audio) bind their `src` in the JSX below.
        controllerRef.current = {
          getTime: () => v.currentTime,
          getDuration: () => v.duration || 0,
          pause: () => v.pause(),
          play: () => void v.play().catch(() => {}),
          seekTo: (s) => {
            v.currentTime = s;
          },
          destroy: () => {
            if (hls) hls.destroy();
          },
        };
        // Bandwidth metering (D-272, D-443 #23, D-444). Fires ONCE per mount, on the first real
        // `play`, and only for HLS — that is the Bunny-hosted case we actually
        // pay egress for; a YouTube/Vimeo embed costs us nothing. Guests send
        // `?share=` to meter against the course owner (or trial without share). Fire-and-forget:
        // metering must never disturb playback, so errors are swallowed.
        if (kind === "hls" && (isAuthenticated || isGuest)) {
          const onFirstPlay = () => {
            v.removeEventListener("play", onFirstPlay);
            const query = shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
            void apiFetch(`/api/lessons/${lessonId}/video-play${query}`, { method: "POST" }).catch(
              () => {},
            );
          };
          v.addEventListener("play", onFirstPlay);
          playMeterCleanupRef.current = () => v.removeEventListener("play", onFirstPlay);
        }
        onControllerReadyRef.current?.(controllerRef.current);
        startPolling();
      }
    } else if (kind === "youtube") {
      const id = youTubeId(url);
      loadScriptOnce("https://www.youtube.com/iframe_api", "yt-iframe-api").then(() => {
        const create = () => {
          if (cancelled || !hostRef.current || !w.YT) return;
          // The YT events hand back the player as `event.target`, so we don't
          // need an outer reference to it.
          new w.YT.Player(hostRef.current, {
            videoId: id,
            playerVars: { rel: 0, modestbranding: 1 },
            events: {
              onReady: (e: { target: YTPlayer }) => {
                const p = e.target;
                controllerRef.current = {
                  getTime: () => p.getCurrentTime() || 0,
                  getDuration: () => p.getDuration() || 0,
                  pause: () => p.pauseVideo(),
                  play: () => p.playVideo(),
                  seekTo: (s) => p.seekTo(s, true),
                  destroy: () => p.destroy(),
                };
                onControllerReadyRef.current?.(controllerRef.current);
                startPolling();
              },
              onStateChange: (e: { data: number }) => {
                if (w.YT && e.data === w.YT.PlayerState.ENDED) handleEndedRef.current();
              },
            },
          });
        };
        // The API may need a moment to attach YT.Player.
        if (w.YT?.Player) create();
        else {
          const prev = w.onYouTubeIframeAPIReady;
          w.onYouTubeIframeAPIReady = () => {
            prev?.();
            create();
          };
        }
      });
    } else {
      // Vimeo
      loadScriptOnce("https://player.vimeo.com/api/player.js", "vimeo-sdk").then(() => {
        if (cancelled || !hostRef.current || !w.Vimeo) return;
        const player = new w.Vimeo.Player(hostRef.current, { url, responsive: true });
        let last = 0;
        let dur = 0;
        player.on("timeupdate", (d) => {
          last = d.seconds;
          dur = d.duration;
          tickRef.current(last, dur);
        });
        player.on("seeked", (d) => {
          last = d.seconds;
          dur = d.duration;
          tickRef.current(last, dur);
        });
        player.on("ended", () => handleEndedRef.current());
        controllerRef.current = {
          getTime: () => last,
          getDuration: () => dur,
          pause: () => void player.pause(),
          play: () => void player.play(),
          seekTo: (s) => {
            last = s;
            void player.setCurrentTime(s);
          },
          destroy: () => void player.destroy(),
        };
        onControllerReadyRef.current?.(controllerRef.current);
      });
    }

    return () => {
      cancelled = true;
      if (interval) clearInterval(interval);
      playMeterCleanupRef.current?.();
      playMeterCleanupRef.current = null;
      controllerRef.current?.destroy();
      controllerRef.current = null;
      onControllerReadyRef.current?.(null);
      setHlsInstance(null);
    };
  }, [kind, url, lessonId, isAuthenticated, isGuest, shareToken]);

  // Answer-state helpers matching QuizQuestionItem's contract (same semantics as
  // QuizRunner's, minus the localStorage draft — a checkpoint is answered in place).
  const select = useCallback(
    (q: Question, optionId: string, trueFalseVal?: "true" | "false" | "") => {
      setAnswers((prev) => {
        const cur = prev[q.id] ?? [];
        let updated: Record<string, string[]>;
        if (q.type === "TRUE_FALSE") {
          const filtered = cur.filter((x) => x !== optionId && x !== optionId + ":false");
          /* v8 ignore else -- unreachable: select() is only ever called with trueFalseVal "true" or "false" (same shared UI pattern as QuizRunner) */
          if (trueFalseVal === "true") {
            filtered.push(optionId);
          } else if (trueFalseVal === "false") {
            filtered.push(optionId + ":false");
          }
          updated = { ...prev, [q.id]: filtered };
        } else if (q.type === "MULTIPLE_CHOICE") {
          updated = {
            ...prev,
            [q.id]: cur.includes(optionId) ? cur.filter((x) => x !== optionId) : [...cur, optionId],
          };
        } else {
          updated = { ...prev, [q.id]: [optionId] };
        }
        answersRef.current = updated;
        return updated;
      });
    },
    [],
  );

  // Indexed answers for FILL_BLANK (per blank) and MATCHING (per left item).
  const setIndexed = useCallback((q: Question, index: number, value: string) => {
    setAnswers((prev) => {
      const cur = [...(prev[q.id] ?? [])];
      while (cur.length <= index) cur.push("");
      cur[index] = value;
      const updated = { ...prev, [q.id]: cur };
      answersRef.current = updated;
      return updated;
    });
  }, []);

  // Replace the whole answer array under an arbitrary key. CHART/CLASSIFICATION
  // serialize all parts at once (key = question id); GROUP children use "<qid>::<childId>".
  const setByKey = useCallback((key: string, values: string[]) => {
    setAnswers((prev) => {
      const updated = { ...prev, [key]: values };
      answersRef.current = updated;
      return updated;
    });
  }, []);

  const setWhole = useCallback(
    (q: Question, values: string[]) => setByKey(q.id, values),
    [setByKey],
  );

  const [dialogError, setDialogError] = useState<string | null>(null);

  // Clear the error only when the dialog moves to a DIFFERENT question (or
  // closes) — reshuffling after a wrong answer swaps the activeQ object for a
  // new one with the same id, and that must not wipe the just-set
  // checkpointWrong message (the learner would see no feedback at all).
  const activeQId = activeQ?.id ?? null;
  useEffect(() => {
    setDialogError(null);
  }, [activeQId]);

  // Reshuffle a question's options after a wrong required-checkpoint answer
  // (D-143): the learner retries until correct, so at least make positional
  // guessing useless. True/false keeps its statement order (the answer is a
  // per-statement value, not a position).
  const reshuffleOptions = (questionId: string) => {
    const next = questionsRef.current.map((q) =>
      q.id === questionId && q.type !== "TRUE_FALSE" ? { ...q, options: shuffleArr(q.options) } : q,
    );
    questionsRef.current = next;
    setQuestions(next);
    const updated = next.find((q) => q.id === questionId);
    /* v8 ignore next -- `updated` always exists (questionId came from the
       array just mapped over) and reshuffleOptions is only ever called
       synchronously against the currently active question. */
    if (updated && activeQRef.current?.id === questionId) {
      activeQRef.current = updated;
      setActiveQ(updated);
    }
  };

  const confirmAnswer = async () => {
    /* v8 ignore next -- confirmAnswer only fires from the dialog's primary
       button, which the JSX disables whenever activeQ is null. */
    if (!activeQ) return;
    // Per-type completeness, shared with the quiz page (a FILL_BLANK needs every
    // blank typed, a GROUP every child done, …) — not just "an option is picked".
    const missing = unansweredKey(activeQ, answers);
    /* v8 ignore next -- the same button is also disabled whenever
       unansweredKey(activeQ, answers) !== null, so `missing` is already
       falsy by the time this actually runs. */
    if (missing) {
      setDialogError(t(missing));
      return;
    }

    setDialogError(null);

    // Required checkpoints are graded immediately (D-143): a wrong answer
    // keeps the video paused — retry (with reshuffled options) until correct.
    // Checkpoint bắt buộc phải chấm cả cho khách có link chia sẻ và học thử (D-443 M4, D-444).
    if (requiredRef.current && (isAuthenticated || isGuest) && activeQ.atSeconds != null) {
      setSubmitting(true);
      try {
        const query = shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
        const res = await fetch(`/api/lessons/${lessonId}/quiz/check${query}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionId: activeQ.id,
            answers: answersFor(activeQ, answers),
            // A GROUP's children answer under composite keys, so they ride separately.
            ...(activeQ.type === "GROUP"
              ? { groupAnswers: groupAnswersFor(activeQ, answers) }
              : {}),
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          // Temporary until quiz flows are retrofitted to useFormErrors (Phase 2+).
          // handleApiError now returns i18n keys — never show the raw key.
          setDialogError(serverErrorText(t, json.error, t("courses.quiz.submitError")));
          return;
        }
        if (!json.data.correct) {
          setDialogError(t("courses.video.checkpointWrong"));
          // Reset the selection: after the reshuffle the old picks would
          // otherwise stay checked on whatever options landed in their place.
          setAnswers((prev) => {
            const updated = { ...prev, [activeQ.id]: [] };
            answersRef.current = updated;
            return updated;
          });
          reshuffleOptions(activeQ.id);
          return;
        }
      } catch (e) {
        setDialogError(e instanceof Error ? e.message : t("courses.quiz.submitErrorShort"));
        return;
      } finally {
        setSubmitting(false);
      }
    }

    const nextAnswered = new Set(answered).add(activeQ.id);
    answeredRef.current = nextAnswered;
    setAnswered(nextAnswered);

    // Only chain straight to a question that is ALSO due right now: another
    // checkpoint sharing this timestamp, or — at the video's end — any remaining
    // question. A future checkpoint must NOT open here; the poll (`tick`) opens it
    // when playback actually reaches its second. Chaining blindly through every
    // unanswered question (the old `nextUnanswered`) is what made all later
    // questions pop up one after another right after the first was answered.
    /* v8 ignore next -- controllerRef.current is set synchronously by the
       player-setup effect for every source kind before any checkpoint dialog
       (and thus confirmAnswer) can appear. */
    const time = controllerRef.current?.getTime() ?? 0;
    const atEnd = durationRef.current > 0 && time >= durationRef.current - 1;
    const next =
      questionsRef.current.find(
        (q) => !nextAnswered.has(q.id) && (atEnd || (q.atSeconds != null && time >= q.atSeconds)),
      ) ?? null;

    if (next) {
      setActiveQ(next);
      activeQRef.current = next;
      return;
    }

    // No further due questions. Grade as soon as EVERY question is answered
    // (required quizzes); otherwise close the dialog and resume playback so the
    // next checkpoint can trigger at its own timestamp.
    const allAnswered = questionsRef.current.every((q) => nextAnswered.has(q.id));
    if (requiredRef.current && allAnswered) {
      void finalize().then((success) => {
        if (success) {
          setActiveQ(null);
          activeQRef.current = null;
          // Resume playback when the last checkpoint sat mid-video; at the
          // end (finalize also runs from handleEnded) play() would restart.
          const c = controllerRef.current;
          if (c && durationRef.current > 0 && c.getTime() < durationRef.current - 1) {
            c.play();
            restoreFullscreen();
          }
        }
      });
    } else {
      setActiveQ(null);
      activeQRef.current = null;
      controllerRef.current?.play();
      restoreFullscreen();
    }
  };

  // A required checkpoint the learner can actually be graded on — the case
  // where a wrong answer blocks (D-143). End-of-video questions (atSeconds
  // null) keep the plain "continue" flow.
  const gradedCheckpoint =
    !!activeQ && required && (isAuthenticated || isGuest) && activeQ.atSeconds != null;

  // "Xem lại video" is safe on ANY timestamped checkpoint — it only rewinds and
  // re-opens the question. Tying it to `gradedCheckpoint` hid it on ungraded
  // checkpoints (non-required / teacher preview / guest), stranding a learner who
  // forgot the segment (the fill-blank-in-preview bug). Show it whenever there's
  // a mid-video moment to rewind to; end-of-video questions (atSeconds null) have
  // none, so they keep the plain continue flow.
  const canRewatch = !!activeQ && activeQ.atSeconds != null;

  // "Xem lại video": close the dialog and rewind a bit before the checkpoint
  // so the learner can re-watch the segment. The question stays unanswered, so
  // the tick re-opens it when playback reaches its timestamp again.
  const rewatchCheckpoint = () => {
    const q = activeQRef.current;
    /* v8 ignore next -- the "Rewatch" button only renders when canRewatch is
       true, which already requires activeQ.atSeconds != null. */
    if (!q || q.atSeconds == null) return;
    setAnswers((prev) => {
      const updated = { ...prev, [q.id]: [] };
      answersRef.current = updated;
      return updated;
    });
    setDialogError(null);
    const target = Math.max(0, q.atSeconds - CHECKPOINT_REWIND_SEC);
    // Guard BEFORE closing the dialog: once activeQ is null the poll would
    // re-trigger this checkpoint off the stale pre-seek time (async SDK seek).
    rewatchGuardRef.current = { target, until: Date.now() + 3000 };
    setActiveQ(null);
    activeQRef.current = null;
    lastTimeRef.current = target;
    controllerRef.current?.seekTo(target);
    controllerRef.current?.play();
    restoreFullscreen();
  };

  const retry = () => {
    guestTicketRef.current = null;
    setResult(null);
    resultRef.current = null;
    setAnswers({});
    answersRef.current = {};
    setAnswered(new Set());
    answeredRef.current = new Set();
    setQuizPassed(false);
    quizPassedRef.current = false;
    controllerRef.current?.play();
  };

  return (
    <Box>
      {kind === "direct" || kind === "hls" ? (
        <Box
          component={mediaTag === "audio" ? "audio" : "video"}
          ref={videoRef}
          controls
          preload="metadata"
          // HLS binds its src in the setup effect (hls.js / Safari-native), so
          // the browser doesn't try to load the .m3u8 natively where unsupported.
          src={kind === "hls" ? undefined : url}
          title={title}
          onTimeUpdate={() => {
            const v = videoRef.current;
            /* v8 ignore next -- this handler is bound to the very <video>/
               <audio> element `videoRef` points at, so `v` is always the same
               truthy node the event just fired on. */
            if (v) tick(v.currentTime, v.duration || 0);
          }}
          onSeeked={() => {
            const v = videoRef.current;
            /* v8 ignore next -- same as onTimeUpdate above. */
            if (v) tick(v.currentTime, v.duration || 0);
          }}
          onEnded={handleEnded}
          sx={{
            width: "100%",
            ...(mediaTag === "audio"
              ? {}
              : {
                  borderRadius: 3,
                  backgroundColor: "common.black",
                  border: (theme) => {
                    /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
                    const p = (theme.vars || theme).palette;
                    return `1px solid rgba(${p.primary.mainChannel} / 0.18)`;
                  },
                }),
          }}
        />
      ) : (
        <Box
          sx={{
            position: "relative",
            width: "100%",
            paddingBottom: "56.25%",
            borderRadius: 3,
            overflow: "hidden",
            border: (theme) => {
              /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
              const p = (theme.vars || theme).palette;
              return `1px solid rgba(${p.primary.mainChannel} / 0.18)`;
            },
            "& iframe": {
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              border: 0,
            },
          }}
        >
          <Box ref={hostRef} sx={{ position: "absolute", inset: 0 }} />
        </Box>
      )}

      {kind === "hls" ? (
        <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 0.5 }}>
          <QualityMenu hls={hlsInstance} />
        </Box>
      ) : null}

      {mediaTag === "audio" ? (
        <AudioControls
          /* v8 ignore next -- controllerRef.current is set synchronously by
             the player-setup effect (kind is forced "direct" for audio)
             before AudioControls' buttons can be clicked. */
          getTime={() => controllerRef.current?.getTime() ?? 0}
          /* v8 ignore next -- AudioControls declares `seekTo` in its props
             but doesn't currently call it anywhere in its own body (dead
             prop wiring, not a VideoLessonPlayer branch). */
          seekTo={(s) => controllerRef.current?.seekTo(s)}
          setRate={(r) => {
            /* v8 ignore next -- same as above: videoRef.current is always
               set for mediaTag "audio" (kind is forced "direct") by the time
               a speed button can be clicked. */
            if (videoRef.current) videoRef.current.playbackRate = r;
          }}
          loop={abLoop}
          onSetA={(a) => setAbLoop({ a, b: null })}
          // A B at or before A would make the tick above seek back to A on every
          // frame — pinning playback AND early-returning past the checkpoint /
          // watch-threshold logic, so the lesson could never complete. Ignore it.
          onSetB={(b) => {
            // The "Set B" button is `disabled={!loop}` in AudioControls, so
            // onSetB can only fire once `prev` (abLoop) is already set; the
            // null-prev fallback below guards a value this callback prop
            // could theoretically receive if reused elsewhere.
            setAbLoop((prev) => {
              /* v8 ignore next -- see comment above: prev is never null via the real UI */
              if (!prev) return { a: 0, b };
              return b > prev.a ? { ...prev, b } : prev;
            });
          }}
          onClearLoop={() => setAbLoop(null)}
          t={t}
        />
      ) : null}

      {seekBlocked ? (
        <ModernAlert severity="info" sx={{ mt: 2 }}>
          {t("courses.video.seekBlocked")}
        </ModernAlert>
      ) : null}

      {fsExited ? (
        <ModernAlert severity="info" sx={{ mt: 2 }}>
          {t("courses.video.fullscreenExited")}
        </ModernAlert>
      ) : null}

      {result ? (
        <ModernAlert severity={result.passed ? "success" : "warning"} sx={{ mt: 2 }}>
          {t("courses.quiz.yourScore")} <b>{result.score}%</b> —{" "}
          {result.passed
            ? t("courses.quiz.passed")
            : t("courses.quiz.failed", { score: result.passingScore })}
          {!result.passed ? (
            <Box sx={{ mt: 1 }}>
              <ModernButton size="small" buttonVariant="secondary" onClick={retry}>
                {t("courses.video.rewatch")}
              </ModernButton>
            </Box>
          ) : null}
        </ModernAlert>
      ) : null}

      {/* Per-question review, revealed only once the quiz is finalized (owner
          directive, opt 3) — the in-video checkpoint above deliberately never
          shows the answer key mid-video. Reuses the SAME shared renderer as
          the full-page QuizRunner's post-submit review (`r` + `result` set,
          `disabled`), so every question type's answer key (fill-blank accepted
          answers, matching pairs, chart/classification key, group children)
          renders identically here. */}
      {result && (result.results?.length ?? 0) > 0 ? (
        <Stack spacing={2} sx={{ mt: 2 }}>
          {questions.map((q, qi) => (
            <QuizQuestionItem
              key={q.id}
              q={q}
              qi={qi}
              selected={answers[q.id] ?? EMPTY_ANSWERS}
              r={result.results.find((x) => x.questionId === q.id)}
              disabled
              select={select}
              setIndexed={setIndexed}
              setWhole={setWhole}
              setByKey={setByKey}
              answers={answers}
              t={t}
              result={result}
            />
          ))}
        </Stack>
      ) : null}

      {/* Checkpoint question — blocks until answered. */}
      <ModernDialog
        open={activeQ !== null}
        onClose={() => {}}
        maxWidth={RICH_TYPES.has(activeQ?.type ?? "") ? "md" : "sm"}
        title={t("courses.video.checkpointTitle")}
        showClose={false}
        footer={
          <>
            {/* Rewatch gets NO spinner on purpose (D-347/D5): rewatchCheckpoint is
                entirely synchronous — it seeks the player back and closes the
                dialog. `disabled` only stops a rewind mid-grade. */}
            {canRewatch ? (
              <ModernButton
                buttonVariant="secondary"
                disabled={submitting}
                onClick={rewatchCheckpoint}
              >
                {t("courses.video.rewatch")}
              </ModernButton>
            ) : null}
            <ModernButton
              buttonVariant="primary"
              disabled={!activeQ || unansweredKey(activeQ, answers) !== null}
              loading={submitting}
              onClick={confirmAnswer}
            >
              {t(gradedCheckpoint ? "courses.video.answer" : "courses.video.continue")}
            </ModernButton>
          </>
        }
      >
        {activeQ ? (
          <Fade in={!!activeQ} key={activeQ.id} timeout={400}>
            <Stack spacing={1}>
              {dialogError ? <ModernAlert severity="error">{dialogError}</ModernAlert> : null}
              {!isAuthenticated && !isGuest ? (
                <ModernAlert severity="info">{t("courses.quiz.signInToTake")}</ModernAlert>
              ) : null}
              {/* The SAME renderer as the quiz page, so prompt/answer media, MathText
                  and every question type (fill-blank, matching, chart, classification,
                  group) work here too. `result` stays null: a checkpoint is graded via
                  /quiz/check, which never reveals the answer key mid-video. */}
              <QuizQuestionItem
                q={activeQ}
                qi={questions.findIndex((x) => x.id === activeQ.id)}
                selected={answers[activeQ.id] ?? EMPTY_ANSWERS}
                r={undefined}
                disabled={submitting}
                select={select}
                setIndexed={setIndexed}
                setWhole={setWhole}
                setByKey={setByKey}
                answers={answers}
                t={t}
                result={null}
                container="plain"
                // Server-counted audio plays (D-250) apply while the learner is
                // ANSWERING. The post-grade review block below deliberately omits
                // them: replaying the clip to study a graded answer is a feature,
                // and there is nothing left to game.
                lessonId={lessonId}
                shareToken={shareToken}
              />
            </Stack>
          </Fade>
        ) : null}
      </ModernDialog>
    </Box>
  );
}
