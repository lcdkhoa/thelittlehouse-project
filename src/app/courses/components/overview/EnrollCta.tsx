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
 * "Continue learning" and "Xem thử" (preview) jump straight into the player at
 * `/learn`, which resolves the in-progress lesson on its own (D-224).
 */
export default function EnrollCta({
  courseId,
  courseSlug,
  courseTitle,
  isAuthenticated,
  isTeacher,
  enrolled,
  isOwnerOrAdmin,
  progressPercent,
  canUnenroll,
  shareToken,
  trialHref,
}: {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  isAuthenticated: boolean;
  /** Viewer has the `teacher` role — authoring-only, may not enroll (D-150). */
  isTeacher: boolean;
  enrolled: boolean;
  isOwnerOrAdmin: boolean;
  progressPercent: number | null;
  /** Server-computed unenroll eligibility — mirrors the DELETE guard (D-151). */
  canUnenroll: boolean;
  /** Guest share token (D-443 Guest #9) */
  shareToken?: string | null;
  /** Link học thử bài đầu (D-444) */
  trialHref?: string | null;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [pending, setPending] = useState(false);
  const [unenrollOpen, setUnenrollOpen] = useState(false);

  // The player (`/learn`) auto-resumes to `data.resumeLessonId`, so a plain link
  // is enough — no module/lesson query needed (D-224).
  const learnHref = `/courses/${courseSlug}/learn`;

  const ctaSx = { px: 4, py: 1.25, fontSize: "var(--lh-text-lg)" } as const;

  if (isOwnerOrAdmin) {
    return (
      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", gap: 1 }}>
        <ModernButton
          component={Link}
          href={`${learnHref}?preview=1`}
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
    // At 100% there's nothing left to learn — the CTA becomes "Review" (D-228).
    const finished = progressPercent === 100;
    return (
      <Box sx={{ maxWidth: 360 }}>
        <ModernButton component={Link} href={learnHref} withArrow sx={{ ...ctaSx, width: "100%" }}>
          {t(finished ? "courses.overview.reviewCourse" : "courses.overview.continueLearning")}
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
    if (shareToken) {
      return (
        <ModernButton
          component={Link}
          href={`/courses/${courseSlug}/learn?share=${encodeURIComponent(shareToken)}`}
          withArrow
          sx={ctaSx}
        >
          {t("courses.overview.continueLearning")}
        </ModernButton>
      );
    }
    const enrollBtn = (
      <ModernButton
        component={Link}
        href={`/login?next=${encodeURIComponent(`/courses/${courseSlug}`)}`}
        sx={ctaSx}
      >
        {t("courses.overview.enrollFree")}
      </ModernButton>
    );

    if (trialHref) {
      return (
        <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", gap: 1 }}>
          {enrollBtn}
          <ModernButton component={Link} href={trialHref} buttonVariant="secondary" sx={ctaSx}>
            {t("courses.overview.trialCta")}
          </ModernButton>
        </Stack>
      );
    }

    return enrollBtn;
  }

  const enroll = async () => {
    setPending(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/enroll`, { method: "POST" });
      if (res.ok) {
        router.push(learnHref);
        return;
      }
      // 403 ở đây chỉ còn nghĩa "vai trò không được ghi danh" (giáo viên soạn
      // bài, không học — D-150). Sức chứa KHÔNG còn chặn ghi danh tự do: ghế
      // chỉ bị tiêu khi được nhận vào lớp MANAGED (§5.1).
      snackbar.error(
        res.status === 403
          ? t("courses.overview.enrollRoleBlocked")
          : t("courses.overview.enrollFailed"),
      );
      setPending(false);
    } catch {
      snackbar.error(t("courses.overview.enrollFailed"));
      setPending(false);
    }
  };

  return (
    <ModernButton onClick={enroll} loading={pending} loadingPosition="start" sx={ctaSx}>
      {pending ? t("courses.overview.enrolling") : t("courses.overview.enroll")}
    </ModernButton>
  );
}
