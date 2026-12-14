import { describe, expect, it } from "vitest";
import { gradeQuestion, type GradableQuestion } from "./quiz-grade";
import { planQuizSave } from "./quiz-save-plan";

describe("planQuizSave", () => {
  it("plans updates for matching question and option ids and deletes missing ones", () => {
    const existing = [
      { id: "q1", options: [{ id: "o1" }, { id: "o2" }] },
      { id: "q2", options: [{ id: "o3" }] },
    ];
    const payload = [
      {
        id: "q1",
        options: [
          { id: "o2", text: "B", isCorrect: true },
          { text: "New", isCorrect: false },
        ],
      },
      {
        options: [{ text: "Fresh", isCorrect: true }],
      },
    ];

    const plan = planQuizSave(existing, payload);
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0].id).toBe("q1");
    expect(plan.updates[0].payloadIndex).toBe(0);
    expect(plan.updates[0].optionUpdates).toEqual([
      { id: "o2", payloadIndex: 0, option: payload[0].options[0] },
    ]);
    expect(plan.updates[0].optionCreates).toEqual([
      { payloadIndex: 1, option: payload[0].options[1] },
    ]);
    expect(plan.updates[0].optionDeletes).toEqual(["o1"]);
    expect(plan.creates).toEqual([{ payloadIndex: 1, question: payload[1] }]);
    expect(plan.deletes).toEqual(["q2"]);
  });

  it("ignores foreign and duplicate ids", () => {
    const existing = [
      { id: "q1", options: [{ id: "o1" }] },
      { id: "q2", options: [{ id: "o2" }] },
    ];
    const payload = [
      { id: "q1", options: [{ id: "o2", text: "From q2", isCorrect: true }] },
      { id: "q1", options: [{ id: "o1", text: "Dup q1", isCorrect: false }] },
      { id: "foreign", options: [] },
    ];

    const plan = planQuizSave(existing, payload);
    expect(plan.updates.map((u) => u.id)).toEqual(["q1"]);
    expect(plan.updates[0].optionUpdates).toEqual([]);
    expect(plan.updates[0].optionCreates).toHaveLength(1);
    expect(plan.updates[0].optionDeletes).toEqual(["o1"]);
    expect(plan.creates.map((c) => c.payloadIndex)).toEqual([1, 2]);
    expect(plan.deletes).toEqual(["q2"]);
  });

  it("pending attempt survives a teacher save when question and option ids are kept", () => {
    // 1. Initial quiz rows in DB when learner starts an attempt.
    const existingRows = [
      {
        id: "q-1",
        type: "SINGLE_CHOICE",
        points: 5,
        options: [
          { id: "opt-1", text: "Four", isCorrect: true },
          { id: "opt-2", text: "Five", isCorrect: false },
        ],
      },
    ];
    // Pending attempt snapshot + learner's chosen option id.
    const servedQuestions = [{ questionId: "q-1", optionIds: ["opt-1", "opt-2"] }];
    const learnerAnswers: Record<string, string[]> = { "q-1": ["opt-1"] };

    // 2. Teacher edits the prompt and option text, keeping the loaded ids.
    const savePayload = [
      {
        id: "q-1",
        prompt: "2 + 2 equals?",
        type: "SINGLE_CHOICE",
        points: 5,
        options: [
          { id: "opt-1", text: "4", isCorrect: true },
          { id: "opt-2", text: "5", isCorrect: false },
        ],
      },
    ];
    const plan = planQuizSave(existingRows, savePayload);
    expect(plan.updates).toHaveLength(1);
    expect(plan.creates).toHaveLength(0);
    expect(plan.deletes).toHaveLength(0);

    // 3. Apply the plan to produce the saved DB rows.
    const savedRows: GradableQuestion[] = plan.updates.map((u) => ({
      id: u.id,
      type: u.question.type,
      points: u.question.points,
      options: u.optionUpdates.map((ou) => ({
        id: ou.id,
        isCorrect: ou.option.isCorrect,
      })),
    }));

    // 4. Grade the pending attempt against the saved rows -> score is NOT 0.
    const servedSet = new Set(servedQuestions.map((s) => s.questionId));
    const grades = savedRows
      .filter((q) => servedSet.has(q.id))
      .map((q) => gradeQuestion(q, learnerAnswers));

    expect(grades).toHaveLength(1);
    expect(grades[0].correct).toBe(true);
    expect(grades[0].earned).toBe(5);
  });
});
