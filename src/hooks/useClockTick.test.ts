import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useClockTick } from "./useClockTick";

/**
 * useClockTick — live HH:MM:SS + date, ticking each second. Uses fake timers to
 * step the interval deterministically without real waits.
 */

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-07T13:05:09"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useClockTick", () => {
  it("shows the current formatted time after mounting", () => {
    // renderHook flushes the mount effect, so `now` is already set to the fake
    // system time (13:05:09). The pre-effect "--:--:--" placeholder only exists
    // during SSR/first paint and isn't observable here.
    const { result } = renderHook(() => useClockTick());
    expect(result.current.timeStr).toBe("13:05:09");
    expect(result.current.dateStr.length).toBeGreaterThan(0);
  });

  it("advances every second", () => {
    const { result } = renderHook(() => useClockTick());
    act(() => vi.advanceTimersByTime(0));
    const first = result.current.timeStr;
    act(() => vi.advanceTimersByTime(1000));
    // A second has elapsed — the seconds field must differ from the first read.
    expect(result.current.timeStr).not.toBe(first);
  });
});
