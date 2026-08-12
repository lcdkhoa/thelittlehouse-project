import { describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../test/render";
import type { PublicAssignmentQuestion } from "@/lib/assignment-questions";
import AssignmentQuestionField from "./AssignmentQuestionField";

vi.mock("./SubmissionEditor", () => ({
  default: ({
    onChange,
    disabled,
  }: {
    initialContent: unknown;
    onChange: (v: unknown) => void;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      data-testid="submission-editor"
      data-disabled={disabled ? "1" : "0"}
      onClick={() => onChange({ type: "doc", content: [] })}
    >
      edit-long
    </button>
  ),
}));

const shortQ: PublicAssignmentQuestion = {
  id: "q1",
  prompt: "Define entropy",
  inputKind: "SHORT",
  maxPoints: 5,
};

describe("AssignmentQuestionField", () => {
  it("SHORT: renders numbered prompt and emits string onChange", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField question={shortQ} index={0} value="hi" onChange={onChange} />,
      { locale: "en" },
    );
    expect(screen.getByText("1. Define entropy")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "hello world" } });
    expect(onChange).toHaveBeenCalledWith("hello world");
  });

  it("SHORT: non-string value renders as empty string", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={shortQ}
        index={2}
        value={{ weird: true }}
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("3. Define entropy")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("");
  });

  it("LONG: mounts SubmissionEditor and forwards onChange / disabled", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={{ ...shortQ, id: "q2", prompt: "Write an essay", inputKind: "LONG" }}
        index={1}
        value={null}
        onChange={onChange}
        disabled
      />,
      { locale: "en" },
    );
    expect(screen.getByText("2. Write an essay")).toBeInTheDocument();
    expect(screen.getByTestId("submission-editor")).toHaveAttribute("data-disabled", "1");
    fireEvent.click(screen.getByText("edit-long"));
    expect(onChange).toHaveBeenCalled();
  });

  it("hides word counter when neither min nor max is set", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={shortQ}
        index={0}
        value="one two three"
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(screen.queryByText(/Words/i)).not.toBeInTheDocument();
  });

  it("maxWords: shows Words count/max and still allows typing when over (display-only)", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={{ ...shortQ, maxWords: 2 }}
        index={0}
        value="one two three"
        onChange={onChange}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Words 3/2")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "one two three four" } });
    expect(onChange).toHaveBeenCalledWith("one two three four");
  });

  it("minWords only: shows min counter for under-min values", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={{ ...shortQ, minWords: 5 }}
        index={0}
        value="hi"
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Words 1 (min 5)")).toBeInTheDocument();
  });

  it("when both min and max exist, prefers the maxWords display path", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={{ ...shortQ, minWords: 2, maxWords: 10 }}
        index={0}
        value="a b c"
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Words 3/10")).toBeInTheDocument();
    expect(screen.queryByText(/min/i)).not.toBeInTheDocument();
  });
});

/**
 * Đ-7 — bề mặt HỌC SINH: ô này là nơi học sinh viết bài làm. Đề bài hiện ở
 * `Typography` bên trên (không nối được vào ô), nên ô cần nhãn ẩn.
 */
describe("AssignmentQuestionField — tên khả truy cập (Đ-7)", () => {
  it("ô trả lời tìm được bằng nhãn, không chỉ bằng role", () => {
    renderWithProviders(
      <AssignmentQuestionField question={shortQ} index={0} value="" onChange={() => {}} />,
      { locale: "en" },
    );
    // SHORT dựng <input>; LONG mới dựng <textarea>. Điểm cần chốt là ô TÌM
    // ĐƯỢC bằng nhãn, không phải nó là thẻ gì.
    expect(screen.getByLabelText("Write your submission here…")).toBeInstanceOf(HTMLInputElement);
  });
});
