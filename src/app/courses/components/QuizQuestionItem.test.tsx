import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import QuizQuestionItem, {
  fmtPoints,
  normalizeData,
  normalizeGroupChildren,
  publicChart,
  initialChartParts,
  chartPartsFrom,
  unansweredKey,
  type Question,
  type QResult,
} from "./QuizQuestionItem";

vi.mock("./ChoiceOptionCard", async () => {
  const React = await import("react");
  return {
    default: ({
      text,
      checked,
      state,
      disabled,
      onToggle,
    }: {
      text: string;
      checked?: boolean;
      state?: "correct" | "wrong";
      disabled?: boolean;
      onToggle?: () => void;
    }) =>
      React.createElement(
        "button",
        {
          type: "button",
          disabled,
          onClick: onToggle,
          "data-checked": checked ? "true" : undefined,
          "data-review-state": state,
        },
        text,
      ),
  };
});

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

function reviewStateOf(text: string): string | null {
  let node: HTMLElement | null = screen.getByText(text);
  while (node) {
    const state = node.getAttribute("data-review-state");
    if (state === "correct" || state === "wrong") return state;
    const cls = typeof node.className === "string" ? node.className : "";
    if (cls.includes("correct")) return "correct";
    if (cls.includes("wrong")) return "wrong";
    node = node.parentElement;
  }
  return null;
}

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

function choiceQuestion(type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE"): Question {
  return {
    id: "q1",
    prompt: "Pick the right one: $x^2$",
    type,
    points: 2,
    options: [
      { id: "o1", text: "Option A" },
      { id: "o2", text: "Option B" },
    ],
  };
}

function keyHiddenResult(q: Question, overrides: Partial<QResult> = {}): QResult {
  return {
    questionId: q.id,
    correct: true,
    earned: 1,
    points: 1,
    correctOptionIds: [],
    keyHidden: true,
    explanation: null,
    ...overrides,
  };
}

function trueFalseQuestion(): Question {
  return {
    id: "q2",
    prompt: "True/false statements",
    type: "TRUE_FALSE",
    points: 2,
    options: [{ id: "o1", text: "Statement 1" }],
  };
}

function fillBlankInlineQuestion(): Question {
  return {
    id: "q3",
    prompt: "Có <1> học sinh",
    type: "FILL_BLANK",
    points: 1,
    options: [],
    data: { blankCount: 1, mathBlanks: [false] },
  };
}

function fillBlankStackQuestion(): Question {
  return {
    id: "q4",
    prompt: "Fill in the blanks",
    type: "FILL_BLANK",
    points: 1,
    options: [],
    data: { blankCount: 2, mathBlanks: [false, false] },
  };
}

function matchingQuestion(): Question {
  return {
    id: "q5",
    prompt: "Match them",
    type: "MATCHING",
    points: 2,
    options: [],
    data: { lefts: ["Left A"], rights: ["Right A"], leftsMedia: [null], rightsMedia: [null] },
  };
}

