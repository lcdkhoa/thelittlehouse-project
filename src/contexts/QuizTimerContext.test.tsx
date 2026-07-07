import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  QuizTimerProvider,
  useQuizTimer,
  useQuizTimerSeconds,
} from "./QuizTimerContext";

/**
 * QuizTimerContext — exam countdown with localStorage-backed resume + auto-submit
 * on expiry. Uses fake timers to drive the countdown deterministically.
 */

const wrapper = ({ children }: { children: ReactNode }) => (
  <QuizTimerProvider>{children}</QuizTimerProvider>
);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-07T10:00:00"));
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("QuizTimerContext", () => {
  it("throws when the hooks are used outside a provider", () => {
    expect(() => renderHook(() => useQuizTimer())).toThrow(/within a QuizTimerProvider/);
    expect(() => renderHook(() => useQuizTimerSeconds())).toThrow(/within a QuizTimerProvider/);
  });

  it("initTimer with a completed quiz marks it expired and not active", () => {
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.initTimer("l1", 10, true));
    expect(result.current.isActive).toBe(false);
    expect(result.current.isExpired).toBe(true);
    expect(result.current.lessonId).toBe("l1");
    expect(result.current.durationMinutes).toBe(10);
  });

  it("initTimer with no stored start is active but not yet started", () => {
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.initTimer("l2", 5, false));
    expect(result.current.isActive).toBe(true);
    expect(result.current.isStarted).toBe(false);
    expect(result.current.isExpired).toBe(false);
  });

  it("startTimer starts the countdown and persists the start time", () => {
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.initTimer("l3", 5, false));
    act(() => result.current.startTimer());
    expect(result.current.isStarted).toBe(true);
    expect(localStorage.getItem("quiz_start_l3")).not.toBeNull();
  });

  it("resumes as expired when the stored start is already past the limit", () => {
    // Started 20 minutes ago on a 5-minute quiz → time is up.
    localStorage.setItem("quiz_start_l4", String(Date.now() - 20 * 60_000));
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.initTimer("l4", 5, false));
    expect(result.current.isStarted).toBe(true);
    expect(result.current.isExpired).toBe(true);
  });

  it("stopTimer clears state and the stored keys", () => {
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.initTimer("l5", 5, false));
    act(() => result.current.startTimer());
    act(() => result.current.stopTimer());
    expect(result.current.isActive).toBe(false);
    expect(result.current.isStarted).toBe(false);
    expect(localStorage.getItem("quiz_start_l5")).toBeNull();
  });

  it("exposes remaining seconds via useQuizTimerSeconds", () => {
    const { result } = renderHook(
      () => ({ timer: useQuizTimer(), seconds: useQuizTimerSeconds() }),
      { wrapper },
    );
    act(() => result.current.timer.initTimer("l6", 2, false));
    act(() => result.current.timer.startTimer());
    // 2 minutes = 120 seconds on start.
    expect(result.current.seconds).toBe(120);
  });
});
