import { describe, expect, it } from "vitest";
import {
  answerHasContent,
  answerWordCount,
  buildAnswersPayload,
  countWords,
  docToPlainText,
  hintsUnlocked,
  orphanAnswerIds,
  parseChoice,
  parseQuestions,
  questionPointsSum,
  readAnswers,
  stripQuestionHints,
  type AssignmentQuestion,
} from "./assignment-questions";

const q = (over: Partial<AssignmentQuestion> = {}): AssignmentQuestion => ({
  id: "q1",
  prompt: "How is the weather today?",
  inputKind: "SHORT",
  maxPoints: 5,
  ...over,
});

/** A minimal ProseMirror doc with one paragraph per string. */
const doc = (...paragraphs: string[]) => ({
  type: "doc",
  content: paragraphs.map((text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});

describe("countWords", () => {
  it("counts plain words and ignores surrounding whitespace", () => {
    expect(countWords("  The weather is sunny.  ")).toBe(4);
  });

  it("returns 0 for empty and whitespace-only input", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   \n\t ")).toBe(0);
  });

  it("counts Vietnamese diacritics as letters", () => {
    expect(countWords("Hôm nay trời nắng đẹp")).toBe(5);
  });

  it("does not count standalone punctuation as a word", () => {
    expect(countWords("Yes , really — ok ?")).toBe(3);
  });

  it("collapses newlines and repeated spaces", () => {
    expect(countWords("one\n\ntwo    three")).toBe(3);
  });

  it("counts a hyphenated or apostrophised token once", () => {
    expect(countWords("well-known don't")).toBe(2);
  });
});

describe("docToPlainText", () => {
  it("joins paragraphs so adjacent words do not fuse", () => {
    // The regression this guards: without a block boundary "sunny" and "Tomorrow"
    // would join into one token and the count would come up short.
    expect(countWords(docToPlainText(doc("It is sunny", "Tomorrow is better")))).toBe(6);
  });

  it("returns an empty string for null/garbage input", () => {
    expect(docToPlainText(null)).toBe("");
    expect(docToPlainText("not a doc")).toBe("");
  });

  it("reads text out of nested marks and lists", () => {
    const nested = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "alpha beta" }] }],
            },
          ],
        },
      ],
    };
    expect(countWords(docToPlainText(nested))).toBe(2);
  });
});

describe("answerWordCount / answerHasContent", () => {
  it("counts a SHORT answer stored as a plain string", () => {
    expect(answerWordCount("The weather is sunny.")).toBe(4);
  });

  it("counts a LONG answer stored as a doc", () => {
    expect(answerWordCount(doc("one two three"))).toBe(3);
  });

  it("treats null/undefined/blank as no content", () => {
    expect(answerWordCount(null)).toBe(0);
    expect(answerWordCount(undefined)).toBe(0);
    expect(answerHasContent("   ")).toBe(false);
    // An empty editor still emits a doc with one empty paragraph.
    expect(answerHasContent({ type: "doc", content: [{ type: "paragraph" }] })).toBe(false);
  });

  it("reports content for a non-empty answer of either shape", () => {
    expect(answerHasContent("hi")).toBe(true);
    expect(answerHasContent(doc("hi"))).toBe(true);
  });
});

describe("parseQuestions", () => {
  it("returns null for a missing, empty, or non-array column", () => {
    expect(parseQuestions(null)).toBeNull();
    expect(parseQuestions([])).toBeNull();
    expect(parseQuestions({ nope: true })).toBeNull();
  });

  it("drops rows without a usable id or prompt", () => {
    expect(
      parseQuestions([{ prompt: "no id" }, { id: "", prompt: "blank id" }, { id: "x" }]),
    ).toBeNull();
  });

  it("defaults a bad inputKind to SHORT and a missing maxPoints to 0", () => {
    const parsed = parseQuestions([{ id: "a", prompt: "p", inputKind: "WEIRD" }]);
    expect(parsed).toEqual([
      {
        id: "a",
        prompt: "p",
        inputKind: "SHORT",
        minWords: undefined,
        maxWords: undefined,
        maxPoints: 0,
        sample: undefined,
        explanation: undefined,
      },
    ]);
  });

  it("keeps LONG, the word limits, and the answer key", () => {
    const parsed = parseQuestions([
      {
        id: "a",
        prompt: "p",
        inputKind: "LONG",
        minWords: 20,
        maxWords: 30,
        maxPoints: 10,
        sample: "s",
        explanation: "e",
      },
    ]);
    expect(parsed?.[0]).toMatchObject({
      inputKind: "LONG",
      minWords: 20,
      maxWords: 30,
      sample: "s",
    });
  });
});

