"use client";

import { Box, CircularProgress, Fab, Stack, Tooltip, Typography, Zoom } from "@mui/material";
import { format } from "date-fns";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowIcon,
  CalendarIcon,
  ChevronIcon,
  DownloadIcon,
  LockIcon,
  MedalIcon,
  StickyNoteIcon,
} from "@/components/icons";
import LessonTypeIcon, { LESSON_TYPE_META, type LessonType } from "@/components/LessonTypeIcon";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { AUTH } from "@/configs/constants";
import { useCourseSettings } from "@/contexts/CourseSettingsContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { readApiError } from "@/lib/api-fetch";
import { serverErrorText } from "@/lib/resolve-field-error";
import {
  contentWidthSx,
  hoverScrollbarSx,
  PLAYER_CARD_RADIUS_PX,
  PLAYER_CARD_RADIUS_XS_PX,
  PLAYER_GUTTER,
} from "@/lib/course-settings";
import { formatTimestamp } from "@/utils/format-timestamp";
import {
  completionRequirementHint,
  effectiveThreshold,
  WATCH_END_DEFAULT_PCT,
} from "@/lib/lesson-completion";
import type { AccessLock } from "@/lib/module-gating";
import type { PlayerAttachment, PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import ModernSnackbar from "@/components/ModernSnackbar";
import { useSimulationSessionContext } from "@/contexts/SimulationSessionContext";
import { prefix } from "@/hooks/useSimulationSession";
import AssignmentSubmit from "./AssignmentSubmit";
import LessonInstructions from "./LessonInstructions";
import DiscussionThread from "./DiscussionThread";
import LessonSideRail from "./LessonSideRail";
import SimulationToggle from "./SimulationToggle";
import ReadingAnnotator from "./notes/ReadingAnnotator";
import { useLessonNotes } from "./notes/useLessonNotes";
import QuizRunner from "./QuizRunner";
import UnlockForm from "./UnlockForm";
import VideoLessonPlayer, { type PlayerControls } from "./VideoLessonPlayer";

/** Dung sai đáy khi chấm SCROLL_END, tính bằng px. */
const SCROLL_END_SLACK_PX = 32;
/**
 * Thời gian layout phải đứng yên trước khi chấm "không còn gì để cuộn" (D-392).
 * Đủ dài để ảnh tải xong không bị bỏ sót, đủ ngắn để học sinh không phải chờ.
 */
const LAYOUT_SETTLE_MS = 300;

/** Đã cuộn tới đáy (hoặc vốn không có gì để cuộn) chưa. */
function atScrollEnd(el: HTMLElement): boolean {
  return el.scrollTop + el.clientHeight >= el.scrollHeight - SCROLL_END_SLACK_PX;
}

export default function LessonPane({
  courseId,
  lesson,
  module,
  content,
  enrolled,
  isAuthenticated,
  isTeacher,
  currentUserId,
  canModerate,
  preview,
  simulate = false,
  courseSlug,
  isGuest = false,
  shareToken = null,
  prevHref,
  nextHref,
  progressTotal,
  requiredCompleted,
  requiredTotal,
  requiredLessonIds,
  courseAttachments,
  hasCertificate = false,
  trialEnrollHref,
}: {
  courseId: string;
  lesson: PlayerLesson | null;
  module: PlayerModule | null;
  content: unknown;
  enrolled: boolean;
  isAuthenticated: boolean;
  /** Viewer has the `teacher` role — learner actions are hidden (D-150). */
  isTeacher: boolean;
  currentUserId: string | null;
  canModerate: boolean;
  preview: boolean;
  /** Mô phỏng học sinh chặt (D-349) — mọi hạn chế có hiệu lực, không lưu gì. */
  simulate?: boolean;
  /** Slug khoá học — công tắc mô phỏng dựng lại URL trình phát từ nó. */
  courseSlug: string;
  /** Anonymous guest via a share link (D-233) — grades but persists nothing. */
  isGuest?: boolean;
  /** The share token to carry on guest quiz/content fetches. */
  shareToken?: string | null;
  prevHref: string | null;
  nextHref: string | null;
  progressCompleted?: number;
  progressTotal?: number;
  requiredCompleted?: number;
  requiredTotal?: number;
  requiredLessonIds?: string[];
  /** Tệp cấp khoá học (D-329) — hiện ở mọi bài trong nhóm "Tệp của khoá học". */
  courseAttachments?: PlayerAttachment[];
  hasCertificate?: boolean;
  /** Link đăng nhập để ghi danh ở chế độ học thử (D-444). */
  trialEnrollHref?: string | null;
}) {
  const { t } = useTranslation();
  const { settings } = useCourseSettings();
  const [downloadingCert, setDownloadingCert] = useState(false);

  // Guest mode (D-233/237): identity + progress live in a player-level provider
  // (localStorage-backed) so they survive lesson navigation. The entry gate is
  // hosted by PlayerShell, not here. `guest` is null for real users.
  const guest = useSimulationSessionContext();
  const loginHref =
    typeof window !== "undefined"
      ? `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
      : "/login";
  const signupHref = loginHref.replace("/login", "/signup");

  // Per-course viewing prefs → reading width + font scale. The custom content
  // background (D-152) now grounds the WHOLE player wrapper (rail + content +
  // notes), applied in PlayerShell (D-243) — not this pane.
  const isDiscussion = lesson?.type === "DISCUSSION";
  const contentMeasureSx = isDiscussion
    ? {
        maxWidth: 900,
        "@media (min-width:1440px)": { maxWidth: 1100 },
        "@media (min-width:1750px)": { maxWidth: 1300 },
      }
    : contentWidthSx(settings.contentWidth);

  // ── Completion criteria gating (client-tracked for reading/video) ──
  // Hooks must run before the early return, so read config defensively.
  const rule = lesson?.completionRule ?? "MANUAL";
  const enforced = lesson?.completionEnforced ?? true;
  const watchPct = effectiveThreshold(rule, lesson?.completionThreshold) || WATCH_END_DEFAULT_PCT;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [criteriaMet, setCriteriaMet] = useState(false);
  const [previewCompleted, setPreviewCompleted] = useState(false);
  const [savingComplete, setSavingComplete] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const snackbar = useSnackbar();
  const router = useRouter();

  useEffect(() => {
    setPreviewCompleted(false);
  }, [lesson?.id]);

  // ── Notes & highlights (D-145) ──
  // One notes store per lesson, shared by the reading annotator, the video
  // composer and the free-standing notes section. Off for preview/locked.
  const notesEnabled = Boolean(
    lesson?.id && (isAuthenticated || isGuest) && !preview && !lesson?.lock.locked,
  );
  // Rail: Ghi chú, tab Tệp và Lời giải mở cho cả khách (D-443 #6/#7/#10).
  const railEnabled = Boolean(
    lesson?.id && !preview && !lesson?.lock.locked && (isAuthenticated || isGuest),
  );
  const {
    notes,
    create: createNote,
    update: updateNote,
    remove: removeNote,
    error: notesError,
    clearError: clearNotesError,
  } = useLessonNotes(lesson?.id ?? "", notesEnabled, {
    isGuest,
    isTrial: Boolean(isGuest && !shareToken),
    courseId,
  });
  // The rendered reading body (highlight anchoring target).
  const bodyRef = useRef<HTMLDivElement | null>(null);
  // Playback controls handed up by VideoLessonPlayer for timestamped notes.
  const [videoControls, setVideoControls] = useState<PlayerControls | null>(null);
  const handleControllerReady = useCallback((c: PlayerControls | null) => setVideoControls(c), []);

  // "Save note" trigger + dialog live next to the content title (D-222), not in
  // the side rail — `at` is the captured timestamp (media lessons) or null.
  const hasMedia = lesson?.type === "VIDEO" || lesson?.type === "AUDIO";
  const [noteDialogOpen, setNoteDialogOpen] = useState(false);
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const [noteBody, setNoteBody] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const openNoteDialog = useCallback(() => {
    if (hasMedia && videoControls) {
      videoControls.pause();
      setNoteAt(Math.floor(videoControls.getTime()));
    } else {
      setNoteAt(null);
    }
    setNoteBody("");
    setNoteDialogOpen(true);
  }, [hasMedia, videoControls]);
  const saveNote = async () => {
    const text = noteBody.trim();
    if (!text) return;
    setSavingNote(true);
    const created = await createNote(
      noteAt != null ? { body: text, timestampSec: noteAt } : { body: text },
    );
    setSavingNote(false);
    if (created) setNoteDialogOpen(false);
  };

  // Stable identity so the video player's setup effect never tears down just
  // because this callback was recreated on a parent re-render.
  const handleWatchedEnough = useCallback(() => setCriteriaMet(true), []);

  // NOTE (D-276): the player used to report back whether a video was gated by
  // required in-video questions, purely so the requirement banner could say
  // "watch X% AND answer the questions". That banner is gone, so the whole
  // signal chain went with it — `VideoLessonPlayer.onRequiredQuizChange` is
  // optional and is simply no longer passed. Gating itself is unaffected: the
  // player still blocks on its own required questions.

  // Reset when the lesson changes; MANUAL has nothing to wait for.
  useEffect(() => {
    setCriteriaMet(rule === "MANUAL");
  }, [lesson?.id, rule]);

  // Soft navigation (sidebar / prev / next) reuses this scroll container, so it
  // keeps the previous lesson's scrollTop. Reset to the top on every lesson change
  // so new content opens at the start — otherwise a lesson opened at the bottom can
  // accidentally satisfy the SCROLL_END completion rule.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [lesson?.id]);

  // "Last session" tracking: moving the resume pointer to whatever lesson the
  // learner opens (not only on completion) so reopening the course lands here.
  // Fire-and-forget; skipped in preview, for locked modules. Khách lưu vào localStorage (D-443 #14).
  useEffect(() => {
    const id = lesson?.id;
    if (!id || preview || lesson?.lock.locked) return;
    if (isGuest && courseId) {
      try {
        const pfx = prefix(guest?.mode === "trial" || !shareToken ? "trial" : guest?.mode);
        localStorage.setItem(`${pfx}-resume:${courseId}`, id);
      } catch {
        /* ignore */
      }
      return;
    }
    if (!isAuthenticated) return;
    void fetch(`/api/lessons/${id}/resume`, { method: "POST" }).catch(() => {
      /* best-effort — resume tracking must never block the player */
    });
  }, [
    lesson?.id,
    preview,
    isGuest,
    courseId,
    isAuthenticated,
    lesson?.lock.locked,
    guest?.mode,
    shareToken,
  ]);

  // MIN_TIME (reading): satisfied after dwelling for `threshold` seconds.
  useEffect(() => {
    if (rule !== "MIN_TIME") return;
    const secs = effectiveThreshold(rule, lesson?.completionThreshold);
    const id = setTimeout(() => setCriteriaMet(true), secs * 1000);
    return () => clearTimeout(id);
  }, [rule, lesson?.id, lesson?.completionThreshold]);

  const [showScrollTop, setShowScrollTop] = useState(false);

  // SCROLL_END (reading): satisfied when the content is scrolled to the bottom.
  const handleScroll = () => {
    const el = scrollRef.current;
    /* v8 ignore next -- el is scrollRef.current, attached to the very element
       this handler is bound to; the scroll event can't fire before the ref is
       set, so the falsy branch is unreachable. */
    if (el) {
      if (el.scrollTop > 400) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    }

    if (rule !== "SCROLL_END") return;
    if (el && atScrollEnd(el)) setCriteriaMet(true);
  };

  // SCROLL_END trên bài NGẮN hơn khung đọc (D-392). `handleScroll` ở trên là nơi
  // duy nhất chấm điều kiện này, mà nó chỉ chạy khi có sự kiện `scroll`. Bài ngắn
  // hơn khung thì không bao giờ phát ra sự kiện đó, nên học sinh đọc hết bài vẫn
  // không thấy nút "Đánh dấu hoàn thành" — và D-276 đã bỏ dòng giải thích, nên
  // không có gì nói cho họ biết vì sao.
  //
  // Vì sao phải CHỜ LẮNG chứ không chấm ngay lúc mount: `ContentImage` dựng ảnh
  // bằng `width:100%; height:auto` — không giữ chỗ theo tỉ lệ. Một bài đầy ảnh
  // lúc mới mở gần như không có chiều cao rồi mới phình ra khi ảnh tải xong. Chấm
  // ngay lúc đó sẽ mở nút cho một bài chưa ai đọc được dòng nào. `ResizeObserver`
  // theo dõi cả khung lẫn ruột: mỗi lần nội dung đổi kích thước là hẹn giờ đặt
  // lại, nên chỉ khi layout đã đứng yên mới chấm.
  useEffect(() => {
    if (rule !== "SCROLL_END") return;
    const el = scrollRef.current;
    /* v8 ignore next -- effect chạy sau khi cây DOM đã gắn, ref luôn có giá trị. */
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleCheck = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (atScrollEnd(el)) setCriteriaMet(true);
      }, LAYOUT_SETTLE_MS);
    };
    scheduleCheck();
    const observer = new ResizeObserver(scheduleCheck);
    observer.observe(el);
    // Ruột bài: khung có thể giữ nguyên kích thước trong khi nội dung phình ra.
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [rule, lesson?.id]);

  const scrollToTop = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };
  // Banner hoàn thành (D-443 C-1): học sinh chỉ đếm bài bắt buộc (requiredCompleted / requiredTotal);
  // khách giữ giao completedLessonIds ∩ requiredLessonIds so với requiredLessonIds.length.
  const isCourseCompleted =
    !preview &&
    (isGuest
      ? requiredLessonIds
        ? requiredLessonIds.length > 0 &&
          (guest?.completedLessonIds?.filter((id) => requiredLessonIds.includes(id)).length ?? 0) >=
            requiredLessonIds.length
        : (progressTotal ?? 0) > 0 &&
          (guest?.completedLessonIds?.length ?? 0) >= (progressTotal ?? 0)
      : (requiredTotal ?? 0) > 0 && (requiredCompleted ?? 0) >= (requiredTotal ?? 0));

  const handleDownloadCert = async () => {
    setDownloadingCert(true);
    try {
      const res = await fetch(`/api/account/certs/${courseId}`);
      const json = await res.json();
      if (json.data?.url) {
        window.open(json.data.url, "_blank", "noopener,noreferrer");
      }
    } catch {
      // Silent
    } finally {
      setDownloadingCert(false);
    }
  };
  if (!lesson || !module) {
    return (
      <Box sx={{ flex: 1, p: { xs: 3, md: 6 } }}>
        <Typography variant="h4">{t("courses.player.noLessons")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t("courses.player.noContentDetail")}
        </Typography>
      </Box>
    );
  }

  // QUIZ lessons complete by passing the quiz (QuizRunner) and ASSIGNMENT
  // lessons complete on submit — neither shows a manual mark-complete button.
  const autoComplete = lesson.type === "QUIZ" || lesson.type === "ASSIGNMENT";

  const isLastLesson = !nextHref;
  const courseHomeHref =
    isGuest && shareToken ? `/courses/${courseSlug}?share=${shareToken}` : `/courses/${courseSlug}`;
  const targetHref = nextHref ?? courseHomeHref;

  const isLessonCompleted =
    lesson.status === "COMPLETED" ||
    (isGuest && Boolean(guest?.isCompleted(lesson.id))) ||
    previewCompleted;

  const isPendingCondition =
    !isLessonCompleted && (autoComplete || (enforced && rule !== "MANUAL" && !criteriaMet));

  let conditionMessage = "";
  if (lesson.lock.locked) {
    conditionMessage = t("courses.player.statusLocked");
  } else if (isPendingCondition) {
    if (lesson.type === "QUIZ") {
      conditionMessage = t("courses.player.conditionQuiz");
    } else if (lesson.type === "ASSIGNMENT") {
      conditionMessage = t("courses.actions.criteriaSubmit");
    } else {
      const hint = completionRequirementHint(rule, watchPct, false);
      conditionMessage = hint.key ? t(`courses.actions.${hint.key}`, hint.params) : "";
    }
  }

  const handleEnroll = async () => {
    setEnrolling(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/enroll`, { method: "POST" });
      if (!res.ok) {
        const parsed = await readApiError(res);
        snackbar.error(serverErrorText(t, parsed.error, t("courses.actions.enrollFailed")));
        return;
      }
      router.refresh();
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setEnrolling(false);
    }
  };

  const handleCompleteAndNext = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (preview || isGuest) {
      if (isGuest) guest?.markCompleted(lesson.id);
      setPreviewCompleted(true);
      router.push(targetHref);
      return;
    }
    if (!isAuthenticated) {
      router.push(AUTH.routes.signIn);
      return;
    }
    setSavingComplete(true);
    try {
      const res = await fetch(`/api/lessons/${lesson.id}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      if (res.ok) {
        setPreviewCompleted(true);
        router.push(targetHref);
        router.refresh();
      } else {
        const parsed = await readApiError(res);
        if (res.status === 403) {
          snackbar.error(serverErrorText(t, parsed.error, t("errors.unauthorized")));
        } else {
          snackbar.error(serverErrorText(t, parsed.error, t("errors.network")));
        }
      }
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setSavingComplete(false);
    }
  };

  // The inline "watch at least N% / scroll to the end / stay N seconds" banner is
  // GONE for every lesson type (D-276). D-228 had already dropped it for QUIZ;
  // the owner extended that to the rest: explaining the task is the teacher's
  // job now, done in their own words through the lesson instructions body, not a
  // generated sentence the platform prepends. `criteriaMet` still gates the
  // mark-complete button exactly as before — only the banner is gone.

  return (
    <Box
      data-testid="lesson-ground"
      sx={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        display: "flex",
        flexDirection: "row",
        // Gap to the right notes rail; the outer padding + ground (incl. any
        // custom background, D-243) come from PlayerShell's body row.
        gap: { xs: 0, md: PLAYER_GUTTER },
      }}
    >
      {/* The whole lesson — scrollable content + pinned prev/next footer — is one
          floating card (Coursera-style). Always carded now (not only when a bg
          image is set); the footer lives INSIDE it so the card reads as a unit.
          The right notes rail (D-221) sits beside it. */}
      <Box
        data-testid="lesson-card"
        sx={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          // The card fills the pane (D-242) — the reading measure is applied to
          // the inner content instead, so there's no empty ground either side.
          display: "flex",
          flexDirection: "column",
          // Anchor for the contained scroll-to-top FAB (D-244).
          position: "relative",
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: {
            xs: `${PLAYER_CARD_RADIUS_XS_PX}px`,
            md: `${PLAYER_CARD_RADIUS_PX}px`,
          },
          overflow: "hidden",
        }}
      >
        {/* Pinned lesson header — type eyebrow + title stay put while the body
          below scrolls, with a divider separating them (D-242). Shown for EVERY
          type, QUIZ included (D-244) — a quiz used to jump straight to its
          start-gate banner with no header, unlike every other lesson type; the
          banner no longer repeats the title. */}
        <Box
          sx={{
            flexShrink: 0,
            borderBottom: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
            px: { xs: 3, md: 6 },
            py: { xs: 2, md: 2.5 },
          }}
        >
          <Box sx={{ ...contentMeasureSx, mx: "auto", width: "100%" }}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
              {/* Màu theo LOẠI BÀI, không phải màu thương hiệu (Đ-1, D-383). Trước
                  đây cả icon và nhãn đều bị ép `primary.main`, nên đầu bài học nào
                  cũng một màu — dù PlayerProgressBar ngay trên nó đã hiện tile có
                  màu theo loại bài. Đó là thiếu nhất quán trong cùng bề mặt học sinh. */}
              <LessonTypeIcon
                type={lesson.type as LessonType}
                tile={false}
                size={18}
                data-testid="lesson-type-icon"
              />
              <Typography
                component="span"
                variant="caption"
                data-testid="lesson-type-eyebrow"
                sx={{
                  fontWeight: 800,
                  letterSpacing: "0.09em",
                  textTransform: "uppercase",
                  color: LESSON_TYPE_META[lesson.type as LessonType].color,
                }}
              >
                {labelForType(lesson.type, t)}
                {lesson.estimatedMinutes
                  ? `, ${t("courses.player.minutes", { n: lesson.estimatedMinutes })}`
                  : ""}
              </Typography>
              {lesson.optional ? (
                <ModernChip tone="neutral" label={t("courses.player.optional")} />
              ) : null}
            </Stack>
            <Typography
              component="h1"
              variant="h2"
              sx={{ mt: 1, mb: 0, fontSize: { xs: "1.5rem", sm: "1.875rem", md: "2.25rem" } }}
            >
              {lesson.title}
            </Typography>
          </Box>
        </Box>
        {/* Scrollable body — only this area scrolls, so the pinned header above and
          the nav bar below stay put. A thin, inset scrollbar keeps clear of the
          card's rounded corners. */}
        <Box
          ref={scrollRef}
          data-testid="lesson-scroll"
          onScroll={handleScroll}
          sx={(theme) => ({
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            // Hover-only scrollbar, reserved gutter so nothing shifts (D-243).
            ...hoverScrollbarSx(theme),
          })}
        >
          <Box
            sx={{
              p: { xs: 3, md: 6 },
              // The responsive reading measure is applied here (the card itself is
              // full-width, D-242/243); the block is centered so text + media sit
              // in a comfortable column that grows on large screens.
              ...contentMeasureSx,
              mx: "auto",
              width: "100%",
              // Reading comfort: scale the whole content block.
              zoom: settings.fontScale / 100,
            }}
          >
            {preview ? (
              <ModernAlert severity="info" sx={{ mb: 3, alignItems: "center" }}>
                <Stack direction="row" sx={{ alignItems: "center", gap: 2, flexWrap: "wrap" }}>
                  <Box sx={{ flex: 1, minWidth: 200 }}>
                    {simulate
                      ? t("courses.player.simulate.banner")
                      : t("courses.player.previewBanner")}
                  </Box>
                  <SimulationToggle
                    simulate={simulate}
                    lessonId={lesson?.id ?? null}
                    courseSlug={courseSlug}
                  />
                </Stack>
              </ModernAlert>
            ) : null}
            {isGuest && !trialEnrollHref ? (
              <ModernAlert severity="info" sx={{ mb: 3 }}>
                <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
                  <Box sx={{ flex: 1, minWidth: 180 }}>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {t("guest.banner.title")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("guest.banner.hint")}
                    </Typography>
                  </Box>
                  {guest?.name ? <ModernChip tone="neutral" label={`👋 ${guest.name}`} /> : null}
                </Stack>
              </ModernAlert>
            ) : null}
            {/* The type eyebrow + title now live in the pinned header above the
              scroll (D-242); the "Save note" action is in the bottom action bar
              level with mark-complete (D-229). */}
            {isCourseCompleted && !trialEnrollHref && (
              <Box
                sx={{
                  p: 2.5,
                  mb: 3,
                  borderRadius: "var(--lh-radius-md)",
                  border: "1px solid",
                  borderColor: "warning.main",
                  background: (theme) => {
                    /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
                    const p = (theme.vars || theme).palette;
                    return `linear-gradient(135deg, rgba(${p.warning.mainChannel} / 0.22), ${p.background.paper})`;
                  },
                  boxShadow: 1,
                  display: "flex",
                  flexDirection: { xs: "column", sm: "row" },
                  alignItems: { xs: "stretch", sm: "center" },
                  gap: 2,
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flex: 1 }}>
                  <Box
                    sx={{
                      display: "grid",
                      placeItems: "center",
                      width: 52,
                      height: 52,
                      borderRadius: "14px",
                      bgcolor: "warning.main",
                      color: "warning.contrastText",
                      flexShrink: 0,
                    }}
                  >
                    <MedalIcon size={28} />
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography
                      variant="subtitle1"
                      sx={{ fontWeight: 700, color: "warning.dark", mb: 0.25 }}
                    >
                      {t("courses.player.congratsTitle")}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        color: "text.secondary",
                        fontSize: "var(--lh-text-sm)",
                        lineHeight: 1.4,
                      }}
                    >
                      {isGuest
                        ? t("courses.player.congratsGuestBody")
                        : hasCertificate
                          ? t("courses.player.congratsBody")
                          : t("courses.player.congratsBodyNoCert")}
                    </Typography>
                  </Box>
                </Box>
                {!isGuest && hasCertificate && (
                  <ModernButton
                    size="small"
                    startIcon={
                      downloadingCert ? (
                        <CircularProgress size={14} color="inherit" />
                      ) : (
                        <DownloadIcon size={18} />
                      )
                    }
                    disabled={downloadingCert}
                    onClick={handleDownloadCert}
                    sx={{
                      flexShrink: 0,
                      alignSelf: { xs: "stretch", sm: "center" },
                      bgcolor: "success.main",
                      color: "success.contrastText",
                      "&:hover": { bgcolor: "success.dark" },
                    }}
                  >
                    {t("courses.player.downloadCert")}
                  </ModernButton>
                )}
              </Box>
            )}

            {lesson.lock.locked ? (
              <LockedView
                lock={lesson.lock}
                simulate={simulate}
                isGuest={isGuest}
                shareToken={shareToken}
                loginHref={loginHref}
                signupHref={signupHref}
                t={t}
              />
            ) : (
              <>
                <LessonBody
                  type={lesson.type}
                  lessonId={lesson.id}
                  courseId={courseId}
                  videoUrl={lesson.videoUrl}
                  bunnyVideoId={lesson.bunnyVideoId}
                  audioUrl={lesson.audioUrl}
                  content={content}
                  title={lesson.title}
                  isAuthenticated={isAuthenticated}
                  currentUserId={currentUserId}
                  canModerate={canModerate}
                  preview={preview}
                  simulate={simulate}
                  watchThresholdPct={watchPct}
                  watchEnforced={rule === "WATCH_END" && enforced}
                  onWatchedEnough={handleWatchedEnough}
                  onControllerReady={handleControllerReady}
                  bodyRef={bodyRef}
                  status={isLessonCompleted ? "COMPLETED" : lesson.status}
                  optional={lesson.optional}
                  durationMinutes={lesson.estimatedMinutes}
                  nextHref={nextHref}
                  isGuest={isGuest}
                  shareToken={shareToken}
                  loginHref={loginHref}
                  signupHref={signupHref}
                  onGuestScore={(id, s) => guest?.setQuizScore(id, s)}
                  onGuestAssignmentComplete={() => guest?.markCompleted(lesson.id)}
                  t={t}
                />
                {/* Highlight-in-text capture stays anchored to the reading body;
                  the notes it creates now surface in the right side rail (D-221),
                  not an inline list. */}
                {notesEnabled && (lesson.type === "READING" || lesson.type === "ASSIGNMENT") ? (
                  <ReadingAnnotator
                    key={lesson.id}
                    containerRef={bodyRef}
                    notes={notes}
                    onCreate={createNote}
                    onUpdate={(id, patch) => void updateNote(id, patch)}
                    onDelete={(id) => void removeNote(id)}
                  />
                ) : null}
              </>
            )}

            {/* In-body action bar — now just "Save note", pinned right (D-244).
              Mark-complete moved down to the pinned footer so it sits where the
              learner's eye lands after finishing. The note button follows
              notesEnabled (already excludes locked modules / guests / preview). */}
            {!lesson.lock.locked && notesEnabled ? (
              <Stack
                direction="row"
                sx={{
                  mt: 5,
                  alignItems: "center",
                  justifyContent: "flex-end",
                  gap: 1,
                  flexWrap: "wrap",
                }}
              >
                <ModernButton
                  buttonVariant="ghost"
                  size="small"
                  startIcon={<StickyNoteIcon size={16} sx={{ color: "warning.main" }} />}
                  onClick={openNoteDialog}
                  sx={{ flexShrink: 0, color: "warning.dark", fontWeight: 700 }}
                >
                  {t("courses.notes.saveNote")}
                </ModernButton>
              </Stack>
            ) : null}
          </Box>
        </Box>

        {/* Prev / mark-complete / next — pinned footer (D-443).
            Left: "Bài trước" (ghost).
            Right: Main button with 3 states (spec §7):
              1) Bài tự đánh dấu được: "Xong, sang bài tiếp" (primary, marks done + navigates)
              2) Đã xong: "Sang bài tiếp" (primary link)
              3) Còn điều kiện chưa đạt: "Sang bài tiếp" (secondary link) + dòng trạng thái
            Bài cuối: "Hoàn thành khoá" về trang khoá. */}
        <Box
          sx={{
            flexShrink: 0,
            borderTop: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <Box
            sx={{
              display: "flex",
              justifyContent: trialEnrollHref ? "flex-end" : "space-between",
              alignItems: "center",
              gap: 2,
              px: { xs: 2, md: 6 },
              py: { xs: 1.5, md: 2 },
            }}
          >
            {trialEnrollHref ? (
              <ModernButton
                component={Link}
                href={trialEnrollHref}
                buttonVariant="primary"
                size="small"
                sx={{
                  flexShrink: 0,
                  whiteSpace: "nowrap",
                  fontSize: { xs: "0.8125rem", md: "0.875rem" },
                  px: { xs: 2, md: 3 },
                }}
              >
                {t("courses.player.trialEnroll")}
              </ModernButton>
            ) : (
              <>
                <ModernButton
                  component={Link}
                  href={prevHref ?? "#"}
                  disabled={!prevHref}
                  buttonVariant="ghost"
                  size="small"
                  startIcon={<ArrowIcon size={18} sx={{ transform: "rotate(180deg)" }} />}
                  sx={{
                    visibility: prevHref ? "visible" : "hidden",
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                    fontSize: { xs: "0.8125rem", md: "0.875rem" },
                    px: { xs: 1.25, md: 2 },
                  }}
                >
                  {t("courses.player.prevItem")}
                </ModernButton>

                <Box
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-end",
                    gap: 0.5,
                  }}
                >
                  {isAuthenticated &&
                  !enrolled &&
                  !preview &&
                  !simulate &&
                  !isGuest &&
                  !isTeacher ? (
                    <ModernButton
                      buttonVariant="secondary"
                      size="small"
                      onClick={handleEnroll}
                      disabled={enrolling}
                      loading={enrolling}
                      loadingPosition="start"
                      sx={{
                        flexShrink: 0,
                        whiteSpace: "nowrap",
                        fontSize: { xs: "0.8125rem", md: "0.875rem" },
                        px: { xs: 1.5, md: 2 },
                      }}
                    >
                      {enrolling ? t("courses.actions.enrolling") : t("courses.actions.enroll")}
                    </ModernButton>
                  ) : !isLessonCompleted &&
                    !isPendingCondition &&
                    !(isTeacher && !preview) &&
                    !lesson.lock.locked ? (
                    <ModernButton
                      component={Link}
                      href={targetHref}
                      buttonVariant="primary"
                      size="small"
                      withArrow={!isLastLesson}
                      onClick={handleCompleteAndNext}
                      loading={savingComplete}
                      sx={{
                        flexShrink: 0,
                        whiteSpace: "nowrap",
                        fontSize: { xs: "0.8125rem", md: "0.875rem" },
                        px: { xs: 1.5, md: 2 },
                      }}
                    >
                      {isLastLesson
                        ? t("courses.player.completeCourse")
                        : t("courses.player.completeAndNext")}
                    </ModernButton>
                  ) : isPendingCondition || lesson.lock.locked ? (
                    <ModernButton
                      component={Link}
                      href={targetHref}
                      buttonVariant="secondary"
                      size="small"
                      withArrow={!isLastLesson}
                      sx={{
                        flexShrink: 0,
                        whiteSpace: "nowrap",
                        fontSize: { xs: "0.8125rem", md: "0.875rem" },
                        px: { xs: 1.5, md: 2 },
                      }}
                    >
                      {isLastLesson
                        ? t("courses.player.completeCourse")
                        : t("courses.player.nextLesson")}
                    </ModernButton>
                  ) : (
                    <ModernButton
                      component={Link}
                      href={targetHref}
                      buttonVariant="primary"
                      size="small"
                      withArrow={!isLastLesson}
                      sx={{
                        flexShrink: 0,
                        whiteSpace: "nowrap",
                        fontSize: { xs: "0.8125rem", md: "0.875rem" },
                        px: { xs: 1.5, md: 2 },
                      }}
                    >
                      {isLastLesson
                        ? t("courses.player.completeCourse")
                        : t("courses.player.nextLesson")}
                    </ModernButton>
                  )}
                  {conditionMessage ? (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ textAlign: "right", display: "block" }}
                    >
                      {conditionMessage}
                    </Typography>
                  ) : null}
                </Box>
              </>
            )}
          </Box>
        </Box>
        {/* Scroll-to-top — contained inside the lesson card (absolute, just above the
          pinned footer) so it never floats out over the right notes rail (D-244). */}
        <Zoom in={showScrollTop}>
          <Tooltip title={t("common.scrollToTop")} placement="left">
            <Fab
              size="small"
              onClick={scrollToTop}
              aria-label="scroll back to top"
              sx={{
                position: "absolute",
                bottom: { xs: 72, md: 84 },
                right: { xs: 12, md: 16 },
                zIndex: 2,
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
        <ModernSnackbar
          open={!!notesError}
          severity="error"
          message={
            notesError === "limit" ? t("courses.notes.limitReached") : t("courses.notes.saveError")
          }
          onClose={clearNotesError}
        />
      </Box>

      {/* Right side rail — Notes for every lesson type (D-221), Files also for
          a share-link guest (M5, audit 2026-08-05). Desktop-only; mobile keeps
          the rail's full-page "My notes" link. */}
      {railEnabled && lesson ? (
        <LessonSideRail
          notes={notes}
          onUpdate={(id, patch) => void updateNote(id, patch)}
          onDelete={(id) => void removeNote(id)}
          controls={videoControls}
          // Already resolved + lock-filtered by the player loader (D-251).
          transcript={lesson.audioTranscript ?? null}
          hintsLessonId={lesson.type === "ASSIGNMENT" ? lesson.id : null}
          lessonFiles={lesson.attachments ?? []}
          courseFiles={courseAttachments ?? []}
          isGuest={isGuest}
          shareToken={shareToken}
          loginHref={loginHref}
        />
      ) : null}

      {/* "Save note" dialog — trigger sits next to the content title above
          (D-222), not in the side rail. */}
      <ModernDialog
        open={noteDialogOpen}
        onClose={() => setNoteDialogOpen(false)}
        showClose
        icon={<StickyNoteIcon size={20} sx={{ color: "primary.main" }} />}
        title={t("courses.notes.quickNoteTitle")}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setNoteDialogOpen(false)}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton disabled={!noteBody.trim()} loading={savingNote} onClick={saveNote}>
              {t("courses.notes.saveNote")}
            </ModernButton>
          </>
        }
      >
        {noteAt != null ? (
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
            <ModernChip tone="info" label={formatTimestamp(noteAt)} />
            <Typography variant="body2" color="text.secondary">
              {t("courses.notes.videoNoteAt")}
            </Typography>
          </Stack>
        ) : null}
        <ModernTextField
          autoFocus
          multiline
          minRows={3}
          maxRows={8}
          fullWidth
          value={noteBody}
          onChange={(e) => setNoteBody(e.target.value)}
          aria-label={t("courses.notes.notePlaceholder")}
          placeholder={t("courses.notes.notePlaceholder")}
          slotProps={{ htmlInput: { maxLength: 4000 } }}
        />
      </ModernDialog>
    </Box>
  );
}

type TFn = (key: string, params?: Record<string, string | number>) => string;

// Margin gutter and callout positioning constants (N2)
const MARGIN_GUTTER_WIDTH = "160px";
const MARGIN_COL_PADDING = "176px";
const MARGIN_COL_OFFSET = "-176px";

function LessonBody({
  type,
  lessonId,
  courseId,
  videoUrl,
  bunnyVideoId,
  audioUrl,
  content,
  title,
  isAuthenticated,
  currentUserId,
  canModerate,
  preview,
  simulate = false,
  watchThresholdPct,
  watchEnforced,
  onWatchedEnough,
  onControllerReady,
  bodyRef,
  status,
  optional,
  durationMinutes,
  nextHref,
  isGuest,
  shareToken,
  loginHref: _loginHref,
  signupHref: _signupHref,
  onGuestScore,
  onGuestAssignmentComplete,
  t,
}: {
  type: string;
  lessonId: string;
  courseId?: string;
  videoUrl: string | null;
  bunnyVideoId: string | null;
  audioUrl: string | null;
  content: unknown;
  title: string;
  isAuthenticated: boolean;
  currentUserId: string | null;
  canModerate: boolean;
  preview: boolean;
  /** Mô phỏng học sinh chặt (D-349) — chảy tiếp xuống player/quiz/bài tập. */
  simulate?: boolean;
  watchThresholdPct: number;
  /** WATCH_END + enforced — the video player blocks forward seeking (D-143). */
  watchEnforced: boolean;
  onWatchedEnough: () => void;
  /** Playback controls for timestamped notes (D-145). */
  onControllerReady?: (controls: PlayerControls | null) => void;
  /** Attached to the rendered reading body — the highlight anchoring target. */
  bodyRef?: React.RefObject<HTMLDivElement | null>;
  status?: string;
  /** Optional lessons don't require passing — the quiz review stays open even on
   *  a fail (a required quiz hides review until passed, D-228). */
  optional?: boolean;
  durationMinutes?: number | null;
  /** Next-lesson link for the completed-quiz "keep going" CTA (D-220). */
  nextHref?: string | null;
  /** Guest mode (D-233): ASSIGNMENT/DISCUSSION are locked, quiz carries the token. */
  isGuest?: boolean;
  shareToken?: string | null;
  loginHref?: string;
  signupHref?: string;
  onGuestScore?: (lessonId: string, score: { score: number; total: number }) => void;
  onGuestAssignmentComplete?: () => void;
  t: TFn;
}) {
  // The teacher-authored lesson-information body (D-275), in a collapsible panel
  // above whatever the lesson actually is (D-276) — the player, the submission
  // form or the chat frame. One helper for all four types so they can't drift
  // apart in wording, spacing or collapse behaviour. An empty body renders
  // nothing at all — no panel, no toggle — so lessons authored before this
  // existed look exactly as they did.
  // The key remounts the panel per lesson so its open state resets (see
  // LessonInstructions). It MUST be prefixed: this element and the player below
  // are siblings in the same fragment, and a bare `lessonId` on both is a
  // duplicate key among siblings — React warns and reconciliation is undefined.
  // `flush`: the block underneath already brings its own top margin, so drop the
  // panel's bottom gap rather than stacking the two.
  const instructionsPanel = (flush = false, panelTitle?: string) =>
    !isEmptyDoc(content) ? (
      <LessonInstructions
        key={`instructions-${lessonId}`}
        bodyRef={bodyRef}
        sx={flush ? { mb: 0 } : undefined}
        title={panelTitle}
      >
        {renderDoc(content)}
      </LessonInstructions>
    ) : null;

  if (type === "VIDEO") {
    return (
      <>
        {instructionsPanel()}
        {videoUrl ? (
          // Key per lesson: a soft-nav between two video lessons reuses this slot,
          // so remount to reset watch tracking / quiz state for the new video.
          <VideoLessonPlayer
            key={lessonId}
            lessonId={lessonId}
            url={videoUrl}
            title={title}
            watchThresholdPct={watchThresholdPct}
            watchEnforced={watchEnforced}
            completed={status === "COMPLETED"}
            isAuthenticated={isAuthenticated}
            preview={preview}
            simulate={simulate}
            isGuest={isGuest}
            shareToken={shareToken}
            onWatchedEnough={onWatchedEnough}
            onControllerReady={onControllerReady}
          />
        ) : bunnyVideoId ? (
          // Uploaded to Bunny but the HLS URL isn't persisted yet — the video is
          // still transcoding (rare: videoUrl is normally set only once encoding
          // finishes). Defensive, D-193.
          <EmptyNote text={t("courses.video.processing")} />
        ) : (
          <EmptyNote text={t("courses.player.noVideoSource")} />
        )}
      </>
    );
  }
  if (type === "AUDIO") {
    // Reuses VideoLessonPlayer with mediaTag="audio" — same checkpoint/anti-seek/
    // notes engine over a plain <audio> element (D-192).
    return (
      <>
        {instructionsPanel()}
        {audioUrl ? (
          <VideoLessonPlayer
            key={lessonId}
            lessonId={lessonId}
            url={audioUrl}
            title={title}
            mediaTag="audio"
            watchThresholdPct={watchThresholdPct}
            watchEnforced={watchEnforced}
            completed={status === "COMPLETED"}
            isAuthenticated={isAuthenticated}
            preview={preview}
            simulate={simulate}
            isGuest={isGuest}
            shareToken={shareToken}
            onWatchedEnough={onWatchedEnough}
            onControllerReady={onControllerReady}
          />
        ) : (
          <EmptyNote text={t("courses.player.noAudioSource")} />
        )}
      </>
    );
  }
  if (type === "QUIZ") {
    return (
      <QuizRunner
        lessonId={lessonId}
        courseId={courseId}
        userId={currentUserId}
        title={title}
        isAuthenticated={isAuthenticated}
        preview={preview}
        simulate={simulate}
        isGuest={isGuest}
        shareToken={shareToken}
        onGuestScore={onGuestScore}
        status={status}
        optional={optional}
        durationMinutes={durationMinutes}
        nextHref={nextHref}
      />
    );
  }
  if (type === "DISCUSSION") {
    // Optional teacher-authored intro/prompt, rendered above the chat frame —
    // which stays fully intact below.
    return (
      <>
        {instructionsPanel()}
        <DiscussionThread
          lessonId={lessonId}
          currentUserId={currentUserId}
          canModerate={canModerate}
          isAuthenticated={isAuthenticated}
          preview={preview}
          isGuest={isGuest}
          shareToken={shareToken}
        />
      </>
    );
  }
  if (type === "ASSIGNMENT") {
    // Instructions above the submission form. `flush` because AssignmentSubmit
    // opens with its own `mt` + divider — the two gaps would otherwise stack.
    return (
      <>
        {instructionsPanel(true, t("courses.player.assignmentInstructionsTitle"))}
        <AssignmentSubmit
          lessonId={lessonId}
          isAuthenticated={isAuthenticated}
          preview={preview}
          simulate={simulate}
          isGuest={isGuest}
          shareToken={shareToken}
          onComplete={isGuest ? onGuestAssignmentComplete : undefined}
        />
      </>
    );
  }
  if (isEmptyDoc(content)) {
    return <EmptyNote text={t("courses.player.readingComingSoon")} />;
  }
  // `flow-root` contains tall left/right-floated images (ImageNode/imageFrameSx)
  // so they don't spill past the reading body — mirrors the editor container.
  // Từ `lg`: thân có cột lề trái 160px, callout reminder nổi vào lề (D-443).
  return (
    <Box
      ref={bodyRef}
      sx={(theme) => ({
        display: "flow-root",
        pl: { xs: 0, lg: MARGIN_COL_PADDING },
        "& [data-callout='reminder']": {
          [theme.breakpoints.up("lg")]: {
            float: "left",
            width: MARGIN_GUTTER_WIDTH,
            ml: MARGIN_COL_OFFSET,
            mr: 0,
            clear: "left",
          },
        },
      })}
    >
      {renderDoc(content)}
    </Box>
  );
}

/**
 * Bài đang khoá: chọn chuỗi + form mở khoá theo TẦNG CHẶN (`lock.scope`, D-410).
 * Tầng ngoài cùng khoá trước — học sinh mở chương rồi mới thấy form của nhóm/bài.
 */
function LockedView({
  lock,
  simulate,
  isGuest,
  shareToken,
  loginHref: _loginHref,
  signupHref: _signupHref,
  t,
}: {
  lock: AccessLock;
  simulate: boolean;
  isGuest: boolean;
  shareToken?: string | null;
  loginHref: string;
  signupHref: string;
  t: TFn;
}) {
  // Chương giữ khoá i18n cũ; nhóm/bài có chuỗi riêng.
  const copy =
    lock.scope === "section" || lock.scope === "lesson"
      ? `courses.player.lock.scope.${lock.scope}`
      : "courses.player.lock";
  const scheduleBefore = lock.reasons.includes("schedule_before");
  const scheduleAfter = lock.reasons.includes("schedule_after");
  const needsPassword = lock.reasons.includes("password");

  return (
    <Box
      sx={{
        p: { xs: 3, md: 4 },
        borderRadius: "var(--lh-radius-md)",
        border: "1px dashed",
        borderColor: "divider",
        bgcolor: "background.paper",
        boxShadow: 1,
      }}
    >
      {needsPassword ? (
        // UnlockForm carries its own heading + fields (recomposed in a later batch).
        <UnlockForm
          scope={lock.scope ?? "module"}
          targetId={lock.targetId ?? ""}
          simulate={simulate}
          shareToken={isGuest ? (shareToken ?? undefined) : undefined}
        />
      ) : (
        <Stack spacing={1.5} sx={{ alignItems: "center", textAlign: "center" }}>
          <LockedTile
            icon={
              scheduleBefore || scheduleAfter ? <CalendarIcon size={28} /> : <LockIcon size={28} />
            }
          />
          {scheduleBefore && lock.availableFrom ? (
            <>
              <Typography variant="h5">{t(`${copy}.notOpenTitle`)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {t("courses.player.lock.opensAt", {
                  date: format(lock.availableFrom, "HH:mm dd/MM/yyyy"),
                })}
              </Typography>
            </>
          ) : scheduleAfter && lock.availableUntil ? (
            <>
              <Typography variant="h5">{t(`${copy}.closedTitle`)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {t("courses.player.lock.closedAt", {
                  date: format(lock.availableUntil, "HH:mm dd/MM/yyyy"),
                })}
              </Typography>
            </>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t(`${copy}.locked`)}
            </Typography>
          )}
        </Stack>
      )}
    </Box>
  );
}

/** The soft-tinted lake tile that fronts a locked-panel schedule/generic state. */
function LockedTile({ icon }: { icon: React.ReactNode }) {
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
        mb: 0.5,
      }}
    >
      {icon}
    </Box>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <Box sx={{ py: 6, textAlign: "center" }}>
      <Typography variant="body2" color="text.secondary">
        {text}
      </Typography>
    </Box>
  );
}

function labelForType(type: string, t: TFn): string {
  switch (type) {
    case "VIDEO":
      return t("courses.player.type.video");
    case "AUDIO":
      return t("courses.player.type.audio");
    case "QUIZ":
      return t("courses.player.type.quiz");
    case "DISCUSSION":
      return t("courses.player.type.discussion");
    case "ASSIGNMENT":
      return t("courses.player.type.assignment");
    default:
      return t("courses.player.type.reading");
  }
}
