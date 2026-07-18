import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import QuizQuestionItem, { type QResult, type Question } from "./QuizQuestionItem";

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

function baseProps(q: Question, overrides: Partial<Parameters<typeof QuizQuestionItem>[0]> = {}) {
  return {
    q,
    qi: 0,
    selected: [] as string[],
    r: undefined,
    disabled: false,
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

const gradedResult = { score: 80, passed: true, passingScore: 70, results: [] };

describe("QuizQuestionItem — review (result) rendering per type", () => {
  it("shows earned/total points in the eyebrow after grading", () => {
    const q: Question = {
      id: "q1",
      prompt: "Pick one",
      type: "SINGLE_CHOICE",
      points: 2,
      options: [
        { id: "o1", text: "A" },
        { id: "o2", text: "B" },
      ],
    };
    const r: QResult = {
      questionId: "q1",
      correct: false,
      earned: 0.5,
      points: 2,
      correctOptionIds: ["o1"],
      explanation: null,
    };
    renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { r, selected: ["o2"], result: gradedResult })} />,
    );
    // 0.5/2 earned rendered in the eyebrow, plus the incorrect chip.
    expect(screen.getByText(/0\.5\/2/)).toBeInTheDocument();
    expect(screen.getByText("courses.quiz.incorrect")).toBeInTheDocument();
  });

  it("marks a correct MULTIPLE_CHOICE pick with the correct chip", () => {
    const q: Question = {
      id: "q1",
      prompt: "Pick many",
      type: "MULTIPLE_CHOICE",
      points: 2,
      options: [
        { id: "o1", text: "A" },
        { id: "o2", text: "B" },
      ],
    };
    const r: QResult = {
      questionId: "q1",
      correct: true,
      correctOptionIds: ["o1"],
      explanation: "Well done",
    };
    renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { r, selected: ["o1"], result: gradedResult })} />,
    );
    expect(screen.getByText("courses.quiz.correct")).toBeInTheDocument();
    // Explanation collapses in once the result is present.
    expect(screen.getByText("Well done")).toBeInTheDocument();
  });

  it("annotates each TRUE_FALSE statement as accurate / inaccurate", () => {
    const q: Question = {
      id: "q1",
      prompt: "T/F statements",
      type: "TRUE_FALSE",
      points: 2,
      options: [
        { id: "o1", text: "Statement one" },
        { id: "o2", text: "Statement two" },
      ],
    };
    const r: QResult = {
      questionId: "q1",
      correct: false,
      // o1 is TRUE in the key, o2 is FALSE.
      correctOptionIds: ["o1"],
      explanation: null,
    };
    // Learner said o1=true (accurate) and o2=true (inaccurate — key says false).
    renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { r, selected: ["o1", "o2"], result: gradedResult })} />,
    );
    expect(screen.getByText("courses.quiz.accurate")).toBeInTheDocument();
    expect(screen.getByText("courses.quiz.inaccurate")).toBeInTheDocument();
  });

  it("renders a graded MATCHING with the answer-key pairs", () => {
    const q: Question = {
      id: "q1",
      prompt: "Match",
      type: "MATCHING",
      points: 2,
      options: [],
      data: { lefts: ["Left A"], rights: ["Right A"], leftsMedia: [null], rightsMedia: [null] },
    };
    const r: QResult = {
      questionId: "q1",
      correct: true,
      correctOptionIds: [],
      correctPairs: [{ left: "Left A", right: "Right A" }],
      explanation: null,
    };
    renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { r, selected: ["Right A"], result: gradedResult })} />,
    );
    expect(screen.getByText("Left A")).toBeInTheDocument();
    expect(screen.getByText("courses.quiz.correct")).toBeInTheDocument();
  });

  it("renders a graded CLASSIFICATION with the answer key", () => {
    const q: Question = {
      id: "q1",
      prompt: "Sort",
      type: "CLASSIFICATION",
      points: 2,
      options: [],
      data: {
        classification: {
          categories: [{ id: "cat1", label: "Category 1" }],
          cards: [{ id: "card1", text: "Card A" }],
        },
      },
    };
    const r: QResult = {
      questionId: "q1",
      correct: true,
      correctOptionIds: [],
      correctClassification: {
        categories: [{ id: "cat1", label: "Category 1" }],
        cards: [{ id: "card1", categoryId: "cat1" }],
      },
      explanation: null,
    };
    renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { r, selected: ["card1:cat1"], result: gradedResult })} />,
    );
    expect(screen.getByText("Card A")).toBeInTheDocument();
  });

  it("renders a graded CHART in review mode", () => {
    const q: Question = {
      id: "q1",
      prompt: "Chart",
      type: "CHART",
      points: 2,
      options: [],
      data: {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          step: 1,
          partCount: 1,
          fixedLabels: ["Part A"],
        } as never,
      },
    };
    const r: QResult = {
      questionId: "q1",
      correct: true,
      correctOptionIds: [],
      correctChart: {
        kind: "BAR",
        series: [{ label: "Part A", values: [50] }],
        xLabels: null,
        tolerance: 2,
      },
      explanation: null,
    };
    const { container } = renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { r, selected: [], result: gradedResult })} />,
    );
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders the PIE builder layout for a PIE chart with both tasks", () => {
    const q: Question = {
      id: "q1",
      prompt: "Pie",
      type: "CHART",
      points: 2,
      options: [],
      data: {
        chart: {
          kind: "PIE",
          tasks: { values: true, labels: true },
          step: 1,
          partCount: 2,
          labelChips: ["Slice A", "Slice B"],
        } as never,
      },
    };
    const { container } = renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    // The pie builder path renders without crashing (its own controls, not ChartInteractive).
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders a graded GROUP with per-child results", () => {
    const q = {
      id: "q1",
      prompt: "Group",
      type: "GROUP",
      points: 3,
      options: [],
      data: {
        group: {
          stimulus: "<p>Passage</p>",
          children: [
            {
              id: "c1",
              type: "SINGLE_CHOICE",
              prompt: "Child one",
              points: 1,
              payload: {
                options: [
                  { id: "x1", text: "Yes" },
                  { id: "x2", text: "No" },
                ],
              },
            },
          ],
        },
      },
    } as unknown as Question;
    const r: QResult = {
      questionId: "q1",
      correct: true,
      correctOptionIds: [],
      group: {
        children: [
          {
            childId: "c1",
            type: "SINGLE_CHOICE",
            prompt: "Child one",
            correct: true,
            earned: 1,
            points: 1,
            correctOptionKeys: ["x1"],
          },
        ],
      },
      explanation: null,
    };
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, { r, answers: { "q1::c1": ["x1"] }, result: gradedResult })}
      />,
    );
    expect(screen.getByText("Passage")).toBeInTheDocument();
    expect(screen.getByText("Yes")).toBeInTheDocument();
  });

  it("renders disabled options without crashing", () => {
    const q: Question = {
      id: "q1",
      prompt: "Pick",
      type: "SINGLE_CHOICE",
      points: 1,
      options: [
        { id: "o1", text: "A" },
        { id: "o2", text: "B" },
      ],
    };
    renderWithProviders(<QuizQuestionItem {...baseProps(q, { disabled: true })} />);
    expect(screen.getByText("A")).toBeInTheDocument();
  });
});
