"use client";
import { useCallback, useEffect, useState } from "react";

/**
 * Phiên học EPHEMERAL — dùng chung cho hai chế độ (D-233 guest, D-349 mô phỏng).
 *
 * Cả hai đều "học thật nhưng không lưu gì": khách vào bằng link chia sẻ không có
 * dòng DB nào, còn giáo viên đang mô phỏng thì cố ý không được ghi. Nên tên,
 * tiến độ, điểm quiz, số lượt làm và số lượt nghe audio đều nằm ở localStorage,
 * tách theo từng khóa.
 *
 * **Namespace `guest-*` bị ĐÓNG BĂNG.** Khách đang học dở phải giữ nguyên tiến
 * độ khi bản này lên; nếu phải sửa assertion của test guest nghĩa là đã phá ràng
 * buộc đó. Chế độ mô phỏng dùng tiền tố `sim-` riêng để hai phiên không đè nhau.
 */

export type SimulationMode = "guest" | "simulate" | "trial";

export type GuestQuizScore = { score: number; total: number };

type Progress = {
  completedLessonIds: string[];
  quizScores: Record<string, GuestQuizScore>;
  /** Số lượt LÀM quiz theo bài — dựng lại trần `maxAttempts` (D-226) khi mô phỏng. */
  quizAttemptsUsed: Record<string, number>;
  /** Số lượt NGHE audio theo câu hỏi — dựng lại ngân sách D-250 khi mô phỏng. */
  audioPlaysUsed: Record<string, number>;
};

export const prefix = (mode?: SimulationMode | null | boolean): string => {
  if (typeof mode === "boolean") return mode ? "trial" : "guest";
  if (mode === "trial") return "trial";
  if (mode === "simulate") return "sim";
  return "guest";
};
const nameKey = (courseId: string, mode: SimulationMode) => `${prefix(mode)}-name:${courseId}`;
const progressKey = (courseId: string, mode: SimulationMode) =>
  `${prefix(mode)}-progress:${courseId}`;

const emptyProgress = (): Progress => ({
  completedLessonIds: [],
  quizScores: {},
  quizAttemptsUsed: {},
  audioPlaysUsed: {},
});

function readProgress(courseId: string, mode: SimulationMode): Progress {
  try {
    const raw = localStorage.getItem(progressKey(courseId, mode));
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw) as Partial<Progress>;
    return {
      completedLessonIds: p.completedLessonIds ?? [],
      quizScores: p.quizScores ?? {},
      // Hai trường dưới là mới (D-349): blob cũ của khách không có chúng.
      quizAttemptsUsed: p.quizAttemptsUsed ?? {},
      audioPlaysUsed: p.audioPlaysUsed ?? {},
    };
  } catch {
    return emptyProgress();
  }
}

function writeProgress(courseId: string, mode: SimulationMode, next: Progress) {
  try {
    localStorage.setItem(progressKey(courseId, mode), JSON.stringify(next));
  } catch {
    /* storage full / disabled — ephemeral state is best-effort */
  }
}

export function useSimulationSession(courseId: string, mode: SimulationMode) {
  const [name, setNameState] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress>(emptyProgress);
  // False until the mount effect has read localStorage. The entry gate uses this
  // to avoid flashing for a returning guest whose name isn't hydrated yet.
  const [hydrated, setHydrated] = useState(false);

  // Hydrate from localStorage after mount (avoids SSR/hydration mismatch).
  useEffect(() => {
    setNameState(localStorage.getItem(nameKey(courseId, mode)));
    setProgress(readProgress(courseId, mode));
    setHydrated(true);
  }, [courseId, mode]);

  const setName = useCallback(
    (n: string) => {
      setNameState(n);
      try {
        localStorage.setItem(nameKey(courseId, mode), n);
      } catch {
        /* ignore */
      }
    },
    [courseId, mode],
  );

  const markCompleted = useCallback(
    (lessonId: string) =>
      setProgress((prev) => {
        if (prev.completedLessonIds.includes(lessonId)) return prev;
        const next: Progress = {
          ...prev,
          completedLessonIds: [...prev.completedLessonIds, lessonId],
        };
        writeProgress(courseId, mode, next);
        return next;
      }),
    [courseId, mode],
  );

  const setQuizScore = useCallback(
    (lessonId: string, score: GuestQuizScore) =>
      setProgress((prev) => {
        const next: Progress = {
          ...prev,
          completedLessonIds: prev.completedLessonIds.includes(lessonId)
            ? prev.completedLessonIds
            : [...prev.completedLessonIds, lessonId],
          quizScores: { ...prev.quizScores, [lessonId]: score },
        };
        writeProgress(courseId, mode, next);
        return next;
      }),
    [courseId, mode],
  );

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
        writeProgress(courseId, mode, next);
        return next;
      }),
    [courseId, mode],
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
        writeProgress(courseId, mode, next);
        return next;
      }),
    [courseId, mode],
  );

  /**
   * "Bắt đầu lại" — xoá sạch tiến độ mô phỏng. Cố ý KHÔNG đụng tên: khách quay
   * lại không phải khai báo tên hai lần.
   */
  const reset = useCallback(() => {
    setProgress(emptyProgress());
    try {
      localStorage.removeItem(progressKey(courseId, mode));
    } catch {
      /* storage disabled — same best-effort contract as writeProgress */
    }
  }, [courseId, mode]);

  const isCompleted = useCallback(
    (lessonId: string) => progress.completedLessonIds.includes(lessonId),
    [progress.completedLessonIds],
  );

  return {
    name,
    setName,
    hydrated,
    completedLessonIds: progress.completedLessonIds,
    isCompleted,
    markCompleted,
    quizScores: progress.quizScores,
    setQuizScore,
    quizAttemptsUsed: progress.quizAttemptsUsed,
    noteQuizAttempt,
    audioPlaysUsed: progress.audioPlaysUsed,
    notePlay,
    reset,
  };
}
