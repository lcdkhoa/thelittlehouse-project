import { describe, expect, it } from "vitest";
import {
  assembleRights,
  duplicateRightTexts,
  resolveMatchStyle,
  type MatchingPair,
} from "./matching-question";

/** Shuffle giả: giữ nguyên thứ tự, để assert được kết quả. */
const noShuffle = <T>(a: T[]): T[] => [...a];

const pairs: MatchingPair[] = [
  { left: "Speaker A", right: "communicate with friends" },
  { left: "Speaker B", right: "buy groceries online" },
];

describe("resolveMatchStyle", () => {
  it("mặc định là connect khi thiếu hoặc không hợp lệ (tương thích ngược)", () => {
    expect(resolveMatchStyle(undefined)).toBe("connect");
    expect(resolveMatchStyle(null)).toBe("connect");
    expect(resolveMatchStyle("nonsense")).toBe("connect");
  });

  it("nhận đúng hai giá trị hợp lệ", () => {
    expect(resolveMatchStyle("connect")).toBe("connect");
    expect(resolveMatchStyle("dropdown")).toBe("dropdown");
  });
});

describe("assembleRights", () => {
  it("không có extraRights thì cột phải đúng bằng các cặp", () => {
    const { rights, rightsMedia } = assembleRights(pairs, undefined, { shuffleFn: noShuffle });
    expect(rights).toEqual(["communicate with friends", "buy groceries online"]);
    expect(rightsMedia).toEqual([null, null]);
  });

  it("gộp extraRights vào cột phải với media null", () => {
    const { rights, rightsMedia } = assembleRights(pairs, ["watch films"], {
      shuffleFn: noShuffle,
    });
    expect(rights).toEqual(["communicate with friends", "buy groceries online", "watch films"]);
    expect(rightsMedia).toEqual([null, null, null]);
  });

  it("giữ media của cặp gắn đúng với text của nó sau khi trộn", () => {
    const withMedia: MatchingPair[] = [
      { left: "A", right: "r1", rightMedia: { url: "u1", kind: "IMAGE" } },
      { left: "B", right: "r2", rightMedia: null },
    ];
    // Shuffle đảo ngược: media phải đi theo text, không được lệch index.
    const reverse = <T>(a: T[]): T[] => [...a].reverse();
    const { rights, rightsMedia } = assembleRights(withMedia, ["r3"], { shuffleFn: reverse });
    const i = rights.indexOf("r1");
    expect(rightsMedia[i]).toEqual({ url: "u1", kind: "IMAGE" });
    expect(rightsMedia[rights.indexOf("r3")]).toBeNull();
  });

  it("bỏ qua extraRights rỗng / chỉ có khoảng trắng", () => {
    const { rights } = assembleRights(pairs, ["", "   ", "watch films"], { shuffleFn: noShuffle });
    expect(rights).toHaveLength(3);
    expect(rights).toContain("watch films");
  });

  it("trim extraRights", () => {
    const { rights } = assembleRights([], ["  watch films  "], { shuffleFn: noShuffle });
    expect(rights).toEqual(["watch films"]);
  });

  it("trộn thật khi không truyền shuffleFn (mặc định Fisher–Yates)", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ left: `l${i}`, right: `r${i}` }));
    const { rights } = assembleRights(many, undefined);
    expect([...rights].sort()).toEqual(many.map((p) => p.right).sort());
  });
});

/**
 * Đề APTIS Multiple Matching: nhiều dòng dùng CHUNG một đáp án (Man / Woman /
 * Both). Ở style dropdown, mỗi dòng liệt kê cả cột phải, nên cột phải chứa
 * "Both" ba lần thì danh sách xổ xuống hiện "Both" ba lần (bug khách báo).
 */
const aptisPairs: MatchingPair[] = [
  { left: "1. There is too much information on the internet", right: "Both" },
  { left: "2. Using internet requires skills", right: "Woman" },
  { left: "3. The internet is changing the way we think", right: "Both" },
  { left: "4. Internet has made people less patient", right: "Both" },
];

