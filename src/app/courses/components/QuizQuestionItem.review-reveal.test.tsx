import { beforeAll, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { CheckCircleIcon, XIcon } from "@/components/icons";
import QuizQuestionItem, { type QResult, type Question } from "./QuizQuestionItem";
import { encodeClassificationPlacement } from "@/lib/classification-question";

/**
 * R1 (customer report): the post-grade "review" must REVEAL the correct answer for
 * every question type — not just paint the learner's own answer red/green. A
 * top-level FILL_BLANK used to omit the answer-key reveal that the SAME fill-blank
 * shows when nested in a GROUP (GroupField renders FillBlankAnswerKey; QuizQuestionItem
 * did not). Choice/TF/matching/classification likewise only marked the learner's own
 * pick. These tests pin the reveal for each type.
 */

// Same CheckCircleIcon/XIcon path data ChoiceOptionCard.test.tsx keys off of — the
// icons render with no accessible name, so a `path[d="…"]` query is the only way to
// tell "correct" from "wrong" state from the DOM without reaching into styles. Read
// off the components at run time, not pasted: the set was redrawn in bản soát 02 and
// every hard-coded copy of a path broke silently.
let CHECK_PATH = "";
let X_PATH = "";

beforeAll(() => {
  const check = renderWithProviders(<CheckCircleIcon />);
  CHECK_PATH = check.container.querySelector("path[data-draw]")?.getAttribute("d") ?? "";
  check.unmount();
  const x = renderWithProviders(<XIcon />);
  X_PATH = x.container.querySelector("path")?.getAttribute("d") ?? "";
  x.unmount();
  expect(CHECK_PATH).not.toBe("");
  expect(X_PATH).not.toBe("");
});

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

function baseProps(q: Question, overrides: Partial<Parameters<typeof QuizQuestionItem>[0]> = {}) {
  return {
    q,
    qi: 0,
    selected: [] as string[],
    r: undefined,
    disabled: true,
    select: vi.fn(),
    setIndexed: vi.fn(),
    setWhole: vi.fn(),
    setByKey: vi.fn(),
    answers: {},
    t,
    result: null,
    ...overrides,
  };
}

const overallResult = { score: 0, passed: false, passingScore: 70 };

describe("R1 review reveal — FILL_BLANK", () => {
  it("reveals the correct answer text for a blank the learner got wrong (top-level)", () => {
    const q: Question = {
      id: "q3",
      prompt: "Có <1> học sinh",
      type: "FILL_BLANK",
      points: 1,
      options: [],
      data: { blankCount: 1, mathBlanks: [false] },
    };
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          selected: ["5"],
          result: overallResult,
          r: {
            correct: false,
            earned: 0,
            points: 1,
            correctOptionIds: [],
            correctBlanks: [["42"]],
          },
        })}
      />,
    );
    // The accepted correct answer must be shown to the learner on review.
    // (correctBlanks text renders ONLY via FillBlankAnswerKey — absent it, "42"
    // never appears in the DOM, so this is red without the top-level reveal.)
    expect(screen.getByText(/\(1\)\s*42/)).toBeInTheDocument();
  });
});

describe("R1 review reveal — SINGLE_CHOICE / MULTIPLE_CHOICE", () => {
  it("reveals the correct option even when the learner did NOT pick it", () => {
    const q: Question = {
      id: "qc1",
      prompt: "Pick one",
      type: "SINGLE_CHOICE",
      points: 1,
      options: [
        { id: "o1", text: "Correct answer" },
        { id: "o2", text: "Wrong pick" },
      ],
    };
    const r: QResult = {
      questionId: "qc1",
      correct: false,
      correctOptionIds: ["o1"],
      explanation: null,
    };
    const { container } = renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { selected: ["o2"], result: overallResult, r })} />,
    );
    // o1 (correct) was NOT picked -> must still reveal as "correct" (check icon).
    // o2 (picked) is wrong -> keeps its "wrong" (X icon). (The header's own
    // correct/incorrect chip also renders an X for the overall `r.correct: false`
    // — one more X than the option itself contributes.)
    expect(container.querySelectorAll(`path[d="${CHECK_PATH}"]`)).toHaveLength(1);
    expect(container.querySelectorAll(`path[d="${X_PATH}"]`)).toHaveLength(2);
  });

  it("MULTIPLE_CHOICE: an unpicked correct option is still revealed alongside a correctly-picked one", () => {
    const q: Question = {
      id: "qc2",
      prompt: "Pick all that apply",
      type: "MULTIPLE_CHOICE",
      points: 2,
      options: [
        { id: "o1", text: "Picked and correct" },
        { id: "o2", text: "Not picked but correct" },
        { id: "o3", text: "Not picked, not correct" },
      ],
    };
    const r: QResult = {
      questionId: "qc2",
      correct: false,
      correctOptionIds: ["o1", "o2"],
      explanation: null,
    };
    const { container } = renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { selected: ["o1"], result: overallResult, r })} />,
    );
    // Both o1 (picked+correct) and o2 (unpicked+correct) reveal as "correct";
    // o3 (unpicked, not correct) stays neutral — no icon at all. (The header's
    // own correct/incorrect chip contributes the one X, for `r.correct: false`.)
    expect(container.querySelectorAll(`path[d="${CHECK_PATH}"]`)).toHaveLength(2);
    expect(container.querySelectorAll(`path[d="${X_PATH}"]`)).toHaveLength(1);
  });
});

