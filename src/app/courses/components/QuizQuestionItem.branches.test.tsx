import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import QuizQuestionItem, {
  chartPartsFrom,
  initialChartParts,
  normalizeData,
  normalizeGroupChildren,
  publicChart,
  unansweredKey,
  type QResult,
  type Question,
} from "./QuizQuestionItem";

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

describe("QuizQuestionItem — pure helper branch arms", () => {
  it("normalizeData carries learner-shape media arrays through unchanged", () => {
    const out = normalizeData({
      lefts: ["L"],
      rights: ["R"],
      leftsMedia: [{ url: "l.png", kind: "IMAGE" }],
      rightsMedia: [null],
      blankCount: 2,
      mathBlanks: [true, false],
    });
    expect(out.blankCount).toBe(2);
    expect(out.mathBlanks).toEqual([true, false]);
    expect(out.leftsMedia[0]).toEqual({ url: "l.png", kind: "IMAGE" });
  });

  it("publicChart returns null for an authoring chart with no series", () => {
    expect(publicChart({ chart: { kind: "BAR", series: [] } as never })).toBeNull();
  });

  it("initialChartParts: BAR starts at 50, zero-initial starts at 0, AREA spans xLabels", () => {
    const bar = initialChartParts({
      kind: "BAR",
      partCount: 2,
      tasks: { values: true, labels: false },
      initial: "even",
    } as never);
    expect(bar[0].values).toEqual([50]);

    const zero = initialChartParts({
      kind: "PIE",
      partCount: 2,
      tasks: { values: true, labels: false },
      initial: "zero",
    } as never);
    expect(zero[0].values).toEqual([0]);

    const area = initialChartParts({
      kind: "AREA",
      partCount: 1,
      xLabels: ["x1", "x2", "x3"],
      tasks: { values: true, labels: false },
      initial: "even",
    } as never);
    expect(area[0].values).toHaveLength(3);
  });

  it("chartPartsFrom parses selected answer parts and falls back per-part", () => {
    const pub = {
      kind: "PIE",
      partCount: 2,
      tasks: { values: true, labels: true },
      initial: "even",
    } as never;
    // First part parsed from the wire; second part left blank → initial fallback.
    const parts = chartPartsFrom(pub, ["Slice::30", ""]);
    expect(parts).toHaveLength(2);
  });

  it("unansweredKey CHART: incomplete labels task blocks; values-only never blocks", () => {
    const labelChart: Question = {
      id: "qc",
      prompt: "chart",
      type: "CHART",
      points: 1,
      options: [],
      data: {
        chart: {
          kind: "PIE",
          partCount: 1,
          tasks: { values: true, labels: true },
          initial: "even",
        } as never,
      },
    };
    expect(unansweredKey(labelChart, {})).toBe("courses.quiz.unansweredError");

    const valuesChart: Question = {
      ...labelChart,
      id: "qv",
      data: {
        chart: {
          kind: "BAR",
          partCount: 1,
          tasks: { values: true, labels: false },
          initial: "even",
        } as never,
      },
    };
    expect(unansweredKey(valuesChart, {})).toBeNull();
  });

  it("unansweredKey CHART: a data-less chart never blocks", () => {
    const q: Question = { id: "q", prompt: "c", type: "CHART", points: 1, options: [], data: null };
    expect(unansweredKey(q, {})).toBeNull();
  });

  it("unansweredKey GROUP: each child type has its own completeness rule", () => {
    const q = {
      id: "qg",
      prompt: "group",
      type: "GROUP",
      points: 4,
      options: [],
      data: {
        group: {
          children: [
            { id: "cf", type: "FILL_BLANK", prompt: "f", points: 1, payload: { blankCount: 1 } },
            { id: "cm", type: "MATCHING", prompt: "m", points: 1, payload: { lefts: ["L1"] } },
            {
              id: "cc",
              type: "CLASSIFICATION",
              prompt: "c",
              points: 1,
              payload: { classification: { cards: [{ id: "k1", text: "x" }] } },
            },
            { id: "cs", type: "SINGLE_CHOICE", prompt: "s", points: 1, payload: { options: [] } },
          ],
        },
      },
    } as unknown as Question;

    // Nothing answered → blocked.
    expect(unansweredKey(q, {})).toBe("courses.quiz.unansweredError");

    // Fully answer every child (keys are `${groupId}::${childId}`).
    const complete = {
      "qg::cf": ["answer"],
      "qg::cm": ["R1"],
      "qg::cc": [JSON.stringify({ card: "k1", cat: "cat1" })],
      "qg::cs": ["opt"],
    };
    expect(unansweredKey(q, complete)).toBeNull();
  });

  it("normalizeGroupChildren returns [] for undefined children (no GROUP data yet)", () => {
    expect(normalizeGroupChildren(undefined)).toEqual([]);
  });

  it("initialChartParts: AREA without xLabels falls back to a single point", () => {
    const area = initialChartParts({
      kind: "AREA",
      partCount: 1,
      tasks: { values: true, labels: false },
      initial: "even",
    } as never);
    expect(area[0].values).toHaveLength(1);
  });

  it("chartPartsFrom: covers missing/malformed/well-formed selected entries per part", () => {
    const pub = {
      kind: "BAR",
      partCount: 3,
      tasks: { values: true, labels: false },
      initial: "even",
    } as never;
    const parts = chartPartsFrom(pub, [
      JSON.stringify({ label: "A", values: [10] }), // parsed truthy, label truthy, values truthy
      JSON.stringify({ label: null, values: [] }), // parsed truthy, label null, values empty → falls back
      // index 2 omitted entirely → selected[2] is undefined → parsed stays null
    ]);
    const init = initialChartParts(pub);
    expect(parts[0]).toEqual({ label: "A", values: [10] });
    expect(parts[1].label).toBeNull();
    // Empty `values` on the parsed part falls back to the initial part's values.
    expect(parts[1].values).toEqual(init[1].values);
    expect(parts[2]).toEqual(init[2]);
  });

  it("unansweredKey CLASSIFICATION: a data-less classification never blocks; a fully-placed one doesn't either", () => {
    const noData: Question = {
      id: "qc",
      prompt: "sort",
      type: "CLASSIFICATION",
      points: 1,
      options: [],
      data: null,
    };
    expect(unansweredKey(noData, {})).toBeNull();

    const q: Question = {
      id: "qc2",
      prompt: "sort",
      type: "CLASSIFICATION",
      points: 1,
      options: [],
      data: {
        classification: {
          categories: [{ id: "cat1", label: "Category 1" }],
          cards: [{ id: "card1", text: "Card A" }],
        },
      },
    };
    expect(unansweredKey(q, { qc2: [JSON.stringify({ card: "card1", cat: "cat1" })] })).toBeNull();
  });

  it("unansweredKey GROUP: a MATCHING child with fewer sub-answers than lefts hits the per-index fallback", () => {
    const q = {
      id: "qg3",
      prompt: "group",
      type: "GROUP",
      points: 1,
      options: [],
      data: {
        group: {
          children: [
            {
              id: "cm",
              type: "MATCHING",
              prompt: "m",
              points: 1,
              payload: { lefts: ["L1", "L2"] },
            },
          ],
        },
      },
    } as unknown as Question;
    // Only one of two lefts has a sub-answer → index 1 is undefined (fallback
    // "" branch) while index 0 is defined (non-fallback branch) — one call
    // exercises both arms of `sub[i] ?? ""`.
    expect(unansweredKey(q, { "qg3::cm": ["R1"] })).toBe("courses.quiz.unansweredError");
    expect(unansweredKey(q, { "qg3::cm": ["R1", "R2"] })).toBeNull();
  });

  it("unansweredKey GROUP: children missing their payload sub-fields fall back to empty/zero", () => {
    const q = {
      id: "qg2",
      prompt: "group",
      type: "GROUP",
      points: 3,
      options: [],
      data: {
        group: {
          children: [
            // No blankCount → falls back to 0 blanks → trivially "done".
            { id: "cf", type: "FILL_BLANK", prompt: "f", points: 1, payload: {} },
            // No lefts → falls back to [] → trivially "done".
            { id: "cm", type: "MATCHING", prompt: "m", points: 1, payload: {} },
            // No classification → total falls back to 0 → trivially "done".
            { id: "cc", type: "CLASSIFICATION", prompt: "c", points: 1, payload: {} },
          ],
        },
      },
    } as unknown as Question;
    // Every child is vacuously complete (0-length requirements) → no error.
    expect(unansweredKey(q, {})).toBeNull();
  });
});

