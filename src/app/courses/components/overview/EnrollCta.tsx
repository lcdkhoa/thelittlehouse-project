"use client";

import { ArrowForward, InfoOutlined, PlayArrowOutlined, TuneOutlined } from "@mui/icons-material";
import { Box, Button, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import UnenrollDialog from "@/components/UnenrollDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Hero CTA for the course overview page (D-147). One button, five states:
 * staff → preview/manage · enrolled → resume (+ unenroll while incomplete,
 * D-150) · teacher → blocked notice · signed-in → enroll · anon → sign in.
 * Enrollment reuses POST /api/courses/[id]/enroll (RBAC + capacity are
 * server-enforced there); unenroll uses the DELETE method of the same route.
 */
export default function EnrollCta({
  courseId,
  courseSlug,
  courseTitle,
  isAuthenticated,
  isTeacher,
  enrolled,
  isOwnerOrAdmin,
  resumeLessonId,
  progressPercent,
  canUnenroll,
}: {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  isAuthenticated: boolean;
  /** Viewer has the `teacher` role — authoring-only, may not enroll (D-150). */
  isTeacher: boolean;
  enrolled: boolean;
  isOwnerOrAdmin: boolean;
  resumeLessonId: string | null;
  progressPercent: number | null;
  /** Server-computed unenroll eligibility — mirrors the DELETE guard (D-151). */
  canUnenroll: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [pending, setPending] = useState(false);
  const [unenrollOpen, setUnenrollOpen] = useState(false);

  const learnHref = `/courses/${courseSlug}/learn`;
  const resumeHref = resumeLessonId ? `${learnHref}?lesson=${resumeLessonId}` : learnHref;

  const ctaSx = { px: 4, py: 1.25, fontSize: "1rem" } as const;

  if (isOwnerOrAdmin) {
    return (
      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", gap: 1 }}>
        <Button
          component={Link}
          href={`${learnHref}?preview=1`}
          variant="contained"
          startIcon={<PlayArrowOutlined />}
          sx={ctaSx}
        >
          {t("courses.overview.preview")}
        </Button>
        <Button
          component={Link}
          href={`/teach/courses/${courseId}`}
          variant="outlined"
          startIcon={<TuneOutlined />}
        >
          {t("courses.overview.manage")}
        </Button>
      </Stack>
    );
  }

  if (enrolled) {
    return (
      <Box sx={{ maxWidth: 360 }}>
        <Button
          component={Link}
          href={resumeHref}
          variant="contained"
          endIcon={<ArrowForward />}
          sx={{ ...ctaSx, width: "100%" }}
        >
          {t("courses.overview.continueLearning")}
        </Button>
        {progressPercent != null ? (
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mt: 1.25 }}>
            <LinearProgress
              variant="determinate"
              value={progressPercent}
              aria-label={t("courses.overview.continueLearning")}
              sx={{ flex: 1, height: 6, borderRadius: 3 }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
              {progressPercent}%
            </Typography>
          </Stack>
        ) : null}
        {canUnenroll ? (
          <>
            <Button
              size="small"
              color="inherit"
              onClick={() => setUnenrollOpen(true)}
              sx={{ mt: 0.75, color: "text.secondary", textTransform: "none" }}
            >
              {t("courses.unenroll.cta")}
            </Button>
            <UnenrollDialog
              courseId={courseId}
              courseTitle={courseTitle}
              open={unenrollOpen}
              onClose={() => setUnenrollOpen(false)}
              onUnenrolled={() => router.refresh()}
            />
          </>
        ) : null}
      </Box>
    );
  }

  // Teacher (non-staff of this course): authoring-only role — no enrollment.
  if (isTeacher) {
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", color: "text.secondary" }}>
        <InfoOutlined sx={{ fontSize: 18 }} />
        <Typography variant="body2">{t("courses.overview.teacherCannotEnroll")}</Typography>
      </Stack>
    );
  }

  if (!isAuthenticated) {
    return (
      <Button
        component={Link}
        href={`/login?next=${encodeURIComponent(`/courses/${courseSlug}`)}`}
        variant="contained"
        sx={ctaSx}
      >
        {t("courses.overview.signInToEnroll")}
      </Button>
    );
  }

  const enroll = async () => {
    setPending(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/enroll`, { method: "POST" });
      if (res.ok) {
        router.push(learnHref);
        return;
      }
      // Capacity cap (max_students_per_course) surfaces as a 403 from the
      // enroll route; anything else gets the generic failure toast.
      snackbar.error(
        res.status === 403 ? t("courses.overview.classFull") : t("courses.overview.enrollFailed"),
      );
      setPending(false);
    } catch {
      snackbar.error(t("courses.overview.enrollFailed"));
      setPending(false);
    }
  };

  return (
    <Button variant="contained" onClick={enroll} disabled={pending} sx={ctaSx}>
      {pending ? t("courses.overview.enrolling") : t("courses.overview.enroll")}
    </Button>
  );
}
