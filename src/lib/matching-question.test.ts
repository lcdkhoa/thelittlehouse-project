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
    const { rights, rightsMedia } = assembleRights(pairs, undefined, noShuffle);
    expect(rights).toEqual(["communicate with friends", "buy groceries online"]);
    expect(rightsMedia).toEqual([null, null]);
  });

  it("gộp extraRights vào cột phải với media null", () => {
    const { rights, rightsMedia } = assembleRights(pairs, ["watch films"], noShuffle);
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
    const { rights, rightsMedia } = assembleRights(withMedia, ["r3"], reverse);
    const i = rights.indexOf("r1");
    expect(rightsMedia[i]).toEqual({ url: "u1", kind: "IMAGE" });
    expect(rightsMedia[rights.indexOf("r3")]).toBeNull();
  });

  it("bỏ qua extraRights rỗng / chỉ có khoảng trắng", () => {
    const { rights } = assembleRights(pairs, ["", "   ", "watch films"], noShuffle);
    expect(rights).toHaveLength(3);
    expect(rights).toContain("watch films");
  });

  it("trim extraRights", () => {
    const { rights } = assembleRights([], ["  watch films  "], noShuffle);
    expect(rights).toEqual(["watch films"]);
  });

  it("trộn thật khi không truyền shuffleFn (mặc định Fisher–Yates)", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ left: `l${i}`, right: `r${i}` }));
    const { rights } = assembleRights(many, undefined);
    expect([...rights].sort()).toEqual(many.map((p) => p.right).sort());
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
