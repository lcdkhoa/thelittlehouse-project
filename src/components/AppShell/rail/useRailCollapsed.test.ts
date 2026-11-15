import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useRailCollapsed } from "./useRailCollapsed";

describe("useRailCollapsed", () => {
  beforeEach(() => {
    document.cookie = "lh_rail=; Path=/; Max-Age=0";
  });

  it("uses initial state when forceCollapsed is false and writes cookie on toggle", () => {
    const { result } = renderHook(() =>
      useRailCollapsed({ initial: "collapsed", forceCollapsed: false }),
    );
    expect(result.current.collapsed).toBe(true);

    act(() => {
      result.current.toggle();
    });
    expect(result.current.collapsed).toBe(false);
    expect(document.cookie).toContain("lh_rail=expanded");
  });

  it("starts collapsed when forceCollapsed is true, toggles temporarily without writing cookie, and resets when forceCollapsed becomes false", () => {
    const { result, rerender } = renderHook(
      ({ forceCollapsed }) => useRailCollapsed({ initial: "expanded", forceCollapsed }),
      { initialProps: { forceCollapsed: true } },
    );

    expect(result.current.collapsed).toBe(true);

    act(() => {
      result.current.toggle();
    });
    expect(result.current.collapsed).toBe(false);
    expect(document.cookie).not.toContain("lh_rail=");

    rerender({ forceCollapsed: false });
    expect(result.current.collapsed).toBe(false);
  });
});
