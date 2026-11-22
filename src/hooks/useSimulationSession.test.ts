import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useSimulationSession } from "./useSimulationSession";

/**
 * useSimulationSession — kho localStorage cho phiên học ephemeral, theo khóa.
 * Chạy ở project jsdom (dom). Cả khách vào bằng link (D-233) lẫn giáo viên đang
 * mô phỏng (D-349) đều KHÔNG ghi gì lên server; hook này là nơi duy nhất giữ
 * tên / tiến độ / điểm / lượt làm / lượt nghe của họ.
 *
 * Khối đầu là bộ test guest CHÉP NGUYÊN từ useGuestSession.test.ts — chúng phải
 * xanh y hệt, đó là bằng chứng namespace `guest-*` không bị đổi.
 */

beforeEach(() => {
  localStorage.clear();
});

// ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────────
describe("useSimulationSession — chế độ mô phỏng (D-349)", () => {
  it("ghi vào namespace sim-* khi mode simulate", () => {
    const sim = renderHook(() => useSimulationSession("c1", "simulate"));
    act(() => sim.result.current.markCompleted("l1"));
    expect(localStorage.getItem("sim-progress:c1")).toContain("l1");
  });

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

  it("reset() xoá tiến độ, lượt làm và lượt nghe — nhưng GIỮ tên", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "simulate"));
    act(() => {
      result.current.setName("Cô Lan");
      result.current.markCompleted("l1");
      result.current.noteQuizAttempt("l1");
      result.current.notePlay("q1");
    });

    act(() => result.current.reset());

    expect(result.current.completedLessonIds).toEqual([]);
    expect(result.current.quizAttemptsUsed).toEqual({});
    expect(result.current.audioPlaysUsed).toEqual({});
    expect(localStorage.getItem("sim-progress:c1")).toBeNull();
    expect(result.current.name).toBe("Cô Lan");
  });
});
