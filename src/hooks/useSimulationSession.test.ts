import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prefix, useSimulationSession } from "./useSimulationSession";

/**
 * useSimulationSession — kho localStorage cho phiên học ephemeral, theo khóa.
 * Chạy ở project jsdom (dom). Giáo viên đang mô phỏng (D-349) KHÔNG ghi gì
 * lên server; hook này là nơi duy nhất giữ tiến độ / lượt làm / lượt nghe của họ.
 */

beforeEach(() => {
  localStorage.clear();
});

describe("prefix", () => {
  it('luôn trả về "sim"', () => {
    expect(prefix()).toBe("sim");
  });
});

// ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────────
describe("useSimulationSession — chế độ mô phỏng (D-349)", () => {
  it("đếm lượt làm quiz theo từng bài", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
    act(() => result.current.noteQuizAttempt("l1"));
    act(() => result.current.noteQuizAttempt("l1"));
    act(() => result.current.noteQuizAttempt("l2"));
    expect(result.current.quizAttemptsUsed).toEqual({ l1: 2, l2: 1 });
  });

  it("đếm lượt nghe audio theo từng câu hỏi", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
    act(() => result.current.notePlay("q1"));
    act(() => result.current.notePlay("q1"));
    act(() => result.current.notePlay("q2"));
    expect(result.current.audioPlaysUsed).toEqual({ q1: 2, q2: 1 });
  });

  it("ghi lượt làm và lượt nghe xuống localStorage để sống qua điều hướng giữa các bài", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
    act(() => result.current.noteQuizAttempt("l1"));
    act(() => result.current.notePlay("q1"));

    const stored = JSON.parse(localStorage.getItem("sim-progress:c1")!);
    expect(stored.quizAttemptsUsed).toEqual({ l1: 1 });
    expect(stored.audioPlaysUsed).toEqual({ q1: 1 });
  });

  it("reset() xoá tiến độ, lượt làm và lượt nghe", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
    act(() => {
      result.current.noteQuizAttempt("l1");
      result.current.notePlay("q1");
    });

    act(() => result.current.reset());

    expect(result.current.completedLessonIds).toEqual([]);
    expect(result.current.quizAttemptsUsed).toEqual({});
    expect(result.current.audioPlaysUsed).toEqual({});
    expect(localStorage.getItem("sim-progress:c1")).toBeNull();
  });

  it("tolerates corrupt stored progress JSON", () => {
    localStorage.setItem("sim-progress:c1", "{not json");
    const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
    expect(result.current.completedLessonIds).toEqual([]);
    expect(result.current.quizAttemptsUsed).toEqual({});
    expect(result.current.audioPlaysUsed).toEqual({});
  });

  it("defaults missing fields when stored progress is partial", () => {
    localStorage.setItem("sim-progress:c1", JSON.stringify({ completedLessonIds: ["l1"] }));
    const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
    expect(result.current.completedLessonIds).toEqual(["l1"]);
    expect(result.current.quizAttemptsUsed).toEqual({});
    expect(result.current.audioPlaysUsed).toEqual({});

    localStorage.setItem("sim-progress:c2", JSON.stringify({ quizAttemptsUsed: { q1: 3 } }));
    const other = renderHook(() => useSimulationSession("c2", "simulate"));
    expect(other.result.current.completedLessonIds).toEqual([]);
    expect(other.result.current.quizAttemptsUsed).toEqual({ q1: 3 });
    expect(other.result.current.audioPlaysUsed).toEqual({});
  });

  it("re-loads progress when courseId changes", () => {
    localStorage.setItem("sim-progress:c1", JSON.stringify({ quizAttemptsUsed: { l1: 1 } }));
    localStorage.setItem("sim-progress:c2", JSON.stringify({ quizAttemptsUsed: { l2: 2 } }));
    const { result, rerender } = renderHook(({ id }) => useSimulationSession(id, "simulate"), {
      initialProps: { id: "c1" },
    });
    expect(result.current.quizAttemptsUsed).toEqual({ l1: 1 });
    rerender({ id: "c2" });
    expect(result.current.quizAttemptsUsed).toEqual({ l2: 2 });
  });

  it("bỏ qua lỗi khi localStorage ném exception (writeProgress / reset)", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
    const spySet = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage quota exceeded");
    });
    act(() => result.current.noteQuizAttempt("l1"));
    spySet.mockRestore();

    const spyRemove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    act(() => result.current.reset());
    spyRemove.mockRestore();
  });
});
