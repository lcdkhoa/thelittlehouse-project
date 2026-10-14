import { describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../test/render";
import type { PublicAssignmentQuestion } from "@/lib/assignment-questions";
import AssignmentQuestionField from "./AssignmentQuestionField";

vi.mock("./SubmissionEditor", () => ({
  default: ({
    initialContent,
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
      data-initial={initialContent === null ? "null" : "set"}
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
    expect(screen.getByRole("heading", { name: "Define entropy" })).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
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
    expect(screen.getByRole("heading", { name: "Define entropy" })).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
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
    expect(screen.getByRole("heading", { name: "Write an essay" })).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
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

  it("đề bài nhiều dòng: dòng đầu là heading, phần sau là phụ đề; hiện điểm của câu", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={{
          id: "q1",
          prompt: "Hà nên chọn cách nào?\nLựa chọn phương án và nêu lí do.",
          inputKind: "SHORT",
          maxPoints: 40,
        }}
        index={0}
        value=""
        onChange={() => {}}
      />,
      { locale: "en" },
    );
    expect(screen.getByRole("heading", { name: "Hà nên chọn cách nào?" })).toBeInTheDocument();
    expect(screen.getByText("Lựa chọn phương án và nêu lí do.")).toBeInTheDocument();
    expect(screen.getByText("40 points")).toBeInTheDocument();
  });

  it("câu 0 điểm không hiện nhãn điểm", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={{ id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 0 }}
        index={0}
        value=""
        onChange={() => {}}
      />,
      { locale: "en" },
    );
    expect(screen.queryByText("0 points")).toBeNull();
  });
});

const choiceQ: PublicAssignmentQuestion = {
  id: "q1",
  prompt: "Hà nên chọn cách nào?",
  inputKind: "CHOICE",
  maxPoints: 10,
  context: "Hà thường mệt khi lên tầng 4.",
  hint: "Nghĩ tới nhịp tim.",
  maxChars: 10,
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "Cách 1", description: "Leo liên tục" },
      { id: "o2", text: "Cách 2" },
    ],
    allowOther: false,
    explainLabel: "Vì sao em chọn cách này?",
  },
};
const multiQ: PublicAssignmentQuestion = {
  ...choiceQ,
  id: "q2",
  maxChars: undefined,
  choice: {
    multiple: true,
    options: [
      { id: "a", text: "Vận động" },
      { id: "b", text: "Ăn đủ chất" },
      { id: "c", text: "Tránh khói thuốc" },
    ],
    allowOther: true,
    otherLabel: "Việc khác (nếu có)",
  },
};

describe("AssignmentQuestionField — CHOICE (D-420)", () => {
  it("nút gợi ý trỏ aria-controls vào vùng gợi ý khi đang mở", () => {
    renderWithProviders(
      <AssignmentQuestionField question={choiceQ} index={0} value={undefined} onChange={vi.fn()} />,
      { locale: "en" },
    );
    expect(screen.getByRole("button", { name: "Show hint" })).not.toHaveAttribute("aria-controls");
    fireEvent.click(screen.getByRole("button", { name: "Show hint" }));
    const id = screen.getByRole("button", { name: "Hide hint" }).getAttribute("aria-controls");
    expect(id).toBe("assignment-q0-hint-body");
    expect(document.getElementById(id!)).toHaveTextContent("Nghĩ tới nhịp tim.");
  });

  it("T-18: single choice renders radios, the scenario and the hint", () => {
    renderWithProviders(
      <AssignmentQuestionField question={choiceQ} index={0} value={undefined} onChange={vi.fn()} />,
      { locale: "en" },
    );
    expect(screen.getByText("Hà thường mệt khi lên tầng 4.")).toBeInTheDocument();
    expect(screen.queryByText("Nghĩ tới nhịp tim.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show hint" }));
    expect(screen.getByText("Nghĩ tới nhịp tim.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide hint" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Vì sao em chọn cách này?")).toBeInTheDocument();
  });

  it("review #4: the explanation box stops at the server's cap instead of a 400 on submit", () => {
    renderWithProviders(
      <AssignmentQuestionField question={choiceQ} index={0} value={undefined} onChange={vi.fn()} />,
      { locale: "en" },
    );
    expect(screen.getByLabelText("Vì sao em chọn cách này?")).toHaveAttribute("maxlength", "10000");
  });

  it("T-18: picking a radio emits the whole ChoiceAnswer", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value={{ selected: [], text: "giữ nguyên" }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("radio", { name: /Cách 2/ }));
    expect(onChange).toHaveBeenCalledWith({ selected: ["o2"], text: "giữ nguyên" });
  });

  it("T-18: multiple choice keeps OPTION order, not click order, and toggles off", () => {
    const onChange = vi.fn();
    const { rerender } = renderWithProviders(
      <AssignmentQuestionField
        question={multiQ}
        index={1}
        value={{ selected: ["c"] }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Vận động/ }));
    expect(onChange).toHaveBeenLastCalledWith({ selected: ["a", "c"] });
    rerender(
      <AssignmentQuestionField
        question={multiQ}
        index={1}
        value={{ selected: ["a", "c"] }}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Tránh khói thuốc/ }));
    expect(onChange).toHaveBeenLastCalledWith({ selected: ["a"] });
  });

  it("T-18: the 'other' box shows only when allowed, with the teacher's label", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={multiQ}
        index={1}
        value={{ selected: [] }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    fireEvent.change(screen.getByLabelText("Việc khác (nếu có)"), { target: { value: "Ngủ sớm" } });
    expect(onChange).toHaveBeenCalledWith({ selected: [], other: "Ngủ sớm" });
    // multiQ has no explanation box.
    expect(screen.queryByLabelText("Vì sao em chọn cách này?")).not.toBeInTheDocument();
  });

  it("T-18: the character counter warns past the max but never blocks typing", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value={{ selected: ["o1"], text: "mười một ký" }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Characters 11/10")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Vì sao em chọn cách này?"), {
      target: { value: "mười một ký tự nữa" },
    });
    expect(onChange).toHaveBeenCalledWith({ selected: ["o1"], text: "mười một ký tự nữa" });
  });

  it("T-18: disabled makes every option and box inert", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value={undefined}
        onChange={vi.fn()}
        disabled
      />,
      { locale: "en" },
    );
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
    expect(screen.getByLabelText("Vì sao em chọn cách này?")).toBeDisabled();
  });

  it("Review Focus 5: a reopened submission shows its earlier pick and text", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value={{ selected: ["o2"], text: "Vì an toàn" }}
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(screen.getByRole("radio", { name: /Cách 2/ })).toBeChecked();
    expect(screen.getByLabelText("Vì sao em chọn cách này?")).toHaveValue("Vì an toàn");
  });

  it("Review Focus 1: a pick whose option was deleted drops out on the next click", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={multiQ}
        index={1}
        value={{ selected: ["gone", "b"] }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Vận động/ }));
    expect(onChange).toHaveBeenLastCalledWith({ selected: ["a", "b"] });
  });

  it("Review Focus 3: an old string answer on a question now CHOICE shows as unanswered", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value="câu trả lời cũ"
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    for (const r of screen.getAllByRole("radio")) expect(r).not.toBeChecked();
  });

  it("Review Focus 2: a LONG question never feeds a ChoiceAnswer into the editor", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={{ id: "q3", prompt: "Viết", inputKind: "LONG", maxPoints: 5 }}
        index={2}
        value={{ selected: ["o1"], text: "cũ" }}
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(screen.getByTestId("submission-editor")).toHaveAttribute("data-initial", "null");
  });
});
