import { describe, expect, it } from "vitest";
import { LESSON_TYPES } from "@/lib/validation";
import { renderWithProviders } from "../../../test/render";
import LessonTypeIcon, { LESSON_TYPE_META } from "./index";

const TYPES = Object.keys(LESSON_TYPE_META) as (keyof typeof LESSON_TYPE_META)[];

describe("<LessonTypeIcon />", () => {
  it.each(TYPES)("renders an svg for %s", (type) => {
    const { container } = renderWithProviders(<LessonTypeIcon type={type} />);
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("wraps the icon in a tinted tile by default", () => {
    const { container } = renderWithProviders(<LessonTypeIcon type="READING" />);
    const wrapper = container.querySelector("div");
    expect(wrapper).not.toBeNull();
    expect(wrapper?.querySelector("svg")).not.toBeNull();
  });

  it("renders only the icon (no tile) when tile is false", () => {
    const { container } = renderWithProviders(<LessonTypeIcon type="READING" tile={false} />);
    expect(container.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(container.querySelector("div")).toBeNull();
  });

  it("covers every lesson type", () => {
    expect(TYPES.slice().sort()).toEqual(LESSON_TYPES.slice().sort());
  });
});
