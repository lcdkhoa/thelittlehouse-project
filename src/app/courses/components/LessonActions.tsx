"use client";

import { CheckCircle, CheckCircleOutlined } from "@mui/icons-material";
import { Button, Stack } from "@mui/material";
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
}: {
  courseId: string;
  lessonId: string;
  enrolled: boolean;
  completed: boolean;
  isAuthenticated: boolean;
  preview: boolean;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [pending, setPending] = useState<null | "enroll" | "complete">(null);
  // In preview, completion is shown locally only — never persisted.
  const [previewCompleted, setPreviewCompleted] = useState(false);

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
    try {
      await fetch(`/api/lessons/${lessonId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      router.refresh();
    } finally {
      setPending(null);
    }
  };

  const isCompleted = completed || previewCompleted;

  return (
    <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", gap: 1 }}>
      {!enrolled && !preview ? (
        <Button variant="outlined" onClick={enroll} disabled={pending !== null}>
          {pending === "enroll" ? t("courses.actions.enrolling") : t("courses.actions.enroll")}
        </Button>
      ) : null}
      <Button
        variant={isCompleted ? "outlined" : "contained"}
        color={isCompleted ? "success" : "primary"}
        startIcon={isCompleted ? <CheckCircle /> : <CheckCircleOutlined />}
        onClick={markComplete}
        disabled={pending !== null || isCompleted}
      >
        {isCompleted
          ? t("courses.actions.completed")
          : pending === "complete"
            ? t("courses.actions.saving")
            : t("courses.actions.markComplete")}
      </Button>
    </Stack>
  );
}
