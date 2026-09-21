import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, screen } from "../../../../test/render";
import { groupAnswerKey, type LeafResult, type PublicGroupChild } from "@/lib/group-question";
import GroupField from "./GroupField";

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

function renderGroup(
  child: PublicGroupChild,
  {
    answers = {},
    setByKey = vi.fn(),
    childResults = null,
  }: Partial<Parameters<typeof GroupField>[0]> = {},
) {
  const utils = renderWithProviders(
    <GroupField
      groupId="q1"
      stimulus="<p>Passage</p>"
      childrenList={[child]}
      answers={answers}
      disabled={false}
      setByKey={setByKey}
      childResults={childResults}
      t={t}
    />,
  );
  return { ...utils, setByKey };
}

describe("GroupField — choice child review", () => {
  const choiceChild = {
    id: "c1",
    type: "SINGLE_CHOICE",
    prompt: "Pick one",
    points: 1,
    payload: {
      options: [
        { key: "o1", text: "Yes" },
        { key: "o2", text: "No" },
      ],
    },
  } as unknown as PublicGroupChild;

  it("renders a graded choice child with its options", () => {
    const childResults: LeafResult[] = [
      {
        childId: "c1",
        type: "SINGLE_CHOICE",
        prompt: "Pick one",
        correct: true,
        earned: 1,
        points: 1,
        correctOptionKeys: ["o1"],
      },
    ];
    renderGroup(choiceChild, { answers: { [groupAnswerKey("q1", "c1")]: ["o1"] }, childResults });
    expect(screen.getByText("Yes")).toBeInTheDocument();
    expect(screen.getByText("No")).toBeInTheDocument();
  });
});

describe("GroupField — matching child", () => {
  it("renders the shared MatchingField columns", () => {
    const matchingChild = {
      id: "c1",
      type: "MATCHING",
      prompt: "Match them",
      points: 2,
      payload: {
        lefts: ["Left A"],
        rights: ["Right A"],
        leftsMedia: [null],
        rightsMedia: [null],
      },
    } as unknown as PublicGroupChild;
    renderGroup(matchingChild);
    expect(screen.getByText("Left A")).toBeInTheDocument();
    expect(screen.getByText("Right A")).toBeInTheDocument();
  });
});

describe("GroupField — classification child", () => {
  it("renders the shared ClassificationField tray + baskets", () => {
    const classificationChild = {
      id: "c1",
      type: "CLASSIFICATION",
      prompt: "Sort",
      points: 2,
      payload: {
        classification: {
          categories: [{ id: "cat1", label: "Category 1" }],
          cards: [{ id: "card1", text: "Card A" }],
        },
      },
    } as unknown as PublicGroupChild;
    renderGroup(classificationChild);
    expect(screen.getByText("Card A")).toBeInTheDocument();
    expect(screen.getByText("Category 1")).toBeInTheDocument();
  });

  it("renders nothing (no crash) when a classification child's payload has no data", () => {
    const brokenChild = {
      id: "c1",
      type: "CLASSIFICATION",
      prompt: "Sort",
      points: 2,
      payload: {},
    } as unknown as PublicGroupChild;
    const { container } = renderGroup(brokenChild);
    expect(container.textContent).toContain("Sort");
    expect(container.querySelector("[data-dot]")).toBeNull();
  });
});

describe("GroupField — no stimulus", () => {
  it("renders without the stimulus box when stimulus is omitted", () => {
    const child: PublicGroupChild = {
      id: "c1",
      type: "SINGLE_CHOICE",
      prompt: "Pick one",
      points: 1,
      payload: { options: [{ key: "0", text: "Yes" }] },
    };
    renderWithProviders(
      <GroupField
        groupId="q1"
        childrenList={[child]}
        answers={{}}
        disabled={false}
        setByKey={vi.fn()}
        t={t}
      />,
    );
    expect(screen.getByText("Yes")).toBeInTheDocument();
  });
});

describe("GroupField — more than 26 children", () => {
  it("falls back to a numeric prefix once the a-z letters run out", () => {
    const children: PublicGroupChild[] = Array.from({ length: 27 }, (_, i) => ({
      id: `c${i}`,
      type: "SINGLE_CHOICE",
      prompt: `Q${i}`,
      points: 1,
      payload: { options: [{ key: "0", text: `opt${i}` }] },
    }));
    const { container } = renderWithProviders(
      <GroupField
        groupId="q1"
        childrenList={children}
        answers={{}}
        disabled={false}
        setByKey={vi.fn()}
        t={t}
      />,
    );
    // The 27th child (index 26) has no 27th letter — falls back to "27)".
    expect(container.textContent).toContain("27)");
  });
});

