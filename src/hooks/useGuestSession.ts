"use client";
import { useCallback, useEffect, useState } from "react";

/**
 * Guest-mode session store (D-233). A guest learns without any DB row, so their
 * name, completed lessons, and quiz scores live only in localStorage, scoped per
 * course. Nothing here ever touches the server.
 */

export type GuestQuizScore = { score: number; total: number };
type Progress = { completedLessonIds: string[]; quizScores: Record<string, GuestQuizScore> };

const nameKey = (courseId: string) => `guest-name:${courseId}`;
const progressKey = (courseId: string) => `guest-progress:${courseId}`;
const emptyProgress = (): Progress => ({ completedLessonIds: [], quizScores: {} });

function readProgress(courseId: string): Progress {
  try {
    const raw = localStorage.getItem(progressKey(courseId));
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw) as Partial<Progress>;
    return { completedLessonIds: p.completedLessonIds ?? [], quizScores: p.quizScores ?? {} };
  } catch {
    return emptyProgress();
  }
}

function writeProgress(courseId: string, next: Progress) {
  try {
    localStorage.setItem(progressKey(courseId), JSON.stringify(next));
  } catch {
    /* storage full / disabled — guest state is best-effort */
  }
}

export function useGuestSession(courseId: string) {
  const [name, setNameState] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress>(emptyProgress);
  // False until the mount effect has read localStorage. The entry gate uses this
  // to avoid flashing for a returning guest whose name isn't hydrated yet.
  const [hydrated, setHydrated] = useState(false);

  // Hydrate from localStorage after mount (avoids SSR/hydration mismatch).
  useEffect(() => {
    setNameState(localStorage.getItem(nameKey(courseId)));
    setProgress(readProgress(courseId));
    setHydrated(true);
  }, [courseId]);

  const setName = useCallback(
    (n: string) => {
      setNameState(n);
      try {
        localStorage.setItem(nameKey(courseId), n);
      } catch {
        /* ignore */
      }
    },
    [courseId],
  );

  const markCompleted = useCallback(
    (lessonId: string) =>
      setProgress((prev) => {
        if (prev.completedLessonIds.includes(lessonId)) return prev;
        const next: Progress = {
          ...prev,
          completedLessonIds: [...prev.completedLessonIds, lessonId],
        };
        writeProgress(courseId, next);
        return next;
      }),
    [courseId],
  );

  const setQuizScore = useCallback(
    (lessonId: string, score: GuestQuizScore) =>
      setProgress((prev) => {
        const next: Progress = {
          completedLessonIds: prev.completedLessonIds.includes(lessonId)
            ? prev.completedLessonIds
            : [...prev.completedLessonIds, lessonId],
          quizScores: { ...prev.quizScores, [lessonId]: score },
        };
        writeProgress(courseId, next);
        return next;
      }),
    [courseId],
  );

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
  };
}
