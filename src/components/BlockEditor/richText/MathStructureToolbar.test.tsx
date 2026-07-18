import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import MathStructureToolbar from "./MathStructureToolbar";
import { MATH_STRUCTURES } from "./mathStructures";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const onInsert = vi.fn();

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <MathStructureToolbar onInsert={onInsert} />
    </ThemeProvider>,
  );

// Both the category chips and the gallery cells are <div role="button">.
const buttons = () => screen.getAllByRole("button");

const CATEGORY_COUNT = MATH_STRUCTURES.length;
const FRACTION = MATH_STRUCTURES[0]; // { key: "fraction", ... }

describe("MathStructureToolbar", () => {
  beforeEach(() => {
    onInsert.mockClear();
  });

  it("renders one chip per structure category and no gallery until one is opened", () => {
    renderT();
    expect(buttons()).toHaveLength(CATEGORY_COUNT);
  });

  it("expands a gallery of that category's templates when a chip is clicked", () => {
    renderT();
    fireEvent.click(buttons()[0]); // fraction
    // category chips + one cell per fraction template
    expect(buttons()).toHaveLength(CATEGORY_COUNT + FRACTION.items.length);
  });

  it("calls onInsert with the exact template latex and closes the gallery", () => {
    renderT();
    fireEvent.click(buttons()[0]); // open fraction
    const cells = buttons().slice(CATEGORY_COUNT); // gallery cells follow the chips
    fireEvent.click(cells[0]);

    expect(onInsert).toHaveBeenCalledTimes(1);
    expect(onInsert).toHaveBeenCalledWith(FRACTION.items[0].latex);
    expect(onInsert).toHaveBeenCalledWith("\\frac{#?}{#?}");
    // gallery collapsed back to the chip row
    expect(buttons()).toHaveLength(CATEGORY_COUNT);
  });

  it("toggles the same category closed when its chip is clicked again", () => {
    renderT();
    fireEvent.click(buttons()[0]);
    expect(buttons().length).toBeGreaterThan(CATEGORY_COUNT);
    fireEvent.click(buttons()[0]);
    expect(buttons()).toHaveLength(CATEGORY_COUNT);
  });

  it("switches the gallery when a different category chip is picked", () => {
    renderT();
    const scriptIdx = MATH_STRUCTURES.findIndex((c) => c.key === "script");
    fireEvent.click(buttons()[0]); // fraction open
    fireEvent.click(buttons()[scriptIdx]); // switch to script
    expect(buttons()).toHaveLength(CATEGORY_COUNT + MATH_STRUCTURES[scriptIdx].items.length);

    const cells = buttons().slice(CATEGORY_COUNT);
    fireEvent.click(cells[0]);
    expect(onInsert).toHaveBeenCalledWith(MATH_STRUCTURES[scriptIdx].items[0].latex);
  });
});
