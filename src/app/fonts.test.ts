import { describe, it, expect, vi } from "vitest";

vi.mock("next/font/google", () => {
  const makeFont = () => (options: { variable: string }) => ({ variable: options.variable });
  return {
    Baloo_2: makeFont(),
    Be_Vietnam_Pro: makeFont(),
    Bricolage_Grotesque: makeFont(),
    Comfortaa: makeFont(),
    IBM_Plex_Mono: makeFont(),
    Literata: makeFont(),
    Nunito: makeFont(),
    Playpen_Sans: makeFont(),
    Roboto_Slab: makeFont(),
  };
});

import { ALL_FONT_CLASSES, FONT_VARIABLES } from "./fonts";

describe("fonts", () => {
  it("exports the 9 font variables in layout order", () => {
    expect(FONT_VARIABLES).toHaveLength(9);
    expect(ALL_FONT_CLASSES.split(" ")).toEqual(FONT_VARIABLES);
  });
});
