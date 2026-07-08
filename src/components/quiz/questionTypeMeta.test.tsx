import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { QuestionTypeIcon, QUESTION_TYPE_META } from "./questionTypeMeta";

describe("QuestionTypeIcon", () => {
  it("renders the radio-dot glyph for SINGLE_CHOICE", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="SINGLE_CHOICE" />);
    expect(container.querySelector("svg")?.innerHTML).toContain('cx="12" cy="12" r="8.5"');
  });

  it("renders the pie glyph for CHART", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="CHART" />);
    expect(container.querySelector("svg")?.innerHTML).toContain("M12 12V3.5M12 12l7.5 4");
  });

  it("falls back to SINGLE_CHOICE for an unknown type", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="NOPE" />);
    expect(container.querySelector("svg")?.innerHTML).toContain('cx="12" cy="12" r="8.5"');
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
