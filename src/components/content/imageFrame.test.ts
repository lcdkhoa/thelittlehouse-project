import { describe, expect, it } from "vitest";
import { imageFrameSx, ROTATIONS } from "./imageFrame";

/**
 * `imageFrameSx` computes the wrapping frame layout for a content image. Its
 * behaviour forks by alignment (float-left / float-right / centered block) and
 * clamps the width percentage into [5, 100].
 */
describe("imageFrameSx", () => {
  it("floats left and reserves right margin for wrapping text", () => {
    const sx = imageFrameSx("left", 40);
    expect(sx.float).toBe("left");
    expect(sx.width).toBe("40%");
    expect(sx.marginRight).toBe("24px");
    expect(sx.marginLeft).toBe(0);
  });

  it("floats right and reserves left margin for wrapping text", () => {
    const sx = imageFrameSx("right", 60);
    expect(sx.float).toBe("right");
    expect(sx.width).toBe("60%");
    expect(sx.marginLeft).toBe("24px");
    expect(sx.marginRight).toBe(0);
  });

  it("centers as a block with auto side margins", () => {
    const sx = imageFrameSx("center", 75);
    expect(sx.display).toBe("block");
    expect(sx.width).toBe("75%");
    expect(sx.marginLeft).toBe("auto");
    expect(sx.marginRight).toBe("auto");
    expect(sx.float).toBeUndefined();
  });

  it("clamps a too-small width up to the 5% floor", () => {
    expect(imageFrameSx("center", 1).width).toBe("5%");
    expect(imageFrameSx("left", -20).width).toBe("5%");
  });

  it("clamps an over-large width down to the 100% ceiling", () => {
    expect(imageFrameSx("right", 250).width).toBe("100%");
  });

  it("always caps rendered size at maxWidth 100%", () => {
    for (const align of ["left", "right", "center"] as const) {
      const sx = imageFrameSx(align, 50);
      expect(sx.maxWidth).toBe("100%");
    }
  });

  it("exposes the four allowed rotations in order", () => {
    expect(ROTATIONS).toEqual([0, 90, 180, 270]);
  });
});
