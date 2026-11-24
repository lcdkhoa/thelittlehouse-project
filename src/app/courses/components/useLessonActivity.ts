"use client";

import { useEffect } from "react";

export const ACTIVITY_BEAT_MS = 30_000;

type ActivityKind = "open" | "beat";

function sendActivity(lessonId: string, kind: ActivityKind): void {
  try {
    void fetch(`/api/lessons/${lessonId}/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind }),
      keepalive: true,
    })
      .then((response) => {
        if (!response.ok) return;
      })
      .catch(() => {});
  } catch {
    // best-effort: không bao giờ chặn trình phát
  }
}

/**
 * Nhịp thời gian trong bài cho mẫu luận văn (spec 2026-11-24 §6.2), best-effort,
 * không bao giờ chặn trình phát.
 *
 * Gửi `open` khi vào bài, `beat` mỗi 30 giây khi tab đang hiển thị. Không retry,
 * không log và bỏ qua mọi lỗi mạng.
 */
export function useLessonActivity({
  lessonId,
  enabled,
}: {
  lessonId: string | null;
  enabled: boolean;
}): void {
  useEffect(() => {
    if (!enabled || !lessonId) return;

    const id = lessonId;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const stopInterval = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const startInterval = () => {
      if (intervalId !== null) return;
      intervalId = setInterval(() => {
        sendActivity(id, "beat");
      }, ACTIVITY_BEAT_MS);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        stopInterval();
        sendActivity(id, "beat");
        startInterval();
      } else {
        stopInterval();
      }
    };

    sendActivity(id, "open");
    if (document.visibilityState === "visible") startInterval();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stopInterval();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled, lessonId]);
}
