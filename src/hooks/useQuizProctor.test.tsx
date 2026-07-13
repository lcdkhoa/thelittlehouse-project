import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useQuizProctor } from "./useQuizProctor";

const policy = {
  enabled: true as const,
  awayGraceSeconds: 90,
  pledgeText: "Đã hiểu và không vi phạm",
};
const args = { policy, studentName: "Nguyễn Văn A", studentEmail: "a@example.com" };

/** Drive the Page Visibility API the way a browser would. */
function setHidden(hidden: boolean) {
  Object.defineProperty(document, "visibilityState", {
    value: hidden ? "hidden" : "visible",
    configurable: true,
  });
  Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  setHidden(false);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useQuizProctor", () => {
  it("does nothing when the course is not proctored", () => {
    const { result } = renderHook(() => useQuizProctor({ ...args, policy: null }));
    act(() => setHidden(true));
    act(() => {
      vi.advanceTimersByTime(200_000);
    });
    act(() => setHidden(false));

    expect(result.current.pledgeRequired).toBe(false);
    expect(result.current.collect().integrity.awayCount).toBe(0);
  });

  it("records a short absence without firing the pledge", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => setHidden(true));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    act(() => setHidden(false));

    expect(result.current.pledgeRequired).toBe(false);
    const { integrity } = result.current.collect();
    expect(integrity.awayCount).toBe(1);
    expect(integrity.awayTotalMs).toBeGreaterThanOrEqual(30_000);
    expect(integrity.pledgeCount).toBe(0);
  });

  it("fires the pledge after an absence longer than the grace threshold", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => setHidden(true));
    act(() => {
      vi.advanceTimersByTime(95_000);
    });
    act(() => setHidden(false));

    expect(result.current.pledgeRequired).toBe(true);
    expect(result.current.collect().integrity.pledgeCount).toBe(1);
  });

  it("only clears the pledge on an exact match", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => setHidden(true));
    act(() => {
      vi.advanceTimersByTime(95_000);
    });
    act(() => setHidden(false));

    act(() => {
      expect(result.current.submitPledge("sai rồi")).toBe(false);
    });
    expect(result.current.pledgeRequired).toBe(true);

    act(() => {
      expect(result.current.submitPledge("  Đã hiểu và không vi phạm  ")).toBe(true);
    });
    expect(result.current.pledgeRequired).toBe(false);
  });

  it("does not advance per-question time while the tab is hidden", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => result.current.setActiveQuestion("q1"));
    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    act(() => setHidden(true));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    act(() => setHidden(false));

    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    act(() => result.current.setActiveQuestion(null));

    const { questionTimes } = result.current.collect();
    // ~15s of visible time, never the 60s spent hidden.
    expect(questionTimes.q1).toBeGreaterThanOrEqual(15_000);
    expect(questionTimes.q1).toBeLessThan(20_000);
  });

  it("accumulates time across revisits to the same question", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => result.current.setActiveQuestion("q1"));
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    act(() => result.current.setActiveQuestion("q2"));
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    act(() => result.current.setActiveQuestion("q1"));
    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    act(() => result.current.setActiveQuestion(null));

    const { questionTimes } = result.current.collect();
    expect(questionTimes.q1).toBeGreaterThanOrEqual(9_000);
    expect(questionTimes.q2).toBeGreaterThanOrEqual(3_000);
  });
});
