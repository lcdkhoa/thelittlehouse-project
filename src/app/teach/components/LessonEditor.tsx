"use client";

import { useShellLeaveGuard } from "@/components/AppShell/leave-guard";

import {
  Box,
  Button,
  Chip,
  Fab,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
  Zoom,
} from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import {
  ChevronIcon,
  ClipboardCheckIcon,
  ClockIcon,
  CopyIcon,
  ExternalLinkIcon,
  GearIcon,
  ImageIcon,
  LockIcon,
  MedalIcon,
  PlayIcon,
  SparkleIcon,
  TextIcon,
  TrashIcon,
} from "@/components/icons";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useRef, useState } from "react";
import { attachHls, isHlsUrl } from "@/utils/attach-hls";
import { isOwnershipLost } from "@/utils/ownership-lost";
import QualityMenu from "@/app/courses/components/QualityMenu";
import BlockEditor from "@/components/BlockEditor/BlockEditor";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernDialog from "@/components/ModernDialog";
import ModernFormDrawer, { DrawerSection } from "@/components/ModernFormDrawer";
import AccessLockFields, {
  accessLockBody,
  accessLockWindowInvalid,
  focusAccessLockWindowError,
  initialAccessLock,
} from "./AccessLockFields";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import StatStrip, { Stat } from "@/components/StatStrip";
import { QUESTION_TYPE_META } from "@/components/quiz/questionTypeMeta";
import MediaSourceDialog, { type MediaSourceResult } from "@/components/Media/MediaSourceDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { SITE_NAME } from "@/configs/constants";
import {
  AUTOSAVE_DEFAULT_ENABLED,
  AUTOSAVE_DEFAULT_INTERVAL,
  AUTOSAVE_MAX_INTERVAL,
  AUTOSAVE_MIN_INTERVAL,
  type AutosavePref,
  clampInterval,
  readAutosavePref,
  writeAutosavePref,
} from "@/lib/autosave-pref";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { TRANSCRIPT_MAX_LEN } from "@/lib/audio-transcript";
import { FEATURES } from "@/configs/features";
import {
  effectiveThreshold,
  ruleHasThreshold,
  rulesForType,
  thresholdUnit,
} from "@/lib/lesson-completion";
import { estimateReadingMinutes } from "@/lib/reading-time";
import { LESSON_TYPES, QUESTION_TYPES } from "@/lib/validation";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import AssignmentConfigPanel from "./AssignmentConfigPanel";
import AttachmentManager from "./AttachmentManager";
import QuizEditor from "./QuizEditor";
import CourseAuthorBar from "./author/CourseAuthorBar";
import CourseOutlineRail from "./author/CourseOutlineRail";
import type { OutlineChapter } from "./author/outline";

// Lesson types whose duration can be auto-derived (reading time, video/audio
// length) vs. teacher-timed (QUIZ) or open-ended (DISCUSSION, ASSIGNMENT).
const AUTO_DURATION_TYPES = new Set(["READING", "VIDEO", "AUDIO"]);
const isAutoDurationType = (t: string) => AUTO_DURATION_TYPES.has(t);

/** True for a string that parses as a positive integer — the API's zod rule. */
const isPositiveInt = (value: string) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0;
};

interface LessonData {
  id: string;
  title: string;
  type: string;
  optional: boolean;
  estimatedMinutes: number | null;
  videoUrl: string | null;
  bunnyVideoId: string | null;
  audioUrl: string | null;
  audioTranscript?: string | null;
  completionRule: string;
  completionThreshold: number | null;
  completionEnforced: boolean;
  sectionId: string | null;
  /** Khoá truy cập của bài (D-410). `passwordHash` KHÔNG bao giờ xuống client. */
  hasPassword?: boolean;
  availableFrom?: string | Date | null;
  availableUntil?: string | Date | null;
  moduleTitle: string;
  courseId: string;
  courseSlug: string;
}

/** Preset attempt counts offered in the max-attempts dropdown (D-226). Anything
 *  else the teacher types goes through the "Khác" (custom) option. */
const ATTEMPT_PRESETS: readonly number[] = [1, 2, 3, 5];

export interface LessonEditorAuthorProps {
  courseTitle: string;
  visibility: string;
  activeClassCount: number;
  isOwner: boolean;
  outline: OutlineChapter[];
}

