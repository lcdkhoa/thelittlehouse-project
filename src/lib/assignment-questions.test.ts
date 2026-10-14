import { describe, expect, it } from "vitest";
import {
  answerCharCount,
  answerKeyUnderQuestions,
  answerHasContent,
  answerWordCount,
  buildAnswersPayload,
  countWords,
  docToPlainText,
  editableAnswers,
  hintsUnlocked,
  isChoiceAnswer,
  orphanAnswerIds,
  parseChoice,
  parseQuestions,
  questionHasAnswerKey,
  questionPointsSum,
  readAnswers,
  sanitizeAnswer,
  splitPrompt,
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
        hasAnswerKey: true,
      },
    ]);
    // Belt and braces: the serialized payload must not carry the answer at all.
    expect(JSON.stringify(stripped)).not.toContain("secret");
    expect(JSON.stringify(stripped)).not.toContain("why");
  });

  it("câu không có đáp án ⇒ hasAnswerKey false", () => {
    expect(stripQuestionHints([q()])![0].hasAnswerKey).toBe(false);
  });

  it("returns null when there are no questions", () => {
    expect(stripQuestionHints(null)).toBeNull();
    expect(stripQuestionHints([])).toBeNull();
  });
});

describe("splitPrompt", () => {
  it("dòng đầu là tiêu đề, phần còn lại là phụ đề", () => {
    expect(splitPrompt("Hà nên chọn cách nào?\nLựa chọn phương án và nêu lí do.")).toEqual({
      title: "Hà nên chọn cách nào?",
      rest: "Lựa chọn phương án và nêu lí do.",
    });
  });
  it("một dòng ⇒ rest null; CRLF và khoảng trắng thừa bị cắt", () => {
    expect(splitPrompt("  Define entropy  ")).toEqual({ title: "Define entropy", rest: null });
    expect(splitPrompt("A\r\n\r\n")).toEqual({ title: "A", rest: null });
    expect(splitPrompt("A\r\nB\nC")).toEqual({ title: "A", rest: "B\nC" });
  });
});

