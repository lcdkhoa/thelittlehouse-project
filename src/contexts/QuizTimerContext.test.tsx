import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuizTimerProvider, useQuizTimer, useQuizTimerSeconds } from "./QuizTimerContext";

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

  it("initTimer with duration 0 is inactive and expired", () => {
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.initTimer("l0", 0, false));
    expect(result.current.isActive).toBe(false);
    expect(result.current.isExpired).toBe(true);
  });

  it("startTimer is a no-op before initTimer", () => {
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.startTimer());
    expect(result.current.isStarted).toBe(false);
  });

  it("resumes with remaining time when the stored start is within the window", () => {
    localStorage.setItem("quiz_start_l7", String(Date.now() - 60_000)); // 1 min ago
    const { result } = renderHook(
      () => ({ timer: useQuizTimer(), seconds: useQuizTimerSeconds() }),
      { wrapper },
    );
    act(() => result.current.timer.initTimer("l7", 5, false)); // 300s − ~60 elapsed
    expect(result.current.timer.isStarted).toBe(true);
    expect(result.current.timer.isExpired).toBe(false);
    expect(result.current.seconds).toBe(240);
  });

  it("counts down one tick after starting", () => {
    const { result } = renderHook(
      () => ({ timer: useQuizTimer(), seconds: useQuizTimerSeconds() }),
      { wrapper },
    );
    act(() => result.current.timer.initTimer("l8", 1, false)); // 60s
    act(() => result.current.timer.startTimer());
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.seconds).toBe(59);
  });

  it("auto-submits saved answers when resuming already-expired then registering", () => {
    const submit = vi.fn(async () => {});
    localStorage.setItem("quiz_start_l9", String(Date.now() - 20 * 60_000));
    localStorage.setItem("quiz_answers_l9", JSON.stringify({ q1: ["a"] }));
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.initTimer("l9", 5, false)); // resumes expired
    act(() => {
      result.current.registerSubmit(submit);
      vi.runOnlyPendingTimers();
    });
    expect(submit).toHaveBeenCalledWith({ q1: ["a"] }, true);
  });

  it("auto-submits immediately when a submit is registered after expiry (register path)", () => {
    const submit = vi.fn(async () => {});
    localStorage.setItem("quiz_start_l10", String(Date.now() - 20 * 60_000)); // already up
    const { result } = renderHook(() => useQuizTimer(), { wrapper });
    act(() => result.current.initTimer("l10", 5, false));
    act(() => {
      result.current.registerSubmit(submit);
      vi.runOnlyPendingTimers(); // the setTimeout(…, 0) inside registerSubmit
    });
    expect(submit).toHaveBeenCalledWith(undefined, true);
  });

  // startExamTimer (exam attempts): arm + start atomically with the server's exact
  // second budget. This is the ONE path an exam attempt uses — the student must see
  // the same header countdown a teacher preview does, never a separate in-body clock.
  it("startExamTimer arms and starts the countdown in one commit", () => {
    const { result } = renderHook(
      () => ({ timer: useQuizTimer(), seconds: useQuizTimerSeconds() }),
      { wrapper },
    );
    act(() => result.current.timer.startExamTimer("lex", 90)); // 90s exam
    expect(result.current.timer.isActive).toBe(true);
    expect(result.current.timer.isStarted).toBe(true);
    expect(result.current.timer.isExpired).toBe(false);
    // Exact seconds preserved (1.5 min → 90s), not rounded to whole minutes.
    expect(result.current.seconds).toBe(90);
    expect(result.current.timer.durationMinutes).toBe(1.5);
    expect(localStorage.getItem("quiz_start_lex")).not.toBeNull();
  });

  it("startExamTimer countdown ticks and auto-submits on expiry", () => {
    const submit = vi.fn(async () => {});
    const { result } = renderHook(
      () => ({ timer: useQuizTimer(), seconds: useQuizTimerSeconds() }),
      { wrapper },
    );
    act(() => result.current.timer.startExamTimer("lex2", 2)); // 2s exam
    act(() => result.current.timer.registerSubmit(submit));
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.seconds).toBe(1);
    // Drive to zero → the context's own expiry effect fires the registered submit.
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.timer.isExpired).toBe(true);
    expect(submit).toHaveBeenCalledWith(undefined, true);
  });
});
