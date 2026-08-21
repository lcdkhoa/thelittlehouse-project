import { afterEach, describe, expect, it, vi } from "vitest";
import {
  gradeGroup,
  gradeLeaf,
  groupAnswerKey,
  groupPoints,
  isGroupChildType,
  stripGroup,
  stripLeaf,
  type GroupChild,
  type GroupData,
} from "./group-question";
import { encodeClassificationPlacement } from "./classification-question";

describe("isGroupChildType", () => {
  it("accepts allowed leaf types and rejects others", () => {
    expect(isGroupChildType("SINGLE_CHOICE")).toBe(true);
    expect(isGroupChildType("FILL_BLANK")).toBe(true);
    expect(isGroupChildType("CLASSIFICATION")).toBe(true);
    expect(isGroupChildType("GROUP")).toBe(false); // groups can't nest
    expect(isGroupChildType("nonsense")).toBe(false);
  });
});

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

const matchingChild: GroupChild = {
  id: "ch5",
  type: "MATCHING",
  prompt: "Match capitals",
  points: 4,
  data: {
    pairs: [
      { left: "Vietnam", right: "Hanoi", leftMedia: { url: "https://x/vn.png", kind: "IMAGE" } },
      { left: "France", right: "Paris", rightMedia: { url: "https://x/paris.png", kind: "IMAGE" } },
    ],
    matchPartial: false,
  },
};

const emptyClassifyChild: GroupChild = {
  id: "ch6",
  type: "CLASSIFICATION",
  prompt: "Sort (unconfigured)",
  points: 2,
  data: {},
};

