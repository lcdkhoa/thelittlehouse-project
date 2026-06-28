"use client";

import {
  ArrowBackRounded,
  AutoFixHighOutlined,
  DeleteOutlined,
  EmojiEventsOutlined,
  FactCheckOutlined,
  ImageOutlined,
  KeyboardArrowUp,
  OpenInNew,
  PlayCircleOutlined,
  ScheduleOutlined,
  SmartDisplayOutlined,
  SubjectOutlined,
  TuneOutlined,
} from "@mui/icons-material";
import {
  Box,
  Button,
  Chip,
  Fab,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  Tooltip,
  Typography,
  Zoom,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useCallback, useEffect, useRef, useState } from "react";
import BlockEditor from "@/components/BlockEditor/BlockEditor";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernFormDrawer, { DrawerSection, FieldLabel } from "@/components/ModernFormDrawer";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";
import StatStrip, { Stat } from "@/components/StatStrip";
import { QUESTION_TYPE_META } from "@/components/quiz/questionTypeMeta";
import VideoUrlDialog from "@/components/Media/VideoUrlDialog";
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
import {
  effectiveThreshold,
  ruleHasThreshold,
  rulesForType,
  thresholdUnit,
} from "@/lib/lesson-completion";
import { estimateReadingMinutes } from "@/lib/reading-time";
import { LESSON_TYPES, QUESTION_TYPES } from "@/lib/validation";
import QuizEditor from "./QuizEditor";

interface LessonData {
  id: string;
  title: string;
  type: string;
  optional: boolean;
  estimatedMinutes: number | null;
  videoUrl: string | null;
  completionRule: string;
  completionThreshold: number | null;
  completionEnforced: boolean;
  sectionId: string | null;
  moduleTitle: string;
  courseId: string;
  courseSlug: string;
}

