import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/dom";
import { renderWithProviders, screen } from "../../../../test/render";
import { groupAnswerKey, type PublicGroupChild } from "@/lib/group-question";
import GroupField from "./GroupField";

/**
 * The customer's report: a GROUP (Chùm câu hỏi) with a fill-blank child rendered
 * the literal text "<1>" in the sentence instead of an input, while the input sat
 * in a list below. GroupField carried its own fill-blank renderer that didn't know
 * about the `<n>` markers the editor AND the server both require (validation.ts →
 * leafChildSchema). It now goes through the shared FillBlankField (D-187).
 */

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

const fillBlankChild: PublicGroupChild = {
  id: "c1",
  type: "FILL_BLANK",
  prompt: "Có <1> học sinh cao dưới 140 cm.",
  points: 1,
  payload: { blankCount: 1, mathBlanks: [false] },
};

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
      stimulus="<p>Bảng chiều cao của lớp 6A</p>"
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

describe("GroupField — fill-blank child", () => {
  it("renders the blank inline instead of printing the literal <1> marker", () => {
    const { container } = renderGroup(fillBlankChild);

    expect(container.textContent).toContain("Có");
    expect(container.textContent).toContain("học sinh cao dưới 140 cm.");
    // The bug: the marker leaked into the sentence as text.
    expect(container.textContent).not.toContain("<1>");
    expect(screen.getByLabelText("blank 1")).toBeInTheDocument();
  });

  it("writes a typed answer under the composite <groupId>::<childId> key", () => {
    const { setByKey } = renderGroup(fillBlankChild);

    fireEvent.change(screen.getByLabelText("blank 1"), { target: { value: "12" } });

    expect(setByKey).toHaveBeenCalledWith(groupAnswerKey("q1", "c1"), ["12"]);
  });

  it("colours a graded blank with the same math-aware matcher the server uses", () => {
    // The server accepts `\frac{1}{2}`; the learner's mathfield emitted `\dfrac12`.
    // Normalized, they are the same answer — the blank must not paint red.
    renderGroup(
      { ...fillBlankChild, prompt: "Xác suất là <1>." },
      {
        answers: { [groupAnswerKey("q1", "c1")]: ["\\dfrac12"] },
        childResults: [
          {
            childId: "c1",
            type: "FILL_BLANK",
            prompt: "Xác suất là <1>.",
            correct: true,
            earned: 1,
            points: 1,
            correctBlanks: [["$\\frac{1}{2}$"]],
          },
        ],
      },
    );

    const input = screen.getByLabelText("blank 1");
    expect(input).toHaveValue("\\dfrac12");
    // Wrong answers list their accepted alternatives; a correct one does not.
    expect(screen.queryByText(/\/ /)).toBeNull();
  });

  it("falls back to stacked numbered inputs when the prompt has no markers", () => {
    renderGroup({
      ...fillBlankChild,
      prompt: "Điền số học sinh",
      payload: { blankCount: 2, mathBlanks: [false, false] },
    });

    expect(screen.getAllByPlaceholderText("courses.quiz.fillPlaceholder")).toHaveLength(2);
  });
});

describe("GroupField — choice child", () => {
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

  it("selects an option by its index key", () => {
    const { setByKey } = renderGroup(choiceChild);

    // The whole card is a <label>, so each radio takes its option's text as name.
    fireEvent.click(screen.getByRole("radio", { name: "3 tổ" }));
    expect(setByKey).toHaveBeenCalledWith(groupAnswerKey("q1", "c2"), ["0"]);
  });
});

describe("GroupField — stimulus is text, never HTML (D-455 F1)", () => {
  afterEach(() => {
    delete (window as unknown as { __xss?: unknown }).__xss;
  });

  it("does not create an element or run a handler from the stimulus markup", () => {
    const { container } = renderWithProviders(
      <GroupField
        groupId="q1"
        stimulus={`<img src=x onerror="window.__xss=1">Read <b>this</b>`}
        childrenList={[]}
        answers={{}}
        disabled={false}
        setByKey={vi.fn()}
        childResults={null}
        t={t}
      />,
    );

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(/Read this/)).toBeInTheDocument();
    expect((window as unknown as { __xss?: unknown }).__xss).toBeUndefined();
  });

  it("renders inline LaTeX in the stimulus the way the editor preview does", () => {
    const { container } = renderWithProviders(
      <GroupField
        groupId="q1"
        stimulus="Area is $x^2$"
        childrenList={[]}
        answers={{}}
        disabled={false}
        setByKey={vi.fn()}
        childResults={null}
        t={t}
      />,
    );

    expect(container.querySelector(".rc-math")).not.toBeNull();
  });
});
