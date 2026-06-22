"use client";

import { CheckCircle, CheckCircleOutlined } from "@mui/icons-material";
import { Button, Stack } from "@mui/material";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AUTH } from "@/configs/constants";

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
}: {
  courseId: string;
  lessonId: string;
  enrolled: boolean;
  completed: boolean;
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<null | "enroll" | "complete">(null);

  if (!isAuthenticated) {
    return (
      <Button component={Link} href={AUTH.routes.signIn} variant="outlined">
        Đăng nhập để theo dõi tiến độ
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

  return (
    <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", gap: 1 }}>
      {!enrolled ? (
        <Button variant="outlined" onClick={enroll} disabled={pending !== null}>
          {pending === "enroll" ? "Đang ghi danh…" : "Ghi danh khoá học"}
        </Button>
      ) : null}
      <Button
        variant={completed ? "outlined" : "contained"}
        color={completed ? "success" : "primary"}
        startIcon={completed ? <CheckCircle /> : <CheckCircleOutlined />}
        onClick={markComplete}
        disabled={pending !== null || completed}
      >
        {completed ? "Đã hoàn thành" : pending === "complete" ? "Đang lưu…" : "Đánh dấu hoàn thành"}
      </Button>
    </Stack>
  );
}
