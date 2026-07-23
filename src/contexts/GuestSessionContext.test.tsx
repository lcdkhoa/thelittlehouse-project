import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { GuestSessionProvider, useGuestSessionContext } from "./GuestSessionContext";

function wrapper(isGuest: boolean) {
  return ({ children }: { children: React.ReactNode }) => (
    <GuestSessionProvider courseId="c1" isGuest={isGuest}>
      {children}
    </GuestSessionProvider>
  );
}

beforeEach(() => localStorage.clear());

describe("GuestSessionProvider (D-237)", () => {
  it("returns null outside a provider so consumers can no-op", () => {
    const { result } = renderHook(() => useGuestSessionContext());
    expect(result.current).toBeNull();
  });

  it("exposes the guest session and flags isGuest", async () => {
    const { result } = renderHook(() => useGuestSessionContext(), { wrapper: wrapper(true) });
    expect(result.current?.isGuest).toBe(true);
    await waitFor(() => expect(result.current?.hydrated).toBe(true));
    expect(result.current?.name).toBeNull();
  });

  it("persists a completion to localStorage and reflects it in the context", async () => {
    const { result } = renderHook(() => useGuestSessionContext(), { wrapper: wrapper(true) });
    await waitFor(() => expect(result.current?.hydrated).toBe(true));
    act(() => result.current?.markCompleted("lesson-9"));
    expect(result.current?.isCompleted("lesson-9")).toBe(true);
    const stored = JSON.parse(localStorage.getItem("guest-progress:c1")!);
    expect(stored.completedLessonIds).toContain("lesson-9");
  });

  it("carries isGuest=false through for a real user", () => {
    const { result } = renderHook(() => useGuestSessionContext(), { wrapper: wrapper(false) });
    expect(result.current?.isGuest).toBe(false);
  });
});
