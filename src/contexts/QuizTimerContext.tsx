"use client";

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";

export interface QuizTimerContextType {
  isActive: boolean;
  isStarted: boolean;
  remainingSeconds: number;
  durationMinutes: number | null;
  lessonId: string | null;
  initTimer: (lessonId: string, durationMinutes: number, isCompleted: boolean) => void;
  startTimer: () => void;
  stopTimer: () => void;
  registerSubmit: (submitFn: (answers?: Record<string, string[]>) => Promise<void>) => void;
}

const QuizTimerContext = createContext<QuizTimerContextType | undefined>(undefined);

export function QuizTimerProvider({ children }: { children: React.ReactNode }) {
  const [isActive, setIsActive] = useState(false);
  const [isStarted, setIsStarted] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const submitFnRef = useRef<((answers?: Record<string, string[]>) => Promise<void>) | null>(null);

  const initTimer = useCallback((id: string, duration: number, isCompleted: boolean) => {
    setLessonId(id);
    setDurationMinutes(duration);
    submitFnRef.current = null; // Reset submit ref on init

    if (isCompleted) {
      setIsActive(false);
      setIsStarted(true);
      setRemainingSeconds(0);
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
      } else {
        setIsStarted(true);
        setRemainingSeconds(0);
        // Time expired while away. When submit is registered, it will auto-trigger
      }
    } else {
      setIsStarted(false);
      setRemainingSeconds(duration * 60);
    }
  }, []);

  const startTimer = useCallback(() => {
    if (!lessonId || !durationMinutes) return;
    setIsStarted(true);
    const now = Date.now();
    localStorage.setItem(`quiz_start_${lessonId}`, now.toString());
    setRemainingSeconds(durationMinutes * 60);
  }, [lessonId, durationMinutes]);

  const stopTimer = useCallback(() => {
    if (lessonId) {
      localStorage.removeItem(`quiz_start_${lessonId}`);
      localStorage.removeItem(`quiz_answers_${lessonId}`);
    }
    setIsActive(false);
    setIsStarted(false);
    setRemainingSeconds(0);
  }, [lessonId]);

  const registerSubmit = useCallback((submitFn: (answers?: Record<string, string[]>) => Promise<void>) => {
    submitFnRef.current = submitFn;
    // If timer already expired, trigger immediately (deferred to prevent render phase state updates)
    if (isStarted && remainingSeconds <= 0 && submitFnRef.current) {
      setTimeout(() => {
        if (!submitFnRef.current) return;
        let savedAnswers: Record<string, string[]> | undefined = undefined;
        if (lessonId) {
          const storedAnswersStr = localStorage.getItem(`quiz_answers_${lessonId}`);
          if (storedAnswersStr) {
            try {
              savedAnswers = JSON.parse(storedAnswersStr);
            } catch (e) {
              console.error(e);
            }
          }
        }
        void submitFnRef.current(savedAnswers);
      }, 0);
    }
  }, [isStarted, remainingSeconds, lessonId]);

  // Trigger auto-submit when timer reaches 0
  useEffect(() => {
    if (isActive && isStarted && remainingSeconds <= 0) {
      if (submitFnRef.current) {
        let savedAnswers: Record<string, string[]> | undefined = undefined;
        if (lessonId) {
          const storedAnswersStr = localStorage.getItem(`quiz_answers_${lessonId}`);
          if (storedAnswersStr) {
            try {
              savedAnswers = JSON.parse(storedAnswersStr);
            } catch (e) {
              console.error(e);
            }
          }
        }
        void submitFnRef.current(savedAnswers);
      }
    }
  }, [isActive, isStarted, remainingSeconds, lessonId]);

  // Countdown timer logic
  useEffect(() => {
    if (!isActive || !isStarted || remainingSeconds <= 0) return;

    const id = setTimeout(() => {
      setRemainingSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => clearTimeout(id);
  }, [isActive, isStarted, remainingSeconds]);

  return (
    <QuizTimerContext.Provider
      value={{
        isActive,
        isStarted,
        remainingSeconds,
        durationMinutes,
        lessonId,
        initTimer,
        startTimer,
        stopTimer,
        registerSubmit,
      }}
    >
      {children}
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
