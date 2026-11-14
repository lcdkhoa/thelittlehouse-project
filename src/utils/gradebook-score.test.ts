import { describe, expect, it } from "vitest";
import { averageOnTen, formatAverage, formatScore } from "./gradebook-score";

describe("averageOnTen", () => {
  it("quy từng cột về thang 10 rồi lấy trung bình, làm tròn 1 chữ số", () => {
    expect(
      averageOnTen(
        [
          { lessonId: "a", max: 10 },
          { lessonId: "b", max: 50 },
        ],
        { a: { score: 8 }, b: { score: 45 } },
      ),
    ).toBe(8.5);
  });

  it("không để sai số dấu phẩy động làm tròn xuống (28,5/100 ⇒ 2,9)", () => {
    expect(averageOnTen([{ lessonId: "a", max: 100 }], { a: { score: 28.5 } })).toBe(2.9);
  });

  it("bỏ qua cột max = 0 dù ô đã có điểm", () => {
    expect(
      averageOnTen(
        [
          { lessonId: "a", max: 0 },
          { lessonId: "b", max: 10 },
        ],
        { a: { score: 9 }, b: { score: 8 } },
      ),
    ).toBe(8);
  });

  it("bỏ qua ô chưa có điểm và ô không tồn tại", () => {
    expect(
      averageOnTen(
        [
          { lessonId: "a", max: 10 },
          { lessonId: "b", max: 10 },
          { lessonId: "c", max: 10 },
        ],
        { a: { score: 5 }, b: { score: null } },
      ),
    ).toBe(5);
  });

  it("không có ô nào có điểm ⇒ null", () => {
    expect(averageOnTen([{ lessonId: "a", max: 10 }], {})).toBeNull();
    expect(averageOnTen([], {})).toBeNull();
  });
});

describe("formatScore / formatAverage", () => {
  it("formatAverage luôn đúng 1 chữ số thập phân", () => {
    expect(formatAverage(8.5, "vi")).toBe("8,5");
    expect(formatAverage(8.5, "en")).toBe("8.5");
    expect(formatAverage(9, "vi")).toBe("9,0");
  });

  it("formatScore tối đa 2 chữ số thập phân", () => {
    expect(formatScore(8.25, "vi")).toBe("8,25");
    expect(formatScore(8, "en")).toBe("8");
  });
});