describe("stripQuestionHints", () => {
  it("removes sample and explanation", () => {
    const stripped = stripQuestionHints([q({ sample: "secret", explanation: "why" })]);
    expect(stripped).toEqual([
      {
        id: "q1",
        prompt: "How is the weather today?",
        inputKind: "SHORT",
        minWords: undefined,
        maxWords: undefined,
        maxPoints: 5,
      },
    ]);
    // Belt and braces: the serialized payload must not carry the answer at all.
    expect(JSON.stringify(stripped)).not.toContain("secret");
    expect(JSON.stringify(stripped)).not.toContain("why");
  });

  it("returns null when there are no questions", () => {
    expect(stripQuestionHints(null)).toBeNull();
    expect(stripQuestionHints([])).toBeNull();
  });
});

describe("questionPointsSum", () => {
  it("sums points and tolerates a missing value", () => {
    expect(questionPointsSum([q({ maxPoints: 5 }), q({ id: "q2", maxPoints: 15 })])).toBe(20);
    expect(questionPointsSum([q({ maxPoints: 0 })])).toBe(0);
  });
});

describe("readAnswers", () => {
  it("reads the per-question map", () => {
    expect(readAnswers({ answers: { q1: "hi" } })).toEqual({
      legacyDoc: null,
      answers: { q1: "hi" },
    });
  });

  it("keeps a legacy bare doc as legacyDoc so old submissions still render", () => {
    const legacy = doc("old free-form work");
    expect(readAnswers(legacy)).toEqual({ legacyDoc: legacy, answers: {} });
  });

  it("treats a null body as empty on both sides", () => {
    expect(readAnswers(null)).toEqual({ legacyDoc: null, answers: {} });
  });

  it("survives an `answers` key holding the wrong type", () => {
    expect(readAnswers({ answers: "corrupt" })).toEqual({ legacyDoc: null, answers: {} });
    expect(readAnswers({ answers: ["corrupt"] })).toEqual({ legacyDoc: null, answers: {} });
  });

  it("round-trips what buildAnswersPayload writes", () => {
    const answers = { q1: "short", q2: doc("long one") };
    expect(readAnswers(buildAnswersPayload(answers)).answers).toEqual(answers);
  });
});

describe("orphanAnswerIds", () => {
  it("finds answers whose question was deleted", () => {
    expect(orphanAnswerIds([q({ id: "q1" })], { q1: "kept", gone: "orphaned work" })).toEqual([
      "gone",
    ]);
  });

  it("ignores orphans that are empty — there is no work to rescue", () => {
    expect(orphanAnswerIds([q({ id: "q1" })], { gone: "   " })).toEqual([]);
  });

  it("treats every answer as an orphan when the questions are gone entirely", () => {
    expect(orphanAnswerIds(null, { a: "work" })).toEqual(["a"]);
  });
});

describe("hintsUnlocked", () => {
  const now = new Date("2026-07-26T10:00:00Z");
  const past = new Date("2026-07-25T10:00:00Z");
  const future = new Date("2026-07-27T10:00:00Z");

  it("unlocks for a teacher who has not submitted anything", () => {
    // A teacher never submits, so a submitted-only rule would lock them out of
    // their own answer key.
    expect(
      hintsUnlocked({ isTeacher: true, hasSubmission: false, dueAt: future, allowLate: true, now }),
    ).toBe(true);
  });

  it("unlocks once the student has submitted", () => {
    expect(
      hintsUnlocked({ isTeacher: false, hasSubmission: true, dueAt: future, allowLate: true, now }),
    ).toBe(true);
  });

  it("stays locked for a student who has not submitted before the deadline", () => {
    expect(
      hintsUnlocked({
        isTeacher: false,
        hasSubmission: false,
        dueAt: future,
        allowLate: false,
        now,
      }),
    ).toBe(false);
  });

  it("stays locked with no deadline at all", () => {
    expect(
      hintsUnlocked({ isTeacher: false, hasSubmission: false, dueAt: null, allowLate: true, now }),
    ).toBe(false);
  });

  it("unlocks when submissions are closed for good (past due, late refused)", () => {
    expect(
      hintsUnlocked({ isTeacher: false, hasSubmission: false, dueAt: past, allowLate: false, now }),
    ).toBe(true);
  });

  it("stays locked past the due date while late work is still accepted", () => {
    // The student can still submit, so the answer key must stay protected.
    expect(
      hintsUnlocked({ isTeacher: false, hasSubmission: false, dueAt: past, allowLate: true, now }),
    ).toBe(false);
  });
});

