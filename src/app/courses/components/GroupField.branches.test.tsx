import { describe, expect, it, vi } from "vitest";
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
        { id: "o1", text: "Yes" },
        { id: "o2", text: "No" },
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
});