export default function LessonEditor({
  lesson,
  sections,
  videoPreviewUrl = null,
  author,
}: {
  lesson: LessonData;
  sections: { id: string; title: string }[];
  /**
   * Playback-only URL for the video preview — a Bunny URL signed server-side with
   * an expiring token (D-194). Deliberately NOT folded into `videoUrl` state,
   * which is PATCHed back to the DB and must stay the canonical, token-free value.
   */
  videoPreviewUrl?: string | null;
  author?: LessonEditorAuthorProps;
}) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [publishing, setPublishing] = useState(false);
  const [title, setTitle] = useState(lesson.title);
  const [type, setType] = useState(lesson.type);
  const [optional, setOptional] = useState(lesson.optional);
  const [minutes, setMinutes] = useState(lesson.estimatedMinutes?.toString() ?? "");
  const [videoUrl, setVideoUrl] = useState(lesson.videoUrl ?? "");
  const [bunnyVideoId, setBunnyVideoId] = useState<string | null>(lesson.bunnyVideoId ?? null);
  const [videoDialog, setVideoDialog] = useState(false);
  const [audioUrl, setAudioUrl] = useState(lesson.audioUrl ?? "");
  const [audioDialog, setAudioDialog] = useState(false);
  // Per-lesson transcript override (D-251). Empty = fall back to the audio FILE's
  // own transcript, edited in the media library.
  const [audioTranscript, setAudioTranscript] = useState(lesson.audioTranscript ?? "");
  const [completionRule, setCompletionRule] = useState(lesson.completionRule);
  const [completionThreshold, setCompletionThreshold] = useState(
    lesson.completionThreshold?.toString() ?? "",
  );
  const [completionEnforced, setCompletionEnforced] = useState(lesson.completionEnforced);
  const [sectionId, setSectionId] = useState(lesson.sectionId ?? "");
  // Khoá truy cập (D-410): mật khẩu + lịch, khối dùng chung chương / nhóm / bài.
  const [lockValue, setLockValue] = useState(() => initialAccessLock(lesson));
  // Validate lần đầu khi bấm Lưu, rồi khi gõ (quy ước báo lỗi form).
  const [lockTried, setLockTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * A transfer may have landed while this tab was open (D-263): the writer is no
   * longer the owner, so every save fails. Say so once and re-render from the
   * server instead of letting the user retry into the same wall.
   */
  const reportSaveError = (e: unknown) => {
    if (isOwnershipLost(e)) {
      snackbar.error(t("teach.classroom.ownerTransfer.ownershipChanged"));
      router.refresh();
      return;
    }
    setError(serverErrorMessage(t, e, t("teach.common.genericError")));
  };
  // Metadata now lives in a right-side drawer (mirrors the Course details
  // drawer) so the content editor gets the full working area.
  const [infoOpen, setInfoOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [contentDirty, setContentDirty] = useState(false);
  // ASSIGNMENT config panel dirty state (separate editor from the block body).
  const [configDirty, setConfigDirty] = useState(false);
  // VIDEO/AUDIO instructions body. Needs its OWN flag: on those screens the
  // body editor sits next to a QuizEditor that already owns `contentDirty`, and
  // two producers writing one flag clobber each other (the last "clean" report
  // would erase the other's unsaved state and silence the leave-confirm dialog).
  const [instructionsDirty, setInstructionsDirty] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  // Where the leave-confirm dialog navigates to — set by whichever breadcrumb
  // ancestor was clicked while the editor was dirty.
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  // Live stats reported by the content editors → drive the per-type stats bar
  // and the duration estimate.
  const [wordCount, setWordCount] = useState(0);
  const [imageCount, setImageCount] = useState(0);
  const [videoSeconds, setVideoSeconds] = useState<number | null>(null);
  const [videoProvider, setVideoProvider] = useState<"youtube" | "vimeo" | "direct" | null>(null);
  const [audioSeconds, setAudioSeconds] = useState<number | null>(null);
  const [quizStats, setQuizStats] = useState<{
    questions: number;
    passingScore: number;
    byType: Record<string, number>;
  }>({
    questions: 0,
    passingScore: 70,
    byType: {},
  });
  // Quiz passing score, lifted here so it lives in the completion-criteria
  // section. QuizEditor seeds it on load and persists it on save.
  const [passingScore, setPassingScore] = useState(70);
  // Teacher-set max attempts (D-226), also surfaced in the completion-criteria
  // section as a dropdown. null = unlimited (the default). `customMode` tracks
  // whether the dropdown is on "Khác" (a free-form count outside the presets).
  // QuizEditor seeds both from the loaded quiz and persists maxAttempts on save.
  const [maxAttempts, setMaxAttempts] = useState<number | null>(null);
  const [attemptsCustomMode, setAttemptsCustomMode] = useState(false);
  const seedMaxAttempts = useCallback((v: number | null) => {
    setMaxAttempts(v);
    setAttemptsCustomMode(v != null && !ATTEMPT_PRESETS.includes(v));
  }, []);
  const handleAttemptsMode = useCallback((mode: string) => {
    setUserTouchedMeta(true);
    if (mode === "unlimited") {
      setAttemptsCustomMode(false);
      setMaxAttempts(null);
    } else if (mode === "custom") {
      setAttemptsCustomMode(true);
      setMaxAttempts((prev) => prev ?? 1);
    } else {
      setAttemptsCustomMode(false);
      setMaxAttempts(Number(mode));
    }
  }, []);
  // Exam settings (D-259) — owned here so they live in the lesson-config drawer
  // next to completion criteria. QuizEditor loads + persists them with the quiz.
  const [timeLimitMin, setTimeLimitMin] = useState("");
  const [poolSize, setPoolSize] = useState("");
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [examValidationErrors, setExamValidationErrors] = useState<{
    timeLimit?: string;
    poolSize?: string;
  }>({});
  const canRandomPool = useOwnerFeature(FEATURES.QUIZ_RANDOM_POOL);
  const handleExamValidationErrors = useCallback(
    (errors: { timeLimit?: string; poolSize?: string }) => {
      setExamValidationErrors(errors);
      if (errors.timeLimit || errors.poolSize) setInfoOpen(true);
    },
    [],
  );
  // A required quiz forces completionEnforced ON (D-143) — the switch locks
  // and the local state follows, mirroring the server clamp on save.
  const [quizRequired, setQuizRequired] = useState(false);
  const handleQuizRequired = useCallback((v: boolean) => {
    setQuizRequired(v);
    if (v) setCompletionEnforced(true);
  }, []);

  const [hasAttemptedLeave, setHasAttemptedLeave] = useState(false);
  // True once the teacher edits a metadata field themselves. The auto-duration
  // effect writes `minutes` on its own the moment a Bunny length arrives, which
  // is a real pending change (Save stays enabled for it) but is NOT a reason to
  // block navigation or flash a "changed" badge at someone who only opened the
  // page (D-199).
  const [userTouchedMeta, setUserTouchedMeta] = useState(false);
  // The quiz editor reports its loaded passing score through `onStats`; seed the
  // local mirror from the first report only, so the teacher's later edits aren't
  // clobbered by the next stats tick. The *baseline* for dirtiness lives in
  // QuizEditor (it saves the value and rebases on save) — LessonEditor must not
  // keep a second copy it never rebases (D-199).
  const seededScoreRef = useRef(false);

  const dirtyFieldSx = {
    "& .MuiOutlinedInput-notchedOutline": {
      borderColor: "warning.main",
      borderWidth: "1.5px",
    },
    "& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline": {
      borderColor: "warning.main",
    },
    "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": {
      borderColor: "warning.main",
      borderWidth: "1.5px",
    },
  };

  const dirtySwitchSx = {
    border: "1.5px solid",
    borderColor: "warning.main",
    borderRadius: "var(--lh-radius-sm)",
    px: 1.5,
    py: 0.5,
    display: "inline-flex",
    width: "100%",
  };

  // Autosave preference (per-user, localStorage — see D-90). Controlled here and
  // passed to the content editors. Start with SSR-safe defaults, then hydrate
  // from localStorage after mount (hydration convention), and persist on change.
  const { allowed: canAutosave } = useFeature(FEATURES.AUTOSAVE);
  const { openUpgrade } = useEntitlements();
  const [autosave, setAutosave] = useState<AutosavePref>(() => ({
    enabled: AUTOSAVE_DEFAULT_ENABLED,
    intervalSec: AUTOSAVE_DEFAULT_INTERVAL,
  }));
  useEffect(() => {
    setAutosave(readAutosavePref());
  }, []);
  // Autosave is a paid feature: a free plan can't run it regardless of the saved
  // preference. autosaveOn is the effective state passed to the editors + toggle.
  const autosaveOn = canAutosave && autosave.enabled;
  const updateAutosave = useCallback((patch: Partial<AutosavePref>) => {
    setAutosave((prev) => {
      const next = { ...prev, ...patch };
      writeAutosavePref(next);
      return next;
    });
  }, []);

  const readingMinutes = estimateReadingMinutes(wordCount);
  const videoMinutes = videoSeconds != null ? Math.max(1, Math.round(videoSeconds / 60)) : 0;
  const audioMinutes = audioSeconds != null ? Math.max(1, Math.round(audioSeconds / 60)) : 0;
  // Minutes the auto-duration toggle would apply, by type (reading time / video
  // or audio length). QUIZ is teacher-timed and DISCUSSION is open-ended → no auto.
  const autoMinutes =
    type === "READING"
      ? readingMinutes
      : type === "VIDEO"
        ? videoMinutes
        : type === "AUDIO"
          ? audioMinutes
          : 0;
  const canAutoDuration = type === "READING" || type === "VIDEO" || type === "AUDIO";
  // Auto-fill the duration. On for new reading/video/audio lessons; off (manual)
  // when a duration already exists. Locks to manual once toggled off.
  const [autoDuration, setAutoDuration] = useState(
    isAutoDurationType(lesson.type) && lesson.estimatedMinutes == null,
  );

  const handleDirtyChange = useCallback((isDirty: boolean) => {
    setContentDirty(isDirty);
  }, []);

  const handleStats = useCallback((s: { words: number; images: number }) => {
    setWordCount(s.words);
    setImageCount(s.images);
  }, []);

  const handleQuizStats = useCallback(
    (s: { questions: number; passingScore: number; byType: Record<string, number> }) => {
      setQuizStats(s);
      if (!seededScoreRef.current) {
        seededScoreRef.current = true;
        setPassingScore(s.passingScore);
      }
    },
    [],
  );

  // Keep the duration in sync with the estimate while auto mode is on.
  useEffect(() => {
    if (autoDuration && canAutoDuration && autoMinutes > 0) {
      setMinutes(String(autoMinutes));
    }
  }, [autoDuration, canAutoDuration, autoMinutes]);

  // Detect the real video length when the URL changes: YouTube/Vimeo via the
  // server route, uploaded files via the browser reading file metadata.
  useEffect(() => {
    if (type !== "VIDEO" || !videoUrl) {
      setVideoSeconds(null);
      setVideoProvider(null);
      return;
    }
    const provider = youTubeId(videoUrl)
      ? "youtube"
      : /vimeo\.com\/\d+/.test(videoUrl)
        ? "vimeo"
        : "direct";
    setVideoProvider(provider);
    setVideoSeconds(null);
    let cancelled = false;
    if (provider === "direct") {
      // Bunny HLS can't be probed natively (needs hls.js + a signed URL). Read
      // the encoded length Bunny persisted for this upload from the status
      // route, so auto-duration + the length stat work when *re-editing* — not
      // only right after upload (D-197). Only a plain progressive file (a pasted
      // .mp4 link) is probed in-browser below.
      if (isHlsUrl(videoUrl)) {
        if (!bunnyVideoId) {
          setVideoSeconds(null);
          return;
        }
        (async () => {
          try {
            const res = await fetch(`/api/media/video/${bunnyVideoId}/status`);
            const json = await res.json();
            const secs = json?.data?.durationSec;
            if (!cancelled) {
              setVideoSeconds(typeof secs === "number" && secs > 0 ? secs : null);
            }
          } catch {
            if (!cancelled) setVideoSeconds(null);
          }
        })();
        return () => {
          cancelled = true;
        };
      }
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => {
        if (!cancelled) setVideoSeconds(Number.isFinite(v.duration) ? v.duration : null);
      };
      v.onerror = () => {
        if (!cancelled) setVideoSeconds(null);
      };
      v.src = videoUrl;
      return () => {
        cancelled = true;
        v.removeAttribute("src");
      };
    }
    (async () => {
      try {
        const res = await fetch(`/api/media/video-duration?url=${encodeURIComponent(videoUrl)}`);
        const json = await res.json();
        if (!cancelled) {
          setVideoSeconds(typeof json?.data?.seconds === "number" ? json.data.seconds : null);
        }
      } catch {
        if (!cancelled) setVideoSeconds(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [type, videoUrl, bunnyVideoId]);

  // Detect real audio length from the R2 file (a plain progressive file — probes
  // natively, unlike Bunny HLS).
  useEffect(() => {
    if (type !== "AUDIO" || !audioUrl) {
      setAudioSeconds(null);
      return;
    }
    let cancelled = false;
    const a = document.createElement("audio");
    a.preload = "metadata";
    a.onloadedmetadata = () => {
      if (!cancelled) setAudioSeconds(Number.isFinite(a.duration) ? a.duration : null);
    };
    a.onerror = () => {
      if (!cancelled) setAudioSeconds(null);
    };
    a.src = audioUrl;
    return () => {
      cancelled = true;
      a.removeAttribute("src");
    };
  }, [type, audioUrl]);

  // Latest unsaved state (content OR metadata), read by the unload guard.
  const dirtyRef = useRef(false);
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  useEffect(() => {
    const label = title.trim() || t("teach.lesson.editTitle");
    document.title = `${label} | ${SITE_NAME}`;
  }, [title, t]);

  const [showScrollTop, setShowScrollTop] = useState(false);
  const scrollContainerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handleScroll = (e: Event) => {
      const target = e.target;
      // e.target is always set on a dispatched DOM event — defensive guard for a
      // case a real browser scroll event cannot produce.
      /* v8 ignore next */
      if (target) {
        const isDoc =
          target === document || target === document.documentElement || target === document.body;
        const scrollTop = isDoc ? window.scrollY : (target as HTMLElement).scrollTop;
        if (scrollTop > 400) {
          setShowScrollTop(true);
          if (target instanceof HTMLElement && target.scrollTop > 0) {
            scrollContainerRef.current = target;
          }
        } else {
          setShowScrollTop(false);
        }
      }
    };

    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, []);

  const scrollToTop = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.documentElement.scrollTo({ top: 0, behavior: "smooth" });
    document.body.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteLesson = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lesson.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.lesson.saveError"));
      snackbar.success(t("teach.lesson.deleted"));
      // Navigate back to the course; this component then unmounts.
      router.push(`/teach/courses/${lesson.courseId}`);
    } catch (e) {
      reportSaveError(e);
      setBusy(false);
    }
  };

  // Rules available for the current type; coerce the stored rule into a valid
  // one when the type changes (e.g. switching READING→VIDEO).
  const availableRules = rulesForType(type);
  const rule = availableRules.includes(completionRule as never)
    ? completionRule
    : availableRules[0];
  const unit = thresholdUnit(rule);
  const getChangedFields = () => {
    const changes: string[] = [];
    if (title !== lesson.title) changes.push("title");
    if (type !== lesson.type) changes.push("type");
    if (optional !== lesson.optional) changes.push("optional");

    if (type !== "DISCUSSION") {
      // Auto-duration is a UI-only mode (not persisted) — it just controls how
      // `minutes` is computed. Only the resulting estimatedMinutes is saved, so
      // dirtiness depends solely on whether that value differs from the record.
      const savedMinutes = minutes ? Number(minutes) : null;
      if (savedMinutes !== lesson.estimatedMinutes) changes.push("estimatedMinutes");
    }

    if (sections.length > 0) {
      if ((sectionId || null) !== lesson.sectionId) changes.push("sectionId");
    }

    // Khoá truy cập (D-410). Mật khẩu "đổi" khi gõ mới hoặc bật Gỡ.
    if (lockValue.password || lockValue.clearPassword) changes.push("password");
    const isoOf = (d: string | Date | null | undefined) => (d ? new Date(d).toISOString() : null);
    if ((lockValue.from?.toISOString() ?? null) !== isoOf(lesson.availableFrom)) {
      changes.push("availableFrom");
    }
    if ((lockValue.until?.toISOString() ?? null) !== isoOf(lesson.availableUntil)) {
      changes.push("availableUntil");
    }

    if (type === "VIDEO") {
      const savedVideoUrl = videoUrl || null;
      if (savedVideoUrl !== lesson.videoUrl) changes.push("videoUrl");
      if ((bunnyVideoId ?? null) !== (lesson.bunnyVideoId ?? null)) changes.push("bunnyVideoId");
    }

    if (type === "AUDIO") {
      const savedAudioUrl = audioUrl || null;
      if (savedAudioUrl !== lesson.audioUrl) changes.push("audioUrl");
      const savedTranscript = audioTranscript.trim() || null;
      if (savedTranscript !== (lesson.audioTranscript ?? null)) changes.push("audioTranscript");
    }

    if (!optional) {
      // NOTE: a QUIZ lesson's passing score is deliberately absent here — it is
      // saved by QuizEditor's own Save (which rebases its baseline), and it is
      // not a field of PATCH /api/lessons/[id]. Tracking it here produced a Save
      // button that could never go clean (D-199).
      if (type !== "QUIZ") {
        if (rule !== lesson.completionRule) changes.push("completionRule");
        if (ruleHasThreshold(rule)) {
          const savedThreshold = completionThreshold ? Number(completionThreshold) : null;
          if (savedThreshold !== lesson.completionThreshold) changes.push("completionThreshold");
        }
        if (completionEnforced !== lesson.completionEnforced) changes.push("completionEnforced");
      }
    }

    return changes;
  };

  const changedFields = getChangedFields();
  const changedCount = changedFields.length;
  // Unsaved metadata, whatever produced it → drives the Save button.
  const metaDirty = changedCount > 0;

  // The API takes a positive int for both numbers; a 0 / negative / decimal used
  // to bounce back as a generic 400 banner with nothing marked (D-199).
  const minutesError =
    minutes.trim() !== "" && !isPositiveInt(minutes)
      ? t("teach.lesson.validation.positiveInt")
      : null;
  const thresholdError =
    completionThreshold.trim() !== "" && !isPositiveInt(completionThreshold)
      ? t("teach.lesson.validation.positiveInt")
      : null;
  const metaValid = !minutesError && !thresholdError;

  // Either the content editor, the assignment config, the video/audio
  // instructions body, or *teacher-made* metadata edits have unsaved changes →
  // drives the unload/leave guard and the badge.
  const dirty = contentDirty || configDirty || instructionsDirty || (metaDirty && userTouchedMeta);
  dirtyRef.current = dirty;

  // Breadcrumb navigation with the unsaved-changes guard: dirty → confirm
  // dialog (remembering the target), clean → navigate straight away.
  const requestLeave = (href: string) => {
    if (dirty) {
      setHasAttemptedLeave(true);
      setLeaveHref(href);
      setLeaveDialogOpen(true);
    } else {
      router.push(href);
    }
  };

  useShellLeaveGuard((href) => {
    if (!dirty) return false;
    requestLeave(href);
    return true;
  });

  const handlePublish = async () => {
    setPublishing(true);
    setError(null);
    try {
      const res = await fetch(`/api/courses/${lesson.courseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibility: "PUBLIC" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        const message =
          (json?.error && (t(json.error) !== json.error ? t(json.error) : json.error)) ||
          t("teach.common.requestFailed");
        if (res.status === 403) {
          setError(message);
        } else {
          snackbar.error(message);
        }
        return;
      }
      snackbar.success(t("teach.course.metaSaved"));
      router.refresh();
    } catch {
      snackbar.error(t("teach.common.genericError"));
    } finally {
      setPublishing(false);
    }
  };

  const saveMeta = async () => {
    // Cửa sổ lịch đảo ngược ⇒ báo ở ô, không gọi server (BR-7).
    setLockTried(true);
    if (accessLockWindowInvalid(lockValue)) {
      focusAccessLockWindowError("lesson-access");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Media columns are only sent by the type that owns them. A type switch
      // must OMIT them rather than null them: nulling `bunnyVideoId` reads to
      // the server as "the video was replaced" and deletes the upload from
      // Bunny for good. Omitted = untouched, so switching back restores it,
      // and it stays listable in the reuse library (D-199).
      const body: Record<string, unknown> = {
        title,
        type,
        optional,
        estimatedMinutes: minutes ? Number(minutes) : null,
        sectionId: sectionId || null,
        completionRule: rule,
        completionThreshold:
          ruleHasThreshold(rule) && completionThreshold ? Number(completionThreshold) : null,
        completionEnforced,
      };
      if (type === "VIDEO") {
        body.videoUrl = videoUrl || null;
        body.bunnyVideoId = bunnyVideoId;
      }
      if (type === "AUDIO") {
        body.audioUrl = audioUrl || null;
        body.audioTranscript = audioTranscript.trim() || null;
      }
      // Chỉ lần LƯU CẤU HÌNH này gửi trường khoá; hai PATCH media (video/audio) thì không.
      Object.assign(body, accessLockBody(lockValue));

      const res = await fetch(`/api/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.lesson.saveError"));
      snackbar.success(t("teach.lesson.saved"));
      // Mật khẩu đã lưu: xoá ô để lần Lưu sau không gửi lại / băm lại.
      setLockValue((v) => ({ ...v, password: "", clearPassword: false }));
      setUserTouchedMeta(false);
      setInfoOpen(false);
      router.refresh();
    } catch (e) {
      reportSaveError(e);
    } finally {
      setBusy(false);
    }
  };

  /**
   * The uploaded video's real length in seconds. A fresh upload already carries
   * it (the dialog polls Bunny until the encode finishes); a video picked from
   * the reuse library does not, so read Bunny's encoded length from the status
   * route. Never derive it from another lesson's `estimatedMinutes` — that's a
   * teacher-editable guess, not the video's length (D-199).
   */
  const resolveVideoSeconds = async (result: MediaSourceResult): Promise<number | null> => {
    if (typeof result.durationSec === "number" && result.durationSec > 0) return result.durationSec;
    if (!result.bunnyVideoId) return null;
    try {
      const res = await fetch(`/api/media/video/${result.bunnyVideoId}/status`);
      const json = await res.json();
      const secs = json?.data?.durationSec;
      return typeof secs === "number" && secs > 0 ? secs : null;
    } catch {
      return null;
    }
  };

  const handleVideoChange = async (result: MediaSourceResult) => {
    const newUrl = result.url;
    const newBunnyId = result.bunnyVideoId;
    setVideoUrl(newUrl);
    setBunnyVideoId(newBunnyId);
    setBusy(true);
    setError(null);
    try {
      const durationSec = await resolveVideoSeconds(result);
      if (durationSec != null) setVideoSeconds(durationSec);
      // If auto-duration is on, persist the freshly computed minutes with this same PATCH.
      const autoMin =
        autoDuration && durationSec != null ? Math.max(1, Math.round(durationSec / 60)) : null;
      if (autoMin != null) setMinutes(String(autoMin));
      const res = await fetch(`/api/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          type,
          optional,
          estimatedMinutes: autoMin ?? (minutes ? Number(minutes) : null),
          videoUrl: newUrl || null,
          bunnyVideoId: newBunnyId,
          sectionId: sectionId || null,
          completionRule: rule,
          completionThreshold:
            ruleHasThreshold(rule) && completionThreshold ? Number(completionThreshold) : null,
          completionEnforced,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.lesson.saveError"));
      snackbar.success(t("teach.lesson.saved"));
      router.refresh();
    } catch (e) {
      reportSaveError(e);
    } finally {
      setBusy(false);
    }
  };

  /**
   * The uploaded audio's real length in seconds, probed natively via a
   * detached <audio> element (a plain progressive file — same technique as
   * the live length-detection effect above, but a one-shot promise so it can
   * gate the same upload PATCH as handleVideoChange's resolveVideoSeconds
   * (BUG #7 fix: audio didn't persist its auto-duration on upload the way
   * video does)).
   */
  const resolveAudioSeconds = (url: string): Promise<number | null> => {
    return new Promise((resolve) => {
      if (!url) {
        resolve(null);
        return;
      }
      const a = document.createElement("audio");
      a.preload = "metadata";
      a.onloadedmetadata = () => {
        resolve(Number.isFinite(a.duration) ? a.duration : null);
      };
      a.onerror = () => {
        resolve(null);
      };
      a.src = url;
    });
  };

  const handleAudioChange = async (newUrl: string) => {
    setAudioUrl(newUrl);
    setBusy(true);
    setError(null);
    try {
      // Only probe when auto-duration is on — the manual path keeps using
      // whatever the teacher already typed into `minutes`.
      const durationSec = autoDuration && newUrl ? await resolveAudioSeconds(newUrl) : null;
      // If auto-duration is on, persist the freshly computed minutes with this same PATCH.
      const autoMin =
        autoDuration && durationSec != null ? Math.max(1, Math.round(durationSec / 60)) : null;
      if (autoMin != null) setMinutes(String(autoMin));
      const res = await fetch(`/api/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          type,
          optional,
          estimatedMinutes: autoMin ?? (minutes ? Number(minutes) : null),
          audioUrl: newUrl || null,
          sectionId: sectionId || null,
          completionRule: rule,
          completionThreshold:
            ruleHasThreshold(rule) && completionThreshold ? Number(completionThreshold) : null,
          completionEnforced,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.lesson.saveError"));
      snackbar.success(t("teach.lesson.saved"));
      router.refresh();
    } catch (e) {
      reportSaveError(e);
    } finally {
      setBusy(false);
    }
  };

  // Optional "Prompt / Instructions" body for media lessons — the same R2 block
  // JSON an ASSIGNMENT stores, shown above the player for learners. Declared
  // once and rendered by the (mutually exclusive) VIDEO and AUDIO branches.
  // No `onStats`: the media stat strips show duration/source, never a word
  // count, so feeding these words in would only be a trap for a future chip.
  const instructionsBlock = (
    <Box sx={{ mb: 4 }}>
      <Typography variant="h5" sx={{ mb: 0.5 }}>
        {t("teach.lesson.instructionsTitle")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {t("teach.lesson.instructionsHint")}
      </Typography>
      <BlockEditor
        lessonId={lesson.id}
        onDirtyChange={setInstructionsDirty}
        autosaveEnabled={autosaveOn}
        autosaveIntervalSec={autosave.intervalSec}
      />
    </Box>
  );

  const contentBody = (
    <>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{
          alignItems: { xs: "stretch", sm: "center" },
          justifyContent: "space-between",
          gap: 2,
          mb: 3,
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, flexWrap: "wrap" }}>
            <Typography
              variant="h3"
              sx={{
                fontSize: "clamp(1.35rem, 1.05rem + 1.8vw, 2.1rem)",
                lineHeight: 1.2,
                wordBreak: "break-word",
              }}
            >
              {title || t("teach.lesson.editTitle")}
            </Typography>
            <ModernChip label={t(`teach.lessonType.${type.toLowerCase()}.label`)} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {lesson.moduleTitle}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexShrink: 0, flexWrap: "wrap" }}>
          <ModernButton
            buttonVariant="secondary"
            size="small"
            startIcon={<GearIcon size={18} />}
            onClick={() => setInfoOpen(true)}
          >
            {t("teach.lesson.details")}
            {hasAttemptedLeave && changedCount > 0 ? (
              <Box
                component="span"
                sx={{
                  ml: 0.75,
                  px: 0.5,
                  minWidth: 16,
                  display: "inline-block",
                  textAlign: "center",
                  borderRadius: "var(--lh-radius-pill)",
                  bgcolor: "warning.main",
                  color: "warning.contrastText",
                  fontSize: 10,
                  lineHeight: "16px",
                }}
              >
                {changedCount}
              </Box>
            ) : null}
          </ModernButton>
          {!author ? (
            <ModernButton
              component={Link}
              href={`/courses/${lesson.courseSlug}/learn?lesson=${lesson.id}&preview=1`}
              target="_blank"
              buttonVariant="primary"
              size="small"
              endIcon={<ExternalLinkIcon size={18} />}
            >
              {t("teach.common.preview")}
            </ModernButton>
          ) : null}
        </Stack>
      </Stack>

      {/* ── Stats strip (per lesson type) ── */}
      {type === "READING" ? (
        <>
          <StatStrip>
            <Stat
              icon={<TextIcon size={20} />}
              palette="primary"
              value={wordCount.toLocaleString()}
              label={t("teach.lesson.stats.words")}
            />
            <Stat
              icon={<ClockIcon size={20} />}
              palette="info"
              value={
                readingMinutes > 0 ? t("teach.builder.minutes", { count: readingMinutes }) : "—"
              }
              label={t("teach.lesson.stats.readingTime")}
            />
            <Stat
              icon={<ImageIcon size={20} />}
              palette="success"
              value={imageCount}
              label={t("teach.lesson.stats.images")}
            />
          </StatStrip>
          {readingMinutes >= 30 ? (
            <ModernAlert severity="warning" sx={{ mb: 3 }}>
              {t("teach.lesson.longWarning", { count: readingMinutes })}
            </ModernAlert>
          ) : null}
        </>
      ) : type === "VIDEO" ? (
        <StatStrip>
          <Stat
            icon={<ClockIcon size={20} />}
            palette="info"
            value={
              videoSeconds != null
                ? formatDuration(videoSeconds)
                : // Bunny HLS can't be probed natively — fall back to the
                  // persisted/estimated minutes instead of an em dash.
                  minutes
                  ? t("teach.builder.minutes", { count: Number(minutes) })
                  : "—"
            }
            label={t("teach.lesson.stats.duration")}
          />
          <Stat
            icon={<PlayIcon size={20} />}
            palette="error"
            value={videoProvider ? t(`teach.lesson.provider.${videoProvider}`) : "—"}
            label={t("teach.lesson.stats.source")}
          />
          {quizStats.questions > 0 ? (
            <Stat
              icon={<ClipboardCheckIcon size={20} />}
              palette="secondary"
              value={quizStats.questions}
              label={t("teach.lesson.stats.videoQuestions")}
            />
          ) : null}
        </StatStrip>
      ) : type === "QUIZ" ? (
        <StatStrip>
          <Stat
            icon={<ClipboardCheckIcon size={20} />}
            palette="secondary"
            value={quizStats.questions}
            label={t("teach.lesson.stats.questions")}
          />
          <Stat
            icon={<MedalIcon size={20} />}
            palette="success"
            value={optional ? t("teach.lesson.stats.passingScoreOptional") : `${passingScore}%`}
            label={t("teach.lesson.stats.passingScore")}
          />
          {Number(minutes) > 0 ? (
            <Stat
              icon={<ClockIcon size={20} />}
              palette="info"
              value={t("teach.builder.minutes", { count: Number(minutes) })}
              label={t("teach.lesson.stats.timeLimit")}
            />
          ) : null}
          {/* Per-type distribution bar + legend */}
          <QuizBreakdown byType={quizStats.byType} />
        </StatStrip>
      ) : null}

      {/* ── Lesson details drawer (shared shell) ── */}
      <ModernFormDrawer
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        title={t("teach.lesson.details")}
        footer={
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
            <Button
              color="error"
              variant="outlined"
              onClick={() => setConfirmDelete(true)}
              disabled={busy}
              sx={{ borderColor: "error.light" }}
            >
              {t("teach.lesson.deleteButton")}
            </Button>
            <Stack
              direction="row"
              spacing={1.5}
              sx={{ pl: 2, ml: 1, borderLeft: "1px solid", borderColor: "divider" }}
            >
              <ModernButton
                buttonVariant="ghost"
                onClick={() => setInfoOpen(false)}
                disabled={busy}
              >
                {t("common.close")}
              </ModernButton>
              <ModernButton
                buttonVariant="primary"
                onClick={saveMeta}
                disabled={!metaDirty || !metaValid}
                loading={busy}
              >
                {t("teach.lesson.saveMeta")}
              </ModernButton>
            </Stack>
          </Stack>
        }
      >
        {/* Basics */}
        <DrawerSection title={t("teach.lesson.sectionBasic")}>
          <Box>
            <ModernTextField
              id="lesson-title"
              label={t("teach.fields.title")}
              labelPlacement="above"
              value={title}
              onChange={(e) => {
                setUserTouchedMeta(true);
                setTitle(e.target.value);
              }}
              required
              fullWidth
              sx={title !== lesson.title ? dirtyFieldSx : undefined}
            />
          </Box>
          <Box>
            <ModernTextField
              id="lesson-type"
              label={t("teach.fields.lessonType")}
              labelPlacement="above"
              hint={t("teach.lesson.tips.type")}
              select
              value={type}
              onChange={(e) => {
                setUserTouchedMeta(true);
                setType(e.target.value);
              }}
              fullWidth
              sx={type !== lesson.type ? dirtyFieldSx : undefined}
            >
              {LESSON_TYPES.map((lt) => (
                <MenuItem key={lt} value={lt}>
                  {t(`teach.lessonType.${lt.toLowerCase()}.label`)}
                </MenuItem>
              ))}
            </ModernTextField>
          </Box>
          {/* Discussions are open-ended → no duration. */}
          {type !== "DISCUSSION" ? (
            <Box>
              <ModernTextField
                id="lesson-minutes"
                label={t("teach.lesson.estimatedMinutes")}
                labelPlacement="above"
                hint={t("teach.lesson.tips.minutes")}
                type="number"
                value={minutes}
                onChange={(e) => {
                  setUserTouchedMeta(true);
                  setMinutes(e.target.value);
                }}
                fullWidth
                disabled={autoDuration && canAutoDuration}
                error={!!minutesError}
                helperText={minutesError ?? undefined}
                sx={
                  (minutes ? Number(minutes) : null) !== lesson.estimatedMinutes
                    ? dirtyFieldSx
                    : undefined
                }
              />
              {canAutoDuration ? (
                <ModernToggle
                  size="small"
                  labelSx={{ mt: 0.5 }}
                  checked={autoDuration}
                  onChange={(e) => {
                    setUserTouchedMeta(true);
                    setAutoDuration(e.target.checked);
                  }}
                  label={
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                      <SparkleIcon size={16} sx={{ color: "text.secondary" }} />
                      {type === "VIDEO"
                        ? t("teach.lesson.autoDurationVideo")
                        : t("teach.lesson.autoDuration")}
                      <ModernHelpTooltip
                        title={
                          type === "VIDEO"
                            ? t("teach.lesson.autoDurationVideoHint")
                            : t("teach.lesson.autoDurationHint")
                        }
                        variant="info"
                        bare
                        ariaLabel={t("teach.lesson.autoDuration")}
                      />
                    </Stack>
                  }
                />
              ) : null}
            </Box>
          ) : null}
          {sections.length > 0 ? (
            <Box>
              <ModernTextField
                id="lesson-section"
                label={t("teach.lesson.section")}
                labelPlacement="above"
                hint={t("teach.lesson.tips.section")}
                select
                value={sectionId}
                onChange={(e) => {
                  setUserTouchedMeta(true);
                  setSectionId(e.target.value);
                }}
                fullWidth
                sx={(sectionId || null) !== lesson.sectionId ? dirtyFieldSx : undefined}
              >
                <MenuItem value="">{t("teach.lesson.noSection")}</MenuItem>
                {sections.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.title}
                  </MenuItem>
                ))}
              </ModernTextField>
            </Box>
          ) : null}
          <Box sx={optional !== lesson.optional ? dirtySwitchSx : undefined}>
            <ModernToggle
              checked={optional}
              onChange={(e) => {
                setUserTouchedMeta(true);
                setOptional(e.target.checked);
              }}
              label={
                <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                  {t("teach.lesson.optional")}
                  <ModernHelpTooltip
                    title={t("teach.lesson.tips.optional")}
                    variant="info"
                    bare
                    ariaLabel={t("teach.lesson.optional")}
                  />
                </Stack>
              }
            />
          </Box>
        </DrawerSection>

        {/* Exam settings — QUIZ lessons only (D-259). Saved with the quiz. */}
        {type === "QUIZ" ? (
          <DrawerSection title={t("teach.quiz.exam.title")}>
            <Box>
              <ModernTextField
                id="lesson-time-limit"
                label={t("teach.quiz.exam.timeLimit")}
                labelPlacement="above"
                hint={t("teach.quiz.exam.timeLimitHint")}
                type="number"
                value={timeLimitMin}
                onChange={(e) => {
                  setTimeLimitMin(e.target.value);
                  setExamValidationErrors((prev) => {
                    if (!prev.timeLimit) return prev;
                    const next = { ...prev };
                    delete next.timeLimit;
                    return next;
                  });
                }}
                error={!!examValidationErrors.timeLimit}
                helperText={examValidationErrors.timeLimit}
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        {t("teach.quiz.exam.timeLimitUnit")}
                      </InputAdornment>
                    ),
                  },
                }}
                sx={{ width: 200 }}
              />
            </Box>
            <Box>
              <ModernTextField
                id="lesson-pool-size"
                label={t("teach.quiz.exam.poolSize")}
                labelPlacement="above"
                hint={t("teach.quiz.exam.poolSizeHint")}
                type="number"
                value={poolSize}
                onChange={(e) => {
                  setPoolSize(e.target.value);
                  setExamValidationErrors((prev) => {
                    if (!prev.poolSize) return prev;
                    const next = { ...prev };
                    delete next.poolSize;
                    return next;
                  });
                }}
                error={!!examValidationErrors.poolSize}
                helperText={examValidationErrors.poolSize}
                disabled={!canRandomPool}
                sx={{ width: 200 }}
              />
            </Box>
            <ModernToggle
              checked={shuffleQuestions}
              disabled={!canRandomPool}
              onChange={(e) => setShuffleQuestions(e.target.checked)}
              label={t("teach.quiz.exam.shuffleQuestions")}
            />
            <ModernToggle
              checked={shuffleOptions}
              disabled={!canRandomPool}
              onChange={(e) => setShuffleOptions(e.target.checked)}
              label={t("teach.quiz.exam.shuffleOptions")}
            />
            {!canRandomPool ? (
              <Stack
                direction="row"
                sx={{ alignItems: "center", gap: 0.5, cursor: "pointer", color: "text.secondary" }}
                onClick={() => openUpgrade(FEATURES.QUIZ_RANDOM_POOL)}
              >
                <LockIcon size={16} />
                <Typography variant="body2">{t("teach.quiz.exam.locked")}</Typography>
              </Stack>
            ) : null}
            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
              {t("teach.quiz.exam.savedWithQuiz")}
            </Typography>
          </DrawerSection>
        ) : null}

        {/* Completion criteria — disabled for optional lessons. */}
        <DrawerSection title={t("teach.lesson.completion.title")}>
          {optional ? (
            <Typography variant="body2" color="text.secondary">
              {t("teach.lesson.completion.optionalNote")}
            </Typography>
          ) : null}
          {type === "QUIZ" ? (
            <Box>
              <ModernTextField
                id="lesson-passing-score"
                label={t("teach.quiz.passingScore")}
                labelPlacement="above"
                hint={t("teach.lesson.completion.quizScoreHint")}
                type="number"
                value={passingScore}
                onChange={(e) =>
                  setPassingScore(Math.max(0, Math.min(100, Number(e.target.value))))
                }
                disabled={optional}
                sx={{ width: 160 }}
              />
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ mt: 0.5, display: "block" }}
              >
                {t("teach.lesson.completion.quizScoreSavedWithQuiz")}
              </Typography>

              {/* Teacher-set attempt cap (D-226) — a management setting, not a
                  paid gate. null = unlimited (default). */}
              <Box sx={{ mt: 2.5 }}>
                <ModernTextField
                  id="lesson-max-attempts"
                  label={t("teach.lesson.completion.maxAttempts")}
                  labelPlacement="above"
                  hint={t("teach.lesson.completion.maxAttemptsHint")}
                  select
                  value={
                    attemptsCustomMode
                      ? "custom"
                      : maxAttempts == null
                        ? "unlimited"
                        : String(maxAttempts)
                  }
                  onChange={(e) => handleAttemptsMode(e.target.value)}
                  disabled={optional}
                  sx={{ width: 220 }}
                >
                  {ATTEMPT_PRESETS.map((n) => (
                    <MenuItem key={n} value={String(n)}>
                      {t("teach.lesson.completion.maxAttemptsOption", { n })}
                    </MenuItem>
                  ))}
                  <MenuItem value="unlimited">
                    {t("teach.lesson.completion.maxAttemptsUnlimited")}
                  </MenuItem>
                  <MenuItem value="custom">
                    {t("teach.lesson.completion.maxAttemptsCustom")}
                  </MenuItem>
                </ModernTextField>
                {attemptsCustomMode ? (
                  <Box sx={{ mt: 1 }}>
                    <ModernTextField
                      id="lesson-max-attempts-custom"
                      label={t("teach.lesson.completion.maxAttemptsCustomLabel")}
                      labelPlacement="above"
                      type="number"
                      value={maxAttempts ?? ""}
                      onChange={(e) => {
                        setUserTouchedMeta(true);
                        const n = Math.floor(Number(e.target.value));
                        setMaxAttempts(Number.isFinite(n) && n >= 1 ? n : null);
                      }}
                      disabled={optional}
                      slotProps={{ htmlInput: { min: 1 } }}
                      sx={{ width: 220 }}
                    />
                  </Box>
                ) : null}
              </Box>
            </Box>
          ) : (
            <>
              <Box>
                <ModernTextField
                  id="lesson-completion-rule"
                  label={t("teach.lesson.completion.rule")}
                  labelPlacement="above"
                  hint={t("teach.lesson.tips.completionRule")}
                  select
                  value={rule}
                  onChange={(e) => {
                    setUserTouchedMeta(true);
                    setCompletionRule(e.target.value);
                  }}
                  fullWidth
                  disabled={optional}
                  sx={rule !== lesson.completionRule ? dirtyFieldSx : undefined}
                >
                  {availableRules.map((r) => (
                    <MenuItem key={r} value={r}>
                      {t(`teach.lesson.completion.rules.${r}`)}
                    </MenuItem>
                  ))}
                </ModernTextField>
              </Box>
              {ruleHasThreshold(rule) ? (
                <Box>
                  {/* Nhãn ĐỘNG theo `rule`: percent vs seconds. Chuyển nguyên
                      xi, không hằng hoá một trong hai. */}
                  <ModernTextField
                    id="lesson-completion-threshold"
                    label={
                      unit === "percent"
                        ? t("teach.lesson.completion.thresholdPercent")
                        : t("teach.lesson.completion.thresholdSeconds")
                    }
                    labelPlacement="above"
                    type="number"
                    value={completionThreshold}
                    onChange={(e) => {
                      setUserTouchedMeta(true);
                      setCompletionThreshold(e.target.value);
                    }}
                    placeholder={String(effectiveThreshold(rule, null))}
                    fullWidth
                    disabled={optional}
                    error={!!thresholdError}
                    helperText={thresholdError ?? undefined}
                    sx={
                      (completionThreshold ? Number(completionThreshold) : null) !==
                      lesson.completionThreshold
                        ? dirtyFieldSx
                        : undefined
                    }
                  />
                </Box>
              ) : null}
              <Box
                sx={completionEnforced !== lesson.completionEnforced ? dirtySwitchSx : undefined}
              >
                <ModernToggle
                  disabled={optional || quizRequired}
                  checked={completionEnforced}
                  onChange={(e) => {
                    setUserTouchedMeta(true);
                    setCompletionEnforced(e.target.checked);
                  }}
                  label={
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                      {completionEnforced
                        ? t("teach.lesson.completion.enforced")
                        : t("teach.lesson.completion.soft")}
                      <ModernHelpTooltip
                        title={t(
                          quizRequired
                            ? "teach.lesson.tips.completionEnforcedLocked"
                            : "teach.lesson.tips.completionEnforced",
                        )}
                        variant="info"
                        bare
                        ariaLabel={t("teach.lesson.completion.enforced")}
                      />
                    </Stack>
                  }
                />
              </Box>
            </>
          )}
        </DrawerSection>

        {/* Khoá truy cập (D-410): mật khẩu + lịch mở/đóng riêng của bài. */}
        <DrawerSection title={t("teach.module.accessSection")}>
          <AccessLockFields
            scope="lesson"
            hasPassword={!!lesson.hasPassword}
            value={lockValue}
            onChange={(v) => {
              setUserTouchedMeta(true);
              setLockValue(v);
            }}
            busy={busy}
            showWindowError={lockTried}
            idPrefix="lesson-access"
          />
        </DrawerSection>

        {/* Autosave — per-user preference; applies to every lesson type (all now
            have a content editor, including DISCUSSION's intro body). */}
        <DrawerSection title={t("teach.lesson.autosave.title")}>
          <ModernToggle
            checked={autosaveOn}
            disabled={!canAutosave}
            onChange={(e) => updateAutosave({ enabled: e.target.checked })}
            label={
              <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                {t("teach.lesson.autosave.toggle")}
                <ModernHelpTooltip
                  title={t("teach.lesson.autosave.toggleHint")}
                  variant="info"
                  bare
                  ariaLabel={t("teach.lesson.autosave.toggle")}
                />
              </Stack>
            }
          />
          {!canAutosave ? (
            <Stack
              direction="row"
              sx={{ alignItems: "center", gap: 0.5, cursor: "pointer", color: "text.secondary" }}
              onClick={() => openUpgrade(FEATURES.AUTOSAVE)}
            >
              <LockIcon size={16} />
              <Typography variant="body2">{t("teach.lesson.autosave.lockedHint")}</Typography>
            </Stack>
          ) : autosaveOn ? (
            <Box>
              {/* Nhãn chuyển vào chính ô, nên hàng canh theo ĐÁY (flex-end) để
                  chữ "giây" vẫn thẳng với ô chứ không thẳng với nhãn. */}
              <Stack direction="row" sx={{ alignItems: "flex-end", gap: 1 }}>
                <ModernTextField
                  id="lesson-autosave-interval"
                  label={t("teach.lesson.autosave.interval")}
                  labelPlacement="above"
                  type="number"
                  value={autosave.intervalSec}
                  onChange={(e) =>
                    updateAutosave({ intervalSec: clampInterval(Number(e.target.value)) })
                  }
                  slotProps={{
                    htmlInput: { min: AUTOSAVE_MIN_INTERVAL, max: AUTOSAVE_MAX_INTERVAL },
                  }}
                  sx={{ width: 120 }}
                />
                <Typography variant="body2" color="text.secondary">
                  {t("teach.lesson.autosave.intervalUnit")}
                </Typography>
              </Stack>
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t("teach.lesson.autosave.off")}
            </Typography>
          )}
        </DrawerSection>
      </ModernFormDrawer>

      <ModernDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        maxWidth="xs"
        title={t("teach.confirmDelete.title")}
        footer={
          <>
            <Button onClick={() => setConfirmDelete(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            {/* Held open until the DELETE settles (D-347/D5): closing first
                unmounted the button before its spinner could render, and on
                failure the dialog was gone with only a banner left behind. On
                success the whole editor unmounts (router.push). */}
            <Button
              variant="contained"
              color="error"
              loading={busy}
              onClick={async () => {
                await deleteLesson();
                setConfirmDelete(false);
              }}
            >
              {t("common.delete")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">
          {t("teach.lesson.deleteConfirm", { title: lesson.title })}
        </Typography>
      </ModernDialog>

      <ModernDialog
        open={leaveDialogOpen}
        onClose={() => setLeaveDialogOpen(false)}
        maxWidth="xs"
        title={t("teach.confirmLeave.title")}
        footer={
          <>
            <Button onClick={() => setLeaveDialogOpen(false)}>
              {t("teach.confirmLeave.stay")}
            </Button>
            <Button
              variant="contained"
              color="error"
              onClick={() => {
                setLeaveDialogOpen(false);
                // leaveHref is always set together with leaveDialogOpen(true) by
                // requestLeave — this dialog cannot open without it.
                /* v8 ignore next -- the ?? fallback guards a state combination the UI never produces */
                router.push(leaveHref ?? `/teach/courses/${lesson.courseId}`);
              }}
            >
              {t("teach.confirmLeave.leave")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">{t("teach.confirmLeave.message")}</Typography>
      </ModernDialog>

      {type === "READING" ? (
        <>
          <Typography variant="h5" sx={{ mb: 1.5 }}>
            {t("teach.lesson.readingContent")}
          </Typography>
          <BlockEditor
            lessonId={lesson.id}
            onDirtyChange={handleDirtyChange}
            onStats={handleStats}
            autosaveEnabled={autosaveOn}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : type === "QUIZ" ? (
        <>
          <Typography variant="h5" sx={{ mb: 1.5 }}>
            {t("teach.lesson.quizContent")}
          </Typography>
          <QuizEditor
            lessonId={lesson.id}
            onDirtyChange={handleDirtyChange}
            onStats={handleQuizStats}
            passingScore={passingScore}
            onPassingScoreChange={setPassingScore}
            maxAttempts={maxAttempts}
            onMaxAttemptsChange={seedMaxAttempts}
            timeLimitMin={timeLimitMin}
            onTimeLimitMinChange={setTimeLimitMin}
            poolSize={poolSize}
            onPoolSizeChange={setPoolSize}
            shuffleQuestions={shuffleQuestions}
            onShuffleQuestionsChange={setShuffleQuestions}
            shuffleOptions={shuffleOptions}
            onShuffleOptionsChange={setShuffleOptions}
            onExamValidationErrors={handleExamValidationErrors}
            onRequiredChange={handleQuizRequired}
            autosaveEnabled={autosaveOn}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : type === "VIDEO" ? (
        <>
          {instructionsBlock}
          <Box sx={{ mb: 4, maxWidth: 640 }}>
            <Typography variant="h5" sx={{ mb: 1.5 }}>
              {t("teach.lesson.video")}
            </Typography>
            <VideoPreview
              url={videoUrl}
              // The signed URL only matches while the editor still holds the
              // saved video; right after a change it's stale, so fall back to the
              // canonical one until handleVideoChange's router.refresh() lands.
              playbackUrl={
                videoUrl === (lesson.videoUrl ?? "") ? (videoPreviewUrl ?? videoUrl) : videoUrl
              }
              onChange={() => setVideoDialog(true)}
              onRemove={() => handleVideoChange({ url: "", bunnyVideoId: null })}
            />
          </Box>

          <MediaSourceDialog
            mediaType="video"
            open={videoDialog}
            onClose={() => setVideoDialog(false)}
            initialUrl={videoUrl}
            courseId={lesson.courseId}
            onSelect={handleVideoChange}
          />

          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1.5 }}>
            <Typography variant="h5">{t("teach.lesson.videoQuestions")}</Typography>
            <ModernHelpTooltip
              title={t("teach.lesson.videoQuestionsHint")}
              variant="help"
              ariaLabel={t("teach.lesson.videoQuestions")}
            />
          </Stack>
          <QuizEditor
            lessonId={lesson.id}
            videoMode
            onDirtyChange={handleDirtyChange}
            onStats={handleQuizStats}
            onRequiredChange={handleQuizRequired}
            autosaveEnabled={autosaveOn}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : type === "AUDIO" ? (
        <>
          {instructionsBlock}
          <Box sx={{ mb: 4, maxWidth: 640 }}>
            <Typography variant="h5" sx={{ mb: 1.5 }}>
              {t("teach.lesson.audioSource")}
            </Typography>
            {audioUrl ? (
              <Stack spacing={1}>
                <audio controls src={audioUrl} style={{ width: "100%" }} />
                <Stack direction="row" spacing={1}>
                  <Button size="small" onClick={() => setAudioDialog(true)}>
                    {t("teach.lesson.replaceAudio")}
                  </Button>
                  <Button size="small" color="error" onClick={() => handleAudioChange("")}>
                    {t("common.remove")}
                  </Button>
                </Stack>
              </Stack>
            ) : (
              <Button variant="outlined" onClick={() => setAudioDialog(true)}>
                {t("teach.lesson.addAudio")}
              </Button>
            )}
            {/* Per-lesson transcript override (D-251). Learners read it in the side
                rail's Transcript tab; it is withheld while the module is locked,
                exactly like the audio itself. */}
            {audioUrl ? (
              <ModernTextField
                label={t("teach.lesson.audioTranscript")}
                multiline
                minRows={4}
                fullWidth
                value={audioTranscript}
                onChange={(e) => setAudioTranscript(e.target.value.slice(0, TRANSCRIPT_MAX_LEN))}
                helperText={t("teach.lesson.audioTranscriptHint")}
                sx={{ mt: 2 }}
              />
            ) : null}
          </Box>

          <MediaSourceDialog
            mediaType="audio"
            open={audioDialog}
            onClose={() => setAudioDialog(false)}
            initialUrl={audioUrl}
            courseId={lesson.courseId}
            onSelect={(r) => handleAudioChange(r.url)}
          />

          <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1.5 }}>
            <Typography variant="h5">{t("teach.lesson.audioQuestions")}</Typography>
            <ModernHelpTooltip
              title={t("teach.lesson.audioQuestionsHint")}
              variant="help"
              ariaLabel={t("teach.lesson.audioQuestions")}
            />
          </Stack>
          <QuizEditor
            lessonId={lesson.id}
            videoMode
            onDirtyChange={handleDirtyChange}
            onStats={handleQuizStats}
            onRequiredChange={handleQuizRequired}
            autosaveEnabled={autosaveOn}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : type === "DISCUSSION" ? (
        <>
          <Typography variant="h5" sx={{ mb: 0.5 }}>
            {t("teach.lesson.discussionContent")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t("teach.lesson.discussionInfo")}
          </Typography>
          <BlockEditor
            lessonId={lesson.id}
            onDirtyChange={handleDirtyChange}
            onStats={handleStats}
            autosaveEnabled={autosaveOn}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : /* v8 ignore start -- lesson.type is always one of the six LESSON_TYPES
             (zod-validated at the API boundary); ASSIGNMENT is the last of them,
             so the trailing `: null` fallback for an unknown 7th type is
             unreachable through the UI */
      type === "ASSIGNMENT" ? (
        <Stack spacing={4}>
          <Box>
            <Typography variant="h5" sx={{ mb: 0.5 }}>
              {t("teach.assignment.instructionsTitle")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              {t("teach.assignment.instructionsHint")}
            </Typography>
            <BlockEditor
              lessonId={lesson.id}
              onDirtyChange={handleDirtyChange}
              onStats={handleStats}
              autosaveEnabled={autosaveOn}
              autosaveIntervalSec={autosave.intervalSec}
            />
          </Box>
          <AssignmentConfigPanel
            courseId={lesson.courseId}
            lessonId={lesson.id}
            onDirtyChange={setConfigDirty}
          />
        </Stack>
      ) : /* v8 ignore stop */ null}

      {/* ── Tệp đính kèm (D-329) ──
          Hiện cho MỌI loại bài theo quyết định owner 2026-08-05: giáo viên toàn
          quyền trong khoá của mình và tự chịu trách nhiệm gắn tệp nào vào bài
          nào; nền tảng chỉ dựng khung. Kể cả bài QUIZ — một bảng công thức đính
          kèm là hợp lệ, và ta không đoán thay giáo viên. */}
      <Box sx={{ mb: 3 }}>
        <AttachmentManager courseId={lesson.courseId} lessonId={lesson.id} />
      </Box>

      <Zoom in={showScrollTop}>
        <Tooltip title={t("common.scrollToTop")} placement="left">
          <Fab
            size="small"
            onClick={scrollToTop}
            aria-label="scroll back to top"
            sx={{
              position: "fixed",
              bottom: { xs: 24, md: 32 },
              right: { xs: 24, md: 32 },
              zIndex: 1000,
              boxShadow: 3,
              bgcolor: "background.paper",
              color: "text.primary",
              "&:hover": {
                bgcolor: "action.hover",
              },
            }}
          >
            <ChevronIcon size={22} sx={{ transform: "rotate(180deg)" }} />
          </Fab>
        </Tooltip>
      </Zoom>
    </>
  );

  return (
    <Box
      component="main"
      sx={{ maxWidth: tokens.layout.wide, mx: "auto", px: { xs: 2, md: 3 }, py: { xs: 3, md: 5 } }}
    >
      <LoadingOverlay open={busy} />

      {/* ── Top bar (mirrors the course editor) ── */}
      {author ? (
        <CourseAuthorBar
          courseTitle={author.courseTitle}
          visibility={author.visibility}
          activeClassCount={author.activeClassCount}
          canPublish={author.isOwner && author.visibility === "DRAFT"}
          publishing={publishing}
          onPublish={handlePublish}
          onNavigate={requestLeave}
          settings={{ href: `/teach/courses/${lesson.courseId}` }}
          previewHref={`/courses/${lesson.courseSlug}/learn?lesson=${lesson.id}&preview=1`}
        />
      ) : (
        <ModernBreadcrumb
          items={[
            {
              label: t("teach.dashboard.title"),
              onClick: () => requestLeave("/teach/courses"),
            },
            {
              label: lesson.moduleTitle,
              onClick: () => requestLeave(`/teach/courses/${lesson.courseId}`),
            },
            { label: title || t("teach.lesson.editTitle") },
          ]}
          sx={{ mb: 1.5 }}
        />
      )}

      {error ? (
        <ModernAlert severity="error" sx={{ mt: 2, mb: 1 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      {author ? (
        <Box
          sx={{
            display: { md: "grid" },
            gridTemplateColumns: { md: "300px minmax(0, 1fr)" },
            gap: { md: 4 },
            alignItems: "start",
            mt: 3,
          }}
        >
          <Box sx={{ mb: { xs: 3, md: 0 } }}>
            <CourseOutlineRail
              courseId={lesson.courseId}
              chapters={author.outline}
              currentLessonId={lesson.id}
              onNavigate={requestLeave}
            />
          </Box>
          <Box sx={{ minWidth: 0 }}>{contentBody}</Box>
        </Box>
      ) : (
        contentBody
      )}
    </Box>
  );
}

/** Format a duration in seconds as "m:ss". */
function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Extract a YouTube video id from common URL shapes (watch/youtu.be/embed/shorts). */
function youTubeId(url: string): string | null {
  const patterns = [
    /youtube\.com\/watch\?v=([^&?/\s]+)/,
    /youtu\.be\/([^&?/\s]+)/,
    /youtube\.com\/embed\/([^&?/\s]+)/,
    /youtube\.com\/shorts\/([^&?/\s]+)/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

/**
 * Quiz question-type breakdown: a segmented distribution bar (each type a
 * proportional colour band) + a colour-keyed legend with counts. Reads as an
 * at-a-glance stat instead of a row of bordered chips.
 */
function QuizBreakdown({ byType }: { byType: Record<string, number> }) {
  const { t } = useTranslation();
  const present = QUESTION_TYPES.filter((qt) => byType[qt]);
  const total = present.reduce((s, qt) => s + byType[qt], 0);
  if (total === 0) return null;
  return (
    <Box sx={{ flexBasis: "100%", mt: 0.5 }}>
      <Box
        sx={{
          display: "flex",
          height: 8,
          borderRadius: "var(--lh-radius-pill)",
          overflow: "hidden",
          bgcolor: "action.hover",
          gap: "2px",
        }}
      >
        {present.map((qt) => (
          <Box
            key={qt}
            sx={{ flexGrow: byType[qt], bgcolor: `${QUESTION_TYPE_META[qt].palette}.main` }}
          />
        ))}
      </Box>
      <Stack direction="row" sx={{ flexWrap: "wrap", columnGap: 2.5, rowGap: 0.75, mt: 1.25 }}>
        {present.map((qt) => (
          <Stack key={qt} direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
            <Box
              sx={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                bgcolor: `${QUESTION_TYPE_META[qt].palette}.main`,
              }}
            />
            <Typography variant="caption" color="text.secondary">
              {t(`teach.quiz.types.${qt}`)}
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 700 }}>
              {byType[qt]}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}

/**
 * Video cover preview in a 16:9 frame: a YouTube thumbnail, the first frame of
 * an uploaded file, or a labelled placeholder for Vimeo (no static thumbnail).
 */
function VideoPreview({
  url,
  playbackUrl,
  onChange,
  onRemove,
}: {
  /** Canonical, token-free URL — what the editor saves and shows as the caption. */
  url: string;
  /** What actually plays: signed for a Bunny upload, identical to `url` otherwise. */
  playbackUrl: string;
  onChange: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isHls = !!playbackUrl && isHlsUrl(playbackUrl);
  const [hlsInstance, setHlsInstance] = useState<import("hls.js").default | null>(null);

  // A Bunny upload is HLS, which no desktop browser plays via `<video src>` — it
  // needs hls.js, and its signed sub-requests need the shared attach helper. The
  // same code path the learner's player uses (D-194).
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !isHls) return;
    let cancelled = false;
    let hls: import("hls.js").default | null = null;
    void attachHls(v, playbackUrl).then((instance) => {
      if (cancelled) {
        instance?.destroy();
        return;
      }
      hls = instance;
      setHlsInstance(instance);
    });
    return () => {
      cancelled = true;
      hls?.destroy();
      setHlsInstance(null);
    };
  }, [isHls, playbackUrl]);

  if (!url) {
    return (
      <Box
        sx={{
          aspectRatio: "16 / 9",
          borderRadius: "var(--lh-radius-md)",
          border: "1px dashed",
          borderColor: "divider",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
          p: 2,
        }}
      >
        <ModernButton
          buttonVariant="secondary"
          startIcon={<PlayIcon size={18} />}
          onClick={onChange}
        >
          {t("teach.lesson.chooseVideo")}
        </ModernButton>
      </Box>
    );
  }

  const yt = youTubeId(url);
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  const isVimeo = !!vimeoMatch;

  return (
    <Box>
      <Box
        sx={{
          position: "relative",
          aspectRatio: "16 / 9",
          borderRadius: "var(--lh-radius-md)",
          overflow: "hidden",
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "common.black",
        }}
      >
        {yt ? (
          <Box
            component="iframe"
            src={`https://www.youtube-nocookie.com/embed/${yt}?rel=0&modestbranding=1`}
            title="YouTube"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none" }}
          />
        ) : isVimeo ? (
          <Box
            component="iframe"
            src={`https://player.vimeo.com/video/${vimeoMatch[1]}?dnt=1`}
            title="Vimeo"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none" }}
          />
        ) : (
          <Box
            component="video"
            ref={videoRef}
            // HLS binds its source through hls.js in the effect above, so the
            // browser never tries to load the .m3u8 natively (it can't).
            src={isHls ? undefined : playbackUrl}
            preload="metadata"
            controls
            sx={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "contain",
              display: "block",
            }}
          />
        )}
      </Box>
      <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: "center" }}>
        <Chip
          size="small"
          icon={<PlayIcon size={14} />}
          label={
            yt
              ? t("teach.lesson.sourceYoutube")
              : isVimeo
                ? t("teach.lesson.sourceVimeo")
                : isHls
                  ? t("teach.lesson.sourceUploaded")
                  : t("teach.lesson.sourceLink")
          }
          variant="outlined"
        />
        <Tooltip title={t("teach.lesson.copyUrl")}>
          <IconButton
            size="small"
            onClick={() => {
              void navigator.clipboard.writeText(url);
              snackbar.success(t("teach.lesson.urlCopied"));
            }}
          >
            <CopyIcon size={16} />
          </IconButton>
        </Tooltip>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: "center" }}>
        <ModernButton
          buttonVariant="secondary"
          size="small"
          startIcon={<PlayIcon size={18} />}
          onClick={onChange}
        >
          {t("teach.lesson.changeVideo")}
        </ModernButton>
        {isHls ? <QualityMenu hls={hlsInstance} /> : null}
        <Button
          size="small"
          color="error"
          startIcon={<TrashIcon size={18} />}
          sx={{ ml: "auto" }}
          onClick={onRemove}
        >
          {t("common.delete")}
        </Button>
      </Stack>
    </Box>
  );
}
