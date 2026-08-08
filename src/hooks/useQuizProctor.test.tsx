import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useQuizProctor, type UseQuizProctor } from "./useQuizProctor";

const policy = {
  enabled: true as const,
  awayGraceSeconds: 90,
  pledgeText: "Đã hiểu và không vi phạm",
};
const args = {
  policy,
  studentName: "Nguyễn Văn A",
  studentEmail: "a@example.com",
  active: true,
};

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

  // ── Armed only while an attempt is actually running (bug fix) ──
  // The pledge used to fire on the start gate, before the learner had opened the
  // quiz at all, and the away counters polluted the integrity report with time
  // spent before the attempt existed.
  describe("only armed while the attempt is active", () => {
    it("records nothing and never fires the pledge before the learner starts", () => {
      const { result } = renderHook(() => useQuizProctor({ ...args, active: false }));
      act(() => setHidden(true));
      act(() => {
        vi.advanceTimersByTime(200_000);
      });
      act(() => setHidden(false));

      expect(result.current.pledgeRequired).toBe(false);
      const { integrity } = result.current.collect();
      expect(integrity.awayCount).toBe(0);
      expect(integrity.awayTotalMs).toBe(0);
      expect(integrity.awayEvents).toEqual([]);
      expect(integrity.pledgeCount).toBe(0);
    });

    it("starts recording once the learner starts the attempt", () => {
      const { result, rerender } = renderHook(
        ({ active }: { active: boolean }) => useQuizProctor({ ...args, active }),
        { initialProps: { active: false } },
      );
      // Away on the start gate — must leave no trace.
      act(() => setHidden(true));
      act(() => {
        vi.advanceTimersByTime(200_000);
      });
      act(() => setHidden(false));
      expect(result.current.collect().integrity.awayCount).toBe(0);

      rerender({ active: true });
      act(() => setHidden(true));
      act(() => {
        vi.advanceTimersByTime(95_000);
      });
      act(() => setHidden(false));

      expect(result.current.pledgeRequired).toBe(true);
      expect(result.current.collect().integrity.awayCount).toBe(1);
    });

    it("stops recording once the attempt is over (result on screen)", () => {
      const { result, rerender } = renderHook(
        ({ active }: { active: boolean }) => useQuizProctor({ ...args, active }),
        { initialProps: { active: true } },
      );
      rerender({ active: false });

      act(() => setHidden(true));
      act(() => {
        vi.advanceTimersByTime(200_000);
      });
      act(() => setHidden(false));

      expect(result.current.pledgeRequired).toBe(false);
      expect(result.current.collect().integrity.awayCount).toBe(0);
    });

    it("starts every attempt from a clean report (retake does not inherit)", () => {
      // The runner keeps this hook mounted across a retake — only `result` and
      // `started` reset. Without an explicit wipe, attempt #2 would submit
      // attempt #1's absences, copies and per-question times as its own.
      const { result, rerender } = renderHook(
        ({ active }: { active: boolean }) => useQuizProctor({ ...args, active }),
        { initialProps: { active: true } },
      );
      act(() => result.current.setActiveQuestion("q1"));
      act(() => setHidden(true));
      act(() => {
        vi.advanceTimersByTime(95_000);
      });
      act(() => setHidden(false));
      const first = result.current.collect();
      expect(first.integrity.awayCount).toBe(1);
      expect(first.integrity.pledgeCount).toBe(1);

      // Submitted → retake → started again.
      rerender({ active: false });
      rerender({ active: true });

      const second = result.current.collect();
      expect(second.integrity.awayCount).toBe(0);
      expect(second.integrity.awayTotalMs).toBe(0);
      expect(second.integrity.awayEvents).toEqual([]);
      expect(second.integrity.pledgeCount).toBe(0);
      expect(second.integrity.copyCount).toBe(0);
      expect(second.integrity.pasteCount).toBe(0);
      expect(second.questionTimes).toEqual({});
    });

    it("drops an absence that was still open when the attempt ended", () => {
      // Hidden while active, back only after deactivation: the pending `hiddenAt`
      // must be discarded, or re-arming later would bill the whole gap as one
      // enormous absence.
      const { result, rerender } = renderHook(
        ({ active }: { active: boolean }) => useQuizProctor({ ...args, active }),
        { initialProps: { active: true } },
      );
      act(() => setHidden(true));
      rerender({ active: false });
      act(() => {
        vi.advanceTimersByTime(200_000);
      });
      act(() => setHidden(false));
      rerender({ active: true });
      act(() => setHidden(false));

      expect(result.current.pledgeRequired).toBe(false);
      expect(result.current.collect().integrity.awayCount).toBe(0);
    });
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

  it("ignores a visibility event with no preceding hidden phase (startedAt null)", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    // Already visible from beforeEach; firing another "became visible" event
    // without ever having gone hidden must not record a bogus absence.
    act(() => setHidden(false));
    expect(result.current.collect().integrity.awayCount).toBe(0);
  });

  it("submitPledge is a no-op success when the course isn't proctored", () => {
    const { result } = renderHook(() => useQuizProctor({ ...args, policy: null }));
    expect(result.current.submitPledge("whatever")).toBe(true);
  });

  it("resumes the question clock after a successful pledge on an active question", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => result.current.setActiveQuestion("q1"));
    act(() => setHidden(true));
    act(() => {
      vi.advanceTimersByTime(95_000);
    });
    act(() => setHidden(false));
    expect(result.current.pledgeRequired).toBe(true);

    act(() => {
      expect(result.current.submitPledge(policy.pledgeText)).toBe(true);
    });
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    act(() => result.current.setActiveQuestion(null));

    expect(result.current.collect().questionTimes.q1).toBeGreaterThanOrEqual(5_000);
  });

  it("keeps the per-question clock running across repeated collect() calls while visible", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => result.current.setActiveQuestion("q1"));
    act(() => {
      vi.advanceTimersByTime(5_000);
    });

    const first = result.current.collect().questionTimes.q1;
    expect(first).toBeGreaterThanOrEqual(5_000);

    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    const second = result.current.collect().questionTimes.q1;
    expect(second).toBeGreaterThanOrEqual((first ?? 0) + 3_000);
  });

  it("does not re-arm the clock via collect() while the tab is hidden", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => result.current.setActiveQuestion("q1"));
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    act(() => setHidden(true));

    const before = result.current.collect().questionTimes.q1;
    act(() => {
      vi.advanceTimersByTime(50_000);
    });
    const after = result.current.collect().questionTimes.q1;
    expect(after).toBe(before);
  });

  it("does not re-arm the clock via collect() while the pledge overlay is blocking", () => {
    const { result } = renderHook(() => useQuizProctor(args));
    act(() => result.current.setActiveQuestion("q1"));
    act(() => setHidden(true));
    act(() => {
      vi.advanceTimersByTime(95_000);
    });
    act(() => setHidden(false));
    expect(result.current.pledgeRequired).toBe(true);

    const before = result.current.collect().questionTimes.q1;
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    const after = result.current.collect().questionTimes.q1;
    expect(after).toBe(before);
  });

  describe("clipboard guard (copy/cut poisoning + paste count)", () => {
    /** Mounts the hook against a real container element so the copy/cut/paste
     * listeners (attached to containerRef.current) actually get wired up. */
    function ProctorHarness({
      apiRef,
      policyArg,
      activeArg = true,
    }: {
      apiRef: { current: UseQuizProctor | null };
      policyArg: typeof policy | null;
      activeArg?: boolean;
    }) {
      const proctor = useQuizProctor({ ...args, policy: policyArg, active: activeArg });
      apiRef.current = proctor;
      return <div data-testid="container" ref={proctor.containerRef} />;
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("does not poison the clipboard when there is no text selection", () => {
      vi.spyOn(window, "getSelection").mockReturnValue({ toString: () => "" } as Selection);
      const apiRef: { current: UseQuizProctor | null } = { current: null };
      render(<ProctorHarness apiRef={apiRef} policyArg={policy} />);
      fireEvent.copy(screen.getByTestId("container"));
      expect(apiRef.current?.collect().integrity.copyCount).toBe(0);
    });

    it("does not poison the clipboard when window.getSelection() itself returns null", () => {
      vi.spyOn(window, "getSelection").mockReturnValue(null);
      const apiRef: { current: UseQuizProctor | null } = { current: null };
      render(<ProctorHarness apiRef={apiRef} policyArg={policy} />);
      fireEvent.copy(screen.getByTestId("container"));
      expect(apiRef.current?.collect().integrity.copyCount).toBe(0);
    });

    it("poisons the clipboard and counts a copy when text is selected", () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "some cheat text",
      } as Selection);
      const apiRef: { current: UseQuizProctor | null } = { current: null };
      render(<ProctorHarness apiRef={apiRef} policyArg={policy} />);
      const setData = vi.fn();
      fireEvent.copy(screen.getByTestId("container"), { clipboardData: { setData } });
      expect(apiRef.current?.collect().integrity.copyCount).toBe(1);
      expect(setData).toHaveBeenCalledWith("text/plain", expect.any(String));
      const poisoned = setData.mock.calls[0][1] as string;
      expect(poisoned).not.toBe("some cheat text");
    });

    it("counts a cut the same way it counts a copy", () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "some cheat text",
      } as Selection);
      const apiRef: { current: UseQuizProctor | null } = { current: null };
      render(<ProctorHarness apiRef={apiRef} policyArg={policy} />);
      fireEvent.cut(screen.getByTestId("container"), { clipboardData: { setData: vi.fn() } });
      expect(apiRef.current?.collect().integrity.copyCount).toBe(1);
    });

    it("counts paste events without reading the pasted content", () => {
      const apiRef: { current: UseQuizProctor | null } = { current: null };
      render(<ProctorHarness apiRef={apiRef} policyArg={policy} />);
      fireEvent.paste(screen.getByTestId("container"));
      fireEvent.paste(screen.getByTestId("container"));
      expect(apiRef.current?.collect().integrity.pasteCount).toBe(2);
    });

    it("does not attach clipboard listeners before the attempt starts", () => {
      vi.spyOn(window, "getSelection").mockReturnValue({
        toString: () => "some cheat text",
      } as Selection);
      const apiRef: { current: UseQuizProctor | null } = { current: null };
      render(<ProctorHarness apiRef={apiRef} policyArg={policy} activeArg={false} />);
      const setData = vi.fn();
      fireEvent.copy(screen.getByTestId("container"), { clipboardData: { setData } });
      fireEvent.paste(screen.getByTestId("container"));
      expect(setData).not.toHaveBeenCalled();
      expect(apiRef.current?.collect().integrity.copyCount).toBe(0);
      expect(apiRef.current?.collect().integrity.pasteCount).toBe(0);
    });

    it("does not attach clipboard listeners when the course isn't proctored", () => {
      const apiRef: { current: UseQuizProctor | null } = { current: null };
      render(<ProctorHarness apiRef={apiRef} policyArg={null} />);
      fireEvent.copy(screen.getByTestId("container"), { clipboardData: { setData: vi.fn() } });
      fireEvent.paste(screen.getByTestId("container"));
      expect(apiRef.current?.collect().integrity.copyCount).toBe(0);
      expect(apiRef.current?.collect().integrity.pasteCount).toBe(0);
    });
  });
});