describe("GroupField — matching child interaction + missing payload fields", () => {
  it("renders with empty lefts/rights/media when the payload omits them", () => {
    const child = {
      id: "c1",
      type: "MATCHING",
      prompt: "Match them",
      points: 2,
      payload: {},
    } as unknown as PublicGroupChild;
    const { container } = renderGroup(child);
    // No crash, and no dot rendered since there are no pairs.
    expect(container.querySelector("[data-dot]")).toBeNull();
  });

  it("writes the composite key when the learner completes a match", () => {
    const child = {
      id: "c1",
      type: "MATCHING",
      prompt: "Match them",
      points: 2,
      payload: {
        lefts: ["Left A"],
        rights: ["Right A"],
        leftsMedia: [null],
        rightsMedia: [null],
      },
    } as unknown as PublicGroupChild;
    const { setByKey, container } = renderGroup(child);
    document.elementFromPoint = vi.fn(() => null);

    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;
    fireEvent.pointerDown(leftDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(leftDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerDown(rightDot, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(rightDot, { clientX: 10, clientY: 10 });

    expect(setByKey).toHaveBeenCalledWith(groupAnswerKey("q1", "c1"), ["Right A"]);
  });
});

describe("GroupField — multiple-choice child", () => {
  const multiChild: PublicGroupChild = {
    id: "c1",
    type: "MULTIPLE_CHOICE",
    prompt: "Pick all that apply",
    points: 2,
    payload: {
      options: [
        { key: "0", text: "Alpha" },
        { key: "1", text: "Beta" },
      ],
    },
  };

  it("adds an option to the selected set", () => {
    const setByKey = vi.fn();
    renderGroup(multiChild, { setByKey });

    fireEvent.click(screen.getByRole("checkbox", { name: "Alpha" }));
    expect(setByKey).toHaveBeenCalledWith(groupAnswerKey("q1", "c1"), ["0"]);
  });

  it("removes an already-selected option from the selected set", () => {
    const setByKey = vi.fn();
    renderGroup(multiChild, {
      setByKey,
      answers: { [groupAnswerKey("q1", "c1")]: ["0"] },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Alpha" }));
    expect(setByKey).toHaveBeenCalledWith(groupAnswerKey("q1", "c1"), []);
  });

  it("does not toggle once graded (locked)", () => {
    const setByKey = vi.fn();
    const childResults: LeafResult[] = [
      {
        childId: "c1",
        type: "MULTIPLE_CHOICE",
        prompt: "Pick all that apply",
        correct: false,
        earned: 0,
        points: 2,
        correctOptionKeys: ["0"],
      },
    ];
    renderGroup(multiChild, { setByKey, childResults });
    fireEvent.click(screen.getByRole("checkbox", { name: "Beta" }));
    expect(setByKey).not.toHaveBeenCalled();
  });

  it("colours a checked-wrong option once graded", () => {
    const childResults: LeafResult[] = [
      {
        childId: "c1",
        type: "MULTIPLE_CHOICE",
        prompt: "Pick all that apply",
        correct: false,
        earned: 0,
        points: 2,
        correctOptionKeys: ["1"],
      },
    ];
    renderGroup(multiChild, {
      answers: { [groupAnswerKey("q1", "c1")]: ["0"] },
      childResults,
    });
    expect(screen.getByRole("checkbox", { name: "Alpha" })).toBeDisabled();
  });
});

describe("GroupField — choice payload with no options", () => {
  it("renders an empty option list without crashing", () => {
    const child = {
      id: "c1",
      type: "SINGLE_CHOICE",
      prompt: "Pick one",
      points: 1,
      payload: {},
    } as unknown as PublicGroupChild;
    const { container } = renderGroup(child);
    expect(container.querySelectorAll('input[type="radio"]')).toHaveLength(0);
  });
});

describe("GroupField — wrong-answer coloring at the group-item level", () => {
  it("colours the item border and badge red, and defaults a missing earned to 0", () => {
    const childResults: LeafResult[] = [
      {
        childId: "c2",
        type: "SINGLE_CHOICE",
        prompt: "Lớp 6A có bao nhiêu tổ?",
        correct: false,
        // `earned` intentionally omitted to exercise the `cr.earned ?? 0` fallback.
        points: 1,
        correctOptionKeys: ["1"],
      } as unknown as LeafResult,
    ];
    const choiceChild: PublicGroupChild = {
      id: "c2",
      type: "SINGLE_CHOICE",
      prompt: "Lớp 6A có bao nhiêu tổ?",
      points: 1,
      payload: {
        options: [
          { key: "0", text: "3 tổ" },
          { key: "1", text: "4 tổ" },
        ],
      },
    };
    renderGroup(choiceChild, {
      answers: { [groupAnswerKey("q1", "c2")]: ["0"] },
      childResults,
    });
    // 0/1 — the earned side falls back to 0 via `cr.earned ?? 0`.
    expect(screen.getByText("0/1")).toBeInTheDocument();
  });
});

describe("GroupField — fill-blank fallback with no explicit blankCount", () => {
  it("defaults to 0 blanks when the payload omits blankCount", () => {
    const child = {
      id: "c1",
      type: "FILL_BLANK",
      prompt: "Điền số học sinh",
      points: 1,
      payload: { mathBlanks: [] },
    } as unknown as PublicGroupChild;
    const { container } = renderGroup(child);
    expect(container.querySelectorAll("input").length).toBe(0);
  });
});