// Defensive-branch fixtures: authoring can leave a leaf's own data incomplete
// (e.g. a half-saved draft); these must degrade to empty/incorrect, not throw.
const noDataFillChild: GroupChild = {
  id: "ch7",
  type: "FILL_BLANK",
  prompt: "No blanks configured <1>",
  points: 1,
};
const noDataMatchingChild: GroupChild = {
  id: "ch8",
  type: "MATCHING",
  prompt: "No pairs configured",
  points: 2,
};
const noOptionsChoiceChild: GroupChild = {
  id: "ch9",
  type: "SINGLE_CHOICE",
  prompt: "No options configured",
  points: 1,
};
const mediaChoiceChild: GroupChild = {
  id: "ch10",
  type: "SINGLE_CHOICE",
  prompt: "Pick the image",
  points: 1,
  options: [
    { text: "A", isCorrect: false, mediaUrl: "https://x/a.png", mediaKind: "IMAGE" },
    { text: "B", isCorrect: true, mediaUrl: "https://x/b.png" },
  ],
};
const orderingChild: GroupChild = {
  id: "ch12",
  type: "ORDERING",
  prompt: "Order the steps",
  points: 2,
  data: {
    ordering: {
      items: ["step one", "step two", "step three"],
      partialCredit: false,
    },
  },
};
// A points value missing at runtime despite the type (imperfect authored JSON).
const noPointsChild: GroupChild = {
  id: "ch11",
  type: "SINGLE_CHOICE",
  prompt: "No explicit points",
  points: undefined as unknown as number,
  options: [{ text: "A", isCorrect: true }],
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
  it("returns correct=false, earned=0 for a CLASSIFICATION child with no config", () => {
    // Defensive branch: an authored child missing data.classification must never
    // throw or silently award points.
    const g = gradeLeaf(emptyClassifyChild, [encodeClassificationPlacement("k1", "x")]);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
    expect(g.correctClassification).toBeNull();
  });
  it("grades a MATCHING child fully correct (all-or-nothing, matchPartial=false)", () => {
    const g = gradeLeaf(matchingChild, ["Hanoi", "Paris"]);
    expect(g.correct).toBe(true);
    expect(g.earned).toBe(4);
    expect(g.correctPairs).toEqual([
      { left: "Vietnam", right: "Hanoi" },
      { left: "France", right: "Paris" },
    ]);
  });
  it("grades a MATCHING child with one wrong pair as fully incorrect when matchPartial=false", () => {
    const g = gradeLeaf(matchingChild, ["Hanoi", "Berlin"]);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
  });
  it("grades a MATCHING child with partial credit when matchPartial=true", () => {
    const partialChild: GroupChild = {
      ...matchingChild,
      data: { ...matchingChild.data, matchPartial: true },
    };
    const g = gradeLeaf(partialChild, ["Hanoi", "Berlin"]);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(2); // 1 of 2 pairs correct * 4 points / 2 pairs
  });
  it("grades a MATCHING child with no answers as incorrect, not a throw", () => {
    const g = gradeLeaf(matchingChild, []);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
  });

  it("grades a FILL_BLANK child with no configured blanks as incorrect, not a throw", () => {
    const g = gradeLeaf(noDataFillChild, ["anything"]);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
    expect(g.correctBlanks).toEqual([]);
  });

  it("grades a MATCHING child with no configured pairs as incorrect, not a throw", () => {
    const g = gradeLeaf(noDataMatchingChild, []);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
    expect(g.correctPairs).toEqual([]);
  });

  it("grades a choice child with no options field against a vacuously-matching empty answer", () => {
    // Defensive branch: `child.options ?? []`. With no options and no given
    // answers, the correct-key set and the selection are both empty and equal.
    const g = gradeLeaf(noOptionsChoiceChild, []);
    expect(g.correct).toBe(true);
    expect(g.earned).toBe(noOptionsChoiceChild.points);
    expect(g.correctOptionKeys).toEqual([]);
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

  it("includes a MATCHING child's score in the composite total", () => {
    const withMatching: GroupData = { children: [choiceChild, matchingChild] };
    const answers: Record<string, string[]> = {
      [groupAnswerKey("q", "ch1")]: ["1"],
      [groupAnswerKey("q", "ch5")]: ["Hanoi", "Paris"],
    };
    const g = gradeGroup(withMatching, (childId) => answers[groupAnswerKey("q", childId)] ?? []);
    expect(g.points).toBe(6); // 2 + 4
    expect(g.earned).toBe(6);
    expect(g.correct).toBe(true);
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

  it("strips a MATCHING child's rights into a shuffled-but-complete set, carrying media", () => {
    const pub = stripGroup({ children: [matchingChild] });
    const [m] = pub.children;
    // Lefts stay in authored order (never shuffled).
    expect(m.payload.lefts).toEqual(["Vietnam", "France"]);
    expect(m.payload.leftsMedia).toEqual([{ url: "https://x/vn.png", kind: "IMAGE" }, null]);
    // Rights are a permutation of the authored rights (shuffle order not asserted).
    expect(m.payload.rights?.slice().sort()).toEqual(["Hanoi", "Paris"]);
    expect(m.payload.rightsMedia).toHaveLength(2);
    // The correct-answer mapping (left→right) must never leak in the public payload.
    expect(m.payload).not.toHaveProperty("pairs");
  });

  it("strips a CLASSIFICATION child with no config to an empty payload, not a throw", () => {
    const pub = stripGroup({ children: [emptyClassifyChild] });
    expect(pub.children[0].payload).toEqual({});
  });

  it("treats a FILL_BLANK child with no configured blanks as zero blanks", () => {
    const pub = stripLeaf(noDataFillChild);
    expect(pub.blankCount).toBe(0);
    expect(pub.mathBlanks).toEqual([]);
  });

  it("treats a MATCHING child with no configured pairs as empty lefts/rights", () => {
    const pub = stripLeaf(noDataMatchingChild);
    expect(pub.lefts).toEqual([]);
    expect(pub.leftsMedia).toEqual([]);
    expect(pub.rights).toEqual([]);
    expect(pub.rightsMedia).toEqual([]);
  });

  // Con MATCHING trong GROUP đi qua đúng `assembleRights` như câu top-level, nên
  // luật gộp đáp án trùng ở dropdown phải giống hệt (bẫy hai-đường-code D-213).
  it("gộp đáp án trùng cho con MATCHING dropdown, giữ nguyên ở style connect", () => {
    const pairs = [
      { left: "1", right: "Both" },
      { left: "2", right: "Woman" },
      { left: "3", right: "Both" },
    ];
    const dropdown = stripLeaf({
      id: "chd",
      type: "MATCHING",
      prompt: "Topic",
      points: 2,
      data: { pairs, extraRights: ["Man"], matchStyle: "dropdown" },
    });
    expect([...dropdown.rights!].sort()).toEqual(["Both", "Man", "Woman"]);
    expect(dropdown.rightsMedia).toHaveLength(3);

    const connect = stripLeaf({
      id: "chc",
      type: "MATCHING",
      prompt: "Topic",
      points: 2,
      data: { pairs, extraRights: ["Man"] },
    });
    expect([...connect.rights!].sort()).toEqual(["Both", "Both", "Man", "Woman"]);
  });

  it("treats a choice child with no options field as an empty option list", () => {
    const pub = stripLeaf(noOptionsChoiceChild);
    expect(pub.options).toEqual([]);
  });

  it("carries an option's media through, defaulting mediaKind to null when the option omits it", () => {
    const pub = stripLeaf(mediaChoiceChild);
    expect(pub.options).toEqual([
      { key: "0", text: "A", mediaUrl: "https://x/a.png", mediaKind: "IMAGE" },
      { key: "1", text: "B", mediaUrl: "https://x/b.png", mediaKind: null },
    ]);
  });

  it("shuffles an ORDERING child via stripLeaf without leaking authored order (D-254)", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const authored = orderingChild.data!.ordering!.items;
    const pub = stripLeaf(orderingChild);
    expect(pub.ordering?.partialCredit).toBe(false);
    expect([...pub.ordering!.items].sort()).toEqual([...authored].sort());
    expect(pub.ordering!.items).toEqual(["step two", "step three", "step one"]);
    expect(pub.ordering!.items).not.toEqual(authored);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
});

describe("groupPoints defensive fallback", () => {
  it("treats a child with a missing points value as 0 rather than NaN", () => {
    expect(groupPoints({ children: [choiceChild, noPointsChild] })).toBe(choiceChild.points);
  });
});
