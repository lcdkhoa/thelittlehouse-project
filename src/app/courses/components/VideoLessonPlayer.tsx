"use client";

import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Radio,
  Stack,
  Typography,
  Fade,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

// Grace applied to the watch threshold so a "100%" target is actually reachable:
// sampled player time lags the true duration by a few tenths of a second.
const WATCH_THRESHOLD_TOLERANCE_PCT = 1;

// ── Source detection ──────────────────────────────────────────────────────────
type VideoKind = "youtube" | "vimeo" | "direct";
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
  return "direct";
}

// ── Minimal typings for the externally-loaded player SDKs ──────────────────────
interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  pauseVideo(): void;
  playVideo(): void;
  destroy(): void;
}
interface VimeoPlayer {
  pause(): Promise<unknown>;
  play(): Promise<unknown>;
  on(event: string, cb: (data: { seconds: number; duration: number }) => void): void;
  destroy(): Promise<unknown>;
}
type WindowWithSdks = Window & {
  YT?: { Player: new (el: Element, cfg: unknown) => YTPlayer; PlayerState: { ENDED: number } };
  onYouTubeIframeAPIReady?: () => void;
  Vimeo?: { Player: new (el: Element, cfg: unknown) => VimeoPlayer };
};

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

/** Unified playback controller across the three source kinds. */
interface Controller {
  getTime(): number;
  getDuration(): number;
  pause(): void;
  play(): void;
  destroy(): void;
}

