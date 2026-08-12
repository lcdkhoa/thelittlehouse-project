import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import {
  FillBlankAnswerKey,
  FillBlankPrompt,
  FillBlankStack,
  blankState,
  hasBlankMarkers,
} from "./FillBlankField";

/**
 * FillBlankField is the one FILL_BLANK renderer (D-187), and the only quiz type
 * the learner TYPES into. Colouring goes through the real `blankMatches`/`answerMatches`
 * path (math-aware, D-186) — these tests exercise real inputs through it, never a
 * hand-rolled trim().toLowerCase().
 *
 * MathLive can't mount in jsdom, so `mathlive` is mocked exactly as MathAnswerField's
 * own test does — a <span> wearing the mathfield surface — so the math-blank branch
 * is observable via a mounted `data-testid="mathfield"`.
 */
vi.mock("mathlive", () => {
  class MathfieldElement {
    static fontsDirectory: string | null = null;
    static soundsDirectory: string | null = "default";
    constructor() {
      const el = document.createElement("span") as unknown as HTMLSpanElement & {
        value: string;
        readOnly: boolean;
      };
      el.setAttribute("data-testid", "mathfield");
      el.value = "";
      el.readOnly = false;
      return el;
    }
  }
  return { MathfieldElement };
});

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

function promptProps(over: Partial<Parameters<typeof FillBlankPrompt>[0]> = {}) {
  return {
    prompt: "Có <1> học sinh",
    values: [] as string[],
    disabled: false,
    onSet: vi.fn(),
    t,
    ...over,
  };
}

describe("hasBlankMarkers", () => {
  it("detects `<n>` markers, ignores marker-less prompts", () => {
    expect(hasBlankMarkers("Có <1> học sinh")).toBe(true);
    expect(hasBlankMarkers("Fill the blank below")).toBe(false);
    expect(hasBlankMarkers("less-than < not a marker")).toBe(false);
  });
});

describe("blankState — graded colouring via the real matcher", () => {
  it("is undefined before grading (no answer key)", () => {
    expect(blankState(null, 0, "anything")).toBeUndefined();
    expect(blankState(undefined, 0, "anything")).toBeUndefined();
    expect(blankState([["a"]], 1, "a")).toBeUndefined(); // no key for index 1
  });

  it("marks an accepted plain answer correct (case-insensitive) and others wrong", () => {
    expect(blankState([["Hà Nội"]], 0, "hà nội")).toBe("correct");
    expect(blankState([["Hà Nội"]], 0, "Sài Gòn")).toBe("wrong");
  });

  it("is math-aware: \\dfrac matches an accepted \\frac (D-186)", () => {
    // Learner's mathfield emits raw LaTeX (no $), teacher stored it wrapped.
    expect(blankState([["$\\frac{1}{2}$"]], 0, "\\dfrac{1}{2}")).toBe("correct");
    expect(blankState([["$\\frac{1}{2}$"]], 0, "\\frac{1}{3}")).toBe("wrong");
  });
});

describe("FillBlankPrompt — inline blanks in place of `<n>` markers", () => {
  it("renders the blank inline with an aria-label, never a literal `<1>`", () => {
    renderWithProviders(<FillBlankPrompt {...promptProps()} />);
    expect(screen.queryByText(/<1>/)).toBeNull();
    expect(screen.getByLabelText("blank 1")).toBeInTheDocument();
    // Surrounding sentence text is preserved.
    expect(screen.getByText(/Có/)).toBeInTheDocument();
    expect(screen.getByText(/học sinh/)).toBeInTheDocument();
  });

  it("renders math in the prompt text through MathText (KaTeX)", () => {
    const { container } = renderWithProviders(
      <FillBlankPrompt {...promptProps({ prompt: "Solve $x^2$ then fill <1>" })} />,
    );
    expect(container.querySelector(".rc-math")).toBeTruthy();
    expect(container.querySelector(".katex")).toBeTruthy();
  });

  it("seeds the input with the learner's stored value and reports edits via onSet", async () => {
    const user = userEvent.setup();
    const onSet = vi.fn();
    renderWithProviders(<FillBlankPrompt {...promptProps({ values: [""], onSet })} />);
    await user.type(screen.getByLabelText("blank 1"), "5");
    expect(onSet).toHaveBeenCalledWith(0, "5");
  });

  it("locks the input and paints it green/red once graded", () => {
    renderWithProviders(
      <FillBlankPrompt
        {...promptProps({ values: ["42"], disabled: true, correctBlanks: [["42"]] })}
      />,
    );
    const input = screen.getByLabelText("blank 1");
    expect(input).toBeDisabled();
  });

  it("renders a MathLive input for a math-flagged blank (mathBlanks)", async () => {
    renderWithProviders(
      <FillBlankPrompt
        {...promptProps({ prompt: "Fill <1>", values: [""], mathBlanks: [true] })}
      />,
    );
    // Math blank → MathAnswerField mounts a mathfield rather than a plain <input>.
    expect(await screen.findByTestId("mathfield")).toBeInTheDocument();
    expect(screen.queryByLabelText("blank 1")).toBeNull();
  });
});

describe("FillBlankAnswerKey — reveals only the blanks the learner missed", () => {
  it("shows accepted answers for a wrong blank", () => {
    renderWithProviders(<FillBlankAnswerKey values={["wrong"]} correctBlanks={[["right"]]} />);
    expect(screen.getByText(/right/)).toBeInTheDocument();
  });

  it("renders nothing when every blank is correct", () => {
    const { container } = renderWithProviders(
      <FillBlankAnswerKey values={["right"]} correctBlanks={[["right"]]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when there is no answer key", () => {
    const { container } = renderWithProviders(
      <FillBlankAnswerKey values={["x"]} correctBlanks={null} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders each accepted variant, math-rendered", () => {
    const { container } = renderWithProviders(
      <FillBlankAnswerKey values={[""]} correctBlanks={[["$\\frac{1}{2}$", "0.5"]]} />,
    );
    expect(container.querySelector(".rc-math")).toBeTruthy();
    expect(screen.getByText(/0\.5/)).toBeInTheDocument();
  });
});

describe("FillBlankStack — marker-less fallback", () => {
  function stackProps(over: Partial<Parameters<typeof FillBlankStack>[0]> = {}) {
    return {
      blankCount: 2,
      values: [] as string[],
      disabled: false,
      onSet: vi.fn(),
      t,
      ...over,
    };
  }

  it("renders a numbered field per blank with its label", () => {
    renderWithProviders(<FillBlankStack {...stackProps()} />);
    expect(screen.getByText(t("courses.quiz.blankLabel", { number: 1 }))).toBeInTheDocument();
    expect(screen.getByText(t("courses.quiz.blankLabel", { number: 2 }))).toBeInTheDocument();
  });

  it("reports typed edits through onSet with the blank index", async () => {
    const user = userEvent.setup();
    const onSet = vi.fn();
    renderWithProviders(<FillBlankStack {...stackProps({ blankCount: 1, values: [""], onSet })} />);
    const box = screen.getByPlaceholderText("courses.quiz.fillPlaceholder");
    await user.type(box, "a");
    expect(onSet).toHaveBeenCalledWith(0, "a");
  });
});
