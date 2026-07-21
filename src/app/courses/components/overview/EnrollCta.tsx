"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { AlertIcon, GearIcon, PlayIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import UnenrollDialog from "@/components/UnenrollDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Hero CTA for the course overview page (D-147). One button, five states:
 * staff → preview/manage · enrolled → resume (+ unenroll while incomplete,
 * D-150) · teacher → blocked notice · signed-in → enroll · anon → sign in.
 * Enrollment reuses POST /api/courses/[id]/enroll (RBAC + capacity are
 * server-enforced there); unenroll uses the DELETE method of the same route.
 * "Continue learning" and "Xem thử" (preview) land on `/home` — the Coursera-
 * style material browser (D-221/D-222) — instead of jumping straight into the
 * player, opened at the in-progress module when there is one.
 */
export default function EnrollCta({
  courseId,
  courseSlug,
  courseTitle,
  isAuthenticated,
  isTeacher,
  enrolled,
  isOwnerOrAdmin,
  resumeModuleId,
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
  /** The module holding the resume lesson, if any (D-222). */
  resumeModuleId: string | null;
  progressPercent: number | null;
  /** Server-computed unenroll eligibility — mirrors the DELETE guard (D-151). */
  canUnenroll: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [pending, setPending] = useState(false);
  const [unenrollOpen, setUnenrollOpen] = useState(false);

  const homeHref = `/courses/${courseSlug}/home`;
  const resumeHref = resumeModuleId ? `${homeHref}?module=${resumeModuleId}` : homeHref;

  const ctaSx = { px: 4, py: 1.25, fontSize: "1rem" } as const;

  if (isOwnerOrAdmin) {
    return (
      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", gap: 1 }}>
        <ModernButton
          component={Link}
          href={`${resumeHref}${resumeModuleId ? "&" : "?"}preview=1`}
          startIcon={<PlayIcon size={18} />}
          sx={ctaSx}
        >
          {t("courses.overview.preview")}
        </ModernButton>
        <ModernButton
          component={Link}
          href={`/teach/courses/${courseId}`}
          buttonVariant="secondary"
          startIcon={<GearIcon size={18} />}
        >
          {t("courses.overview.manage")}
        </ModernButton>
      </Stack>
    );
  }

  if (enrolled) {
    return (
      <Box sx={{ maxWidth: 360 }}>
        <ModernButton component={Link} href={resumeHref} withArrow sx={{ ...ctaSx, width: "100%" }}>
          {t("courses.overview.continueLearning")}
        </ModernButton>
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
            <ModernButton
              buttonVariant="ghost"
              size="small"
              onClick={() => setUnenrollOpen(true)}
              sx={{ mt: 0.75, color: "text.secondary" }}
            >
              {t("courses.unenroll.cta")}
            </ModernButton>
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
        <AlertIcon size={18} />
        <Typography variant="body2">{t("courses.overview.teacherCannotEnroll")}</Typography>
      </Stack>
    );
  }

  if (!isAuthenticated) {
    return (
      <ModernButton
        component={Link}
        href={`/login?next=${encodeURIComponent(`/courses/${courseSlug}`)}`}
        sx={ctaSx}
      >
        {t("courses.overview.signInToEnroll")}
      </ModernButton>
    );
  }

  const enroll = async () => {
    setPending(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/enroll`, { method: "POST" });
      if (res.ok) {
        router.push(homeHref);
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
    <ModernButton onClick={enroll} disabled={pending} sx={ctaSx}>
      {pending ? t("courses.overview.enrolling") : t("courses.overview.enroll")}
    </ModernButton>
  );
}
