import { describe, expect, it } from "vitest";
import { shapeCssVars } from "@/styles/shape";
import { getThemeSkin } from "./registry";
import { learnLayoutOf, personalShapeStyle, shapePatchOf } from "./overrides";

describe("shapePatchOf", () => {
  it("returns null for null or empty object", () => {
    expect(shapePatchOf(null)).toBeNull();
    expect(shapePatchOf({})).toBeNull();
  });

  it("drops learnLayout and returns null when no shape key remains", () => {
    expect(shapePatchOf({ learnLayout: "board" })).toBeNull();
  });

  it("keeps shape keys and drops learnLayout", () => {
    expect(shapePatchOf({ radiusScale: 0.5, density: "airy", learnLayout: "board" })).toEqual({
      radiusScale: 0.5,
      density: "airy",
    });
  });
});

describe("personalShapeStyle", () => {
  it("returns {} when canCustomize is false", () => {
    expect(personalShapeStyle("hop-mau", { radiusScale: 0.5 }, false)).toEqual({});
  });

  it("returns {} when overrides only has learnLayout", () => {
    expect(personalShapeStyle("hop-mau", { learnLayout: "board" }, true)).toEqual({});
  });

  it("returns {} when overrides is null", () => {
    expect(personalShapeStyle("hop-mau", null, true)).toEqual({});
  });

  it("returns shapeCssVars(skin, patch) when canCustomize is true and shape keys exist", () => {
    const hopMau = getThemeSkin("hop-mau");
    expect(personalShapeStyle("hop-mau", { radiusScale: 0.5 }, true)).toEqual(
      shapeCssVars(hopMau, { radiusScale: 0.5 }),
    );
  });
});

describe("learnLayoutOf", () => {
  it("returns default 'desk' when canCustomize is false", () => {
    expect(learnLayoutOf({ learnLayout: "board" }, false)).toBe("desk");
  });

  it("returns 'board' when canCustomize is true and learnLayout is 'board'", () => {
    expect(learnLayoutOf({ learnLayout: "board" }, true)).toBe("board");
  });

  it("returns 'desk' when overrides is null or learnLayout is omitted", () => {
    expect(learnLayoutOf(null, true)).toBe("desk");
    expect(learnLayoutOf({ radiusScale: 1 }, true)).toBe("desk");
  });
});
