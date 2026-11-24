import { describe, expect, it } from "vitest";
import { buildQuestionResults, type SnapshotQuestion } from "@/lib/quiz-question-results";

/** Một câu trắc nghiệm đúng khuôn Prisma trả về, kèm thứ tự biên tập. */
function choiceQuestion(
  id: string,
  type: string,
  sortOrder: number,
  options: { id: string; text: string; isCorrect: boolean; sortOrder: number }[],
): SnapshotQuestion {
  return { id, type, points: 1, sortOrder, options };
}

describe("buildQuestionResults (spec 2026-11-24 §6.4)", () => {
  it("SINGLE_CHOICE chữ cái theo sortOrder dù mảng phương án đến không theo thứ tự", () => {
    const q = choiceQuestion("q1", "SINGLE_CHOICE", 1, [
      { id: "o-c", text: "Sai 2", isCorrect: false, sortOrder: 3 },
      { id: "o-a", text: "Đúng", isCorrect: true, sortOrder: 1 },
      { id: "o-b", text: "Sai 1", isCorrect: false, sortOrder: 2 },
    ]);

    // o-c đứng thứ ba theo sortOrder ⇒ "C" (không phải "A" theo vị trí trong mảng);
    // một id lạ trong bài làm bị bỏ qua.
    expect(buildQuestionResults([q], { q1: ["o-c", "ghost"] })).toEqual([
      {
        questionId: "q1",
        order: "1",
        type: "SINGLE_CHOICE",
        chosen: "C",
        correct: "A",
        isCorrect: false,
      },
    ]);
  });

  it('MULTIPLE_CHOICE nối "A, C"', () => {
    const q = choiceQuestion("q2", "MULTIPLE_CHOICE", 1, [
      { id: "o-a", text: "A", isCorrect: true, sortOrder: 1 },
      { id: "o-b", text: "B", isCorrect: false, sortOrder: 2 },
      { id: "o-c", text: "C", isCorrect: true, sortOrder: 3 },
      { id: "o-d", text: "D", isCorrect: false, sortOrder: 4 },
    ]);

    // Chọn lộn xộn ⇒ vẫn "A, C" theo thứ tự phương án.
    expect(buildQuestionResults([q], { q2: ["o-c", "o-a"] })).toEqual([
      {
        questionId: "q2",
        order: "1",
        type: "MULTIPLE_CHOICE",
        chosen: "A, C",
        correct: "A, C",
        isCorrect: true,
      },
    ]);
  });

  it("TRUE_FALSE ghi chữ phương án", () => {
    const q = choiceQuestion("q3", "TRUE_FALSE", 1, [
      { id: "o-t", text: "Đúng", isCorrect: true, sortOrder: 1 },
      { id: "o-f", text: "Sai", isCorrect: false, sortOrder: 2 },
    ]);

    expect(buildQuestionResults([q], { q3: ["o-f"] })).toEqual([
      {
        questionId: "q3",
        order: "1",
        type: "TRUE_FALSE",
        chosen: "Sai",
        correct: "Đúng",
        isCorrect: false,
      },
    ]);
  });

  it("FILL_BLANK ghi chữ em gõ và đáp án đầu tiên", () => {
    const q: SnapshotQuestion = {
      id: "q4",
      type: "FILL_BLANK",
      points: 2,
      sortOrder: 1,
      options: [],
      data: { blanks: [{ accept: ["4", "bốn"] }, { accept: ["5", "năm"] }] },
    };

    // Em gõ "bốn" (đáp án được chấp nhận thứ hai) — cột đáp án vẫn in giá trị ĐẦU.
    expect(buildQuestionResults([q], { q4: ["bốn", "5"] })).toEqual([
      {
        questionId: "q4",
        order: "1",
        type: "FILL_BLANK",
        chosen: "bốn; 5",
        correct: "4; 5",
        isCorrect: true,
      },
    ]);
  });

  it("GROUP sinh order 3.1, 3.2 với isCorrect từng câu con", () => {
    const q1 = choiceQuestion("q1", "SINGLE_CHOICE", 1, [
      { id: "o-a", text: "A", isCorrect: true, sortOrder: 1 },
    ]);
    const q2 = choiceQuestion("q2", "SINGLE_CHOICE", 2, [
      { id: "o-b", text: "B", isCorrect: true, sortOrder: 1 },
    ]);
    const group: SnapshotQuestion = {
      id: "g1",
      type: "GROUP",
      points: 2,
      sortOrder: 3,
      options: [],
      data: {
        group: {
          children: [
            {
              id: "c1",
              type: "SINGLE_CHOICE",
              prompt: "Con 1",
              points: 1,
              options: [
                { text: "A", isCorrect: true },
                { text: "B", isCorrect: false },
              ],
            },
            {
              id: "c2",
              type: "FILL_BLANK",
              prompt: "Con 2",
              points: 1,
              data: { blanks: [{ accept: ["x"] }] },
            },
          ],
        },
      },
    };

    const results = buildQuestionResults([q1, q2, group], {
      "g1::c1": ["0"], // con 1 chọn đúng
      "g1::c2": ["y"], // con 2 gõ sai
    });

    const children = results.filter((r) => r.questionId === "g1");
    expect(children.map((r) => r.order)).toEqual(["3.1", "3.2"]);
    expect(children.map((r) => r.type)).toEqual(["SINGLE_CHOICE", "FILL_BLANK"]);
    expect(children.map((r) => r.isCorrect)).toEqual([true, false]);
    expect(children[1]?.chosen).toBe("y");
    expect(children[1]?.correct).toBe("x");
  });

  it("GROUP con chọn chữ cái / chữ TRUE_FALSE theo thứ tự biên tập", () => {
    const group: SnapshotQuestion = {
      id: "g1",
      type: "GROUP",
      points: 6,
      sortOrder: 1,
      options: [],
      data: {
        group: {
          children: [
            {
              id: "c1",
              type: "SINGLE_CHOICE",
              prompt: "Con 1",
              points: 2,
              options: [
                { text: "A", isCorrect: false },
                { text: "B", isCorrect: true },
                { text: "C", isCorrect: false },
              ],
            },
            {
              id: "c2",
              type: "MULTIPLE_CHOICE",
              prompt: "Con 2",
              points: 2,
              options: [
                { text: "A", isCorrect: true },
                { text: "B", isCorrect: false },
                { text: "C", isCorrect: true },
              ],
            },
            {
              id: "c3",
              type: "TRUE_FALSE",
              prompt: "Con 3",
              points: 2,
              options: [
                { text: "Đúng", isCorrect: true },
                { text: "Sai", isCorrect: false },
              ],
            },
          ],
        },
      },
    };

    const results = buildQuestionResults([group], {
      "g1::c1": ["2"],
      "g1::c2": ["2", "0"],
      "g1::c3": ["1"],
    });

    expect(results.map((r) => r.chosen)).toEqual(["C", "A, C", "Sai"]);
    expect(results.map((r) => r.correct)).toEqual(["B", "A, C", "Đúng"]);
  });

  it("câu không trả lời ⇒ chosen rỗng, isCorrect false", () => {
    const choice = choiceQuestion("q1", "SINGLE_CHOICE", 1, [
      { id: "o-a", text: "A", isCorrect: true, sortOrder: 1 },
      { id: "o-b", text: "B", isCorrect: false, sortOrder: 2 },
    ]);
    const blank: SnapshotQuestion = {
      id: "q2",
      type: "FILL_BLANK",
      points: 1,
      sortOrder: 2,
      options: [],
      data: { blanks: [{ accept: ["4"] }] },
    };

    const results = buildQuestionResults([choice, blank], {});

    expect(results).toEqual([
      {
        questionId: "q1",
        order: "1",
        type: "SINGLE_CHOICE",
        chosen: "",
        correct: "A",
        isCorrect: false,
      },
      {
        questionId: "q2",
        order: "2",
        type: "FILL_BLANK",
        chosen: "",
        correct: "4",
        isCorrect: false,
      },
    ]);
  });

  it("thứ tự câu theo sortOrder không theo mảng đầu vào", () => {
    const later = choiceQuestion("q-b", "SINGLE_CHOICE", 2, [
      { id: "o-b", text: "B", isCorrect: true, sortOrder: 1 },
    ]);
    const earlier = choiceQuestion("q-a", "SINGLE_CHOICE", 1, [
      { id: "o-a", text: "A", isCorrect: true, sortOrder: 1 },
    ]);

    const results = buildQuestionResults([later, earlier], {});

    expect(results.map((r) => r.questionId)).toEqual(["q-a", "q-b"]);
    expect(results.map((r) => r.order)).toEqual(["1", "2"]);
  });
});
