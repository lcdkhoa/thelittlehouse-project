import { describe, expect, it } from "vitest";
import { blend, contrast, hexToRgb, maxChroma, oklchToHex, rgbToHex, srgbToOklch } from "./oklch";

describe("oklch", () => {
  it("đi vòng hex → rgb → hex không mất mát", () => {
    for (const hex of ["#000000", "#FFFFFF", "#1F5C43", "#026597", "#C2410C"]) {
      expect(rgbToHex(hexToRgb(hex))).toBe(hex);
    }
  });

  it("cho L=0 với đen và L≈1 với trắng", () => {
    expect(srgbToOklch("#000000").L).toBeCloseTo(0, 3);
    expect(srgbToOklch("#FFFFFF").L).toBeCloseTo(1, 2);
  });

  it("đi vòng OkLCH → hex → OkLCH giữ được hue và L", () => {
    // #1F5C43 là primary[600] của Nhà Nhỏ.
    const a = srgbToOklch("#1F5C43");
    const b = srgbToOklch(oklchToHex(a.L, a.C, a.h));
    expect(b.L).toBeCloseTo(a.L, 2);
    expect(b.h).toBeCloseTo(a.h, 0);
  });

  it("maxChroma trả về chroma còn nằm trong sRGB, vượt hẳn thì bị kẹp về gamut", () => {
    const L = 0.5;
    const h = 200;
    const C = maxChroma(L, h);
    expect(C).toBeGreaterThan(0);
    const over = srgbToOklch(oklchToHex(L, C + 0.1, h));
    expect(over.C).toBeLessThan(C + 0.1);
  });

  it("contrast khớp giá trị WCAG đã biết", () => {
    expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 1);
    expect(contrast("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    // #767676 trên trắng là mốc AA kinh điển 4.54:1
    expect(contrast("#767676", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#777777", "#FFFFFF")).toBeLessThan(4.6);
  });

  it("contrast đối xứng", () => {
    expect(contrast("#1F5C43", "#FFFFFF")).toBeCloseTo(contrast("#FFFFFF", "#1F5C43"), 6);
  });

  it("blend alpha=0 ra nền, alpha=1 ra tiền cảnh", () => {
    expect(blend("#1F5C43", "#FFFFFF", 0)).toBe("#FFFFFF");
    expect(blend("#1F5C43", "#FFFFFF", 1)).toBe("#1F5C43");
  });

  it("blend 12% trên trắng ra màu gần trắng nhưng KHÁC trắng", () => {
    const wash = blend("#1F5C43", "#FFFFFF", 0.12);
    expect(wash).not.toBe("#FFFFFF");
    expect(contrast(wash, "#FFFFFF")).toBeLessThan(1.3);
  });
});