function classificationQuestion(): Question {
  return {
    id: "q6",
    prompt: "Sort the cards",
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
}

function groupQuestion(): Question {
  return {
    id: "q7",
    prompt: "Group stimulus question",
    type: "GROUP",
    points: 3,
    options: [],
    data: {
      group: {
        stimulus: "<p>Read this passage</p>",
        children: [
          {
            id: "c1",
            type: "FILL_BLANK",
            prompt: "Có <1> học sinh",
            points: 1,
            payload: { blankCount: 1 },
          },
        ],
      },
    },
  } as unknown as Question;
}

function chartQuestion(): Question {
  return {
    id: "q8",
    prompt: "Build the chart",
    type: "CHART",
    points: 2,
    options: [],
    data: {
      chart: {
        kind: "BAR",
        tasks: { values: true, labels: false },
        step: 1,
        initial: "equal",
        partCount: 1,
        fixedLabels: ["Part A"],
      },
    },
  };
}

describe("QuizQuestionItem — pure helpers", () => {
  it("fmtPoints trims to 2 decimals", () => {
    expect(fmtPoints(1.23456)).toBe(1.23);
    expect(fmtPoints(2)).toBe(2);
  });

  it("normalizeData derives blankCount/mathBlanks from owner-preview blanks shape", () => {
    const out = normalizeData({ blanks: [{ accept: ["$x$"] }, { accept: ["plain"] }] });
    expect(out.blankCount).toBe(2);
    expect(out.mathBlanks).toEqual([true, false]);
  });

  it("normalizeData derives lefts/rights from owner-preview pairs shape", () => {
    const out = normalizeData({ pairs: [{ left: "L1", right: "R1" }] });
    expect(out.lefts).toEqual(["L1"]);
    expect(out.rights).toEqual(["R1"]);
  });

  // D-249 + D-213: the teacher's preview gets the RAW question (pairs + extraRights)
  // while a student gets a server-merged `rights`. Both must end up offering the
  // same answers — a teacher who cannot see the distractors cannot proof-read the
  // question, and that "two shapes, one renderer" split is exactly the D-213 bug.
  it("normalizeData: owner-preview and learner shapes yield the SAME answer set", () => {
    const ownerPreview = normalizeData({
      pairs: [{ left: "Speaker A", right: "watch films" }],
      extraRights: ["listen to the radio"],
      matchStyle: "dropdown",
    });
    const learner = normalizeData({
      lefts: ["Speaker A"],
      rights: ["listen to the radio", "watch films"], // already merged + shuffled
      matchStyle: "dropdown",
    });

    expect([...ownerPreview.rights].sort()).toEqual([...learner.rights].sort());
    expect(ownerPreview.matchStyle).toBe("dropdown");
    expect(learner.matchStyle).toBe("dropdown");
    // A distractor never carries media, so the media array stays index-aligned.
    expect(ownerPreview.rightsMedia).toEqual([null, null]);
  });

  // Bug khách báo: đề APTIS cho nhiều dòng dùng chung một đáp án ("Both" ba lần),
  // nên danh sách xổ xuống hiện "Both" ba lần. Server đã gộp trong assembleRights;
  // bản xem trước của giáo viên tự dựng cột phải nên phải gộp y hệt (bẫy D-213).
  it("normalizeData: dropdown gộp đáp án trùng ở CẢ bản xem trước lẫn bản học sinh", () => {
    const ownerPreview = normalizeData({
      pairs: [
        { left: "1", right: "Both" },
        { left: "2", right: "Woman" },
        { left: "3", right: "Both" },
        { left: "4", right: "Both" },
      ],
      extraRights: ["Man"],
      matchStyle: "dropdown",
    });
    expect(ownerPreview.rights).toEqual(["Both", "Woman", "Man"]);
    expect(ownerPreview.rightsMedia).toHaveLength(3);

    // Học sinh nhận `rights` đã gộp sẵn từ server ⇒ hai đường cho cùng một bộ đáp án.
    const learner = normalizeData({
      lefts: ["1", "2", "3", "4"],
      rights: ["Man", "Both", "Woman"],
      matchStyle: "dropdown",
    });
    expect([...ownerPreview.rights].sort()).toEqual([...learner.rights].sort());
  });

  it("normalizeData: connect KHÔNG gộp — nối một-một cần đủ thẻ cho mỗi cặp", () => {
    const out = normalizeData({
      pairs: [
        { left: "1", right: "Both" },
        { left: "2", right: "Both" },
      ],
      extraRights: ["Man"],
      matchStyle: "connect",
    });
    expect(out.rights).toEqual(["Both", "Both", "Man"]);
  });

  it("normalizeData defaults matchStyle to connect for a question authored before D-249", () => {
    expect(normalizeData({ pairs: [{ left: "L1", right: "R1" }] }).matchStyle).toBe("connect");
    expect(normalizeData(null).matchStyle).toBe("connect");
  });

  it("normalizeData falls back to empty when no data", () => {
    const out = normalizeData(null);
    expect(out).toEqual({
      blankCount: 0,
      mathBlanks: [],
      blankOptions: [],
      lefts: [],
      rights: [],
      leftsMedia: [],
      rightsMedia: [],
      // D-249: always resolved, and "connect" keeps every pre-D-249 question intact.
      matchStyle: "connect",
    });
  });

  it("normalizeGroupChildren passes through public shape and converts raw shape", () => {
    const pub = normalizeGroupChildren([
      { id: "a", type: "FILL_BLANK", prompt: "p", points: 1, payload: { blankCount: 1 } },
    ]);
    expect(pub[0].payload).toEqual({ blankCount: 1 });

    const raw = normalizeGroupChildren([
      {
        id: "b",
        type: "FILL_BLANK",
        prompt: "x <1>",
        points: 1,
        options: [],
        data: { blanks: [{ accept: ["1"] }] },
      } as never,
    ]);
    expect(raw[0].id).toBe("b");
    expect(raw[0].payload).toBeDefined();
  });

  it("publicChart returns null with no chart, passes through public shape, strips authoring shape", () => {
    expect(publicChart(null)).toBeNull();
    expect(publicChart({ chart: { partCount: 1, kind: "BAR" } as never })).toEqual({
      partCount: 1,
      kind: "BAR",
    });
    const authored = publicChart({
      chart: {
        kind: "BAR",
        tasks: { values: true, labels: false },
        step: 1,
        tolerance: 2,
        partialCredit: false,
        series: [{ label: "A", values: [50] }],
      } as never,
    });
    expect(authored?.partCount).toBe(1);
  });

  it("initialChartParts + chartPartsFrom compute starting/served state", () => {
    const pub = publicChart(chartQuestion().data)!;
    const init = initialChartParts(pub);
    expect(init).toHaveLength(1);
    const fromEmpty = chartPartsFrom(pub, []);
    expect(fromEmpty).toEqual(init);
  });

  it("unansweredKey: TRUE_FALSE requires every statement answered", () => {
    const q = trueFalseQuestion();
    expect(unansweredKey(q, {})).toBe("courses.quiz.unansweredTrueFalseError");
    expect(unansweredKey(q, { [q.id]: ["o1"] })).toBeNull();
  });

  it("unansweredKey: FILL_BLANK requires every blank filled", () => {
    const q = fillBlankStackQuestion();
    expect(unansweredKey(q, {})).toBe("courses.quiz.unansweredError");
    expect(unansweredKey(q, { [q.id]: ["a", "b"] })).toBeNull();
  });

  it("unansweredKey: MATCHING requires every left connected", () => {
    const q = matchingQuestion();
    expect(unansweredKey(q, {})).toBe("courses.quiz.unansweredError");
    expect(unansweredKey(q, { [q.id]: ["Right A"] })).toBeNull();
  });

  it("unansweredKey: CLASSIFICATION requires every card placed", () => {
    const q = classificationQuestion();
    expect(unansweredKey(q, {})).toBe("courses.quiz.unansweredError");
  });

  it("unansweredKey: GROUP requires every child answered", () => {
    const q = groupQuestion();
    expect(unansweredKey(q, {})).toBe("courses.quiz.unansweredError");
    expect(unansweredKey(q, { "q7::c1": ["5"] })).toBeNull();
  });

  it("unansweredKey: default choice type requires a selection", () => {
    const q = choiceQuestion("SINGLE_CHOICE");
    expect(unansweredKey(q, {})).toBe("courses.quiz.unansweredError");
    expect(unansweredKey(q, { [q.id]: ["o1"] })).toBeNull();
  });
});

describe("QuizQuestionItem — rendering per type", () => {
  it("renders SINGLE_CHOICE options through ChoiceOptionCard and math prompt via MathText", () => {
    const q = choiceQuestion("SINGLE_CHOICE");
    const { container } = renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    expect(screen.getByText("Option A")).toBeInTheDocument();
    expect(screen.getByText("Option B")).toBeInTheDocument();
    // Math prompt ($x^2$) renders through MathText, not as raw "$x^2$" text.
    expect(container.querySelector(".rc-math")).toBeTruthy();
    expect(screen.queryByText("$x^2$")).toBeNull();
  });

  it("MULTIPLE_CHOICE toggling an option calls select", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    const q = choiceQuestion("MULTIPLE_CHOICE");
    renderWithProviders(<QuizQuestionItem {...baseProps(q, { select })} />);
    await user.click(screen.getByText("Option A"));
    expect(select).toHaveBeenCalledWith(q, "o1");
  });

  it("TRUE_FALSE renders both radio choices and calls select with the value", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    const q = trueFalseQuestion();
    renderWithProviders(<QuizQuestionItem {...baseProps(q, { select })} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(2);
    await user.click(radios[0]);
    expect(select).toHaveBeenCalledWith(q, "o1", "true");
  });

  it("FILL_BLANK with <n> markers renders the blank inline (no literal marker text)", () => {
    const q = fillBlankInlineQuestion();
    renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    expect(screen.queryByText(/<1>/)).toBeNull();
    expect(screen.getByLabelText("blank 1")).toBeInTheDocument();
  });

  it("FILL_BLANK without markers falls back to a stacked field per blank", () => {
    const q = fillBlankStackQuestion();
    renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    // FillBlankStack shows a caption (from the stub `t` above, an interpolated
    // key renders as "key:{...}") beside each field — not a programmatically
    // associated <label>, unlike the inline-marker case.
    expect(screen.getByText(t("courses.quiz.blankLabel", { number: 1 }))).toBeInTheDocument();
    expect(screen.getByText(t("courses.quiz.blankLabel", { number: 2 }))).toBeInTheDocument();
  });

  it("MATCHING renders the shared MatchingField with both columns", () => {
    const q = matchingQuestion();
    renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    expect(screen.getByText("Left A")).toBeInTheDocument();
    expect(screen.getByText("Right A")).toBeInTheDocument();
  });

  // Cái người dùng THẤY: mở một ô chọn ra thì "Both" chỉ hiện MỘT lần, dù ba dòng
  // cùng đáp "Both". Dựng từ dữ liệu thô (bản xem trước của giáo viên) vì đó là
  // đường code duy nhất còn tự dựng cột phải ở client.
  it("MATCHING dropdown: danh sách xổ xuống không lặp đáp án trùng", async () => {
    const user = userEvent.setup();
    const q = {
      id: "q-aptis",
      prompt: "Topic: The Internet",
      type: "MATCHING",
      points: 2,
      options: [],
      data: {
        pairs: [
          { left: "1. Too much information", right: "Both" },
          { left: "2. Requires skills", right: "Woman" },
          { left: "3. Changing the way we think", right: "Both" },
          { left: "4. Less patient", right: "Both" },
        ],
        extraRights: ["Man"],
        matchStyle: "dropdown",
      },
    } as unknown as Question;

    renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    const boxes = screen.getAllByRole("combobox");
    expect(boxes).toHaveLength(4);

    await user.click(boxes[0]);
    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(3);
    expect(options.filter((o) => o.textContent === "Both")).toHaveLength(1);
    expect(options.map((o) => o.textContent).sort()).toEqual(["Both", "Man", "Woman"]);
  });

  it("CLASSIFICATION renders the shared ClassificationField tray/baskets", () => {
    const q = classificationQuestion();
    renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    expect(screen.getByText("Card A")).toBeInTheDocument();
    expect(screen.getByText("Category 1")).toBeInTheDocument();
  });

  it("GROUP renders the stimulus and each child via the shared per-type components", () => {
    const q = groupQuestion();
    renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    expect(screen.getByText("Read this passage")).toBeInTheDocument();
    // Child FILL_BLANK renders inline, same as a top-level question.
    expect(screen.queryByText(/<1>/)).toBeNull();
    expect(screen.getByLabelText("blank 1")).toBeInTheDocument();
  });

  it("CHART renders the interactive widget without crashing", () => {
    const q = chartQuestion();
    const { container } = renderWithProviders(<QuizQuestionItem {...baseProps(q)} />);
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("plain container drops the Paper chrome", () => {
    const q = choiceQuestion("SINGLE_CHOICE");
    const { container } = renderWithProviders(
      <QuizQuestionItem {...baseProps(q, { container: "plain" })} />,
    );
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
  });

  it("shows the correct/incorrect chip once a result is present", () => {
    const q = choiceQuestion("SINGLE_CHOICE");
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          selected: ["o1"],
          r: {
            questionId: q.id,
            correct: true,
            correctOptionIds: ["o1"],
            explanation: "Because A is right",
          },
          result: { score: 100, passed: true, passingScore: 70, results: [] },
        })}
      />,
    );
    expect(screen.getByText("Because A is right")).toBeInTheDocument();
  });

  it("keyHidden result shows the per-question verdict chip", () => {
    const q = choiceQuestion("SINGLE_CHOICE");
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          selected: ["o1"],
          r: keyHiddenResult(q, { earned: 1, points: 1 }),
          result: { score: 100, passed: true, passingScore: 70, results: [] },
        })}
      />,
    );
    expect(screen.getByText(t("courses.quiz.correct"))).toBeInTheDocument();
  });

  it("keyHidden result does not paint the picked option wrong", () => {
    const q = choiceQuestion("SINGLE_CHOICE");
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          selected: ["o1"],
          r: keyHiddenResult(q),
          result: { score: 100, passed: true, passingScore: 70, results: [] },
        })}
      />,
    );
    expect(reviewStateOf("Option A")).not.toBe("wrong");
  });

  it("keyHidden result reveals no explanation", () => {
    const q = choiceQuestion("SINGLE_CHOICE");
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          selected: ["o1"],
          r: keyHiddenResult(q, { explanation: "secret" }),
          result: { score: 100, passed: true, passingScore: 70, results: [] },
        })}
      />,
    );
    expect(screen.queryByText("secret")).toBeNull();
  });

  it("full result still reveals the key", () => {
    const q = choiceQuestion("SINGLE_CHOICE");
    renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          selected: ["o1"],
          r: {
            questionId: q.id,
            correct: false,
            earned: 0,
            points: 2,
            correctOptionIds: ["o2"],
            explanation: null,
          },
          result: { score: 0, passed: false, passingScore: 70, results: [] },
        })}
      />,
    );
    expect(reviewStateOf("Option B")).toBe("correct");
  });

  it("keyHidden TRUE_FALSE row is neutral", () => {
    const q = trueFalseQuestion();
    const { container } = renderWithProviders(
      <QuizQuestionItem
        {...baseProps(q, {
          selected: ["o1"],
          r: keyHiddenResult(q),
          result: { score: 100, passed: true, passingScore: 70, results: [] },
        })}
      />,
    );
    expect(screen.queryByText(t("courses.quiz.accurate"))).toBeNull();
    expect(screen.queryByText(t("courses.quiz.inaccurate"))).toBeNull();
    expect(container.querySelector("[data-review-state]")).toBeNull();
  });
});
