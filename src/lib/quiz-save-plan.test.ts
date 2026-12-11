import { describe, expect, it } from "vitest";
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
});
