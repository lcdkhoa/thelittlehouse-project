import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
});
