"use client";

import { useShellLeaveGuard } from "@/components/AppShell/leave-guard";

import {
  Box,
  Button,
  Chip,
  Drawer,
  Fab,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
  Zoom,
} from "@mui/material";
import ModernAppPage from "@/components/ModernAppPage";
import ModernLessonTypeIcon, { type LessonType } from "@/components/ModernLessonTypeIcon";
import ModernButton from "@/components/ModernButton";
import {
  ChevronIcon,
  CheckIcon,
  ClipboardCheckIcon,
  ClockIcon,
  CopyIcon,
  ExternalLinkIcon,
  GearIcon,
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
import BlockEditor, { type BlockSaveState } from "@/components/BlockEditor/BlockEditor";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import LessonConfigDialog from "./lesson/LessonConfigDialog";
import AccessLockFields, {
  accessLockBody,
  accessLockWindowInvalid,
  focusAccessLockWindowError,
  initialAccessLock,
} from "./AccessLockFields";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import MediaSourceDialog, { type MediaSourceResult } from "@/components/Media/MediaSourceDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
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
import { LESSON_TYPES } from "@/lib/validation";
import { resolveFieldError, serverErrorMessage } from "@/lib/resolve-field-error";
import AssignmentConfigPanel from "./AssignmentConfigPanel";
import AttachmentManager from "./AttachmentManager";
import DiscussionFieldsEditor from "./DiscussionFieldsEditor";
import QuizEditor from "./QuizEditor";
import LessonOutline from "./author/LessonOutline";
import PrevNextLessons from "./author/PrevNextLessons";
import { outlineNeighbors, type OutlineChapter } from "./author/outline";
import { useAuth } from "@/contexts/AuthContext";
import { parseDiscussionFields, type DiscussionField } from "@/lib/discussion-fields";
import LastEditedText, { type LastEdited } from "./LastEditedText";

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
  discussionFields?: unknown;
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
  readiness?: { ready: number; total: number } | null;
}

