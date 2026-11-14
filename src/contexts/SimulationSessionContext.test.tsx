import { act, renderHook, waitFor } from "@testing-library/react";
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

  it("exposes the guest session and flags isGuest", async () => {
    const { result } = renderHook(() => useSimulationSessionContext(), {
      wrapper: wrapper("guest"),
    });
    expect(result.current?.isGuest).toBe(true);
    expect(result.current?.mode).toBe("guest");
    await waitFor(() => expect(result.current?.hydrated).toBe(true));
    expect(result.current?.name).toBeNull();
  });

  it("persists a completion to localStorage and reflects it in the context", async () => {
    const { result } = renderHook(() => useSimulationSessionContext(), {
      wrapper: wrapper("guest"),
    });
    await waitFor(() => expect(result.current?.hydrated).toBe(true));
    act(() => result.current?.markCompleted("lesson-9"));
    expect(result.current?.isCompleted("lesson-9")).toBe(true);
    const stored = JSON.parse(localStorage.getItem("guest-progress:c1")!);
    expect(stored.completedLessonIds).toContain("lesson-9");
  });

  it("carries isGuest=false through for a real user", () => {
    const { result } = renderHook(() => useSimulationSessionContext(), { wrapper: wrapper(null) });
    expect(result.current?.isGuest).toBe(false);
    expect(result.current?.mode).toBeNull();
  });

  // ── D-349 ──────────────────────────────────────────────────────────────────
  it('chế độ "simulate" KHÔNG phải khách, và ghi vào namespace sim-*', async () => {
    const { result } = renderHook(() => useSimulationSessionContext(), {
      wrapper: wrapper("simulate"),
    });
    expect(result.current?.mode).toBe("simulate");
    expect(result.current?.isGuest).toBe(false);
    await waitFor(() => expect(result.current?.hydrated).toBe(true));

    act(() => result.current?.markCompleted("lesson-9"));
    expect(JSON.parse(localStorage.getItem("sim-progress:c1")!).completedLessonIds).toContain(
      "lesson-9",
    );
    expect(localStorage.getItem("guest-progress:c1")).toBeNull();
  });

  it("người dùng THẬT (mode null) vẫn dựng phiên nhưng không ai đọc — số hook không đổi", async () => {
    const { result } = renderHook(() => useSimulationSessionContext(), { wrapper: wrapper(null) });
    await waitFor(() => expect(result.current?.hydrated).toBe(true));
    expect(result.current?.completedLessonIds).toEqual([]);
  });

  it("khách học thử hoàn thành bài ⇒ không có khoá guest-progress:<courseId>; khách share ⇒ vẫn có (D-444 M2)", async () => {
    // Khách share: ghi vào guest-progress:c1
    const { result: shareResult } = renderHook(() => useSimulationSessionContext(), {
      wrapper: wrapper("guest"),
    });
    await waitFor(() => expect(shareResult.current?.hydrated).toBe(true));
    act(() => shareResult.current?.markCompleted("lesson-share"));
    expect(localStorage.getItem("guest-progress:c1")).toContain("lesson-share");

    // Khách học thử: ghi vào trial-progress:c2, KHÔNG bao giờ ghi guest-progress:c2
    const { result: trialResult } = renderHook(() => useSimulationSessionContext(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <SimulationSessionProvider courseId="c2" mode="trial">
          {children}
        </SimulationSessionProvider>
      ),
    });
    await waitFor(() => expect(trialResult.current?.hydrated).toBe(true));
    act(() => trialResult.current?.markCompleted("lesson-trial"));
    expect(localStorage.getItem("guest-progress:c2")).toBeNull();
    expect(localStorage.getItem("trial-progress:c2")).toContain("lesson-trial");
  });
});