describe("QuizQuestionItem — CHART edge renders (PIE builder branch arms + missing data)", () => {
  it("PIE builder: no labelChips falls back to [] and a non-empty selected maps through parseChartAnswerPart", () => {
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
          // no labelChips
        } as never,
      },
    };
    const selected = [
      JSON.stringify({ label: "Slice A", values: [10] }), // parsed truthy, label + values truthy
      "", // malformed → parseChartAnswerPart returns null → p?.label/p?.values both undefined
    ];
    const setWhole = vi.fn();
    const { container, getAllByRole } = renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { selected, setWhole })} />,
    );
    expect(container.querySelector("svg")).toBeTruthy();
    // Drive the PieBuilder's slider to exercise its onChange → setWhole wiring.
    const sliders = getAllByRole("slider");
    fireEvent.change(sliders[0], { target: { value: 55 } });
    expect(setWhole).toHaveBeenCalled();
  });

  it("MATCHING: tap-to-connect a pair calls setIndexed via the shared onSet wiring", () => {
    // jsdom has no layout engine (elementFromPoint returns null by default),
    // which lands every tap on the "tap on the start dot" path — see
    // MatchingField.test.tsx for the documented pattern this mirrors.
    document.elementFromPoint = vi.fn(() => null);
    const setIndexed = vi.fn();
    const q: Question = {
      id: "q1",
      prompt: "Match",
      type: "MATCHING",
      points: 2,
      options: [],
      data: { lefts: ["Left A"], rights: ["Right A"], leftsMedia: [null], rightsMedia: [null] },
    };
    const { container } = renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { setIndexed })} />,
    );
    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;
    fireEvent.pointerDown(leftDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(leftDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerDown(rightDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(rightDot, { clientX: 10, clientY: 10 });
    expect(setIndexed).toHaveBeenCalledWith(q, 0, "Right A");
  });

  it("CLASSIFICATION with no data.classification renders nothing (no crash)", () => {
    const q: Question = {
      id: "q1",
      prompt: "Sort",
      type: "CLASSIFICATION",
      points: 1,
      options: [],
      data: null,
    };
    const { container } = renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    expect(container.querySelector(".MuiPaper-root")).toBeTruthy(); // renders without throwing
  });

  it("GROUP with no data.group renders nothing (no crash)", () => {
    const q: Question = {
      id: "q1",
      prompt: "Group",
      type: "GROUP",
      points: 1,
      options: [],
      data: null,
    };
    const { container } = renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    expect(container.querySelector(".MuiPaper-root")).toBeTruthy(); // the question card itself still renders
  });
});

describe("QuizQuestionItem — TRUE_FALSE review: statements marked FALSE (accurate + inaccurate)", () => {
  it("marks a false-pick accurate when the key says false, and inaccurate when the key says true", () => {
    const q: Question = {
      id: "q1",
      prompt: "T/F statements",
      type: "TRUE_FALSE",
      points: 2,
      options: [
        { id: "o1", text: "Statement one" }, // key: TRUE — learner said false → inaccurate
        { id: "o2", text: "Statement two" }, // key: FALSE — learner said false → accurate
      ],
    };
    const r: QResult = {
      questionId: "q1",
      correct: false,
      correctOptionIds: ["o1"], // o1 is the only TRUE statement per the key
      explanation: null,
    };
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          r,
          selected: ["o1:false", "o2:false"],
          result: { score: 50, passed: false, passingScore: 70, results: [] },
        })}
      />,
    );
    expect(screen.getByText("courses.quiz.accurate")).toBeInTheDocument();
    expect(screen.getByText("courses.quiz.inaccurate")).toBeInTheDocument();
  });
});
