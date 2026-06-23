"use client";

import { OpenInNew } from "@mui/icons-material";
import { Box, Button, FormControlLabel, MenuItem, Stack, Switch, Typography } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import BlockEditor from "@/components/BlockEditor/BlockEditor";
import ModernAlert from "@/components/ModernAlert";
import VideoUrlDialog from "@/components/Media/VideoUrlDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { LESSON_TYPES } from "@/lib/validation";
import QuizEditor from "./QuizEditor";

interface LessonData {
  id: string;
  title: string;
  type: string;
  optional: boolean;
  estimatedMinutes: number | null;
  videoUrl: string | null;
  moduleTitle: string;
  courseId: string;
  courseSlug: string;
}

export default function LessonEditor({ lesson }: { lesson: LessonData }) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [title, setTitle] = useState(lesson.title);
  const [type, setType] = useState(lesson.type);
  const [optional, setOptional] = useState(lesson.optional);
  const [minutes, setMinutes] = useState(lesson.estimatedMinutes?.toString() ?? "");
  const [videoUrl, setVideoUrl] = useState(lesson.videoUrl ?? "");
  const [videoDialog, setVideoDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.lesson.saveError"));
      snackbar.success(t("teach.lesson.saved"));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.common.genericError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 900, mx: "auto", px: { xs: 2, md: 3 }, py: 5 }}>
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

      <Typography variant="h3" sx={{ mb: 3 }}>
        {t("teach.lesson.editTitle")}
      </Typography>

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {error}
        </ModernAlert>
      ) : null}

      <Stack spacing={2} sx={{ mb: 4 }}>
        <ModernTextField
          label={t("teach.fields.title")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
        />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <ModernTextField
            select
            label={t("teach.fields.lessonType")}
            value={type}
            onChange={(e) => setType(e.target.value)}
            sx={{ minWidth: 200 }}
          >
            {LESSON_TYPES.map((t) => (
              <MenuItem key={t} value={t}>
                {t}
              </MenuItem>
            ))}
          </ModernTextField>
          <ModernTextField
            label={t("teach.lesson.estimatedMinutes")}
            type="number"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            sx={{ width: 180 }}
          />
          <FormControlLabel
            control={<Switch checked={optional} onChange={(e) => setOptional(e.target.checked)} />}
            label={t("teach.lesson.optional")}
          />
        </Stack>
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
        <Box>
          <Button variant="contained" onClick={saveMeta} disabled={busy}>
            {t("teach.lesson.saveMeta")}
          </Button>
        </Box>
      </Stack>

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
      ) : type === "DISCUSSION" ? (
        <ModernAlert severity="info">{t("teach.lesson.discussionInfo")}</ModernAlert>
      ) : null}
    </Box>
  );
}