export default function LessonEditor({
  lesson,
  sections,
}: {
  lesson: LessonData;
  sections: { id: string; title: string }[];
}) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [title, setTitle] = useState(lesson.title);
  const [type, setType] = useState(lesson.type);
  const [optional, setOptional] = useState(lesson.optional);
  const [minutes, setMinutes] = useState(lesson.estimatedMinutes?.toString() ?? "");
  const [videoUrl, setVideoUrl] = useState(lesson.videoUrl ?? "");
  const [videoDialog, setVideoDialog] = useState(false);
  const [completionRule, setCompletionRule] = useState(lesson.completionRule);
  const [completionThreshold, setCompletionThreshold] = useState(
    lesson.completionThreshold?.toString() ?? "",
  );
  const [completionEnforced, setCompletionEnforced] = useState(lesson.completionEnforced);
  const [sectionId, setSectionId] = useState(lesson.sectionId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Metadata now lives in a right-side drawer (mirrors the Course details
  // drawer) so the content editor gets the full working area.
  const [infoOpen, setInfoOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [contentDirty, setContentDirty] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  // Live stats reported by the content editors → drive the per-type stats bar
  // and the duration estimate.
  const [wordCount, setWordCount] = useState(0);
  const [imageCount, setImageCount] = useState(0);
  const [videoSeconds, setVideoSeconds] = useState<number | null>(null);
  const [videoProvider, setVideoProvider] = useState<"youtube" | "vimeo" | "direct" | null>(null);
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

  // Autosave preference (per-user, localStorage — see D-90). Controlled here and
  // passed to the content editors. Start with SSR-safe defaults, then hydrate
  // from localStorage after mount (hydration convention), and persist on change.
  const [autosave, setAutosave] = useState<AutosavePref>(() => ({
    enabled: AUTOSAVE_DEFAULT_ENABLED,
    intervalSec: AUTOSAVE_DEFAULT_INTERVAL,
  }));
  useEffect(() => {
    setAutosave(readAutosavePref());
  }, []);
  const updateAutosave = useCallback((patch: Partial<AutosavePref>) => {
    setAutosave((prev) => {
      const next = { ...prev, ...patch };
      writeAutosavePref(next);
      return next;
    });
  }, []);

  const readingMinutes = estimateReadingMinutes(wordCount);
  const videoMinutes = videoSeconds != null ? Math.max(1, Math.round(videoSeconds / 60)) : 0;
  // Minutes the auto-duration toggle would apply, by type (reading time / video
  // length). QUIZ is teacher-timed and DISCUSSION is open-ended → no auto.
  const autoMinutes = type === "READING" ? readingMinutes : type === "VIDEO" ? videoMinutes : 0;
  const canAutoDuration = type === "READING" || type === "VIDEO";
  // Auto-fill the duration. On for new reading/video lessons; off (manual) when
  // a duration already exists. Locks to manual once toggled off.
  const [autoDuration, setAutoDuration] = useState(
    (lesson.type === "READING" || lesson.type === "VIDEO") && lesson.estimatedMinutes == null,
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
  }, [type, videoUrl]);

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
      setError(e instanceof Error ? e.message : t("teach.common.genericError"));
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

  // Has any drawer field diverged from the saved lesson? Compared against the
  // exact values saveMeta would persist, so it clears right after a save.
  const savedVideoUrl = type === "VIDEO" ? videoUrl || null : null;
  const savedMinutes = minutes ? Number(minutes) : null;
  const savedThreshold =
    ruleHasThreshold(rule) && completionThreshold ? Number(completionThreshold) : null;
  const metaDirty =
    title !== lesson.title ||
    type !== lesson.type ||
    optional !== lesson.optional ||
    savedMinutes !== lesson.estimatedMinutes ||
    savedVideoUrl !== lesson.videoUrl ||
    (sectionId || null) !== lesson.sectionId ||
    rule !== lesson.completionRule ||
    savedThreshold !== lesson.completionThreshold ||
    completionEnforced !== lesson.completionEnforced;
  // Either the content editor or the metadata has unsaved changes.
  const dirty = contentDirty || metaDirty;
  dirtyRef.current = dirty;

  const saveMeta = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          type,
          optional,
          estimatedMinutes: minutes ? Number(minutes) : null,
          videoUrl: type === "VIDEO" ? videoUrl || null : null,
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
      setInfoOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.common.genericError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      sx={{ maxWidth: tokens.layout.wide, mx: "auto", px: { xs: 2, md: 3 }, py: { xs: 3, md: 5 } }}
    >
      <LoadingOverlay open={busy} />

      {/* ── Top bar (mirrors the course editor) ── */}
      <Button
        size="small"
        startIcon={<ArrowBackRounded />}
        sx={{ color: "text.secondary", mb: 1.5 }}
        onClick={() => {
          if (dirty) {
            setLeaveDialogOpen(true);
          } else {
            router.push(`/teach/courses/${lesson.courseId}`);
          }
        }}
      >
        {lesson.moduleTitle}
      </Button>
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
            <Chip
              size="small"
              label={t(`teach.lessonType.${type.toLowerCase()}.label`)}
              variant="outlined"
              sx={{ fontWeight: 600, height: 24 }}
            />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {lesson.moduleTitle}
          </Typography>
        </Box>
        <Stack
          direction="row"
          spacing={1}
          sx={{ flexShrink: 0, flexWrap: { xs: "wrap", sm: "nowrap" } }}
        >
          <Button
            size="small"
            variant="outlined"
            startIcon={<TuneOutlined />}
            onClick={() => setInfoOpen(true)}
          >
            {t("teach.lesson.details")}
          </Button>
          <Button
            component={Link}
            href={`/courses/${lesson.courseSlug}?lesson=${lesson.id}&preview=1`}
            target="_blank"
            size="small"
            variant="contained"
            endIcon={<OpenInNew />}
          >
            {t("teach.common.preview")}
          </Button>
        </Stack>
      </Stack>

      {/* ── Stats strip (per lesson type) ── */}
      {type === "READING" ? (
        <>
          <StatStrip>
            <Stat
              icon={<SubjectOutlined />}
              palette="primary"
              value={wordCount.toLocaleString()}
              label={t("teach.lesson.stats.words")}
            />
            <Stat
              icon={<ScheduleOutlined />}
              palette="info"
              value={
                readingMinutes > 0 ? t("teach.builder.minutes", { count: readingMinutes }) : "—"
              }
              label={t("teach.lesson.stats.readingTime")}
            />
            <Stat
              icon={<ImageOutlined />}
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
            icon={<ScheduleOutlined />}
            palette="info"
            value={videoSeconds != null ? formatDuration(videoSeconds) : "—"}
            label={t("teach.lesson.stats.duration")}
          />
          <Stat
            icon={<SmartDisplayOutlined />}
            palette="error"
            value={videoProvider ? t(`teach.lesson.provider.${videoProvider}`) : "—"}
            label={t("teach.lesson.stats.source")}
          />
          {quizStats.questions > 0 ? (
            <Stat
              icon={<FactCheckOutlined />}
              palette="secondary"
              value={quizStats.questions}
              label={t("teach.lesson.stats.videoQuestions")}
            />
          ) : null}
        </StatStrip>
      ) : type === "QUIZ" ? (
        <StatStrip>
          <Stat
            icon={<FactCheckOutlined />}
            palette="secondary"
            value={quizStats.questions}
            label={t("teach.lesson.stats.questions")}
          />
          <Stat
            icon={<EmojiEventsOutlined />}
            palette="success"
            value={`${passingScore}%`}
            label={t("teach.lesson.stats.passingScore")}
          />
          {Number(minutes) > 0 ? (
            <Stat
              icon={<ScheduleOutlined />}
              palette="info"
              value={t("teach.builder.minutes", { count: Number(minutes) })}
              label={t("teach.lesson.stats.timeLimit")}
            />
          ) : null}
          {/* Per-type distribution bar + legend */}
          <QuizBreakdown byType={quizStats.byType} />
        </StatStrip>
      ) : null}

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      {/* ── Lesson details drawer (shared shell) ── */}
      <ModernFormDrawer
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        title={t("teach.lesson.details")}
        footer={
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
            <Button color="error" onClick={() => setConfirmDelete(true)} disabled={busy}>
              {t("teach.lesson.deleteButton")}
            </Button>
            <Stack direction="row" spacing={1.5}>
              <Button variant="outlined" onClick={() => setInfoOpen(false)} disabled={busy}>
                {t("common.close")}
              </Button>
              <Button variant="contained" onClick={saveMeta} disabled={busy}>
                {t("teach.lesson.saveMeta")}
              </Button>
            </Stack>
          </Stack>
        }
      >
        {/* Basics */}
        <DrawerSection title={t("teach.lesson.sectionBasic")}>
          <Box>
            <FieldLabel label={t("teach.fields.title")} required />
            <ModernTextField
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              fullWidth
            />
          </Box>
          <Box>
            <FieldLabel label={t("teach.fields.lessonType")} hint={t("teach.lesson.tips.type")} />
            <ModernTextField
              select
              value={type}
              onChange={(e) => setType(e.target.value)}
              fullWidth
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
              <FieldLabel
                label={t("teach.lesson.estimatedMinutes")}
                hint={t("teach.lesson.tips.minutes")}
              />
              <ModernTextField
                type="number"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                fullWidth
                disabled={autoDuration && canAutoDuration}
              />
              {canAutoDuration ? (
                <FormControlLabel
                  sx={{ mt: 0.5 }}
                  control={
                    <Switch
                      size="small"
                      checked={autoDuration}
                      onChange={(e) => setAutoDuration(e.target.checked)}
                    />
                  }
                  label={
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                      <AutoFixHighOutlined sx={{ fontSize: 16, color: "text.secondary" }} />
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
              <FieldLabel label={t("teach.lesson.section")} hint={t("teach.lesson.tips.section")} />
              <ModernTextField
                select
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                fullWidth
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
          <FormControlLabel
            control={<Switch checked={optional} onChange={(e) => setOptional(e.target.checked)} />}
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
        </DrawerSection>

        {/* Autosave — per-user preference; applies to every lesson with an editor.
            Hidden for DISCUSSION (no teacher content editor). */}
        {type !== "DISCUSSION" ? (
          <DrawerSection title={t("teach.lesson.autosave.title")}>
            <FormControlLabel
              control={
                <Switch
                  checked={autosave.enabled}
                  onChange={(e) => updateAutosave({ enabled: e.target.checked })}
                />
              }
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
            {autosave.enabled ? (
              <Box>
                <FieldLabel label={t("teach.lesson.autosave.interval")} />
                <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                  <ModernTextField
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
        ) : null}

        {/* Video — preview uses the thumbnail / first frame */}
        {type === "VIDEO" ? (
          <DrawerSection title={t("teach.lesson.video")}>
            <VideoPreview
              url={videoUrl}
              onChange={() => setVideoDialog(true)}
              onRemove={() => setVideoUrl("")}
            />
            <VideoUrlDialog
              open={videoDialog}
              onClose={() => setVideoDialog(false)}
              initialUrl={videoUrl}
              onSelect={(v) => setVideoUrl(v.url)}
            />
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
              <FieldLabel
                label={t("teach.quiz.passingScore")}
                hint={t("teach.lesson.completion.quizScoreHint")}
              />
              <ModernTextField
                type="number"
                value={passingScore}
                onChange={(e) =>
                  setPassingScore(Math.max(0, Math.min(100, Number(e.target.value))))
                }
                disabled={optional}
                sx={{ width: 160 }}
              />
            </Box>
          ) : (
            <>
              <Box>
                <FieldLabel
                  label={t("teach.lesson.completion.rule")}
                  hint={t("teach.lesson.tips.completionRule")}
                />
                <ModernTextField
                  select
                  value={rule}
                  onChange={(e) => setCompletionRule(e.target.value)}
                  fullWidth
                  disabled={optional}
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
                  <FieldLabel
                    label={
                      unit === "percent"
                        ? t("teach.lesson.completion.thresholdPercent")
                        : t("teach.lesson.completion.thresholdSeconds")
                    }
                  />
                  <ModernTextField
                    type="number"
                    value={completionThreshold}
                    onChange={(e) => setCompletionThreshold(e.target.value)}
                    placeholder={String(effectiveThreshold(rule, null))}
                    fullWidth
                    disabled={optional}
                  />
                </Box>
              ) : null}
              <FormControlLabel
                disabled={optional}
                control={
                  <Switch
                    checked={completionEnforced}
                    onChange={(e) => setCompletionEnforced(e.target.checked)}
                  />
                }
                label={
                  <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                    {completionEnforced
                      ? t("teach.lesson.completion.enforced")
                      : t("teach.lesson.completion.soft")}
                    <ModernHelpTooltip
                      title={t("teach.lesson.tips.completionEnforced")}
                      variant="info"
                      bare
                      ariaLabel={t("teach.lesson.completion.enforced")}
                    />
                  </Stack>
                }
              />
            </>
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
            <Button
              variant="contained"
              color="error"
              disabled={busy}
              onClick={() => {
                setConfirmDelete(false);
                deleteLesson();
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
                router.push(`/teach/courses/${lesson.courseId}`);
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
            autosaveEnabled={autosave.enabled}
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
            autosaveEnabled={autosave.enabled}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : type === "VIDEO" ? (
        <>
          <Typography variant="h5" sx={{ mb: 0.5 }}>
            {t("teach.lesson.videoQuestions")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t("teach.lesson.videoQuestionsHint")}
          </Typography>
          <QuizEditor
            lessonId={lesson.id}
            videoMode
            onDirtyChange={handleDirtyChange}
            onStats={handleQuizStats}
            autosaveEnabled={autosave.enabled}
            autosaveIntervalSec={autosave.intervalSec}
          />
        </>
      ) : type === "DISCUSSION" ? (
        <ModernAlert severity="info">{t("teach.lesson.discussionInfo")}</ModernAlert>
      ) : null}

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
            <KeyboardArrowUp />
          </Fab>
        </Tooltip>
      </Zoom>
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
          borderRadius: `${tokens.radius.pill}px`,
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
  onChange,
  onRemove,
}: {
  url: string;
  onChange: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();

  if (!url) {
    return (
      <Box
        sx={{
          aspectRatio: "16 / 9",
          borderRadius: `${tokens.radius.md}px`,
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
        <Button variant="outlined" startIcon={<SmartDisplayOutlined />} onClick={onChange}>
          {t("teach.lesson.chooseVideo")}
        </Button>
      </Box>
    );
  }

  const yt = youTubeId(url);
  const isVimeo = /vimeo\.com\/\d+/.test(url);

  return (
    <Box>
      <Box
        sx={{
          position: "relative",
          aspectRatio: "16 / 9",
          borderRadius: `${tokens.radius.md}px`,
          overflow: "hidden",
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "#000",
        }}
      >
        {yt ? (
          <Box
            component="img"
            src={`https://img.youtube.com/vi/${yt}/hqdefault.jpg`}
            alt=""
            sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : isVimeo ? (
          <Box
            sx={{
              width: "100%",
              height: "100%",
              display: "grid",
              placeItems: "center",
              background: "linear-gradient(135deg, #181A2E 0%, #23215C 100%)",
              color: "#fff",
              fontWeight: 700,
              letterSpacing: ".05em",
            }}
          >
            Vimeo
          </Box>
        ) : (
          <Box
            component="video"
            src={url}
            preload="metadata"
            muted
            sx={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
          />
        )}
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            pointerEvents: "none",
          }}
        >
          <PlayCircleOutlined sx={{ fontSize: 46, color: "rgba(255,255,255,0.9)" }} />
        </Box>
      </Box>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", mt: 1, wordBreak: "break-all" }}
      >
        {url}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: "center" }}>
        <Button
          size="small"
          variant="outlined"
          startIcon={<SmartDisplayOutlined />}
          onClick={onChange}
        >
          {t("teach.lesson.changeVideo")}
        </Button>
        <Button
          size="small"
          color="error"
          startIcon={<DeleteOutlined />}
          sx={{ ml: "auto" }}
          onClick={onRemove}
        >
          {t("common.delete")}
        </Button>
      </Stack>
    </Box>
  );
}
