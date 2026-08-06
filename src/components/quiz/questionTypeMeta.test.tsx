import { describe, expect, it } from "vitest";
import type { ComponentType } from "react";
import { renderWithProviders } from "../../../test/render";
import { PieIcon, RadioDotIcon, type IconProps } from "@/components/icons";
import { QuestionTypeIcon, QUESTION_TYPE_META } from "./questionTypeMeta";

/**
 * These assert *which glyph* a question type maps to. Read the expected markup off
 * the icon component itself rather than pasting a copy of its path data here: the
 * whole set was redrawn in bản soát 02 and every hard-coded copy broke silently.
 */
function glyphOf(Comp: ComponentType<IconProps>) {
  const { container, unmount } = renderWithProviders(<Comp />);
  const html = container.querySelector("svg")?.innerHTML ?? "";
  unmount();
  return html;
}

describe("QuestionTypeIcon", () => {
  it("renders the radio-dot glyph for SINGLE_CHOICE", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="SINGLE_CHOICE" />);
    expect(container.querySelector("svg")?.innerHTML).toBe(glyphOf(RadioDotIcon));
  });

  it("renders the pie glyph for CHART", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="CHART" />);
    expect(container.querySelector("svg")?.innerHTML).toBe(glyphOf(PieIcon));
  });

  it("falls back to SINGLE_CHOICE for an unknown type", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="NOPE" />);
    expect(container.querySelector("svg")?.innerHTML).toBe(glyphOf(RadioDotIcon));
  });

  it("keeps the palette map stable (lesson-stats consumer relies on it)", () => {
    expect(QUESTION_TYPE_META.SINGLE_CHOICE.palette).toBe("primary");
    expect(QUESTION_TYPE_META.MULTIPLE_CHOICE.palette).toBe("info");
    expect(QUESTION_TYPE_META.TRUE_FALSE.palette).toBe("secondary");
    expect(QUESTION_TYPE_META.FILL_BLANK.palette).toBe("success");
    expect(QUESTION_TYPE_META.MATCHING.palette).toBe("error");
    expect(QUESTION_TYPE_META.CHART.palette).toBe("warning");
  });
});
