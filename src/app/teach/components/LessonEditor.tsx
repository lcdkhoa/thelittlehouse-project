"use client";

import {
  DeleteOutlined,
  KeyboardArrowUp,
  OpenInNew,
  PlayCircleOutlined,
  SmartDisplayOutlined,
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
import VideoUrlDialog from "@/components/Media/VideoUrlDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { SITE_NAME } from "@/configs/constants";
import {
  effectiveThreshold,
  ruleHasThreshold,
  rulesForType,
  thresholdUnit,
} from "@/lib/lesson-completion";
import { LESSON_TYPES } from "@/lib/validation";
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

  const handleDirtyChange = useCallback((isDirty: boolean) => {
    setContentDirty(isDirty);
  }, []);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (contentDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [contentDirty]);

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
    <Box sx={{ maxWidth: tokens.layout.content, mx: "auto", px: { xs: 2, md: 3 }, py: 5 }}>
      <LoadingOverlay open={busy} />
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          justifyContent: "space-between",
          mb: 2,
          flexWrap: "wrap",
          gap: 1,
        }}
      >
        <Button
          size="small"
          onClick={() => {
            if (contentDirty) {
              setLeaveDialogOpen(true);
            } else {
              router.push(`/teach/courses/${lesson.courseId}`);
            }
          }}
        >
          ← {lesson.moduleTitle}
        </Button>
        <Stack direction="row" spacing={1}>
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
            endIcon={<OpenInNew />}
          >
            {t("teach.common.preview")}
          </Button>
        </Stack>
      </Stack>

      {/* Title shown as context now that the fields live in the drawer. */}
      <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, mb: 0.5, flexWrap: "wrap" }}>
        <Typography variant="h3">{title || t("teach.lesson.editTitle")}</Typography>
        <Chip size="small" label={type} variant="outlined" />
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {lesson.moduleTitle}
      </Typography>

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
            />
          </Box>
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

        {/* Completion criteria */}
        <DrawerSection title={t("teach.lesson.completion.title")}>
          {type === "QUIZ" ? (
            <Typography variant="body2" color="text.secondary">
              {t("teach.lesson.completion.quizNote")}
            </Typography>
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
                  />
                </Box>
              ) : null}
              <FormControlLabel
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
              {type === "VIDEO" ? (
                <Typography variant="caption" color="text.secondary">
                  {t("teach.lesson.completion.videoQuizHint")}
                </Typography>
              ) : null}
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
          <BlockEditor lessonId={lesson.id} onDirtyChange={handleDirtyChange} />
        </>
      ) : type === "QUIZ" ? (
        <>
          <Typography variant="h5" sx={{ mb: 1.5 }}>
            {t("teach.lesson.quizContent")}
          </Typography>
          <QuizEditor lessonId={lesson.id} onDirtyChange={handleDirtyChange} />
        </>
      ) : type === "VIDEO" ? (
        <>
          <Typography variant="h5" sx={{ mb: 0.5 }}>
            {t("teach.lesson.videoQuestions")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t("teach.lesson.videoQuestionsHint")}
          </Typography>
          <QuizEditor lessonId={lesson.id} videoMode onDirtyChange={handleDirtyChange} />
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
