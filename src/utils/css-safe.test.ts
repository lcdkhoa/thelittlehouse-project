import { describe, expect, it } from "vitest";
import { cssHexColor, cssPosition } from "./css-safe";

describe("cssPosition", () => {
  it.each(["50% 50%", "48% 7%", "12.5% 0%", "100% 100%", "center", "top left"])(
    "keeps the valid position %s",
    (value) => {
      expect(cssPosition(value)).toBe(value);
    },
  );

  it("trims surrounding whitespace before matching", () => {
    expect(cssPosition(" 58% 50% ")).toBe("58% 50%");
  });

  it.each([
    ["center}body{display:none"],
    ["50% 50%;position:fixed"],
    ["101% 0%"],
    ["50%"],
    ["calc(1px)"],
    [""],
    [null],
    [undefined],
    [42],
  ])("rejects %s", (value) => {
    expect(cssPosition(value)).toBeNull();
  });
});

describe("cssHexColor", () => {
  it.each(["#fff", "#A1b2C3"])("keeps the valid hex colour %s", (value) => {
    expect(cssHexColor(value)).toBe(value);
  });

  it("trims surrounding whitespace before matching", () => {
    expect(cssHexColor(" #fff ")).toBe("#fff");
  });

  it.each([
    ["red;}body{display:none"],
    ["red"],
    ["#ffff"],
    ["#12345g"],
    ["rgb(0,0,0)"],
    [""],
    [null],
  ])("rejects %s", (value) => {
    expect(cssHexColor(value)).toBeNull();
  });
});
