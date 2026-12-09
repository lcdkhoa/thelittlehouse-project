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

import { ALL_FONT_CLASSES } from "./fonts";

const EXPECTED_FONT_VARIABLES = [
  "--font-baloo2",
  "--font-bevn",
  "--font-nunito",
  "--font-comfortaa",
  "--font-roboto-slab",
  "--font-literata",
  "--font-bricolage",
  "--font-plex-mono",
  "--font-hand",
] as const;

describe("fonts", () => {
  it("exports the 9 font variables in layout order", () => {
    expect(ALL_FONT_CLASSES.split(" ")).toEqual([...EXPECTED_FONT_VARIABLES]);
  });
});
