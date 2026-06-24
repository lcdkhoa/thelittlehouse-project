"use client";

import { Close, OpenInNew, TuneOutlined } from "@mui/icons-material";
import {
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useEffect, useState } from "react";
import BlockEditor from "@/components/BlockEditor/BlockEditor";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import VideoUrlDialog from "@/components/Media/VideoUrlDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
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

  useEffect(() => {
    const label = title.trim() || t("teach.lesson.editTitle");
    document.title = `${label} | ${SITE_NAME}`;
  }, [title, t]);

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
          estimatedMinutes: minutes ? Number(minutes) : undefined,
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
    <Box sx={{ maxWidth: 960, mx: "auto", px: { xs: 2, md: 3 }, py: 5 }}>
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
        <Button component={Link} href={`/teach/courses/${lesson.courseId}`} size="small">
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

      {/* ── Lesson metadata drawer (right) ── */}
      <Drawer
        anchor="right"
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        slotProps={{
          paper: {
            sx: {
              width: { xs: "100%", sm: "40vw" },
              minWidth: { sm: 360 },
              p: 3,
              display: "flex",
              flexDirection: "column",
            },
          },
        }}
      >
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between", mb: 2, flexShrink: 0 }}
        >
          <Typography variant="h5">{t("teach.lesson.details")}</Typography>
          <IconButton onClick={() => setInfoOpen(false)}>
            <Close />
          </IconButton>
        </Stack>
        <Stack
          spacing={2}
          sx={{ flex: 1, overflowY: "auto", overflowX: "hidden", pt: 1, px: 0.5, pr: 1.5 }}
        >
          <ModernTextField
            label={t("teach.fields.title")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            fullWidth
          />
          <ModernTextField
            select
            label={t("teach.fields.lessonType")}
            value={type}
            onChange={(e) => setType(e.target.value)}
            fullWidth
          >
            {LESSON_TYPES.map((lt) => (
              <MenuItem key={lt} value={lt}>
                {lt}
              </MenuItem>
            ))}
          </ModernTextField>
          <ModernTextField
            label={t("teach.lesson.estimatedMinutes")}
            type="number"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            fullWidth
          />
          <FormControlLabel
            control={<Switch checked={optional} onChange={(e) => setOptional(e.target.checked)} />}
            label={t("teach.lesson.optional")}
          />
          {sections.length > 0 ? (
            <ModernTextField
              select
              label={t("teach.lesson.section")}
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
          ) : null}
          {type === "VIDEO" ? (
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ mb: 0.75, display: "block" }}
              >
                {t("teach.lesson.video")}
              </Typography>
              {videoUrl ? (
                <Typography variant="body2" sx={{ mb: 1, wordBreak: "break-all" }}>
                  {videoUrl}
                </Typography>
              ) : null}
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" onClick={() => setVideoDialog(true)}>
                  {videoUrl ? t("teach.lesson.changeVideo") : t("teach.lesson.chooseVideo")}
                </Button>
                {videoUrl ? (
                  <Button color="error" onClick={() => setVideoUrl("")}>
                    {t("common.delete")}
                  </Button>
                ) : null}
              </Stack>
              <VideoUrlDialog
                open={videoDialog}
                onClose={() => setVideoDialog(false)}
                initialUrl={videoUrl}
                onSelect={(v) => setVideoUrl(v.url)}
              />
            </Box>
          ) : null}

          {/* ── Completion criteria ── */}
          <Divider sx={{ pt: 0.5 }} />
          <Typography variant="subtitle2">{t("teach.lesson.completion.title")}</Typography>
          {type === "QUIZ" ? (
            <Typography variant="body2" color="text.secondary">
              {t("teach.lesson.completion.quizNote")}
            </Typography>
          ) : (
            <>
              <ModernTextField
                select
                label={t("teach.lesson.completion.rule")}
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
              {ruleHasThreshold(rule) ? (
                <ModernTextField
                  label={
                    unit === "percent"
                      ? t("teach.lesson.completion.thresholdPercent")
                      : t("teach.lesson.completion.thresholdSeconds")
                  }
                  type="number"
                  value={completionThreshold}
                  onChange={(e) => setCompletionThreshold(e.target.value)}
                  placeholder={String(effectiveThreshold(rule, null))}
                  fullWidth
                />
              ) : null}
              <FormControlLabel
                control={
                  <Switch
                    checked={completionEnforced}
                    onChange={(e) => setCompletionEnforced(e.target.checked)}
                  />
                }
                label={
                  completionEnforced
                    ? t("teach.lesson.completion.enforced")
                    : t("teach.lesson.completion.soft")
                }
              />
              {type === "VIDEO" ? (
                <Typography variant="caption" color="text.secondary">
                  {t("teach.lesson.completion.videoQuizHint")}
                </Typography>
              ) : null}
            </>
          )}
        </Stack>
        <Stack
          direction="row"
          spacing={1.5}
          sx={{
            justifyContent: "space-between",
            alignItems: "center",
            pt: 2,
            mt: 1,
            borderTop: "1px solid",
            borderColor: "divider",
            flexShrink: 0,
          }}
        >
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
      </Drawer>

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

      {type === "READING" ? (
        <>
          <Typography variant="h5" sx={{ mb: 1.5 }}>
            {t("teach.lesson.readingContent")}
          </Typography>
          <BlockEditor lessonId={lesson.id} />
        </>
      ) : type === "QUIZ" ? (
        <>
          <Typography variant="h5" sx={{ mb: 1.5 }}>
            {t("teach.lesson.quizContent")}
          </Typography>
          <QuizEditor lessonId={lesson.id} />
        </>
      ) : type === "VIDEO" ? (
        <>
          <Typography variant="h5" sx={{ mb: 0.5 }}>
            {t("teach.lesson.videoQuestions")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t("teach.lesson.videoQuestionsHint")}
          </Typography>
          <QuizEditor lessonId={lesson.id} videoMode />
        </>
      ) : type === "DISCUSSION" ? (
        <ModernAlert severity="info">{t("teach.lesson.discussionInfo")}</ModernAlert>
      ) : null}
    </Box>
  );
}
