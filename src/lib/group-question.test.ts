import { describe, it, expect } from "vitest";
import {
  gradeGroup,
  gradeLeaf,
  groupAnswerKey,
  groupPoints,
  stripGroup,
  type GroupChild,
  type GroupData,
} from "./group-question";
import { encodeClassificationPlacement } from "./classification-question";

const choiceChild: GroupChild = {
  id: "ch1",
  type: "SINGLE_CHOICE",
  prompt: "Pick B",
  points: 2,
  options: [
    { text: "A", isCorrect: false },
    { text: "B", isCorrect: true },
  ],
};
const fillChild: GroupChild = {
  id: "ch2",
  type: "FILL_BLANK",
  prompt: "2+2=<1>",
  points: 1,
  data: { blanks: [{ accept: ["4", "four"] }] },
};
const classifyChild: GroupChild = {
  id: "ch3",
  type: "CLASSIFICATION",
  prompt: "Sort",
  points: 2,
  data: {
    classification: {
      categories: [
        { id: "x", label: "X" },
        { id: "y", label: "Y" },
      ],
      cards: [
        { id: "k1", text: "1", categoryId: "x" },
        { id: "k2", text: "2", categoryId: "y" },
      ],
      partialCredit: true,
    },
  },
};

const mathFillChild: GroupChild = {
  id: "ch4",
  type: "FILL_BLANK",
  prompt: "Đạo hàm của x^3 là <1>",
  points: 1,
  data: { blanks: [{ accept: ["$3x^2$"] }] },
};

describe("gradeLeaf", () => {
  it("grades a choice child by option index key", () => {
    expect(gradeLeaf(choiceChild, ["1"]).correct).toBe(true);
    expect(gradeLeaf(choiceChild, ["0"]).correct).toBe(false);
  });
  it("grades a fill-blank child case-insensitively", () => {
    expect(gradeLeaf(fillChild, ["FOUR"]).earned).toBe(1);
    expect(gradeLeaf(fillChild, ["5"]).earned).toBe(0);
  });
  it("grades a math fill-blank child on normalized LaTeX (D-183)", () => {
    // The learner's mathfield emits `$3x^{2}$`; braces/spacing must not fail it.
    expect(gradeLeaf(mathFillChild, ["$3x^{2}$"]).earned).toBe(1);
    expect(gradeLeaf(mathFillChild, ["$3x^3$"]).earned).toBe(0);
  });
  it("grades a classification child with partial credit", () => {
    const g = gradeLeaf(classifyChild, [encodeClassificationPlacement("k1", "x")]);
    expect(g.earned).toBe(1); // 1 of 2 cards → half of 2 points
    expect(g.correct).toBe(false);
  });
});

describe("gradeGroup", () => {
  const group: GroupData = { stimulus: "ctx", children: [choiceChild, fillChild, classifyChild] };

  it("sums children scores and reports per-child results", () => {
    const answers: Record<string, string[]> = {
      [groupAnswerKey("q", "ch1")]: ["1"],
      [groupAnswerKey("q", "ch2")]: ["4"],
      [groupAnswerKey("q", "ch3")]: [
        encodeClassificationPlacement("k1", "x"),
        encodeClassificationPlacement("k2", "y"),
      ],
    };
    const g = gradeGroup(group, (childId) => answers[groupAnswerKey("q", childId)] ?? []);
    expect(g.points).toBe(5);
    expect(g.earned).toBe(5);
    expect(g.correct).toBe(true);
    expect(g.children).toHaveLength(3);
  });

  it("is incorrect when any child is wrong", () => {
    const g = gradeGroup(group, () => []);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
  });

  it("groupPoints sums child points", () => {
    expect(groupPoints(group)).toBe(5);
  });
});

describe("stripGroup", () => {
  it("removes answer keys from every child", () => {
    const pub = stripGroup({ stimulus: "ctx", children: [choiceChild, fillChild, classifyChild] });
    expect(pub.stimulus).toBe("ctx");
    const [c1, c2, c3] = pub.children;
    // Choice options carry an index key and text, never isCorrect.
    expect(c1.payload.options).toEqual([
      { key: "0", text: "A" },
      { key: "1", text: "B" },
    ]);
    expect(c2.payload.blankCount).toBe(1);
    // Classification cards stripped of categoryId.
    expect(c3.payload.classification?.cards.every((k) => !("categoryId" in k))).toBe(true);
  });

  it("flags math blanks without leaking the answer (D-183)", () => {
    const pub = stripGroup({ children: [fillChild, mathFillChild] });
    const [plain, math] = pub.children;
    expect(plain.payload.mathBlanks).toEqual([false]);
    expect(math.payload.mathBlanks).toEqual([true]);
    // The flag is the *only* thing that leaks — never the accepted answers.
    expect(JSON.stringify(pub)).not.toContain("3x^2");
  });
});
