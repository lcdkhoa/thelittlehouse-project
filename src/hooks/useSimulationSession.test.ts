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

describe("useSimulationSession — guest mode (D-233) không đổi hành vi", () => {
  it("starts empty", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "guest"));
    expect(result.current.name).toBeNull();
    expect(result.current.completedLessonIds).toEqual([]);
    expect(result.current.isCompleted("l1")).toBe(false);
    expect(result.current.quizScores).toEqual({});
  });

  it("persists the guest name per course", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "guest"));
    act(() => result.current.setName("Minh Anh"));
    expect(result.current.name).toBe("Minh Anh");
    expect(localStorage.getItem("guest-name:c1")).toBe("Minh Anh");

    // Isolated per course.
    const other = renderHook(() => useSimulationSession("c2", "guest"));
    expect(other.result.current.name).toBeNull();
  });

  it("loads an existing name + progress from localStorage", () => {
    localStorage.setItem("guest-name:c1", "Alex");
    localStorage.setItem(
      "guest-progress:c1",
      JSON.stringify({ completedLessonIds: ["l1"], quizScores: { q1: { score: 8, total: 10 } } }),
    );
    const { result } = renderHook(() => useSimulationSession("c1", "guest"));
    expect(result.current.name).toBe("Alex");
    expect(result.current.isCompleted("l1")).toBe(true);
    expect(result.current.quizScores.q1).toEqual({ score: 8, total: 10 });
  });

  it("marks lessons complete idempotently and persists", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "guest"));
    act(() => result.current.markCompleted("l1"));
    act(() => result.current.markCompleted("l1"));
    expect(result.current.completedLessonIds).toEqual(["l1"]);
    expect(result.current.isCompleted("l1")).toBe(true);
    const stored = JSON.parse(localStorage.getItem("guest-progress:c1")!);
    expect(stored.completedLessonIds).toEqual(["l1"]);
  });

  it("stores a quiz score and marks that lesson complete", () => {
    const { result } = renderHook(() => useSimulationSession("c1", "guest"));
    act(() => result.current.setQuizScore("q1", { score: 8, total: 10 }));
    expect(result.current.quizScores.q1).toEqual({ score: 8, total: 10 });
    expect(result.current.isCompleted("q1")).toBe(true);
    const stored = JSON.parse(localStorage.getItem("guest-progress:c1")!);
    expect(stored.quizScores.q1).toEqual({ score: 8, total: 10 });
  });

  it("tolerates corrupt stored progress JSON", () => {
    localStorage.setItem("guest-progress:c1", "{not json");
    const { result } = renderHook(() => useSimulationSession("c1", "guest"));
    expect(result.current.completedLessonIds).toEqual([]);
    expect(result.current.quizScores).toEqual({});
  });

  it("defaults missing fields when stored progress is partial", () => {
    // Only completedLessonIds present → quizScores falls back to {}.
    localStorage.setItem("guest-progress:c1", JSON.stringify({ completedLessonIds: ["l1"] }));
    const { result } = renderHook(() => useSimulationSession("c1", "guest"));
    expect(result.current.completedLessonIds).toEqual(["l1"]);
    expect(result.current.quizScores).toEqual({});

    // Only quizScores present → completedLessonIds falls back to [].
    localStorage.setItem(
      "guest-progress:c2",
      JSON.stringify({ quizScores: { q1: { score: 5, total: 10 } } }),
    );
    const other = renderHook(() => useSimulationSession("c2", "guest"));
    expect(other.result.current.completedLessonIds).toEqual([]);
    expect(other.result.current.quizScores.q1).toEqual({ score: 5, total: 10 });
  });

  it("re-loads name + progress when the courseId changes", () => {
    localStorage.setItem("guest-name:c1", "One");
    localStorage.setItem("guest-name:c2", "Two");
    const { result, rerender } = renderHook(({ id }) => useSimulationSession(id, "guest"), {
      initialProps: { id: "c1" },
    });
    expect(result.current.name).toBe("One");
    rerender({ id: "c2" });
    expect(result.current.name).toBe("Two");
  });
});

// ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────────
describe("useSimulationSession — chế độ mô phỏng (D-349)", () => {
  it("giữ NGUYÊN namespace guest-* và tách hẳn namespace sim-*", () => {
    const guest = renderHook(() => useSimulationSession("c1", "guest"));
    act(() => guest.result.current.markCompleted("l1"));
    expect(localStorage.getItem("guest-progress:c1")).toContain("l1");
    expect(localStorage.getItem("sim-progress:c1")).toBeNull();

    localStorage.clear();

    const sim = renderHook(() => useSimulationSession("c1", "simulate"));
    act(() => sim.result.current.markCompleted("l1"));
    expect(localStorage.getItem("sim-progress:c1")).toContain("l1");
    expect(localStorage.getItem("guest-progress:c1")).toBeNull();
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

  it("đọc được blob CŨ của khách (thiếu hai trường mới) mà không vỡ", () => {
    localStorage.setItem(
      "guest-progress:c1",
      JSON.stringify({ completedLessonIds: ["l1"], quizScores: {} }),
    );
    const { result } = renderHook(() => useSimulationSession("c1", "guest"));
    expect(result.current.quizAttemptsUsed).toEqual({});
    expect(result.current.audioPlaysUsed).toEqual({});
    expect(result.current.isCompleted("l1")).toBe(true);
  });

  it("khách học thử hoàn thành bài ⇒ không có khoá guest-progress:<courseId>; khách share ⇒ vẫn có (D-444 M2)", () => {
    // Khách share: dùng mode "guest"
    const shareGuest = renderHook(() => useSimulationSession("c-share", "guest"));
    act(() => shareGuest.result.current.markCompleted("l-share"));
    expect(localStorage.getItem("guest-progress:c-share")).toContain("l-share");
    expect(localStorage.getItem("trial-progress:c-share")).toBeNull();

    // Khách học thử: dùng mode "trial"
    const trialGuest = renderHook(() => useSimulationSession("c-trial", "trial"));
    act(() => trialGuest.result.current.markCompleted("l-trial"));
    expect(localStorage.getItem("guest-progress:c-trial")).toBeNull();
    expect(localStorage.getItem("trial-progress:c-trial")).toContain("l-trial");
  });
});
