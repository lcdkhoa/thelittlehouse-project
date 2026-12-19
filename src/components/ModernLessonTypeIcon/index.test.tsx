import { describe, expect, it } from "vitest";
import { LESSON_TYPES } from "@/lib/validation";
import { renderWithProviders } from "../../../test/render";
import ModernLessonTypeIcon, { LESSON_TYPE_META } from "./index";

const TYPES = Object.keys(LESSON_TYPE_META) as (keyof typeof LESSON_TYPE_META)[];

describe("<ModernLessonTypeIcon />", () => {
  it.each(TYPES)("renders an svg for %s", (type) => {
    const { container } = renderWithProviders(<ModernLessonTypeIcon type={type} />);
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("wraps the icon in a tinted tile by default", () => {
    const { container } = renderWithProviders(<ModernLessonTypeIcon type="READING" />);
    const wrapper = container.querySelector("div");
    expect(wrapper).not.toBeNull();
    expect(wrapper?.querySelector("svg")).not.toBeNull();
  });

  it("renders only the icon (no tile) when tile is false", () => {
    const { container } = renderWithProviders(<ModernLessonTypeIcon type="READING" tile={false} />);
    expect(container.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(container.querySelector("div")).toBeNull();
  });

  it("covers every lesson type", () => {
    expect(TYPES.slice().sort()).toEqual(LESSON_TYPES.slice().sort());
  });
});

describe("ModernLessonTypeIcon — màu theo loại bài (D-383)", () => {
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
    renderWithProviders(<ModernLessonTypeIcon type="READING" tile={false} data-testid="hook" />);
    expect(document.querySelector('[data-testid="hook"]')?.tagName.toLowerCase()).toBe("svg");
  });

  it("chuyển tiếp data-testid cả ở biến thể tile", () => {
    renderWithProviders(<ModernLessonTypeIcon type="READING" tile data-testid="hook-tile" />);
    expect(document.querySelector('[data-testid="hook-tile"]')?.tagName.toLowerCase()).toBe("svg");
  });
});

describe("ModernLessonTypeIcon — chuẩn hoá prop sx (nhánh mảng vs đơn)", () => {
  // `sx` được gộp bằng `Array.isArray(sx) ? sx : sx ? [sx] : []` ở CẢ hai nhánh
  // tile/không-tile ⇒ 6 nhánh. Test cho đủ để cỡ/màu do call site đè vẫn ăn.
  //
  // LƯU Ý API dễ nhầm (chính test này đã nhầm lúc đầu): khi `tile` bật, `sx` đi
  // vào Box BỌC NGOÀI còn `data-testid` đi vào <svg> BÊN TRONG — hai node khác
  // nhau. Nên phải đọc style ở đúng node mang sx.
  const sxNode = (testid: string, tile: boolean) => {
    const svg = document.querySelector(`[data-testid="${testid}"]`) as HTMLElement;
    return tile ? (svg.parentElement as HTMLElement) : svg;
  };
  it.each([true, false])("nhận sx dạng MẢNG (tile=%s)", (tile) => {
    renderWithProviders(
      <ModernLessonTypeIcon
        type="READING"
        tile={tile}
        sx={[{ opacity: 0.5 }]}
        data-testid="sx-arr"
      />,
    );
    expect(getComputedStyle(sxNode("sx-arr", tile)).opacity).toBe("0.5");
  });

  it.each([true, false])("nhận sx dạng OBJECT đơn (tile=%s)", (tile) => {
    renderWithProviders(
      <ModernLessonTypeIcon
        type="READING"
        tile={tile}
        sx={{ opacity: 0.25 }}
        data-testid="sx-obj"
      />,
    );
    expect(getComputedStyle(sxNode("sx-obj", tile)).opacity).toBe("0.25");
  });

  it.each([true, false])("không có sx thì vẫn dựng bình thường (tile=%s)", (tile) => {
    renderWithProviders(<ModernLessonTypeIcon type="READING" tile={tile} data-testid="sx-none" />);
    expect(document.querySelector('[data-testid="sx-none"]')).toBeTruthy();
  });
});
