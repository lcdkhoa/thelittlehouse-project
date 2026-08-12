import { describe, expect, it } from "vitest";
import { LESSON_TYPES } from "@/lib/validation";
import { THEMES, THEME_IDS } from "@/themes/registry";
import { blend, contrast, srgbToOklch } from "./oklch";
import {
  LESSON_TYPE_COLOR_VAR,
  LESSON_TYPE_HUE,
  LESSON_TYPE_RGB_VAR,
  LESSON_TYPE_WASH_VAR,
  lessonTypeColors,
} from "./lesson-type-colors";

const AA = 4.5;
const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

describe("lessonTypeColors", () => {
  it("phủ đúng và đủ 6 loại bài", () => {
    expect(Object.keys(LESSON_TYPE_HUE).sort()).toEqual([...LESSON_TYPES].sort());
  });

  it("lưới hue cách đều 60 độ", () => {
    const hues = LESSON_TYPES.map((t) => LESSON_TYPE_HUE[t]);
    for (let i = 0; i < hues.length; i++) {
      for (let j = i + 1; j < hues.length; j++) {
        expect(hueDist(hues[i], hues[j])).toBeGreaterThanOrEqual(60);
      }
    }
  });

  // Vòng qua CẢ registry, nên skin thêm sau cũng bị soi mà không phải sửa test.
  for (const id of THEME_IDS) {
    describe(`skin ${id}`, () => {
      const skin = THEMES[id].skin;
      const colors = lessonTypeColors(skin);
      const card = skin.semantic.background.paper;
      const page = skin.semantic.background.default;
      const body = skin.semantic.background.body;

      it("trả về đủ 6 loại, hex hợp lệ", () => {
        for (const t of LESSON_TYPES) {
          expect(colors[t].color).toMatch(/^#[0-9A-F]{6}$/);
          expect(colors[t].wash).toMatch(/^#[0-9A-F]{6}$/);
        }
      });

      // `body` (neutral[100]) là nền TỐI NHẤT ⇒ nền ràng buộc thật. Bỏ nó ra là
      // đúng lỗi đã làm 3 màu Trời Xanh tụt 4.22–4.44 ở bản nháp spec.
      it.each([...LESSON_TYPES])("%s đạt AA trên CẢ BỐN nền", (t) => {
        const { color, wash } = colors[t];
        expect(contrast(color, card)).toBeGreaterThanOrEqual(AA);
        expect(contrast(color, page)).toBeGreaterThanOrEqual(AA);
        expect(contrast(color, body)).toBeGreaterThanOrEqual(AA);
        expect(contrast(color, wash)).toBeGreaterThanOrEqual(AA);
      });

      it("giữ đúng hue của lưới (chỉ đậm thêm, không xoay hue)", () => {
        for (const t of LESSON_TYPES) {
          expect(hueDist(srgbToOklch(colors[t].color).h, LESSON_TYPE_HUE[t])).toBeLessThan(2);
        }
      });

      it("rgb là bộ ba kênh 0-255 khớp đúng màu hex", () => {
        for (const t of LESSON_TYPES) {
          expect(colors[t].rgb).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/);
          const parts = colors[t].rgb.split(" ").map(Number);
          const fromHex = (colors[t].color.slice(1).match(/../g) as string[]).map((h) =>
            parseInt(h, 16),
          );
          expect(parts).toEqual(fromHex);
        }
      });

      it("wash đúng là màu trộn 12% lên thẻ", () => {
        for (const t of LESSON_TYPES) {
          expect(colors[t].wash).toBe(blend(colors[t].color, card, 0.12));
        }
      });

      it("mọi cặp loại bài tách nhau ≥60 độ hue trong màu ĐÃ suy", () => {
        const hs = LESSON_TYPES.map((t) => srgbToOklch(colors[t].color).h);
        for (let i = 0; i < hs.length; i++) {
          for (let j = i + 1; j < hs.length; j++) {
            expect(hueDist(hs[i], hs[j])).toBeGreaterThanOrEqual(59);
          }
        }
      });

      it("độ sáng nằm trong khoảng đã kẹp (hoặc thấp hơn do đậm thêm cho AA)", () => {
        for (const t of LESSON_TYPES) {
          expect(srgbToOklch(colors[t].color).L).toBeLessThanOrEqual(0.56 + 0.01);
        }
      });
    });
  }

  it("tên biến CSS khớp quy ước và không trùng nhau", () => {
    const all = [
      ...LESSON_TYPES.map((t) => LESSON_TYPE_COLOR_VAR[t]),
      ...LESSON_TYPES.map((t) => LESSON_TYPE_WASH_VAR[t]),
    ];
    expect(new Set(all).size).toBe(12);
    expect(LESSON_TYPE_COLOR_VAR.READING).toBe("--lh-lesson-reading");
    expect(LESSON_TYPE_WASH_VAR.READING).toBe("--lh-lesson-reading-wash");
    expect(LESSON_TYPE_RGB_VAR.READING).toBe("--lh-lesson-reading-rgb");
    const rgbNames = LESSON_TYPES.map((t) => LESSON_TYPE_RGB_VAR[t]);
    expect(new Set([...all, ...rgbNames]).size).toBe(18);
  });

  it("skin ít bão hoà KHÔNG ra màu bùn — chroma phải theo tỉ lệ appetite", () => {
    // Bẫy đã cắn lần trước: lấy chroma THÔ từ primary[600] làm Nhà Nhỏ ra nâu bùn.
    const nhaNho = lessonTypeColors(THEMES["nha-nho"].skin);
    const video = srgbToOklch(nhaNho.VIDEO.color);
    expect(video.C).toBeGreaterThan(0.05);
  });

  it("hai skin khác nhau cho bộ màu khác nhau (màu THEO skin, không cố định)", () => {
    const a = lessonTypeColors(THEMES["nha-nho"].skin);
    const b = lessonTypeColors(THEMES["hop-mau"].skin);
    expect(a.READING.color).not.toBe(b.READING.color);
  });
});
