import { describe, expect, it } from "vitest";
import {
  CONTENT_WIDTH_PX,
  CONTENT_WIDTH_LG_PX,
  CONTENT_WIDTH_XL_PX,
  DEFAULT_COURSE_BACKGROUND,
  DEFAULT_COURSE_SETTINGS,
  contentWidthSx,
  courseBackgroundSx,
  courseDefaultsFromOwner,
  hoverScrollbarSx,
  normalizeCourseBackground,
  normalizeCourseSettings,
  type CourseSettings,
} from "./course-settings";
import type { Theme } from "@mui/material/styles";

describe("normalizeCourseSettings", () => {
  it("returns a fresh copy of the defaults for a null/undefined row", () => {
    const fromNull = normalizeCourseSettings(null);
    const fromUndef = normalizeCourseSettings(undefined);
    expect(fromNull).toEqual(DEFAULT_COURSE_SETTINGS);
    expect(fromUndef).toEqual(DEFAULT_COURSE_SETTINGS);
    // must be a copy, not the shared constant (caller may mutate)
    expect(fromNull).not.toBe(DEFAULT_COURSE_SETTINGS);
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

// The background moved off CourseSetting onto the course itself (2026-07-28) —
// these are the same coercions, now on their own type.
describe("normalizeCourseBackground", () => {
  it("returns a fresh copy of the defaults for a null/undefined row", () => {
    const fromNull = normalizeCourseBackground(null);
    expect(fromNull).toEqual(DEFAULT_COURSE_BACKGROUND);
    expect(fromNull).not.toBe(DEFAULT_COURSE_BACKGROUND);
    expect(normalizeCourseBackground(undefined)).toEqual(DEFAULT_COURSE_BACKGROUND);
  });

  it("passes through valid bgType values and rejects unknown ones to 'none'", () => {
    expect(normalizeCourseBackground({ bgType: "color" }).bgType).toBe("color");
    expect(normalizeCourseBackground({ bgType: "image" }).bgType).toBe("image");
    expect(normalizeCourseBackground({ bgType: "none" }).bgType).toBe("none");
    expect(normalizeCourseBackground({ bgType: "wallpaper" }).bgType).toBe("none");
    expect(normalizeCourseBackground({ bgType: null }).bgType).toBe("none");
  });

  it("coerces bgColor/bgImage to null when absent", () => {
    const s = normalizeCourseBackground({ bgColor: "#fff", bgImage: "http://x/y.png" });
    expect(s.bgColor).toBe("#fff");
    expect(s.bgImage).toBe("http://x/y.png");
    const empty = normalizeCourseBackground({});
    expect(empty.bgColor).toBeNull();
    expect(empty.bgImage).toBeNull();
  });
});

describe("courseBackgroundSx", () => {
  it("paints a solid colour only when both the type and the colour are set", () => {
    expect(courseBackgroundSx({ bgType: "color", bgColor: "#abc", bgImage: null })).toEqual({
      bgcolor: "#abc",
    });
    // type says colour but nothing was picked → fall through to no ground
    expect(courseBackgroundSx({ bgType: "color", bgColor: null, bgImage: null })).toEqual({});
  });

  it("paints a fixed cover image only when both the type and the URL are set", () => {
    const sx = courseBackgroundSx({ bgType: "image", bgColor: null, bgImage: "http://x/b.png" });
    expect(sx).toMatchObject({
      backgroundImage: 'url("http://x/b.png")',
      backgroundSize: "cover",
      backgroundAttachment: "fixed",
    });
    expect(courseBackgroundSx({ bgType: "image", bgColor: "#abc", bgImage: null })).toEqual({});
  });

  it("returns an empty sx for 'none' so the neutral page ground shows through", () => {
    expect(
      courseBackgroundSx({ bgType: "none", bgColor: "#abc", bgImage: "http://x/b.png" }),
    ).toEqual({});
  });
});

describe("courseDefaultsFromOwner", () => {
  it("inherits the reading fields but resets the personal layout toggles", () => {
    const owner: CourseSettings = {
      fontScale: 130,
      contentWidth: "wide",
      focusMode: true,
      hideWidgets: true,
    };
    const derived = courseDefaultsFromOwner(owner);
    // reading prefs inherited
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

  it("widens each step for larger screens (base < lg < xl) (D-243)", () => {
    for (const w of ["narrow", "comfortable", "wide"] as const) {
      expect(CONTENT_WIDTH_PX[w]).toBeLessThan(CONTENT_WIDTH_LG_PX[w]);
      expect(CONTENT_WIDTH_LG_PX[w]).toBeLessThan(CONTENT_WIDTH_XL_PX[w]);
    }
  });
});

describe("contentWidthSx", () => {
  it("returns the base maxWidth plus min-width media steps for each choice", () => {
    const sx = contentWidthSx("comfortable");
    expect(sx.maxWidth).toBe(CONTENT_WIDTH_PX.comfortable);
    expect(sx["@media (min-width:1440px)"].maxWidth).toBe(CONTENT_WIDTH_LG_PX.comfortable);
    expect(sx["@media (min-width:1750px)"].maxWidth).toBe(CONTENT_WIDTH_XL_PX.comfortable);
  });
});

describe("hoverScrollbarSx", () => {
  it("hides the thumb until hover and reserves the gutter, reading divider from theme.vars", () => {
    const theme = { vars: { palette: { divider: "var(--d)" } } } as unknown as Theme;
    const sx = hoverScrollbarSx(theme);
    expect(sx.scrollbarGutter).toBe("stable");
    // Idle: transparent thumb; on hover it takes the divider color.
    expect(sx["&::-webkit-scrollbar-thumb"].backgroundColor).toBe("transparent");
    expect(sx["&:hover::-webkit-scrollbar-thumb"].backgroundColor).toBe("var(--d)");
    expect(sx["&:hover"].scrollbarColor).toBe("var(--d) transparent");
  });

  it("falls back to theme.palette.divider when theme.vars is absent", () => {
    const theme = { palette: { divider: "#e0e0e0" } } as unknown as Theme;
    const sx = hoverScrollbarSx(theme);
    expect(sx["&:hover::-webkit-scrollbar-thumb"].backgroundColor).toBe("#e0e0e0");
  });
});

describe("courseBackgroundSx — stored image URLs (D-460 H2)", () => {
  it("wraps a valid image URL in a quoted url()", () => {
    const sx = courseBackgroundSx({
      bgType: "image",
      bgColor: null,
      bgImage: "https://a.b/i.png",
    });
    expect(sx).toMatchObject({ backgroundImage: 'url("https://a.b/i.png")' });
  });

  it("drops a non-http image URL, leaving no background at all", () => {
    const image = "javascript:x";
    expect(courseBackgroundSx({ bgType: "image", bgColor: null, bgImage: image })).toEqual({});
  });
});

describe("courseBackgroundSx — stored colour values (D-460 R1)", () => {
  it("paints a valid #rrggbb colour", () => {
    expect(courseBackgroundSx({ bgType: "color", bgColor: "#123456", bgImage: null })).toEqual({
      bgcolor: "#123456",
    });
  });

  it("drops a colour that would escape the rule, leaving no background", () => {
    expect(
      courseBackgroundSx({ bgType: "color", bgColor: "red;}body{display:none", bgImage: null }),
    ).toEqual({});
  });
});