describe("R1 review reveal — TRUE_FALSE", () => {
  it("reveals the correct truth value for a statement even when the learner picked the other one", () => {
    const q: Question = {
      id: "qtf",
      prompt: "T/F statement",
      type: "TRUE_FALSE",
      points: 1,
      options: [{ id: "o1", text: "Statement one" }],
    };
    const r: QResult = {
      questionId: "qtf",
      correct: false,
      // o1 is TRUE per the answer key.
      correctOptionIds: ["o1"],
      explanation: null,
    };
    // Learner picked FALSE — the wrong value.
    const { container } = renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { selected: ["o1:false"], result: overallResult, r })} />,
    );
    // The TRUE option was NOT picked, yet reveals as "correct" (answer key);
    // the FALSE option was picked and is "wrong". Neither row renders an icon
    // (unlike ChoiceOptionCard) — assert via the `data-review-state` hook.
    const rows = container.querySelectorAll("[data-review-state]");
    const states = Array.from(rows).map((el) => el.getAttribute("data-review-state"));
    expect(states).toContain("correct");
    expect(states).toContain("wrong");
    expect(screen.getByText("courses.quiz.true")).toBeInTheDocument();
  });
});

describe("R1 review reveal — MATCHING", () => {
  it("reveals the correct right side for a left the learner left unconnected (wrong)", () => {
    const q: Question = {
      id: "qm",
      prompt: "Match",
      type: "MATCHING",
      points: 2,
      options: [],
      data: { lefts: ["Alpha", "Beta"], rights: ["One", "Two"] },
    };
    const r: QResult = {
      questionId: "qm",
      correct: false,
      correctOptionIds: [],
      correctPairs: [
        { left: "Alpha", right: "One" },
        { left: "Beta", right: "Two" },
      ],
      explanation: null,
    };
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          // Alpha correctly connected to One; Beta left unconnected.
          selected: ["One", ""],
          result: overallResult,
          r,
        })}
      />,
    );
    // Beta (index 1) is wrong -> its correct right ("Two") is revealed.
    expect(screen.getByTestId("matching-reveal-1")).toHaveTextContent("Two");
    // Alpha (index 0) is already correct -> no reveal caption for it.
    expect(screen.queryByTestId("matching-reveal-0")).toBeNull();
  });
});

describe("R1 review reveal — CLASSIFICATION", () => {
  it("reveals the correct category for a card the learner placed wrong", () => {
    const q: Question = {
      id: "qcl",
      prompt: "Sort",
      type: "CLASSIFICATION",
      points: 1,
      options: [],
      data: {
        classification: {
          categories: [
            { id: "cat1", label: "Mammals" },
            { id: "cat2", label: "Birds" },
          ],
          cards: [{ id: "card1", text: "Eagle" }],
        },
      },
    };
    const r: QResult = {
      questionId: "qcl",
      correct: false,
      correctOptionIds: [],
      correctClassification: {
        categories: [
          { id: "cat1", label: "Mammals" },
          { id: "cat2", label: "Birds" },
        ],
        cards: [{ id: "card1", categoryId: "cat2" }],
      },
      explanation: null,
    };
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          // Learner placed Eagle in Mammals — wrong, key says Birds.
          selected: [encodeClassificationPlacement("card1", "cat1")],
          result: overallResult,
          r,
        })}
      />,
    );
    expect(screen.getByTestId("classification-reveal-card1")).toHaveTextContent("Birds");
  });
});
