"use client";

import { CheckCircle, CheckCircleOutlined } from "@mui/icons-material";
import { Button, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { AUTH } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Per-lesson actions for the player: enroll, mark-complete, and login prompt.
 * All hit the gated APIs then refresh the server-rendered player.
 */
export default function LessonActions({
  courseId,
  lessonId,
  enrolled,
  completed,
  isAuthenticated,
  preview,
  completionRule = "MANUAL",
  completionEnforced = true,
  criteriaMet = true,
  autoComplete = false,
}: {
  courseId: string;
  lessonId: string;
  enrolled: boolean;
  completed: boolean;
  isAuthenticated: boolean;
  preview: boolean;
  /** How this lesson completes (see COMPLETION_RULES). */
  completionRule?: string;
  /** Whether the rule blocks manual completion until met (bắt buộc). */
  completionEnforced?: boolean;
  /** Whether the rule's criteria has been satisfied (watched/scrolled/dwelled). */
  criteriaMet?: boolean;
  /** Completion is handled by the content itself (quiz pass) — hide the button. */
  autoComplete?: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [pending, setPending] = useState<null | "enroll" | "complete">(null);
  // In preview, completion is shown locally only — never persisted.
  const [previewCompleted, setPreviewCompleted] = useState(false);
  // Optimistic completion: holds the lessonId we just marked done so the button
  // flips immediately and stays flipped while router.refresh() (fire-and-forget)
  // re-renders the server tree. Tagging by lessonId means it auto-clears when the
  // learner navigates to another lesson — no flicker back to "mark complete".
  const [optimisticDoneId, setOptimisticDoneId] = useState<string | null>(null);

  if (!isAuthenticated) {
    return (
      <Button component={Link} href={AUTH.routes.signIn} variant="outlined">
        {t("courses.actions.signInToTrack")}
      </Button>
    );
  }

  const enroll = async () => {
    setPending("enroll");
    try {
      await fetch(`/api/courses/${courseId}/enroll`, { method: "POST" });
      router.refresh();
    } finally {
      setPending(null);
    }
  };

  const markComplete = async () => {
    // Preview: toggle the checkmark locally without touching the server.
    if (preview) {
      setPreviewCompleted(true);
      return;
    }
    setPending("complete");
    // Optimistically flip now; keep it flipped through the async refresh.
    setOptimisticDoneId(lessonId);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      if (!res.ok) {
        // Roll back the optimistic flip on a failed write.
        setOptimisticDoneId(null);
        return;
      }
      router.refresh();
    } catch {
      setOptimisticDoneId(null);
    } finally {
      setPending(null);
    }
  };

  const isCompleted = completed || previewCompleted || optimisticDoneId === lessonId;
  // When the rule is enforced and its criteria isn't met yet, block the manual
  // button (the learner must watch/scroll/dwell first). Soft rules never block.
  const locked = completionEnforced && completionRule !== "MANUAL" && !criteriaMet && !isCompleted;

  const enrollBtn =
    !enrolled && !preview ? (
      <Button variant="outlined" onClick={enroll} disabled={pending !== null}>
        {pending === "enroll" ? t("courses.actions.enrolling") : t("courses.actions.enroll")}
      </Button>
    ) : null;

  // Quiz lessons (and video with required questions) complete by passing — no
  // manual mark-complete button; show a short hint instead.
  if (autoComplete && !isCompleted) {
    return (
      <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        {enrollBtn}
        <Typography variant="body2" color="text.secondary">
          {t("courses.actions.autoQuizHint")}
        </Typography>
      </Stack>
    );
  }

  return (
    <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}>
      {enrollBtn}
      <Button
        variant={isCompleted ? "outlined" : "contained"}
        color={isCompleted ? "success" : "primary"}
        startIcon={isCompleted ? <CheckCircle /> : <CheckCircleOutlined />}
        onClick={markComplete}
        disabled={pending !== null || isCompleted || locked}
      >
        {isCompleted
          ? t("courses.actions.completed")
          : pending === "complete"
            ? t("courses.actions.saving")
            : t("courses.actions.markComplete")}
      </Button>
      {locked ? (
        <Typography variant="body2" color="text.secondary">
          {t("courses.actions.criteriaPending")}
        </Typography>
      ) : null}
    </Stack>
  );
}
