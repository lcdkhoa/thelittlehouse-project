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

describe("LessonTypeIcon — màu theo loại bài (D-383)", () => {
  it("mỗi loại bài dùng biến CSS RIÊNG, không dùng chung token", () => {
    const vars = LESSON_TYPES.map((t) => LESSON_TYPE_META[t].color);
    expect(new Set(vars).size).toBe(LESSON_TYPES.length);
  });

  it("AUDIO và ASSIGNMENT KHÔNG còn cùng màu (bug D-382)", () => {
    expect(LESSON_TYPE_META.AUDIO.color).not.toBe(LESSON_TYPE_META.ASSIGNMENT.color);
  });

  it("READING và AUDIO KHÔNG còn cùng màu (đụng 3 chiều ở Tia Sáng — D-382)", () => {
    expect(LESSON_TYPE_META.READING.color).not.toBe(LESSON_TYPE_META.AUDIO.color);
  });

  it("mọi loại bài trỏ vào biến --lh-lesson-*", () => {
    for (const t of LESSON_TYPES) {
      expect(LESSON_TYPE_META[t].color).toMatch(/^var\(--lh-lesson-[a-z]+\)$/);
      expect(LESSON_TYPE_META[t].wash).toMatch(/^var\(--lh-lesson-[a-z]+-wash\)$/);
    }
  });

  it("chuyển tiếp data-testid xuống svg (móc cho test ở player)", () => {
    renderWithProviders(<LessonTypeIcon type="READING" tile={false} data-testid="hook" />);
    expect(document.querySelector('[data-testid="hook"]')?.tagName.toLowerCase()).toBe("svg");
  });

  it("chuyển tiếp data-testid cả ở biến thể tile", () => {
    renderWithProviders(<LessonTypeIcon type="READING" tile data-testid="hook-tile" />);
    expect(document.querySelector('[data-testid="hook-tile"]')?.tagName.toLowerCase()).toBe("svg");
  });
});