const choiceRaw = {
  id: "q9",
  prompt: "Hà nên chọn cách nào?",
  inputKind: "CHOICE",
  maxPoints: 10,
  context: "Hà thường mệt khi leo cầu thang.",
  hint: "Nghĩ tới nhịp tim.",
  minChars: 20,
  maxChars: 400,
  sample: "Cách 2",
  explanation: "Tăng dần an toàn hơn.",
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "Cách 1", description: "Leo liên tục" },
      { id: "o2", text: "Cách 2" },
    ],
    allowOther: false,
    explainLabel: "Vì sao em chọn cách này?",
  },
};

describe("parseQuestions — CHOICE (D-420)", () => {
  it("T-01: keeps a CHOICE question with its whole choice config and the new fields", () => {
    const [p] = parseQuestions([choiceRaw])!;
    expect(p.inputKind).toBe("CHOICE");
    expect(p.context).toBe("Hà thường mệt khi leo cầu thang.");
    expect(p.hint).toBe("Nghĩ tới nhịp tim.");
    expect(p.minChars).toBe(20);
    expect(p.maxChars).toBe(400);
    expect(p.choice).toEqual({
      multiple: false,
      options: [
        { id: "o1", text: "Cách 1", description: "Leo liên tục" },
        { id: "o2", text: "Cách 2" },
      ],
      allowOther: false,
      explainLabel: "Vì sao em chọn cách này?",
    });
  });

  it("T-01: an unknown inputKind still falls back to SHORT and never carries a choice", () => {
    const [p] = parseQuestions([{ ...choiceRaw, inputKind: "ESSAY" }])!;
    expect(p.inputKind).toBe("SHORT");
    expect(p.choice).toBeUndefined();
  });
});

describe("parseChoice (D-420)", () => {
  it("T-02: drops options without an id or text and only accepts literal true flags", () => {
    expect(
      parseChoice({
        multiple: "yes",
        allowOther: 1,
        options: [{ id: "", text: "x" }, { id: "a" }, { id: "b", text: "B" }, null],
      }),
    ).toEqual({ multiple: false, options: [{ id: "b", text: "B" }], allowOther: false });
  });

  it("T-02: a non-object yields an empty config", () => {
    expect(parseChoice(null)).toEqual({ multiple: false, options: [], allowOther: false });
    expect(parseChoice([1, 2])).toEqual({ multiple: false, options: [], allowOther: false });
  });
});

describe("stripQuestionHints — CHOICE (D-420)", () => {
  it("T-03: keeps the public fields and drops the answer key", () => {
    const [pub] = stripQuestionHints(parseQuestions([choiceRaw]))!;
    expect(pub.choice?.options.map((o) => o.text)).toEqual(["Cách 1", "Cách 2"]);
    expect(pub.context).toBe("Hà thường mệt khi leo cầu thang.");
    expect(pub.hint).toBe("Nghĩ tới nhịp tim.");
    expect(pub.maxChars).toBe(400);
    expect(pub).not.toHaveProperty("sample");
    expect(pub).not.toHaveProperty("explanation");
  });

  it("T-03: a stray field inside the raw choice never reaches the learner", () => {
    const raw = {
      ...choiceRaw,
      choice: {
        ...choiceRaw.choice,
        secret: "leak",
        options: [
          { id: "o1", text: "Cách 1", isCorrect: true },
          { id: "o2", text: "Cách 2" },
        ],
      },
    };
    const [pub] = stripQuestionHints(parseQuestions([raw]))!;
    expect(pub.choice).not.toHaveProperty("secret");
    expect(pub.choice?.options[0]).not.toHaveProperty("isCorrect");
  });
});
