"use client";
import { useCallback, useEffect, useState } from "react";

/**
 * Phiên học EPHEMERAL — dành cho chế độ mô phỏng học sinh chặt (D-349).
 *
 * Giáo viên đang mô phỏng cố ý không ghi lên server. Nên tiến độ,
 * số lượt làm và số lượt nghe audio đều nằm ở localStorage, dùng tiền tố sim-*.
 */
export type SimulationMode = "simulate";

type Progress = {
  completedLessonIds: string[];
  /** Số lượt LÀM quiz theo bài — dựng lại trần `maxAttempts` (D-226) khi mô phỏng. */
  quizAttemptsUsed: Record<string, number>;
  /** Số lượt NGHE audio theo câu hỏi — dựng lại ngân sách D-250 khi mô phỏng. */
  audioPlaysUsed: Record<string, number>;
};

export const prefix = (): string => "sim";
const progressKey = (courseId: string) => `sim-progress:${courseId}`;

const emptyProgress = (): Progress => ({
  completedLessonIds: [],
  quizAttemptsUsed: {},
  audioPlaysUsed: {},
});

function readProgress(courseId: string): Progress {
  try {
    const raw = localStorage.getItem(progressKey(courseId));
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw) as Partial<Progress>;
    return {
      completedLessonIds: p.completedLessonIds ?? [],
      quizAttemptsUsed: p.quizAttemptsUsed ?? {},
      audioPlaysUsed: p.audioPlaysUsed ?? {},
    };
  } catch {
    return emptyProgress();
  }
}

function writeProgress(courseId: string, next: Progress) {
  try {
    localStorage.setItem(progressKey(courseId), JSON.stringify(next));
  } catch {
    /* storage full / disabled — ephemeral state is best-effort */
  }
}

export function useSimulationSession(courseId: string, _mode: SimulationMode = "simulate") {
  const [progress, setProgress] = useState<Progress>(emptyProgress);

  useEffect(() => {
    setProgress(readProgress(courseId));
  }, [courseId]);

  const noteQuizAttempt = useCallback(
    (lessonId: string) =>
      setProgress((prev) => {
        const next: Progress = {
          ...prev,
          quizAttemptsUsed: {
            ...prev.quizAttemptsUsed,
            [lessonId]: (prev.quizAttemptsUsed[lessonId] ?? 0) + 1,
          },
        };
        writeProgress(courseId, next);
        return next;
      }),
    [courseId],
  );

  const notePlay = useCallback(
    (questionId: string) =>
      setProgress((prev) => {
        const next: Progress = {
          ...prev,
          audioPlaysUsed: {
            ...prev.audioPlaysUsed,
            [questionId]: (prev.audioPlaysUsed[questionId] ?? 0) + 1,
          },
        };
        writeProgress(courseId, next);
        return next;
      }),
    [courseId],
  );

  const reset = useCallback(() => {
    setProgress(emptyProgress());
    try {
      localStorage.removeItem(progressKey(courseId));
    } catch {
      /* storage disabled — same best-effort contract as writeProgress */
    }
  }, [courseId]);

  return {
    completedLessonIds: progress.completedLessonIds,
    quizAttemptsUsed: progress.quizAttemptsUsed,
    noteQuizAttempt,
    audioPlaysUsed: progress.audioPlaysUsed,
    notePlay,
    reset,
  };
}
