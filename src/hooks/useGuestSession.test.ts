import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useGuestSession } from "./useGuestSession";

/**
 * useGuestSession — localStorage-backed guest identity + progress, per course
 * (D-233). Runs in the jsdom (dom) project. Guest Mode persists NOTHING to the
 * server; this hook is the only store of a guest's name/completion/scores.
 */

beforeEach(() => {
  localStorage.clear();
});

describe("useGuestSession", () => {
  it("starts empty", () => {
    const { result } = renderHook(() => useGuestSession("c1"));
    expect(result.current.name).toBeNull();
    expect(result.current.completedLessonIds).toEqual([]);
    expect(result.current.isCompleted("l1")).toBe(false);
    expect(result.current.quizScores).toEqual({});
  });

  it("persists the guest name per course", () => {
    const { result } = renderHook(() => useGuestSession("c1"));
    act(() => result.current.setName("Minh Anh"));
    expect(result.current.name).toBe("Minh Anh");
    expect(localStorage.getItem("guest-name:c1")).toBe("Minh Anh");

    // Isolated per course.
    const other = renderHook(() => useGuestSession("c2"));
    expect(other.result.current.name).toBeNull();
  });

  it("loads an existing name + progress from localStorage", () => {
    localStorage.setItem("guest-name:c1", "Alex");
    localStorage.setItem(
      "guest-progress:c1",
      JSON.stringify({ completedLessonIds: ["l1"], quizScores: { q1: { score: 8, total: 10 } } }),
    );
    const { result } = renderHook(() => useGuestSession("c1"));
    expect(result.current.name).toBe("Alex");
    expect(result.current.isCompleted("l1")).toBe(true);
    expect(result.current.quizScores.q1).toEqual({ score: 8, total: 10 });
  });

  it("marks lessons complete idempotently and persists", () => {
    const { result } = renderHook(() => useGuestSession("c1"));
    act(() => result.current.markCompleted("l1"));
    act(() => result.current.markCompleted("l1"));
    expect(result.current.completedLessonIds).toEqual(["l1"]);
    expect(result.current.isCompleted("l1")).toBe(true);
    const stored = JSON.parse(localStorage.getItem("guest-progress:c1")!);
    expect(stored.completedLessonIds).toEqual(["l1"]);
  });

  it("stores a quiz score and marks that lesson complete", () => {
    const { result } = renderHook(() => useGuestSession("c1"));
    act(() => result.current.setQuizScore("q1", { score: 8, total: 10 }));
    expect(result.current.quizScores.q1).toEqual({ score: 8, total: 10 });
    expect(result.current.isCompleted("q1")).toBe(true);
    const stored = JSON.parse(localStorage.getItem("guest-progress:c1")!);
    expect(stored.quizScores.q1).toEqual({ score: 8, total: 10 });
  });

  it("tolerates corrupt stored progress JSON", () => {
    localStorage.setItem("guest-progress:c1", "{not json");
    const { result } = renderHook(() => useGuestSession("c1"));
    expect(result.current.completedLessonIds).toEqual([]);
    expect(result.current.quizScores).toEqual({});
  });

  it("defaults missing fields when stored progress is partial", () => {
    // Only completedLessonIds present → quizScores falls back to {}.
    localStorage.setItem("guest-progress:c1", JSON.stringify({ completedLessonIds: ["l1"] }));
    const { result } = renderHook(() => useGuestSession("c1"));
    expect(result.current.completedLessonIds).toEqual(["l1"]);
    expect(result.current.quizScores).toEqual({});

    // Only quizScores present → completedLessonIds falls back to [].
    localStorage.setItem(
      "guest-progress:c2",
      JSON.stringify({ quizScores: { q1: { score: 5, total: 10 } } }),
    );
    const other = renderHook(() => useGuestSession("c2"));
    expect(other.result.current.completedLessonIds).toEqual([]);
    expect(other.result.current.quizScores.q1).toEqual({ score: 5, total: 10 });
  });

  it("re-loads name + progress when the courseId changes", () => {
    localStorage.setItem("guest-name:c1", "One");
    localStorage.setItem("guest-name:c2", "Two");
    const { result, rerender } = renderHook(({ id }) => useGuestSession(id), {
      initialProps: { id: "c1" },
    });
    expect(result.current.name).toBe("One");
    rerender({ id: "c2" });
    expect(result.current.name).toBe("Two");
  });
});