interface Option {
  id: string;
  text: string;
}
interface Question {
  id: string;
  prompt: string;
  type: string;
  atSeconds: number | null;
  options: Option[];
}
interface SubmitResult {
  score: number;
  passed: boolean;
  passingScore: number;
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
  isAuthenticated,
  preview,
  onWatchedEnough,
  onRequiredQuizChange,
}: {
  lessonId: string;
  url: string;
  title: string;
  watchThresholdPct: number;
  isAuthenticated: boolean;
  preview: boolean;
  onWatchedEnough: () => void;
  /** Tells the parent whether completion is gated by required in-video questions. */
  onRequiredQuizChange?: (hasRequiredQuiz: boolean) => void;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const kind = kindOf(url);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controllerRef = useRef<Controller | null>(null);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [required, setRequired] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [answered, setAnswered] = useState<Set<string>>(new Set());
  const [activeQ, setActiveQ] = useState<Question | null>(null);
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
  const quizPassedRef = useRef(quizPassed);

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
        const res = await fetch(`/api/lessons/${lessonId}/quiz`);
        const json = await res.json();
        if (active && res.ok && json.success && json.data) {
          const qs: Question[] = [...json.data.questions].sort(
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
  }, [lessonId]);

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

      const res = await fetch(
        `/api/lessons/${lessonId}/quiz/submit${preview ? "?preview=1" : ""}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: cleanedAnswers }),
        },
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setResult(json.data);
        if (json.data.passed) {
          setQuizPassed(true);
          quizPassedRef.current = true;
          if (watchedFired.current) {
            onWatchedEnough();
          }
          if (!preview) router.refresh();
        }
        return true;
      } else {
        setDialogError(json.error ?? t("courses.quiz.submitError"));
        return false;
      }
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : t("courses.quiz.submitErrorShort"));
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [lessonId, preview, router, onWatchedEnough, t]);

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

      // Show the next due checkpoint — required or not (engagement either way).
      if (qs.length > 0 && !activeQRef.current && !resultRef.current) {
        const due = qs.find(
          (q) => q.atSeconds != null && time >= q.atSeconds && !answeredRef.current.has(q.id),
        );
        if (due) {
          controllerRef.current?.pause();
          activeQRef.current = due;
          setActiveQ(due);
        }
      }

      // Watch-to-end completes the lesson when watch threshold is met,
      // but if a quiz is required, it must also be passed.
      // Seeking counts because we read `time`. The small tolerance matters for a
      // 100% threshold: YouTube/Vimeo's sampled currentTime rarely equals the
      // exact duration, so an exact `>=` would never trip (see also handleEnded).
      if (
        !watchedFired.current &&
        duration > 0 &&
        (time / duration) * 100 >= watchThresholdPct - WATCH_THRESHOLD_TOLERANCE_PCT
      ) {
        watchedFired.current = true;
        if (!gated || quizPassedRef.current) {
          onWatchedEnough();
        }
      }
    },
    [watchThresholdPct, onWatchedEnough],
  );

  const handleEnded = useCallback(() => {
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
      activeQRef.current = next;
      setActiveQ(next);
    } else {
      void finalize();
    }
  }, [nextUnanswered, finalize, onWatchedEnough]);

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

  // ── Set up the player + a polling loop for the current time ──
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;
    const w = window as WindowWithSdks;

    const startPolling = () => {
      interval = setInterval(() => {
        const c = controllerRef.current;
        if (c) tickRef.current(c.getTime(), c.getDuration());
      }, 400);
    };

    if (kind === "direct") {
      const v = videoRef.current;
      if (v) {
        controllerRef.current = {
          getTime: () => v.currentTime,
          getDuration: () => v.duration || 0,
          pause: () => v.pause(),
          play: () => void v.play().catch(() => {}),
          destroy: () => {},
        };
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
                  destroy: () => p.destroy(),
                };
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
          destroy: () => void player.destroy(),
        };
      });
    }

    return () => {
      cancelled = true;
      if (interval) clearInterval(interval);
      controllerRef.current?.destroy();
      controllerRef.current = null;
    };
  }, [kind, url]);

  const select = (q: Question, optionId: string) => {
    setAnswers((prev) => {
      const cur = prev[q.id] ?? [];
      if (q.type === "MULTIPLE_CHOICE") {
        return {
          ...prev,
          [q.id]: cur.includes(optionId) ? cur.filter((x) => x !== optionId) : [...cur, optionId],
        };
      }
      return { ...prev, [q.id]: [optionId] };
    });
  };

  const [dialogError, setDialogError] = useState<string | null>(null);

  useEffect(() => {
    setDialogError(null);
  }, [activeQ]);

  const confirmAnswer = () => {
    if (!activeQ) return;
    const selected = answers[activeQ.id] ?? [];
    if (activeQ.type === "TRUE_FALSE") {
      const allAnswered = activeQ.options.every(
        (o) => selected.includes(o.id) || selected.includes(o.id + ":false"),
      );
      if (!allAnswered) {
        setDialogError(t("courses.quiz.unansweredTrueFalseError"));
        return;
      }
    } else {
      if (selected.length === 0) {
        setDialogError(t("courses.quiz.unansweredError"));
        return;
      }
    }

    setDialogError(null);
    const nextAnswered = new Set(answered).add(activeQ.id);
    answeredRef.current = nextAnswered;
    setAnswered(nextAnswered);

    const next = nextUnanswered(nextAnswered);
    if (next) {
      setActiveQ(next);
      activeQRef.current = next;
    } else {
      if (requiredRef.current) {
        void finalize().then((success) => {
          if (success) {
            setActiveQ(null);
            activeQRef.current = null;
          }
        });
      } else {
        setActiveQ(null);
        activeQRef.current = null;
        controllerRef.current?.play();
      }
    }
  };

  const retry = () => {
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
      {kind === "direct" ? (
        <Box
          component="video"
          ref={videoRef}
          controls
          preload="metadata"
          src={url}
          title={title}
          onTimeUpdate={() => {
            const v = videoRef.current;
            if (v) tick(v.currentTime, v.duration || 0);
          }}
          onSeeked={() => {
            const v = videoRef.current;
            if (v) tick(v.currentTime, v.duration || 0);
          }}
          onEnded={handleEnded}
          sx={{
            width: "100%",
            borderRadius: 3,
            backgroundColor: "common.black",
            border: (theme) =>
              `1px solid ${alpha(theme.palette.primary.main, theme.palette.mode === "light" ? 0.15 : 0.2)}`,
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
            border: (theme) =>
              `1px solid ${theme.palette.mode === "light" ? "rgba(79,70,229,0.15)" : "rgba(165,180,252,0.2)"}`,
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

      {result ? (
        <ModernAlert severity={result.passed ? "success" : "warning"} sx={{ mt: 2 }}>
          {t("courses.quiz.yourScore")} <b>{result.score}%</b> —{" "}
          {result.passed
            ? t("courses.quiz.passed")
            : t("courses.quiz.failed", { score: result.passingScore })}
          {!result.passed ? (
            <Box sx={{ mt: 1 }}>
              <Button size="small" variant="outlined" onClick={retry}>
                {t("courses.video.rewatch")}
              </Button>
            </Box>
          ) : null}
        </ModernAlert>
      ) : null}

      {/* Checkpoint question — blocks until answered. */}
      <ModernDialog
        open={activeQ !== null}
        onClose={() => {}}
        maxWidth="sm"
        title={t("courses.video.checkpointTitle")}
        showClose={false}
        footer={
          <Button
            variant="contained"
            disabled={!activeQ || (answers[activeQ.id]?.length ?? 0) === 0 || submitting}
            onClick={confirmAnswer}
          >
            {t("courses.video.continue")}
          </Button>
        }
      >
        {activeQ ? (
          <Fade in={!!activeQ} key={activeQ.id} timeout={400}>
            <Stack spacing={1}>
              {dialogError ? <ModernAlert severity="error">{dialogError}</ModernAlert> : null}
              {!isAuthenticated ? (
                <ModernAlert severity="info">{t("courses.quiz.signInToTake")}</ModernAlert>
              ) : null}
              <Typography variant="body1" sx={{ fontWeight: 600 }}>
                {activeQ.prompt}
              </Typography>
              {activeQ.type === "TRUE_FALSE" ? (
                <Stack spacing={1.5} sx={{ mt: 1 }}>
                  {activeQ.options.map((o) => {
                    const selected = answers[activeQ.id] ?? [];
                    let currentValue = "";
                    if (selected.includes(o.id)) {
                      currentValue = "true";
                    } else if (selected.includes(o.id + ":false")) {
                      currentValue = "false";
                    }

                    return (
                      <Stack
                        key={o.id}
                        direction="row"
                        sx={{
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 2,
                          py: 0.5,
                        }}
                      >
                        <Typography variant="body2" sx={{ flex: 1 }}>
                          {o.text}
                        </Typography>
                        <ModernTextField
                          select
                          value={currentValue}
                          disabled={submitting}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAnswers((prev) => {
                              const cur = prev[activeQ.id] ?? [];
                              const filtered = cur.filter(
                                (x) => x !== o.id && x !== o.id + ":false",
                              );
                              if (val === "true") {
                                filtered.push(o.id);
                              } else if (val === "false") {
                                filtered.push(o.id + ":false");
                              }
                              const updated = { ...prev, [activeQ.id]: filtered };
                              answersRef.current = updated;
                              return updated;
                            });
                          }}
                          sx={{ minWidth: 120 }}
                          size="small"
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
                activeQ.options.map((o) => {
                  const checked = (answers[activeQ.id] ?? []).includes(o.id);
                  return (
                    <FormControlLabel
                      key={o.id}
                      control={
                        activeQ.type === "MULTIPLE_CHOICE" ? (
                          <Checkbox
                            checked={checked}
                            disabled={submitting}
                            onChange={() => select(activeQ, o.id)}
                          />
                        ) : (
                          <Radio
                            checked={checked}
                            disabled={submitting}
                            onChange={() => select(activeQ, o.id)}
                          />
                        )
                      }
                      label={o.text}
                    />
                  );
                })
              )}
            </Stack>
          </Fade>
        ) : null}
      </ModernDialog>
    </Box>
  );
}