export default function LessonEditor({
  lesson,
  sections,
  videoPreviewUrl = null,
  author,
  lastEdited,
  viewerId,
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
  lastEdited?: LastEdited;
  viewerId?: string;
}) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const { user } = useAuth();
  const effectiveViewerId = viewerId ?? user?.id ?? "";
  const [lastEditedState, setLastEditedState] = useState<LastEdited | undefined>(lastEdited);
  useEffect(() => {
    setLastEditedState(lastEdited);
  }, [lastEdited]);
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
  const [errorTick, setErrorTick] = useState(0);
  const [metaFieldErrors, setMetaFieldErrors] = useState<Record<string, string>>({});
  const [discussionFields, setDiscussionFields] = useState<DiscussionField[]>(() =>
    parseDiscussionFields(lesson.discussionFields),
  );
  const [outlineOpen, setOutlineOpen] = useState<boolean>(true);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("lh:lesson-outline-open");
      if (saved !== null) setOutlineOpen(saved === "true");
    } catch {
      // ignore storage errors
    }
  }, []);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const [toolbarEl, setToolbarEl] = useState<HTMLDivElement | null>(null);
  const mainBlockSaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const instructionsBlockSaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const [mainBlockState, setMainBlockState] = useState<BlockSaveState>({
    dirty: false,
    saving: false,
    savedAt: null,
    error: false,
  });
  const [instructionsBlockState, setInstructionsBlockState] = useState<BlockSaveState>({
    dirty: false,
    saving: false,
    savedAt: null,
    error: false,
  });
  const prevMainSavedAtRef = useRef<string | null>(null);
  const prevInstructionsSavedAtRef = useRef<string | null>(null);

  const markEditedNow = () => {
    if (!effectiveViewerId) return;
    setLastEditedState({
      at: new Date().toISOString(),
      by: { id: effectiveViewerId, name: user?.name ?? "" },
    });
  };

  // Hai handler dưới đây truyền vào BlockEditor (đã memo) nên PHẢI giữ danh tính
  // ổn định: hàm mới mỗi render vừa phá memo (giật khi gõ) vừa từng gây lặp vô hạn
  // (React #185, 2026-12-08). markEditedNow đọc giá trị render mới nhất qua ref.
  const markEditedNowRef = useRef(markEditedNow);
  markEditedNowRef.current = markEditedNow;

  const handleMainBlockStateChange = useCallback((next: BlockSaveState) => {
    setMainBlockState(next);
    if (
      next.savedAt &&
      !next.saving &&
      !next.error &&
      next.savedAt !== prevMainSavedAtRef.current
    ) {
      prevMainSavedAtRef.current = next.savedAt;
      markEditedNowRef.current();
    }
  }, []);

  const handleInstructionsBlockStateChange = useCallback((next: BlockSaveState) => {
    setInstructionsBlockState(next);
    if (
      next.savedAt &&
      !next.saving &&
      !next.error &&
      next.savedAt !== prevInstructionsSavedAtRef.current
    ) {
      prevInstructionsSavedAtRef.current = next.savedAt;
      markEditedNowRef.current();
    }
  }, []);

  const toggleOutline = () => {
    setOutlineOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("lh:lesson-outline-open", String(next));
      } catch {
        // Bỏ qua lỗi localStorage.
      }
      return next;
    });
  };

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
    setErrorTick((n) => n + 1);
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
  const [askRetakeReflection, setAskRetakeReflection] = useState(false);
  const seedAskRetakeReflection = useCallback((v: boolean) => {
    setAskRetakeReflection(v);
  }, []);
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
      return;
    }
    const provider = youTubeId(videoUrl)
      ? "youtube"
      : /vimeo\.com\/\d+/.test(videoUrl)
        ? "vimeo"
        : "direct";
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

    if (type === "DISCUSSION") {
      const initialFields = parseDiscussionFields(lesson.discussionFields);
      if (JSON.stringify(discussionFields) !== JSON.stringify(initialFields)) {
        changes.push("discussionFields");
      }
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

  const basicChanged = changedFields.some((f) =>
    ["title", "type", "optional", "estimatedMinutes", "sectionId"].includes(f),
  );
  const completionChanged = changedFields.some((f) =>
    ["completionRule", "completionThreshold", "completionEnforced"].includes(f),
  );
  const accessChanged = changedFields.some((f) =>
    ["password", "availableFrom", "availableUntil"].includes(f),
  );
  const dialogDirty = userTouchedMeta && (basicChanged || completionChanged || accessChanged);

  const discardDialogChanges = () => {
    setTitle(lesson.title);
    setType(lesson.type);
    setOptional(lesson.optional);
    setMinutes(lesson.estimatedMinutes != null ? String(lesson.estimatedMinutes) : "");
    setSectionId(lesson.sectionId ?? "");
    setCompletionRule(lesson.completionRule);
    setCompletionThreshold(
      lesson.completionThreshold != null ? String(lesson.completionThreshold) : "",
    );
    setCompletionEnforced(lesson.completionEnforced);
    setLockValue(initialAccessLock(lesson));
    setLockTried(false);
    setUserTouchedMeta(false);
    setDiscussionFields(parseDiscussionFields(lesson.discussionFields));
    setError(null);
    setMetaFieldErrors({});
  };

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

  const transcriptDirty =
    (audioTranscript.trim() || null) !== (lesson.audioTranscript?.trim() || null);

  // Either the content editor, the assignment config, the video/audio
  // instructions body, audio transcript, or *teacher-made* metadata edits have
  // unsaved changes → drives the unload/leave guard and the badge.
  const dirty =
    contentDirty ||
    configDirty ||
    instructionsDirty ||
    transcriptDirty ||
    (metaDirty && userTouchedMeta);
  dirtyRef.current = dirty;

  // Breadcrumb navigation with the unsaved-changes guard: dirty → confirm
  // dialog (remembering the target), clean → navigate straight away.
  const requestLeave = (href: string) => {
    if (dirty) {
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

  const saveMeta = async () => {
    // Cửa sổ lịch đảo ngược ⇒ báo ở ô, không gọi server (BR-7).
    setLockTried(true);
    if (accessLockWindowInvalid(lockValue)) {
      focusAccessLockWindowError("lesson-access");
      return;
    }
    if (type === "DISCUSSION" && discussionFields.some((f) => !f.label.trim())) {
      setMetaFieldErrors((prev) => ({
        ...prev,
        discussionFields: t("teach.discussionFields.emptyLabel"),
      }));
      requestAnimationFrame(() => {
        const el = document.getElementById("discussion-fields-group");
        el?.scrollIntoView?.({ block: "center" });
      });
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
      if (type === "DISCUSSION") {
        body.discussionFields = discussionFields;
      }
      // Chỉ lần LƯU CẤU HÌNH này gửi trường khoá; hai PATCH media (video/audio) thì không.
      Object.assign(body, accessLockBody(lockValue));

      setMetaFieldErrors({});
      const res = await fetch(`/api/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const rawFields =
          json.fields && typeof json.fields === "object"
            ? (json.fields as Record<string, unknown>)
            : typeof json.field === "string" && typeof json.error === "string"
              ? { [json.field]: json.error }
              : null;
        if (rawFields) {
          const resolved: Record<string, string> = {};
          for (const [k, v] of Object.entries(rawFields)) {
            if (typeof v === "string") resolved[k] = resolveFieldError(t, v);
          }
          if (Object.keys(resolved).length > 0) {
            setMetaFieldErrors(resolved);
            if (resolved.title) {
              requestAnimationFrame(() => {
                const el = document.getElementById("lesson-title");
                el?.focus?.();
                el?.scrollIntoView?.({ block: "nearest" });
              });
            }
            const unmapped = Object.entries(resolved)
              .filter(([k]) => k !== "title" && k !== "discussionFields")
              .map(([, msg]) => msg);
            if (unmapped.length > 0) {
              setError(unmapped.join(" · "));
              setErrorTick((n) => n + 1);
            }
            return;
          }
        }
        throw new Error(json.error ?? t("teach.lesson.saveError"));
      }
      snackbar.success(t("teach.lesson.saved"));
      markEditedNow();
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
      markEditedNow();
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
      markEditedNow();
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
        hideSaveBar
        onSaveStateChange={handleInstructionsBlockStateChange}
        saveRef={instructionsBlockSaveRef}
      />
    </Box>
  );

  const contentBody = (
    <>
      {/* ── Lesson config dialog ── */}
      <LessonConfigDialog
        open={infoOpen}
        title={t("teach.lesson.details")}
        subtitle={title}
        dirty={dialogDirty}
        saving={busy}
        error={error}
        errorTick={errorTick}
        onClearError={() => setError(null)}
        onClose={() => setInfoOpen(false)}
        onSave={() => {
          if (!dialogDirty && !metaDirty) {
            setInfoOpen(false);
            return;
          }
          if (!metaValid) {
            if (minutesError) {
              document
                .getElementById("lesson-minutes")
                ?.scrollIntoView?.({ behavior: "smooth", block: "center" });
              document.getElementById("lesson-minutes")?.focus();
            } else if (thresholdError) {
              document
                .getElementById("lesson-threshold")
                ?.scrollIntoView?.({ behavior: "smooth", block: "center" });
              document.getElementById("lesson-threshold")?.focus();
            }
            return;
          }
          void saveMeta();
        }}
        onDiscard={discardDialogChanges}
        onDelete={() => setConfirmDelete(true)}
        sections={[
          {
            id: "basic",
            label: t("teach.lesson.sectionBasic"),
            icon: <TextIcon size={16} />,
            changed: basicChanged,
            content: (
              <Stack spacing={2}>
                <Box>
                  <ModernTextField
                    id="lesson-title"
                    label={t("teach.fields.title")}
                    labelPlacement="above"
                    value={title}
                    onChange={(e) => {
                      setUserTouchedMeta(true);
                      setTitle(e.target.value);
                      setMetaFieldErrors((prev) => {
                        if (!prev.title) return prev;
                        const next = { ...prev };
                        delete next.title;
                        return next;
                      });
                    }}
                    error={!!metaFieldErrors.title}
                    helperText={metaFieldErrors.title}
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
              </Stack>
            ),
          },
          {
            id: "exam",
            label: t("teach.quiz.exam.title"),
            icon: <ClipboardCheckIcon size={16} />,
            changed: false,
            hidden: type !== "QUIZ",
            content: (
              <Stack spacing={2}>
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
                    sx={{
                      alignItems: "center",
                      gap: 0.5,
                      cursor: "pointer",
                      color: "text.secondary",
                    }}
                    onClick={() => openUpgrade(FEATURES.QUIZ_RANDOM_POOL)}
                  >
                    <LockIcon size={16} />
                    <Typography variant="body2">{t("teach.quiz.exam.locked")}</Typography>
                  </Stack>
                ) : null}
                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                  {t("teach.quiz.exam.savedWithQuiz")}
                </Typography>
              </Stack>
            ),
          },
          {
            id: "completion",
            label: t("teach.lesson.completion.title"),
            icon: <MedalIcon size={16} />,
            changed: completionChanged,
            content: (
              <Stack spacing={2}>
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
                      <Box sx={{ mt: 2 }}>
                        <ModernToggle
                          id="quiz-ask-retake-reflection"
                          checked={askRetakeReflection}
                          onChange={(e) => {
                            setUserTouchedMeta(true);
                            setAskRetakeReflection(e.target.checked);
                          }}
                          disabled={optional}
                          label={t("teach.lesson.completion.retakeReflectionAsk")}
                        />
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ mt: 0.5, display: "block" }}
                        >
                          {t("teach.lesson.completion.retakeReflectionHelp")}
                        </Typography>
                      </Box>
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
                      sx={
                        completionEnforced !== lesson.completionEnforced ? dirtySwitchSx : undefined
                      }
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
              </Stack>
            ),
          },
          {
            id: "access",
            label: t("teach.module.accessSection"),
            icon: <LockIcon size={16} />,
            changed: accessChanged,
            content: (
              <Stack spacing={2}>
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
              </Stack>
            ),
          },
          {
            id: "autosave",
            label: t("teach.lesson.autosave.title"),
            icon: <ClockIcon size={16} />,
            changed: false,
            content: (
              <Stack spacing={2}>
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
                    sx={{
                      alignItems: "center",
                      gap: 0.5,
                      cursor: "pointer",
                      color: "text.secondary",
                    }}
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
              </Stack>
            ),
          },
        ]}
      />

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
            hideSaveBar
            toolbarContainer={toolbarEl}
            onSaveStateChange={handleMainBlockStateChange}
            saveRef={mainBlockSaveRef}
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
            onSaved={markEditedNow}
            passingScore={passingScore}
            onPassingScoreChange={setPassingScore}
            maxAttempts={maxAttempts}
            onMaxAttemptsChange={seedMaxAttempts}
            askRetakeReflection={askRetakeReflection}
            onAskRetakeReflectionChange={seedAskRetakeReflection}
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
          <Box sx={{ mb: 4 }}>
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
            onSaved={markEditedNow}
            autosaveEnabled={autosaveOn}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : type === "AUDIO" ? (
        <>
          {instructionsBlock}
          <Box sx={{ mb: 4 }}>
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
            onSaved={markEditedNow}
            autosaveEnabled={autosaveOn}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : type === "DISCUSSION" ? (
        <Stack spacing={4}>
          <Box>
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
              hideSaveBar
              toolbarContainer={toolbarEl}
              onSaveStateChange={handleMainBlockStateChange}
              saveRef={mainBlockSaveRef}
            />
          </Box>
          <DiscussionFieldsEditor
            value={discussionFields}
            onChange={(next) => {
              setUserTouchedMeta(true);
              setDiscussionFields(next);
              setMetaFieldErrors((prev) => {
                if (!prev.discussionFields) return prev;
                const copy = { ...prev };
                delete copy.discussionFields;
                return copy;
              });
            }}
            error={metaFieldErrors.discussionFields}
          />
        </Stack>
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
              hideSaveBar
              onSaveStateChange={handleMainBlockStateChange}
              saveRef={mainBlockSaveRef}
            />
          </Box>
          <AssignmentConfigPanel
            courseId={lesson.courseId}
            lessonId={lesson.id}
            onDirtyChange={setConfigDirty}
            onSaved={markEditedNow}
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

  const anyBlockSaving = mainBlockState.saving || instructionsBlockState.saving || busy;
  const anyBlockError = mainBlockState.error || instructionsBlockState.error;
  const anyDirty =
    (metaDirty && userTouchedMeta) ||
    transcriptDirty ||
    mainBlockState.dirty ||
    instructionsBlockState.dirty;
  const latestSavedAt = mainBlockState.savedAt ?? instructionsBlockState.savedAt ?? null;
  const neighbors = author
    ? outlineNeighbors(author.outline, lesson.id)
    : { prev: null, next: null };

  const handleWorkbenchSave = async () => {
    const tasks: Promise<unknown>[] = [];
    if (mainBlockState.dirty && mainBlockSaveRef.current) {
      tasks.push(mainBlockSaveRef.current());
    }
    if (instructionsBlockState.dirty && instructionsBlockSaveRef.current) {
      tasks.push(instructionsBlockSaveRef.current());
    }
    if (metaDirty) {
      tasks.push(saveMeta());
    }
    await Promise.allSettled(tasks);
  };

  const outlineNode = author ? (
    <LessonOutline
      courseId={lesson.courseId}
      courseTitle={author.courseTitle}
      chapters={author.outline}
      currentLessonId={lesson.id}
      readiness={author.readiness ?? null}
      onNavigate={(href) => {
        setMobileOutlineOpen(false);
        requestLeave(href);
      }}
    />
  ) : null;

  return (
    <ModernAppPage variant="workbench">
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            lg: author && outlineOpen ? "280px minmax(0, 1fr)" : "minmax(0, 1fr)",
          },
          flex: 1,
          minWidth: 0,
          minHeight: 0,
        }}
      >
        {author && outlineOpen ? (
          <Box
            sx={{
              display: { xs: "none", lg: "flex" },
              flexDirection: "column",
              minHeight: 0,
              borderRight: 1,
              borderColor: "divider",
              bgcolor: "background.paper",
            }}
          >
            {outlineNode}
          </Box>
        ) : null}

        {author ? (
          <Drawer
            open={mobileOutlineOpen}
            onClose={() => setMobileOutlineOpen(false)}
            slotProps={{ paper: { sx: { width: 280 } } }}
            sx={{ display: { lg: "none" } }}
          >
            {outlineNode}
          </Drawer>
        ) : null}

        <Box sx={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
          {/* ── Workbench header (đầu bài) ── */}
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
              px: 2,
              py: 1,
              borderBottom: 1,
              borderColor: "divider",
              bgcolor: "background.paper",
              flexShrink: 0,
            }}
          >
            <Stack
              direction="row"
              spacing={1.25}
              sx={{ alignItems: "center", flex: 1, minWidth: 0 }}
            >
              {author ? (
                <>
                  <Tooltip title={t("teach.lesson.toggleOutline")}>
                    <IconButton
                      size="small"
                      aria-label={t("teach.lesson.toggleOutline")}
                      aria-pressed={outlineOpen}
                      onClick={toggleOutline}
                      sx={{ display: { xs: "none", lg: "inline-flex" } }}
                    >
                      <ChevronIcon
                        size={18}
                        sx={{ transform: outlineOpen ? "rotate(90deg)" : "rotate(-90deg)" }}
                      />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={t("teach.lesson.toggleOutline")}>
                    <IconButton
                      size="small"
                      aria-label={t("teach.lesson.toggleOutline")}
                      onClick={() => setMobileOutlineOpen(true)}
                      sx={{ display: { xs: "inline-flex", lg: "none" } }}
                    >
                      <ChevronIcon size={18} sx={{ transform: "rotate(-90deg)" }} />
                    </IconButton>
                  </Tooltip>
                </>
              ) : null}

              <Box
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  bgcolor: "action.hover",
                  flexShrink: 0,
                }}
              >
                <ModernLessonTypeIcon type={type as LessonType} size={18} />
              </Box>

              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography
                  component="h1"
                  variant="h6"
                  noWrap
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    lineHeight: 1.25,
                  }}
                >
                  {title || t("teach.lesson.editTitle")}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  noWrap
                  sx={{ display: "block" }}
                >
                  {`${t(`teach.lessonType.${type.toLowerCase()}.label`)} · ${lesson.moduleTitle}`}
                </Typography>
                {lastEditedState ? (
                  <Box sx={{ display: "block", lineHeight: 1.2 }}>
                    <LastEditedText
                      lastEdited={lastEditedState}
                      viewerId={effectiveViewerId}
                      withTime
                    />
                  </Box>
                ) : null}
              </Box>
            </Stack>

            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexShrink: 0 }}>
              {anyBlockError || anyBlockSaving || anyDirty || latestSavedAt ? (
                <Typography
                  variant="caption"
                  color={anyBlockError ? "error.main" : "text.secondary"}
                  sx={{ display: { xs: "none", sm: "inline" }, whiteSpace: "nowrap" }}
                >
                  {anyBlockError
                    ? t("teach.lesson.saveError")
                    : anyBlockSaving
                      ? t("common.saving")
                      : anyDirty
                        ? t("teach.lesson.unsavedChanges")
                        : t("teach.lesson.savedAt", { time: latestSavedAt ?? "" })}
                </Typography>
              ) : null}

              <ModernButton
                buttonVariant={anyDirty || anyBlockError ? "primary" : "secondary"}
                size="small"
                loading={anyBlockSaving}
                startIcon={<CheckIcon size={16} />}
                onClick={handleWorkbenchSave}
                sx={{ whiteSpace: "nowrap" }}
              >
                {anyBlockError ? t("common.retry") : t("common.save")}
              </ModernButton>

              <Box
                sx={{
                  width: "1px",
                  height: "24px",
                  bgcolor: "divider",
                  flexShrink: 0,
                  display: { xs: "none", sm: "block" },
                }}
              />

              <Tooltip title={t("teach.lesson.preview")}>
                <Button
                  component={Link}
                  href={`/courses/${lesson.courseSlug}/learn?lesson=${lesson.id}&preview=1`}
                  target="_blank"
                  rel="noopener noreferrer"
                  size="small"
                  variant="outlined"
                  aria-label={t("teach.lesson.preview")}
                  startIcon={<ExternalLinkIcon size={16} />}
                  sx={{ whiteSpace: "nowrap", minWidth: { xs: 34, md: "auto" } }}
                >
                  <Box component="span" sx={{ display: { xs: "none", md: "inline" } }}>
                    {t("teach.lesson.preview")}
                  </Box>
                </Button>
              </Tooltip>

              <Tooltip title={t("teach.lesson.details")}>
                <ModernButton
                  buttonVariant="secondary"
                  size="small"
                  aria-label={t("teach.lesson.details")}
                  aria-haspopup="dialog"
                  startIcon={<GearIcon size={16} />}
                  onClick={() => setInfoOpen(true)}
                  sx={{ whiteSpace: "nowrap", minWidth: { xs: 34, md: "auto" } }}
                >
                  <Box component="span" sx={{ display: { xs: "none", md: "inline" } }}>
                    {t("teach.lesson.details")}
                  </Box>
                </ModernButton>
              </Tooltip>
            </Stack>
          </Box>

          {/* ── Toolbar portal slot (READING / DISCUSSION) ── */}
          {type === "READING" || type === "DISCUSSION" ? (
            <Box
              ref={setToolbarEl}
              sx={{
                borderBottom: 1,
                borderColor: "divider",
                bgcolor: "background.paper",
                flexShrink: 0,
                minWidth: 0,
                overflowX: "auto",
              }}
            />
          ) : null}

          {error && !infoOpen ? (
            <ModernAlert severity="error" sx={{ mx: 2, mt: 1.5 }} onClose={() => setError(null)}>
              {error}
            </ModernAlert>
          ) : null}

          {/* ── Scroll area + 960px paper ── */}
          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              bgcolor: "background.body",
              p: { xs: 1.5, sm: 3 },
            }}
          >
            <Box
              data-testid="lesson-paper"
              sx={{
                maxWidth: 960,
                mx: "auto",
                bgcolor: "background.paper",
                borderRadius: "var(--lh-radius-sm)",
                boxShadow: 1,
                p: { xs: 2, sm: "40px 56px" },
              }}
            >
              {contentBody}
              {author ? (
                <Box sx={{ mt: 4, pt: 3, borderTop: 1, borderColor: "divider" }}>
                  <PrevNextLessons
                    courseId={lesson.courseId}
                    prev={neighbors.prev}
                    next={neighbors.next}
                    onNavigate={requestLeave}
                  />
                </Box>
              ) : null}
            </Box>
          </Box>

          {/* ── 32px Status bar ── */}
          <Box
            data-testid="lesson-statusbar"
            sx={{
              height: 32,
              px: 2,
              borderTop: 1,
              borderColor: "divider",
              bgcolor: "background.paper",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
              flexShrink: 0,
            }}
          >
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
              {type === "READING" ? (
                <>
                  <Typography variant="caption" color="text.secondary">
                    {`${wordCount.toLocaleString()} ${t("teach.lesson.stats.words")}`}
                  </Typography>
                  {readingMinutes > 0 ? (
                    <Typography
                      variant="caption"
                      color={readingMinutes >= 30 ? "warning.dark" : "text.secondary"}
                    >
                      {t("teach.builder.minutes", { count: readingMinutes })}
                    </Typography>
                  ) : null}
                  <Typography variant="caption" color="text.secondary">
                    {`${imageCount} ${t("teach.lesson.stats.images")}`}
                  </Typography>
                  {readingMinutes >= 30 ? (
                    <Typography variant="caption" color="warning.dark" sx={{ fontWeight: 600 }}>
                      {t("teach.lesson.longWarning", { count: readingMinutes })}
                    </Typography>
                  ) : null}
                </>
              ) : type === "VIDEO" ? (
                <Typography variant="caption" color="text.secondary">
                  {videoSeconds != null
                    ? formatDuration(videoSeconds)
                    : minutes
                      ? t("teach.builder.minutes", { count: Number(minutes) })
                      : "—"}
                </Typography>
              ) : type === "QUIZ" ? (
                <Typography variant="caption" color="text.secondary">
                  {`${quizStats.questions} ${t("teach.lesson.quizQuestions")}`}
                </Typography>
              ) : null}
            </Stack>
            <Typography variant="caption" color="text.secondary" noWrap>
              {autosaveOn
                ? `${t("teach.lesson.autosave.title")}: ${autosave.intervalSec}s`
                : t("teach.lesson.autosave.off")}
            </Typography>
          </Box>
        </Box>
      </Box>
    </ModernAppPage>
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
