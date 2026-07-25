import { describe, expect, it } from "vitest";
import { quizSchema } from "./validation";

/** Câu MATCHING tối thiểu hợp lệ, kèm data tuỳ biến. */
const quizWith = (data: Record<string, unknown>) => ({
  questions: [
    {
      prompt: "Four people talk about the Internet.",
      type: "MATCHING",
      points: 1,
      data,
    },
  ],
});

const basePairs = [
  { left: "Speaker A", right: "communicate with friends" },
  { left: "Speaker B", right: "buy groceries online" },
];

describe("quizSchema — MATCHING extraRights/matchStyle", () => {
  it("chấp nhận extraRights + matchStyle dropdown", () => {
    const parsed = quizSchema.parse(
      quizWith({ pairs: basePairs, extraRights: ["watch films"], matchStyle: "dropdown" }),
    );
    const data = parsed.questions[0].data as { extraRights: string[]; matchStyle: string };
    expect(data.extraRights).toEqual(["watch films"]);
    expect(data.matchStyle).toBe("dropdown");
  });

  it("vẫn chấp nhận câu MATCHING cũ không có hai field mới", () => {
    expect(() => quizSchema.parse(quizWith({ pairs: basePairs }))).not.toThrow();
  });

  it("từ chối matchStyle lạ", () => {
    expect(() =>
      quizSchema.parse(quizWith({ pairs: basePairs, matchStyle: "carousel" })),
    ).toThrow();
  });

  it("từ chối distractor trùng text với đáp án đúng của một cặp", () => {
    expect(() =>
      quizSchema.parse(quizWith({ pairs: basePairs, extraRights: ["Buy Groceries Online"] })),
    ).toThrow(/trùng|duplicate/i);
  });

  it("từ chối hai distractor trùng nhau", () => {
    expect(() =>
      quizSchema.parse(quizWith({ pairs: basePairs, extraRights: ["watch films", "watch films"] })),
    ).toThrow(/trùng|duplicate/i);
  });

  it("từ chối distractor rỗng", () => {
    expect(() => quizSchema.parse(quizWith({ pairs: basePairs, extraRights: [""] }))).toThrow();
  });
});
