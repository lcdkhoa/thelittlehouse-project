import { describe, expect, it } from "vitest";
import {
  CONTENT_WIDTH_PX,
  DEFAULT_COURSE_SETTINGS,
  courseDefaultsFromOwner,
  normalizeCourseSettings,
  type CourseSettings,
} from "./course-settings";

describe("normalizeCourseSettings", () => {
  it("returns a fresh copy of the defaults for a null/undefined row", () => {
    const fromNull = normalizeCourseSettings(null);
    const fromUndef = normalizeCourseSettings(undefined);
    expect(fromNull).toEqual(DEFAULT_COURSE_SETTINGS);
    expect(fromUndef).toEqual(DEFAULT_COURSE_SETTINGS);
    // must be a copy, not the shared constant (caller may mutate)
    expect(fromNull).not.toBe(DEFAULT_COURSE_SETTINGS);
  });

  it("passes through valid bgType values and rejects unknown ones to 'none'", () => {
    expect(normalizeCourseSettings({ bgType: "color" }).bgType).toBe("color");
    expect(normalizeCourseSettings({ bgType: "image" }).bgType).toBe("image");
    expect(normalizeCourseSettings({ bgType: "none" }).bgType).toBe("none");
    expect(normalizeCourseSettings({ bgType: "wallpaper" }).bgType).toBe("none");
    expect(normalizeCourseSettings({ bgType: null }).bgType).toBe("none");
  });

  it("coerces bgColor/bgImage to null when absent", () => {
    const s = normalizeCourseSettings({ bgColor: "#fff", bgImage: "http://x/y.png" });
    expect(s.bgColor).toBe("#fff");
    expect(s.bgImage).toBe("http://x/y.png");
    const empty = normalizeCourseSettings({});
    expect(empty.bgColor).toBeNull();
    expect(empty.bgImage).toBeNull();
  });

  it("keeps a numeric fontScale but falls back to the default for non-numbers", () => {
    expect(normalizeCourseSettings({ fontScale: 140 }).fontScale).toBe(140);
    expect(normalizeCourseSettings({ fontScale: null }).fontScale).toBe(
      DEFAULT_COURSE_SETTINGS.fontScale,
    );
    // 0 is a valid number and must be preserved (not treated as falsy fallback)
    expect(normalizeCourseSettings({ fontScale: 0 }).fontScale).toBe(0);
  });

  it("passes through narrow/wide contentWidth and defaults everything else to comfortable", () => {
    expect(normalizeCourseSettings({ contentWidth: "narrow" }).contentWidth).toBe("narrow");
    expect(normalizeCourseSettings({ contentWidth: "wide" }).contentWidth).toBe("wide");
    expect(normalizeCourseSettings({ contentWidth: "comfortable" }).contentWidth).toBe(
      "comfortable",
    );
    expect(normalizeCourseSettings({ contentWidth: "gigantic" }).contentWidth).toBe("comfortable");
  });

  it("coerces the boolean toggles from any truthy/falsy value", () => {
    const on = normalizeCourseSettings({ focusMode: true, hideWidgets: true });
    expect(on.focusMode).toBe(true);
    expect(on.hideWidgets).toBe(true);
    const off = normalizeCourseSettings({ focusMode: null, hideWidgets: null });
    expect(off.focusMode).toBe(false);
    expect(off.hideWidgets).toBe(false);
  });
});

describe("courseDefaultsFromOwner", () => {
  it("inherits appearance fields but resets the personal layout toggles", () => {
    const owner: CourseSettings = {
      bgType: "image",
      bgColor: "#123456",
      bgImage: "http://x/bg.png",
      fontScale: 130,
      contentWidth: "wide",
      focusMode: true,
      hideWidgets: true,
    };
    const derived = courseDefaultsFromOwner(owner);
    // appearance inherited
    expect(derived.bgType).toBe("image");
    expect(derived.bgColor).toBe("#123456");
    expect(derived.bgImage).toBe("http://x/bg.png");
    expect(derived.fontScale).toBe(130);
    expect(derived.contentWidth).toBe("wide");
    // layout toggles reset to the personal defaults, never inherited
    expect(derived.focusMode).toBe(DEFAULT_COURSE_SETTINGS.focusMode);
    expect(derived.hideWidgets).toBe(DEFAULT_COURSE_SETTINGS.hideWidgets);
  });
});

describe("CONTENT_WIDTH_PX", () => {
  it("maps each width choice to an ascending pixel value", () => {
    expect(CONTENT_WIDTH_PX.narrow).toBeLessThan(CONTENT_WIDTH_PX.comfortable);
    expect(CONTENT_WIDTH_PX.comfortable).toBeLessThan(CONTENT_WIDTH_PX.wide);
  });
});
