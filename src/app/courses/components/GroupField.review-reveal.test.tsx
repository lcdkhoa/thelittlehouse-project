import { beforeAll, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import { CheckCircleIcon, XIcon } from "../../../components/icons";
import { groupAnswerKey, type LeafResult, type PublicGroupChild } from "../../../lib/group-question";
import GroupField from "./GroupField";

let CHECK_PATH = "";
let X_PATH = "";

beforeAll(() => {
  const check = renderWithProviders(<CheckCircleIcon animate="draw" />);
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

describe("GroupField review reveal — SINGLE_CHOICE / MULTIPLE_CHOICE (D-216 parity)", () => {
  it("reveals the correct option even when the learner picked the wrong one", () => {
    const child: PublicGroupChild = {
      id: "c1",
      type: "SINGLE_CHOICE",
      prompt: "Which color?",
      points: 1,
      payload: {
        options: [
          { key: "0", text: "Blue (correct)" },
          { key: "1", text: "Red (wrong pick)" },
        ],
      },
    };
    const childResults: LeafResult[] = [
      {
        childId: "c1",
        type: "SINGLE_CHOICE",
        prompt: "Which color?",
        correct: false,
        earned: 0,
        points: 1,
        correctOptionKeys: ["0"],
      },
    ];

    const { container } = renderGroup(child, {
      answers: { [groupAnswerKey("q1", "c1")]: ["1"] },
      childResults,
    });

    // Option 0 (correct, unpicked) MUST reveal as "correct" (CheckCircleIcon with CHECK_PATH).
    // Option 1 (wrong, picked) MUST reveal as "wrong" (XIcon with X_PATH).
    // The child header also renders an X icon for cr.correct: false.
    const checks = container.querySelectorAll(`path[d="${CHECK_PATH}"]`);
    expect(checks).toHaveLength(1);
    const xs = container.querySelectorAll(`path[d="${X_PATH}"]`);
    expect(xs).toHaveLength(2); // 1 on wrong option card + 1 on child header
  });

  it("reveals unpicked correct options in MULTIPLE_CHOICE", () => {
    const child: PublicGroupChild = {
      id: "c2",
      type: "MULTIPLE_CHOICE",
      prompt: "Select all valid options",
      points: 2,
      payload: {
        options: [
          { key: "0", text: "Option A (picked & correct)" },
          { key: "1", text: "Option B (unpicked & correct)" },
          { key: "2", text: "Option C (unpicked & wrong)" },
        ],
      },
    };
    const childResults: LeafResult[] = [
      {
        childId: "c2",
        type: "MULTIPLE_CHOICE",
        prompt: "Select all valid options",
        correct: false,
        earned: 1,
        points: 2,
        correctOptionKeys: ["0", "1"],
      },
    ];

    const { container } = renderGroup(child, {
      answers: { [groupAnswerKey("q1", "c2")]: ["0"] },
      childResults,
    });

    // Both option 0 and option 1 must reveal as correct (2 checks).
    // Option 2 stays neutral (neither check nor X).
    const checks = container.querySelectorAll(`path[d="${CHECK_PATH}"]`);
    expect(checks).toHaveLength(2);
  });
});

describe("GroupField review reveal — child explanation and non-inline fill-blank", () => {
  it("renders explanation for a child when provided in LeafResult", () => {
    const child: PublicGroupChild = {
      id: "c3",
      type: "SINGLE_CHOICE",
      prompt: "What is 2+2?",
      points: 1,
      payload: {
        options: [
          { key: "0", text: "4" },
          { key: "1", text: "5" },
        ],
      },
    };
    const childResults: LeafResult[] = [
      {
        childId: "c3",
        type: "SINGLE_CHOICE",
        prompt: "What is 2+2?",
        correct: true,
        earned: 1,
        points: 1,
        correctOptionKeys: ["0"],
        explanation: "Because 2 plus 2 equals 4.",
      },
    ];

    renderGroup(child, {
      answers: { [groupAnswerKey("q1", "c3")]: ["0"] },
      childResults,
    });

    expect(screen.getByText("Because 2 plus 2 equals 4.")).toBeInTheDocument();
  });

  it("renders FillBlankAnswerKey for non-inline fill-blank child when blanks are missed", () => {
    const child: PublicGroupChild = {
      id: "c4",
      type: "FILL_BLANK",
      prompt: "No inline markers prompt",
      points: 1,
      payload: {
        blankCount: 1,
      },
    };
    const childResults: LeafResult[] = [
      {
        childId: "c4",
        type: "FILL_BLANK",
        prompt: "No inline markers prompt",
        correct: false,
        earned: 0,
        points: 1,
        correctBlanks: [["Accepted answer"]],
      },
    ];

    renderGroup(child, {
      answers: { [groupAnswerKey("q1", "c4")]: ["Wrong answer"] },
      childResults,
    });

    expect(screen.getByText(/\(1\)\s*Accepted answer/)).toBeInTheDocument();
  });
});