describe("questionHasAnswerKey", () => {
  it("đọc cờ public của học sinh", () => {
    expect(questionHasAnswerKey({ ...q(), hasAnswerKey: true })).toBe(true);
    expect(questionHasAnswerKey({ ...q(), hasAnswerKey: false })).toBe(false);
  });
  it("đọc thẳng sample/explanation trong payload đầy đủ của giáo viên", () => {
    expect(questionHasAnswerKey(q({ sample: "s" }))).toBe(true);
    expect(questionHasAnswerKey(q({ explanation: "e" }))).toBe(true);
    expect(questionHasAnswerKey(q())).toBe(false);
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

const single: AssignmentQuestion = {
  id: "q1",
  prompt: "Chọn một",
  inputKind: "CHOICE",
  maxPoints: 5,
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "A" },
      { id: "o2", text: "B" },
      { id: "o3", text: "C" },
    ],
    allowOther: true,
    explainLabel: "Vì sao?",
  },
};
const multi: AssignmentQuestion = {
  ...single,
  id: "q2",
  choice: { ...single.choice!, multiple: true, allowOther: false, explainLabel: undefined },
};

describe("ChoiceAnswer helpers (D-420)", () => {
  it("T-04: isChoiceAnswer recognises the shape only", () => {
    expect(isChoiceAnswer({ selected: [] })).toBe(true);
    expect(isChoiceAnswer({ selected: "o1" })).toBe(false);
    expect(isChoiceAnswer([{ selected: [] }])).toBe(false);
    expect(isChoiceAnswer("o1")).toBe(false);
    expect(isChoiceAnswer(null)).toBe(false);
  });

  it("T-04: a pick alone, an 'other' alone, or a written reason alone counts as content", () => {
    expect(answerHasContent({ selected: ["o1"] })).toBe(true);
    expect(answerHasContent({ selected: [], other: " đi bộ " })).toBe(true);
    expect(answerHasContent({ selected: [], text: "Vì an toàn" })).toBe(true);
    expect(answerHasContent({ selected: [], other: "   ", text: " " })).toBe(false);
  });

  it("T-04: word count of a ChoiceAnswer is the word count of its explanation", () => {
    expect(answerWordCount({ selected: ["o1"], text: "Vì tập tăng dần" })).toBe(4);
    expect(answerWordCount({ selected: ["o1"] })).toBe(0);
  });

  it("T-05: answerCharCount collapses whitespace and trims, for every shape", () => {
    expect(answerCharCount("  ab   cd \n")).toBe(5);
    expect(answerCharCount(doc("ab", "cd"))).toBe(5);
    expect(answerCharCount({ selected: ["o1"], text: " a\n\nb " })).toBe(3);
    expect(answerCharCount({ selected: ["o1"] })).toBe(0);
    expect(answerCharCount(null)).toBe(0);
    expect(answerCharCount(42)).toBe(0);
  });

  it("T-07: orphanAnswerIds sees a choice-only answer as real work", () => {
    expect(orphanAnswerIds([single], { gone: { selected: ["o1"] } })).toEqual(["gone"]);
  });
});

describe("sanitizeAnswer (D-420, spec §4.4)", () => {
  it("T-06 rule 0: undefined stays undefined", () => {
    expect(sanitizeAnswer(single, undefined)).toEqual({ ok: true, value: undefined });
  });

  it("T-06 rule 1: SHORT/LONG values pass through untouched", () => {
    const raw = { anything: 1 };
    expect(sanitizeAnswer({ ...single, inputKind: "LONG", choice: undefined }, raw)).toEqual({
      ok: true,
      value: raw,
    });
  });

  it("T-06 rules 1-2: a CHOICE value of the wrong shape is rejected", () => {
    expect(sanitizeAnswer(single, "o1")).toEqual({ ok: false });
    expect(sanitizeAnswer(single, { selected: [1] })).toEqual({ ok: false });
  });

  it("T-06 rules 3-4: unknown ids drop, duplicates collapse, order follows the options", () => {
    expect(sanitizeAnswer(multi, { selected: ["o3", "ghost", "o1", "o3"] })).toEqual({
      ok: true,
      value: { selected: ["o1", "o3"] },
    });
  });

  it("T-06 rule 5: two picks on a single-choice question are rejected", () => {
    expect(sanitizeAnswer(single, { selected: ["o1", "o2"] })).toEqual({ ok: false });
  });

  it("T-06 rule 6: 'other' is trimmed when allowed, dropped when not, rejected when too long or not a string", () => {
    expect(sanitizeAnswer(single, { selected: ["o1"], other: "  đi bộ  " })).toEqual({
      ok: true,
      value: { selected: ["o1"], other: "đi bộ" },
    });
    expect(sanitizeAnswer(multi, { selected: ["o1"], other: "x" })).toEqual({
      ok: true,
      value: { selected: ["o1"] },
    });
    expect(sanitizeAnswer(single, { selected: ["o1"], other: "x".repeat(501) })).toEqual({
      ok: false,
    });
    expect(sanitizeAnswer(single, { selected: ["o1"], other: 5 })).toEqual({ ok: false });
  });

  it("T-06 rule 7: the explanation keeps its line breaks, is dropped without a box, rejected when too long", () => {
    expect(sanitizeAnswer(single, { selected: ["o1"], text: "Dòng 1\nDòng 2\n" })).toEqual({
      ok: true,
      value: { selected: ["o1"], text: "Dòng 1\nDòng 2\n" },
    });
    expect(sanitizeAnswer(multi, { selected: ["o1"], text: "x" })).toEqual({
      ok: true,
      value: { selected: ["o1"] },
    });
    expect(sanitizeAnswer(single, { selected: ["o1"], text: "x".repeat(10001) })).toEqual({
      ok: false,
    });
    expect(sanitizeAnswer(single, { selected: ["o1"], text: [] })).toEqual({ ok: false });
  });

  it("T-06 rule 8: nothing left after cleaning ⇒ no answer at all", () => {
    expect(sanitizeAnswer(single, { selected: ["ghost"], other: "  ", text: " " })).toEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("editableAnswers (review #1 of D-420)", () => {
  // The teacher may change a question's kind after a student answered. The edit
  // form must hold only what each CURRENT field can show — otherwise a hidden
  // stale value is re-posted (and a CHOICE question refuses it with 400).
  const qs = parseQuestions([
    {
      id: "c",
      prompt: "p",
      inputKind: "CHOICE",
      maxPoints: 1,
      choice: {
        multiple: false,
        allowOther: false,
        options: [
          { id: "a", text: "A" },
          { id: "b", text: "B" },
        ],
      },
    },
    { id: "s", prompt: "p", inputKind: "SHORT", maxPoints: 1 },
    { id: "l", prompt: "p", inputKind: "LONG", maxPoints: 1 },
  ]);
  const doc = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }],
  };

  it("keeps every answer whose shape the current field shows", () => {
    const answers = { c: { selected: ["a"] }, s: "ngắn", l: doc };
    expect(editableAnswers(qs, answers)).toEqual(answers);
  });

  it("drops a string or doc left under a question that is now CHOICE", () => {
    expect(editableAnswers(qs, { c: "câu cũ" })).toEqual({});
    expect(editableAnswers(qs, { c: doc })).toEqual({});
  });

  it("drops a ChoiceAnswer left under a question that is now SHORT or LONG", () => {
    expect(editableAnswers(qs, { s: { selected: ["a"] }, l: { selected: ["b"] } })).toEqual({});
  });

  it("drops a doc left under a question that is now SHORT", () => {
    expect(editableAnswers(qs, { s: doc })).toEqual({});
  });

  it("keeps a string under LONG — the editor shows it as text", () => {
    expect(editableAnswers(qs, { l: "cũ" })).toEqual({ l: "cũ" });
  });

  it("drops answers of deleted questions and handles no questions / no answers", () => {
    expect(editableAnswers(qs, { gone: "x" })).toEqual({});
    expect(editableAnswers(null, { s: "x" })).toEqual({});
    expect(editableAnswers(qs, undefined)).toEqual({});
  });
});

describe("answerKeyUnderQuestions (D-427)", () => {
  it.each([
    [{ graded: false, closed: false, selfCheckOnly: false }, false], // còn sửa được ⇒ ẩn
    [{ graded: true, closed: false, selfCheckOnly: false }, true], // đã chấm
    [{ graded: false, closed: true, selfCheckOnly: false }, true], // hết hạn, không nhận trễ
    [{ graded: false, closed: false, selfCheckOnly: true }, true], // học viên tự do (R1)
  ])("%o ⇒ %s", (opts, expected) => {
    expect(answerKeyUnderQuestions(opts)).toBe(expected);
  });
});
