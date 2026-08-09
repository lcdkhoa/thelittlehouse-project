import { describe, expect, it } from "vitest";
import { DEFAULT_CLIP, LANDING_COPY } from "./content";

/** Bảng copy của bề mặt marketing (D-354 pha 5). */

const LOCALES = ["vi", "en"] as const;

describe("LANDING_COPY", () => {
  it("exposes a default mascot clip", () => {
    expect(DEFAULT_CLIP).toMatch(/\.webm$/);
  });

  it.each(LOCALES)("ships a complete %s copy set — no half-translated surface", (locale) => {
    const copy = LANDING_COPY[locale];
    for (const [key, value] of Object.entries(copy)) {
      expect(value, `${locale}.${key} is empty`).toBeTruthy();
      expect(typeof value, `${locale}.${key} is not a string`).toBe("string");
    }
  });

  it("keeps both locales at exactly the same set of keys", () => {
    // Thêm một dòng copy mà quên bản dịch kia là cách phổ biến nhất để rò tiếng
    // Việt sang giao diện tiếng Anh.
    expect(Object.keys(LANDING_COPY.vi).sort()).toEqual(Object.keys(LANDING_COPY.en).sort());
  });

  it("actually says something different in each language", () => {
    expect(LANDING_COPY.vi.ctaPrimary).not.toBe(LANDING_COPY.en.ctaPrimary);
    expect(LANDING_COPY.vi.headline).not.toBe(LANDING_COPY.en.headline);
  });

  it("leads with what the product does, not with a time-of-day greeting", () => {
    // Hero cũ mở bằng "Chào buổi sáng." — không nói gì với người lần đầu vào
    // trang. Đây là chốt chặn để không ai vô tình khôi phục nó.
    expect(LANDING_COPY.vi.headline).toContain("Lớp của thầy cô");
    expect(LANDING_COPY.en.headline.toLowerCase()).toContain("your class");
    expect(JSON.stringify(LANDING_COPY)).not.toMatch(/Chào buổi|Good morning/);
  });

  it("labels the three hero numbers without baking the counts into the words", () => {
    // Con số đến từ `landing-stats.ts` (đếm từ DB). Nếu nó nằm trong câu chữ thì
    // sửa dữ liệu không sửa được trang.
    //
    // Chỉ cấm CON SỐ ĐANG DÙNG (20 môn · 6 cấp · 15 học sinh) chứ không cấm mọi
    // chữ số — "khung GDPT 2018" là tên chương trình, không phải số liệu. Cấm
    // hết chữ số thì hoặc là phải viết một regex không bao giờ đỏ được, hoặc là
    // cấm luôn cái tên chương trình.
    const counts = [
      { label: "statSubjects" as const, forbidden: "20" },
      { label: "statLevels" as const, forbidden: "6" },
      { label: "statFreeStudents" as const, forbidden: "15" },
    ];
    for (const locale of LOCALES) {
      for (const { label, forbidden } of counts) {
        const text = LANDING_COPY[locale][label];
        expect(text, `${locale}.${label} hardcodes the count "${forbidden}"`).not.toMatch(
          new RegExp(`(^|\\D)${forbidden}(\\D|$)`),
        );
      }
    }
  });
});
