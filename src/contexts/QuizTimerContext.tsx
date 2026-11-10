"use client";

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";

export interface QuizTimerContextType {
  isActive: boolean;
  isStarted: boolean;
  isExpired: boolean;
  durationMinutes: number | null;
  lessonId: string | null;
  initTimer: (lessonId: string, durationMinutes: number, isCompleted: boolean) => void;
  startTimer: () => void;
  /**
   * Arm AND start the timer in one commit for an exam attempt: the server hands
   * back an exact `timeLimitSeconds` and the countdown must begin immediately
   * (the learner already passed the exam-start gate — there is no second "start"
   * overlay). Doing both atomically avoids the init→start stale-closure dance and
   * the flash of the estimated-minutes gate. Drives the SAME header countdown a
   * teacher preview uses, so student and teacher see the timer in one place.
   */
  startExamTimer: (lessonId: string, timeLimitSeconds: number) => void;
  stopTimer: () => void;
  /** force=true skips client-side validation (used for timer auto-submit). */
  registerSubmit: (
    submitFn: (answers?: Record<string, string[]>, force?: boolean) => Promise<void>,
    draftKey?: string | null,
  ) => void;
}

const QuizTimerContext = createContext<QuizTimerContextType | undefined>(undefined);
const QuizTimerSecondsContext = createContext<number | undefined>(undefined);

export function QuizTimerProvider({ children }: { children: React.ReactNode }) {
  const [isActive, setIsActive] = useState(false);
  const [isStarted, setIsStarted] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isExpired, setIsExpired] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const submitFnRef = useRef<
    ((answers?: Record<string, string[]>, force?: boolean) => Promise<void>) | null
  >(null);
  const draftKeyRef = useRef<string | null>(null);

  const initTimer = useCallback((id: string, duration: number, isCompleted: boolean) => {
    setLessonId(id);
    setDurationMinutes(duration);
    submitFnRef.current = null; // Reset submit ref on init
    draftKeyRef.current = null;
    setIsExpired(false);

    if (isCompleted || duration === 0) {
      setIsActive(false);
      setIsStarted(true);
      setRemainingSeconds(0);
      setIsExpired(true);
      return;
    }

    setIsActive(true);
    const storedStart = localStorage.getItem(`quiz_start_${id}`);
    if (storedStart) {
      const startTime = parseInt(storedStart, 10);
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const total = duration * 60;

      if (elapsed < total) {
        setIsStarted(true);
        setRemainingSeconds(total - elapsed);
        setIsExpired(false);
      } else {
        setIsStarted(true);
        setRemainingSeconds(0);
        setIsExpired(true);
        // Time expired while away — auto-submit will fire via registerSubmit
      }
    } else {
      setIsStarted(false);
      setRemainingSeconds(duration * 60);
      setIsExpired(false);
    }
  }, []);

  const startTimer = useCallback(() => {
    if (!lessonId || !durationMinutes) return;
    setIsStarted(true);
    setIsExpired(false);
    const now = Date.now();
    localStorage.setItem(`quiz_start_${lessonId}`, now.toString());
    setRemainingSeconds(durationMinutes * 60);
  }, [lessonId, durationMinutes]);

  const startExamTimer = useCallback((id: string, timeLimitSeconds: number) => {
    setLessonId(id);
    setDurationMinutes(timeLimitSeconds / 60);
    submitFnRef.current = null; // re-registered by the runner's registerSubmit effect
    draftKeyRef.current = null;
    setIsActive(true);
    setIsStarted(true);
    setIsExpired(false);
    localStorage.setItem(`quiz_start_${id}`, Date.now().toString());
    setRemainingSeconds(timeLimitSeconds);
  }, []);

  const stopTimer = useCallback(() => {
    if (lessonId) {
      localStorage.removeItem(`quiz_start_${lessonId}`);
      if (draftKeyRef.current) {
        localStorage.removeItem(draftKeyRef.current);
      }
    }
    setIsActive(false);
    setIsStarted(false);
    setRemainingSeconds(0);
    setIsExpired(false);
  }, [lessonId]);

  const registerSubmit = useCallback(
    (
      submitFn: (answers?: Record<string, string[]>, force?: boolean) => Promise<void>,
      draftKey?: string | null,
    ) => {
      submitFnRef.current = submitFn;
      draftKeyRef.current = draftKey ?? null;
      // Only auto-trigger when the timer is genuinely active (has a real time limit)
      // AND has already expired (e.g. student came back after time ran out).
      // isActive=false means no time limit or already completed — do NOT auto-submit.
      if (isActive && isStarted && isExpired && submitFnRef.current) {
        setTimeout(() => {
          if (!submitFnRef.current) return;
          let savedAnswers: Record<string, string[]> | undefined = undefined;
          if (draftKeyRef.current) {
            const storedAnswersStr = localStorage.getItem(draftKeyRef.current);
            if (storedAnswersStr) {
              try {
                savedAnswers = JSON.parse(storedAnswersStr);
              } catch (e) {
                console.error(e);
              }
            }
          }
          // force=true → skip client-side validation (submit whatever is answered)
          void submitFnRef.current(savedAnswers, true);
        }, 0);
      }
    },
    [isActive, isStarted, isExpired],
  );

  // Trigger auto-submit when timer reaches 0
  useEffect(() => {
    if (isActive && isStarted && isExpired) {
      if (submitFnRef.current) {
        let savedAnswers: Record<string, string[]> | undefined = undefined;
        if (draftKeyRef.current) {
          const storedAnswersStr = localStorage.getItem(draftKeyRef.current);
          if (storedAnswersStr) {
            try {
              savedAnswers = JSON.parse(storedAnswersStr);
            } catch (e) {
              console.error(e);
            }
          }
        }
        // force=true → skip client-side validation (submit whatever is answered)
        void submitFnRef.current(savedAnswers, true);
      }
    }
  }, [isActive, isStarted, isExpired]);

  // Countdown timer logic
  useEffect(() => {
    if (!isActive || !isStarted || remainingSeconds <= 0) {
      if (isActive && isStarted && remainingSeconds <= 0 && !isExpired) {
        setIsExpired(true);
      }
      return;
    }

    const id = setTimeout(() => {
      setRemainingSeconds((prev) => {
        const next = prev <= 1 ? 0 : prev - 1;
        if (next === 0) {
          setIsExpired(true);
        }
        return next;
      });
    }, 1000);

    return () => clearTimeout(id);
  }, [isActive, isStarted, remainingSeconds, isExpired]);

  return (
    <QuizTimerContext.Provider
      value={{
        isActive,
        isStarted,
        isExpired,
        durationMinutes,
        lessonId,
        initTimer,
        startTimer,
        startExamTimer,
        stopTimer,
        registerSubmit,
      }}
    >
      <QuizTimerSecondsContext.Provider value={remainingSeconds}>
        {children}
      </QuizTimerSecondsContext.Provider>
    </QuizTimerContext.Provider>
  );
}

export function useQuizTimer() {
  const context = useContext(QuizTimerContext);
  if (context === undefined) {
    throw new Error("useQuizTimer must be used within a QuizTimerProvider");
  }
  return context;
}

export function useQuizTimerSeconds() {
  const context = useContext(QuizTimerSecondsContext);
  if (context === undefined) {
    throw new Error("useQuizTimerSeconds must be used within a QuizTimerProvider");
  }
  return context;
}