describe("assembleRights — gộp đáp án trùng ở style dropdown", () => {
  it("dropdown: mỗi text chỉ còn MỘT mục, giữ thứ tự tác giả trước khi trộn", () => {
    const { rights, rightsMedia } = assembleRights(aptisPairs, ["Man"], {
      style: "dropdown",
      shuffleFn: noShuffle,
    });
    expect(rights).toEqual(["Both", "Woman", "Man"]);
    expect(rightsMedia).toHaveLength(rights.length);
  });

  // Chủ repo chốt: HOA/thường là khác biệt NHÌN THẤY ĐƯỢC, "Both" và "both" có thể
  // là hai đáp án giáo viên cố ý viết khác nhau ⇒ không được gộp. Khoảng trắng thừa
  // thì ngược lại — vô hình trên màn hình — nên vẫn gộp.
  it("dropdown: PHÂN BIỆT hoa/thường, nhưng bỏ qua khoảng trắng thừa", () => {
    const variants: MatchingPair[] = [
      { left: "l1", right: "Both" },
      { left: "l2", right: "  both " },
      { left: "l3", right: "  Both  " },
      { left: "l4", right: "Woman" },
    ];
    const { rights } = assembleRights(variants, undefined, {
      style: "dropdown",
      shuffleFn: noShuffle,
    });
    expect(rights).toEqual(["Both", "  both ", "Woman"]);
  });

  // Hai chuỗi LaTeX khác nhau nhưng KaTeX vẽ ra y hệt thì vẫn là hai mục không
  // phân biệt được trên màn hình ⇒ vẫn gộp. `normalizeMathAnswer` vốn đã giữ
  // nguyên hoa/thường (trong toán `x` khác `X`), nên nhánh này không phá luật trên.
  it("dropdown: gộp hai biến thể LaTeX vẽ ra giống hệt nhau", () => {
    const variants: MatchingPair[] = [
      { left: "l1", right: "$\\dfrac{1}{2}$" },
      { left: "l2", right: "$\\frac12$" },
      { left: "l3", right: "$X$" },
      { left: "l4", right: "$x$" },
    ];
    const { rights } = assembleRights(variants, undefined, {
      style: "dropdown",
      shuffleFn: noShuffle,
    });
    expect(rights).toEqual(["$\\dfrac{1}{2}$", "$X$", "$x$"]);
  });

  it("dropdown: giữ media của lần xuất hiện ĐẦU tiên, không lệch index", () => {
    const withMedia: MatchingPair[] = [
      { left: "l1", right: "Both", rightMedia: { url: "u1", kind: "IMAGE" } },
      { left: "l2", right: "Both", rightMedia: { url: "u2", kind: "IMAGE" } },
      { left: "l3", right: "Woman", rightMedia: null },
    ];
    const { rights, rightsMedia } = assembleRights(withMedia, undefined, {
      style: "dropdown",
      shuffleFn: noShuffle,
    });
    expect(rights).toEqual(["Both", "Woman"]);
    expect(rightsMedia[rights.indexOf("Both")]).toEqual({ url: "u1", kind: "IMAGE" });
  });

  it("dropdown: text rỗng vẫn còn đúng một mục, không bị xoá sạch", () => {
    const empties: MatchingPair[] = [
      { left: "l1", right: "" },
      { left: "l2", right: "  " },
      { left: "l3", right: "Woman" },
    ];
    const { rights } = assembleRights(empties, undefined, {
      style: "dropdown",
      shuffleFn: noShuffle,
    });
    expect(rights).toEqual(["", "Woman"]);
  });

  it("connect: KHÔNG gộp — nối một-một cần đủ một thẻ cho mỗi cặp", () => {
    const { rights } = assembleRights(aptisPairs, ["Man"], {
      style: "connect",
      shuffleFn: noShuffle,
    });
    expect(rights).toEqual(["Both", "Woman", "Both", "Both", "Man"]);
  });

  it("thiếu style (mặc định connect): KHÔNG gộp, giữ nguyên hành vi câu cũ", () => {
    const { rights } = assembleRights(aptisPairs, ["Man"], { shuffleFn: noShuffle });
    expect(rights).toEqual(["Both", "Woman", "Both", "Both", "Man"]);
  });
});

describe("duplicateRightTexts", () => {
  it("không có trùng thì trả về mảng rỗng", () => {
    expect(duplicateRightTexts(pairs, ["watch films"])).toEqual([]);
  });

  it("không có extraRights thì trả về mảng rỗng", () => {
    expect(duplicateRightTexts(pairs, undefined)).toEqual([]);
  });

  it("phát hiện distractor trùng text với đáp án đúng của một cặp", () => {
    expect(duplicateRightTexts(pairs, ["buy groceries online"])).toEqual(["buy groceries online"]);
  });

  it("bỏ qua khác biệt hoa/thường và khoảng trắng (chấm theo answerMatches)", () => {
    expect(duplicateRightTexts(pairs, ["  BUY Groceries Online "])).toHaveLength(1);
  });

  it("phát hiện hai distractor trùng nhau", () => {
    expect(duplicateRightTexts([], ["watch films", "watch films"])).toEqual(["watch films"]);
  });

  it("không báo trùng lặp lại nhiều lần cho cùng một text", () => {
    expect(duplicateRightTexts([], ["a", "a", "a"])).toEqual(["a"]);
  });

  it("KHÔNG báo lỗi khi hai cặp sẵn có trùng right (dữ liệu cũ, không hồi tố)", () => {
    const dupPairs = [{ right: "same" }, { right: "same" }];
    expect(duplicateRightTexts(dupPairs, undefined)).toEqual([]);
  });
});
