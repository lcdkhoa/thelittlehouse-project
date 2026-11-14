import { act, render, renderHook } from "@testing-library/react";
import React, { type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseSettings } from "@/lib/course-settings";
import { CourseSettingsProvider, useCourseSettings } from "./CourseSettingsContext";

/**
 * CourseSettingsContext — per-course learner viewing settings. Updates apply
 * locally and PUT fire-and-forget to the settings API (stubbed fetch here).
 */

const initial = { bgType: "none" } as never;
const resetDefaults = { bgType: "color" } as never;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <CourseSettingsProvider courseId="c1" initial={initial} resetDefaults={resetDefaults}>
      {children}
    </CourseSettingsProvider>
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve({ ok: true }) as never),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("CourseSettingsContext", () => {
  it("throws when used outside a provider", () => {
    expect(() => renderHook(() => useCourseSettings())).toThrow(/within CourseSettingsProvider/);
  });

  it("seeds with the initial settings + reset defaults", () => {
    const { result } = renderHook(() => useCourseSettings(), { wrapper });
    expect(result.current.settings).toEqual(initial);
    expect(result.current.resetDefaults).toEqual(resetDefaults);
  });

  it("applies a local patch and PUTs it to the settings API", () => {
    const { result } = renderHook(() => useCourseSettings(), { wrapper });

    act(() => result.current.update({ bgType: "image" } as never));

    expect(result.current.settings).toMatchObject({ bgType: "image" });
    expect(fetch).toHaveBeenCalledWith(
      "/api/courses/c1/settings",
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("khách đọc và lưu vào localStorage, không gọi API PUT (D-443 #15)", () => {
    localStorage.setItem("guest-settings:c1", JSON.stringify({ fontSize: "lg" }));
    const guestWrapper = ({ children }: { children: ReactNode }) => (
      <CourseSettingsProvider courseId="c1" initial={initial} resetDefaults={resetDefaults} isGuest>
        {children}
      </CourseSettingsProvider>
    );

    const { result } = renderHook(() => useCourseSettings(), { wrapper: guestWrapper });
    expect(result.current.settings).toMatchObject({ fontSize: "lg" });

    act(() => result.current.update({ bgType: "image" } as never));

    expect(result.current.settings).toMatchObject({ fontSize: "lg", bgType: "image" });
    expect(JSON.parse(localStorage.getItem("guest-settings:c1")!)).toMatchObject({
      fontSize: "lg",
      bgType: "image",
    });
    // Tuyệt đối không gọi fetch PUT
    expect(fetch).not.toHaveBeenCalled();
  });

  it("(C-2) render không được ghi đè localStorage của khách khi chưa update", () => {
    localStorage.setItem("guest-settings:c1", JSON.stringify({ fontSize: "lg" }));
    render(
      <CourseSettingsProvider courseId="c1" initial={initial} resetDefaults={resetDefaults} isGuest>
        <div />
      </CourseSettingsProvider>,
    );
    const stored = JSON.parse(localStorage.getItem("guest-settings:c1")!);
    expect(stored).toEqual({ fontSize: "lg" });
  });

  it("(C-2) bọc StrictMode: có sẵn guest-settings:c1 ⇒ render ⇒ giá trị còn nguyên và được áp; gọi update ⇒ được ghi", () => {
    localStorage.setItem("guest-settings:c1", JSON.stringify({ fontSize: "lg" }));
    let currentSettings: CourseSettings | undefined;
    let currentUpdate: ((patch: Partial<CourseSettings>) => void) | undefined;

    function TestComp() {
      const { settings, update } = useCourseSettings();
      currentSettings = settings;
      currentUpdate = update;
      return null;
    }

    render(
      <React.StrictMode>
        <CourseSettingsProvider
          courseId="c1"
          initial={initial}
          resetDefaults={resetDefaults}
          isGuest
        >
          <TestComp />
        </CourseSettingsProvider>
      </React.StrictMode>,
    );

    // Giá trị đã lưu còn nguyên và được áp (không bị initial đè mất dưới StrictMode)
    expect(currentSettings).toMatchObject({ fontSize: "lg" });
    expect(JSON.parse(localStorage.getItem("guest-settings:c1")!)).toEqual({
      fontSize: "lg",
    });

    // Gọi update => được ghi
    act(() => currentUpdate({ bgType: "image" } as never));
    expect(currentSettings).toMatchObject({ fontSize: "lg", bgType: "image" });
    expect(JSON.parse(localStorage.getItem("guest-settings:c1")!)).toMatchObject({
      fontSize: "lg",
      bgType: "image",
    });
  });

  it("khách học thử ghi trial-settings:c1, khách share ghi guest-settings:c1 (D-444 R2-M2)", () => {
    // Khách share (isGuest=true, isTrial=false)
    const shareWrapper = ({ children }: { children: ReactNode }) => (
      <CourseSettingsProvider
        courseId="c1"
        initial={initial}
        resetDefaults={resetDefaults}
        isGuest
        isTrial={false}
      >
        {children}
      </CourseSettingsProvider>
    );
    const { result: shareResult } = renderHook(() => useCourseSettings(), {
      wrapper: shareWrapper,
    });
    act(() => shareResult.current.update({ bgType: "image" } as never));
    expect(localStorage.getItem("guest-settings:c1")).toContain("image");
    expect(localStorage.getItem("trial-settings:c1")).toBeNull();

    // Khách học thử (isGuest=true, isTrial=true)
    const trialWrapper = ({ children }: { children: ReactNode }) => (
      <CourseSettingsProvider
        courseId="c1"
        initial={initial}
        resetDefaults={resetDefaults}
        isGuest
        isTrial={true}
      >
        {children}
      </CourseSettingsProvider>
    );
    const { result: trialResult } = renderHook(() => useCourseSettings(), {
      wrapper: trialWrapper,
    });
    act(() => trialResult.current.update({ bgType: "color" } as never));
    expect(localStorage.getItem("trial-settings:c1")).toContain("color");
    expect(localStorage.getItem("guest-settings:c1")).toContain("image");
  });
});
