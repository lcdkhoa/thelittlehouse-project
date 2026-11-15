import { describe, expect, it } from "vitest";
import { CHROME } from "./chrome";

describe("CHROME — số đo khung làm việc v2 (spec 2026-11-14 §4)", () => {
  it("giữ đúng từng số đo", () => {
    expect(CHROME.railWidth).toBe(248);
    expect(CHROME.railWidthCollapsed).toBe(72);
    expect(CHROME.topbarHeight).toBe(64);
    expect(CHROME.controlHeight).toBe(36);
    expect(CHROME.controlRadius).toBe(10);
    expect(CHROME.navRow).toBe(40);
    expect(CHROME.pageMax).toBe(1440);
    expect(CHROME.pagePad).toEqual({ xs: 16, md: 24, lg: 32 });
    expect(CHROME.railBreakpoint).toBe("md");
  });

  it("chỉ có đúng các khoá đã thoả thuận", () => {
    expect(Object.keys(CHROME).sort()).toEqual(
      [
        "controlHeight",
        "controlRadius",
        "navRow",
        "pageMax",
        "pagePad",
        "railBreakpoint",
        "railWidth",
        "railWidthCollapsed",
        "topbarHeight",
      ].sort(),
    );
  });
});
