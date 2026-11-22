import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { SimulationMode } from "@/hooks/useSimulationSession";
import { SimulationSessionProvider, useSimulationSessionContext } from "./SimulationSessionContext";

function wrapper(mode: SimulationMode | null) {
  return ({ children }: { children: React.ReactNode }) => (
    <SimulationSessionProvider courseId="c1" mode={mode}>
      {children}
    </SimulationSessionProvider>
  );
}

beforeEach(() => localStorage.clear());

describe("SimulationSessionProvider (D-237, mở rộng D-349)", () => {
  it("returns null outside a provider so consumers can no-op", () => {
    const { result } = renderHook(() => useSimulationSessionContext());
    expect(result.current).toBeNull();
  });

  it("carries mode=null through for a real user", () => {
    const { result } = renderHook(() => useSimulationSessionContext(), { wrapper: wrapper(null) });
    expect(result.current?.mode).toBeNull();
  });

  // ── D-349 ──────────────────────────────────────────────────────────────────
  it('chế độ "simulate" ghi vào namespace sim-*', () => {
    const { result } = renderHook(() => useSimulationSessionContext(), {
      wrapper: wrapper("simulate"),
    });
    expect(result.current?.mode).toBe("simulate");

    act(() => result.current?.noteQuizAttempt("lesson-9"));
    expect(JSON.parse(localStorage.getItem("sim-progress:c1")!).quizAttemptsUsed).toEqual({
      "lesson-9": 1,
    });
    expect(localStorage.getItem("guest-progress:c1")).toBeNull();
  });

  it("người dùng THẬT (mode null) vẫn dựng phiên nhưng không ai đọc — số hook không đổi", () => {
    const { result } = renderHook(() => useSimulationSessionContext(), { wrapper: wrapper(null) });
    expect(result.current?.completedLessonIds).toEqual([]);
    expect(result.current?.quizAttemptsUsed).toEqual({});
  });
});
