"use client";

import { Box, CircularProgress, Fab, Stack, Tooltip, Typography, Zoom } from "@mui/material";
import { format } from "date-fns";
import Link from "next/link";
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
import LessonTypeIcon, { type LessonType } from "@/components/LessonTypeIcon";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { useCourseSettings } from "@/contexts/CourseSettingsContext";
import { useTranslation } from "@/contexts/LocaleContext";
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
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import ModernSnackbar from "@/components/ModernSnackbar";
import { useGuestSessionContext } from "@/contexts/GuestSessionContext";
import AssignmentSubmit from "./AssignmentSubmit";
import DiscussionThread from "./DiscussionThread";
import LessonActions from "./LessonActions";
import LessonSideRail from "./LessonSideRail";
import ReadingAnnotator from "./notes/ReadingAnnotator";
import { useLessonNotes } from "./notes/useLessonNotes";
import QuizRunner from "./QuizRunner";
import UnlockForm from "./UnlockForm";
import VideoLessonPlayer, { type PlayerControls } from "./VideoLessonPlayer";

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
  isGuest = false,
  shareToken = null,
  prevHref,
  nextHref,
  progressCompleted,
  progressTotal,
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
  /** Anonymous guest via a share link (D-233) — grades but persists nothing. */
  isGuest?: boolean;
  /** The share token to carry on guest quiz/content fetches. */
  shareToken?: string | null;
  prevHref: string | null;
  nextHref: string | null;
  progressCompleted?: number;
  progressTotal?: number;
}) {
  const { t } = useTranslation();
  const { settings } = useCourseSettings();
  const [downloadingCert, setDownloadingCert] = useState(false);

  // Guest mode (D-233/237): identity + progress live in a player-level provider
  // (localStorage-backed) so they survive lesson navigation. The entry gate is
  // hosted by PlayerShell, not here. `guest` is null for real users.
  const guest = useGuestSessionContext();
  const loginHref =
    typeof window !== "undefined"
      ? `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
      : "/login";
  const signupHref = loginHref.replace("/login", "/signup");

  // Per-course viewing prefs → reading width + font scale. The custom content
  // background (D-152) now grounds the WHOLE player wrapper (rail + content +
  // notes), applied in PlayerShell (D-243) — not this pane.
  const contentMeasureSx = contentWidthSx(settings.contentWidth);

  // ── Completion criteria gating (client-tracked for reading/video) ──
  // Hooks must run before the early return, so read config defensively.
  const rule = lesson?.completionRule ?? "MANUAL";
  const enforced = lesson?.completionEnforced ?? true;
  const watchPct = effectiveThreshold(rule, lesson?.completionThreshold) || WATCH_END_DEFAULT_PCT;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [criteriaMet, setCriteriaMet] = useState(false);

  // ── Notes & highlights (D-145) ──
  // One notes store per lesson, shared by the reading annotator, the video
  // composer and the free-standing notes section. Off for guests/preview/locked.
  const notesEnabled = Boolean(lesson?.id && isAuthenticated && !preview && !module?.lock.locked);
  const {
    notes,
    create: createNote,
    update: updateNote,
    remove: removeNote,
    error: notesError,
    clearError: clearNotesError,
  } = useLessonNotes(lesson?.id ?? "", notesEnabled);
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

  // Whether the current video is gated by required in-video questions — drives a
  // single, accurate completion hint next to the mark-complete button.
  const [videoRequiredQuiz, setVideoRequiredQuiz] = useState(lesson?.hasRequiredQuiz ?? false);
  const handleRequiredQuizChange = useCallback((v: boolean) => setVideoRequiredQuiz(v), []);

  const [prevLessonId, setPrevLessonId] = useState(lesson?.id);
  if (lesson?.id !== prevLessonId) {
    setPrevLessonId(lesson?.id);
    setVideoRequiredQuiz(lesson?.hasRequiredQuiz ?? false);
  }

  // Reset when the lesson changes; MANUAL has nothing to wait for. The quiz flag
  // resets too (the new video re-reports it once its questions load).
  useEffect(() => {
    setCriteriaMet(rule === "MANUAL");
    setVideoRequiredQuiz(lesson?.hasRequiredQuiz ?? false);
  }, [lesson?.id, rule, lesson?.hasRequiredQuiz]);

  // Soft navigation (sidebar / prev / next) reuses this scroll container, so it
  // keeps the previous lesson's scrollTop. Reset to the top on every lesson change
  // so new content opens at the start — otherwise a lesson opened at the bottom can
  // accidentally satisfy the SCROLL_END completion rule.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [lesson?.id]);

  // "Last session" tracking: moving the resume pointer to whatever lesson the
  // learner opens (not only on completion) so reopening the course lands here.
  // Fire-and-forget; skipped in preview, for guests, and for locked modules.
  useEffect(() => {
    const id = lesson?.id;
    if (!id || preview || !isAuthenticated || module?.lock.locked) return;
    void fetch(`/api/lessons/${id}/resume`, { method: "POST" }).catch(() => {
      /* best-effort — resume tracking must never block the player */
    });
  }, [lesson?.id, preview, isAuthenticated, module?.lock.locked]);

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
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 32) setCriteriaMet(true);
  };

  const scrollToTop = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };
  const isCourseCompleted =
    !preview &&
    progressCompleted !== undefined &&
    progressTotal !== undefined &&
    progressCompleted === progressTotal &&
    progressTotal > 0;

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

  // Show the completion requirement up top (above the player) so the learner
  // grasps it before watching — only while it's still pending.
  const isGatedRule = rule === "WATCH_END" || rule === "MIN_TIME" || rule === "SCROLL_END";
  // QUIZ lessons no longer show a separate inline requirement banner — the
  // "pass to complete" hint now lives inside the quiz start gate (D-228).
  const showRequirement =
    lesson.type === "QUIZ"
      ? false
      : enforced && isGatedRule && !criteriaMet && lesson.status !== "COMPLETED";
  const requirement = completionRequirementHint(
    rule,
    effectiveThreshold(rule, lesson.completionThreshold),
    (lesson.type === "VIDEO" || lesson.type === "AUDIO") && videoRequiredQuiz,
  );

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
              <LessonTypeIcon
                type={lesson.type as LessonType}
                tile={false}
                size={18}
                sx={{ color: "primary.main" }}
              />
              <Typography
                component="span"
                variant="caption"
                sx={{
                  fontWeight: 800,
                  letterSpacing: "0.09em",
                  textTransform: "uppercase",
                  color: "primary.main",
                }}
              >
                {labelForType(lesson.type, t)}
              </Typography>
              {lesson.optional ? (
                <ModernChip tone="neutral" label={t("courses.player.optional")} />
              ) : null}
            </Stack>
            <Typography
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
              <ModernAlert severity="info" sx={{ mb: 3 }}>
                {t("courses.player.previewBanner")}
              </ModernAlert>
            ) : null}
            {isGuest ? (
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
            {isCourseCompleted && (
              <Box
                sx={{
                  p: 2.5,
                  mb: 3,
                  borderRadius: "18px",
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
                      sx={{ color: "text.secondary", fontSize: "0.8125rem", lineHeight: 1.4 }}
                    >
                      {t("courses.player.congratsBody")}
                    </Typography>
                  </Box>
                </Box>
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
              </Box>
            )}

            {module.lock.locked ? (
              <LockedView module={module} t={t} />
            ) : (
              <>
                {showRequirement ? (
                  <ModernAlert severity="info" sx={{ mb: 2.5 }}>
                    {t(`courses.actions.${requirement.key}`, requirement.params)}
                  </ModernAlert>
                ) : null}
                <LessonBody
                  type={lesson.type}
                  lessonId={lesson.id}
                  videoUrl={lesson.videoUrl}
                  bunnyVideoId={lesson.bunnyVideoId}
                  audioUrl={lesson.audioUrl}
                  content={content}
                  title={lesson.title}
                  isAuthenticated={isAuthenticated}
                  currentUserId={currentUserId}
                  canModerate={canModerate}
                  preview={preview}
                  watchThresholdPct={watchPct}
                  watchEnforced={rule === "WATCH_END" && enforced}
                  onWatchedEnough={handleWatchedEnough}
                  onRequiredQuizChange={handleRequiredQuizChange}
                  onControllerReady={handleControllerReady}
                  bodyRef={bodyRef}
                  status={lesson.status}
                  optional={lesson.optional}
                  durationMinutes={lesson.estimatedMinutes}
                  nextHref={nextHref}
                  isGuest={isGuest}
                  shareToken={shareToken}
                  loginHref={loginHref}
                  signupHref={signupHref}
                  onGuestScore={(id, s) => guest?.setQuizScore(id, s)}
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
            {!module.lock.locked && notesEnabled ? (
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

        {/* Prev / mark-complete / next — pinned footer, always visible. The center
          slot holds mark-complete (D-244): hidden until the completion criteria is
          met, shown as a CTA once eligible, and kept on permanently once done. It's
          empty for a QUIZ/ASSIGNMENT (auto-complete), a locked module, or a
          teacher-role viewer — the 1fr/auto/1fr grid keeps prev & next at the edges
          either way. */}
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
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "center",
              gap: 1,
              px: { xs: 2, md: 6 },
              py: { xs: 1.5, md: 2 },
            }}
          >
            <ModernButton
              component={Link}
              href={prevHref ?? "#"}
              disabled={!prevHref}
              buttonVariant="ghost"
              size="small"
              startIcon={<ArrowIcon size={18} sx={{ transform: "rotate(180deg)" }} />}
              sx={{
                justifySelf: "start",
                visibility: prevHref ? "visible" : "hidden",
                flexShrink: 0,
                whiteSpace: "nowrap",
                fontSize: { xs: "0.8125rem", md: "0.875rem" },
                px: { xs: 1.25, md: 2 },
              }}
            >
              {t("courses.player.prevItem")}
            </ModernButton>

            <Box sx={{ justifySelf: "center" }}>
              {!module.lock.locked && !(isTeacher && !preview) ? (
                <LessonActions
                  courseId={courseId}
                  lessonId={lesson.id}
                  enrolled={enrolled}
                  completed={
                    lesson.status === "COMPLETED" || (isGuest && !!guest?.isCompleted(lesson.id))
                  }
                  isAuthenticated={isAuthenticated}
                  preview={preview}
                  isGuest={isGuest}
                  onGuestComplete={() => guest?.markCompleted(lesson.id)}
                  completionRule={rule}
                  completionEnforced={enforced}
                  criteriaMet={criteriaMet}
                  autoComplete={autoComplete}
                />
              ) : null}
            </Box>

            <ModernButton
              component={Link}
              href={nextHref ?? "#"}
              disabled={!nextHref}
              buttonVariant="primary"
              withArrow
              size="small"
              sx={{
                justifySelf: "end",
                visibility: nextHref ? "visible" : "hidden",
                flexShrink: 0,
                whiteSpace: "nowrap",
                fontSize: { xs: "0.8125rem", md: "0.875rem" },
                px: { xs: 1.5, md: 2 },
              }}
            >
              {t("courses.player.nextItem")}
            </ModernButton>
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

      {/* Right side rail — Notes for every lesson type (D-221). Desktop-only;
          mobile keeps the rail's full-page "My notes" link. */}
      {notesEnabled && lesson && !module.lock.locked ? (
        <LessonSideRail
          notes={notes}
          onUpdate={(id, patch) => void updateNote(id, patch)}
          onDelete={(id) => void removeNote(id)}
          controls={videoControls}
          // Already resolved + lock-filtered by the player loader (D-251).
          transcript={lesson.audioTranscript ?? null}
          // Sample answers for a writing assignment (D-256). The rail is already
          // off for guests and for preview (see `notesEnabled`), so the hints tab
          // cannot appear on either path.
          hintsLessonId={lesson.type === "ASSIGNMENT" ? lesson.id : null}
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
            <ModernButton disabled={savingNote || !noteBody.trim()} onClick={saveNote}>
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
          placeholder={t("courses.notes.notePlaceholder")}
          slotProps={{ htmlInput: { maxLength: 4000 } }}
        />
      </ModernDialog>
    </Box>
  );
}

type TFn = (key: string, params?: Record<string, string | number>) => string;

function LessonBody({
  type,
  lessonId,
  videoUrl,
  bunnyVideoId,
  audioUrl,
  content,
  title,
  isAuthenticated,
  currentUserId,
  canModerate,
  preview,
  watchThresholdPct,
  watchEnforced,
  onWatchedEnough,
  onRequiredQuizChange,
  onControllerReady,
  bodyRef,
  status,
  optional,
  durationMinutes,
  nextHref,
  isGuest,
  shareToken,
  loginHref,
  signupHref,
  onGuestScore,
  t,
}: {
  type: string;
  lessonId: string;
  videoUrl: string | null;
  bunnyVideoId: string | null;
  audioUrl: string | null;
  content: unknown;
  title: string;
  isAuthenticated: boolean;
  currentUserId: string | null;
  canModerate: boolean;
  preview: boolean;
  watchThresholdPct: number;
  /** WATCH_END + enforced — the video player blocks forward seeking (D-143). */
  watchEnforced: boolean;
  onWatchedEnough: () => void;
  onRequiredQuizChange: (hasRequiredQuiz: boolean) => void;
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
  t: TFn;
}) {
  // Guest mode locks the account-bound activities (Assignment, Discussion) —
  // learning content stays open; these convert to a sign-up prompt (D-233).
  if (isGuest && (type === "ASSIGNMENT" || type === "DISCUSSION")) {
    return (
      <GuestLockedPanel
        kind={type === "ASSIGNMENT" ? "assignment" : "discussion"}
        loginHref={loginHref ?? "/login"}
        signupHref={signupHref ?? "/signup"}
        t={t}
      />
    );
  }
  // Optional teacher-authored prompt / instructions for media lessons — the same
  // R2 block JSON an ASSIGNMENT stores, rendered ABOVE the player so the learner
  // reads what to do before watching/listening. An empty body renders nothing,
  // so lessons authored before this existed look exactly as they did.
  const mediaInstructions = !isEmptyDoc(content) ? (
    <Box ref={bodyRef} sx={{ display: "flow-root", mb: 4 }}>
      {renderDoc(content)}
    </Box>
  ) : null;

  if (type === "VIDEO") {
    return (
      <>
        {mediaInstructions}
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
            isGuest={isGuest}
            shareToken={shareToken}
            onWatchedEnough={onWatchedEnough}
            onRequiredQuizChange={onRequiredQuizChange}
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
        {mediaInstructions}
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
            isGuest={isGuest}
            shareToken={shareToken}
            onWatchedEnough={onWatchedEnough}
            onRequiredQuizChange={onRequiredQuizChange}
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
        title={title}
        isAuthenticated={isAuthenticated}
        preview={preview}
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
    // Optional teacher-authored intro/prompt (block JSON, like a reading body),
    // rendered above the chat frame — which stays fully intact below.
    return (
      <>
        {!isEmptyDoc(content) ? (
          <Box ref={bodyRef} sx={{ display: "flow-root", mb: 4 }}>
            {renderDoc(content)}
          </Box>
        ) : null}
        <DiscussionThread
          lessonId={lessonId}
          currentUserId={currentUserId}
          canModerate={canModerate}
          isAuthenticated={isAuthenticated}
          preview={preview}
        />
      </>
    );
  }
  if (type === "ASSIGNMENT") {
    // Instructions (the lesson body, like a reading) above the submission form.
    return (
      <>
        {!isEmptyDoc(content) ? (
          <Box ref={bodyRef} sx={{ display: "flow-root" }}>
            {renderDoc(content)}
          </Box>
        ) : null}
        <AssignmentSubmit lessonId={lessonId} isAuthenticated={isAuthenticated} preview={preview} />
      </>
    );
  }
  if (isEmptyDoc(content)) {
    return <EmptyNote text={t("courses.player.readingComingSoon")} />;
  }
  // `flow-root` contains tall left/right-floated images (ImageNode/imageFrameSx)
  // so they don't spill past the reading body — mirrors the editor container.
  return (
    <Box ref={bodyRef} sx={{ display: "flow-root" }}>
      {renderDoc(content)}
    </Box>
  );
}

// Guest sees this in place of the Assignment submit form / Discussion thread —
// account-bound activities are the conversion hook to sign up (D-233).
function GuestLockedPanel({
  kind,
  loginHref,
  signupHref,
  t,
}: {
  kind: "assignment" | "discussion";
  loginHref: string;
  signupHref: string;
  t: TFn;
}) {
  return (
    <Box
      sx={{
        p: { xs: 3, md: 4 },
        borderRadius: "18px",
        border: "1px dashed",
        borderColor: "divider",
        bgcolor: "background.paper",
        textAlign: "center",
        maxWidth: 560,
      }}
    >
      <Box
        sx={{
          width: 54,
          height: 54,
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          mx: "auto",
          mb: 1.5,
          bgcolor: "action.hover",
        }}
      >
        <LockIcon size={24} />
      </Box>
      <Typography variant="h6" sx={{ mb: 0.5 }}>
        {t("guest.locked.heading")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: 440, mx: "auto" }}>
        {t(`guest.locked.${kind}`)}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ justifyContent: "center", flexWrap: "wrap" }}>
        <ModernButton buttonVariant="primary" href={signupHref}>
          {t("guest.locked.signup")}
        </ModernButton>
        <ModernButton buttonVariant="ghost" href={loginHref}>
          {t("guest.locked.login")}
        </ModernButton>
      </Stack>
    </Box>
  );
}

function LockedView({ module, t }: { module: PlayerModule; t: TFn }) {
  const { lock } = module;
  const scheduleBefore = lock.reasons.includes("schedule_before");
  const scheduleAfter = lock.reasons.includes("schedule_after");
  const needsPassword = lock.reasons.includes("password");

  return (
    <Box
      sx={{
        p: { xs: 3, md: 4 },
        borderRadius: "18px",
        border: "1px dashed",
        borderColor: "divider",
        bgcolor: "background.paper",
        boxShadow: 1,
      }}
    >
      {needsPassword ? (
        // UnlockForm carries its own heading + fields (recomposed in a later batch).
        <UnlockForm moduleId={module.id} />
      ) : (
        <Stack spacing={1.5} sx={{ alignItems: "center", textAlign: "center" }}>
          <LockedTile
            icon={
              scheduleBefore || scheduleAfter ? <CalendarIcon size={28} /> : <LockIcon size={28} />
            }
          />
          {scheduleBefore && lock.availableFrom ? (
            <>
              <Typography variant="h5">{t("courses.player.lock.notOpenTitle")}</Typography>
              <Typography variant="body2" color="text.secondary">
                {t("courses.player.lock.opensAt", {
                  date: format(lock.availableFrom, "HH:mm dd/MM/yyyy"),
                })}
              </Typography>
            </>
          ) : scheduleAfter && lock.availableUntil ? (
            <>
              <Typography variant="h5">{t("courses.player.lock.closedTitle")}</Typography>
              <Typography variant="body2" color="text.secondary">
                {t("courses.player.lock.closedAt", {
                  date: format(lock.availableUntil, "HH:mm dd/MM/yyyy"),
                })}
              </Typography>
            </>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t("courses.player.lock.locked")}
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
