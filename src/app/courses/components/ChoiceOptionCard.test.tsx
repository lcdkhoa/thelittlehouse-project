import { beforeAll, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { CheckCircleIcon, XIcon } from "@/components/icons";
import ChoiceOptionCard from "./ChoiceOptionCard";

/**
 * ChoiceOptionCard is the single answer card for SINGLE/MULTIPLE_CHOICE (D-187),
 * shared by top-level questions and GROUP children. Tests assert observable
 * behavior: the right input type, math rendering through MathText, the toggle
 * callback, and the graded correct/wrong affordances (icon + only-own-picks).
 */

/**
 * The graded state is only visible as an icon, so these tests key off the icon's own
 * path data — read from the components at run time rather than pasted here, because
 * the whole set was redrawn in bản soát 02 and hard-coded copies broke silently.
 */
let CHECK_PATH = "";
let X_PATH = "";

beforeAll(() => {
  const check = renderWithProviders(<CheckCircleIcon />);
  CHECK_PATH = check.container.querySelector("path[data-draw]")?.getAttribute("d") ?? "";
  check.unmount();
  const x = renderWithProviders(<XIcon />);
  X_PATH = x.container.querySelector("path")?.getAttribute("d") ?? "";
  x.unmount();
  expect(CHECK_PATH).not.toBe("");
  expect(X_PATH).not.toBe("");
});

function baseProps(overrides: Partial<Parameters<typeof ChoiceOptionCard>[0]> = {}) {
  return {
    text: "Option A",
    checked: false,
    multiple: false,
    disabled: false,
    onToggle: vi.fn(),
    ...overrides,
  };
}

describe("ChoiceOptionCard — input type by question mode", () => {
  it("renders a radio for single-answer questions", () => {
    renderWithProviders(<ChoiceOptionCard {...baseProps({ multiple: false })} />);
    expect(screen.getByRole("radio")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("renders a checkbox for multiple-answer questions", () => {
    renderWithProviders(<ChoiceOptionCard {...baseProps({ multiple: true })} />);
    expect(screen.getByRole("checkbox")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("reflects the checked state on the input", () => {
    renderWithProviders(<ChoiceOptionCard {...baseProps({ multiple: true, checked: true })} />);
    expect(screen.getByRole("checkbox")).toBeChecked();
  });
});

describe("ChoiceOptionCard — text rendering", () => {
  it("renders plain option text", () => {
    renderWithProviders(<ChoiceOptionCard {...baseProps({ text: "Just words" })} />);
    expect(screen.getByText("Just words")).toBeInTheDocument();
  });

  it("renders math in the option through MathText (KaTeX), not raw $…$", () => {
    const { container } = renderWithProviders(
      <ChoiceOptionCard {...baseProps({ text: "$x^2 + 1$" })} />,
    );
    expect(container.querySelector(".rc-math")).toBeTruthy();
    expect(container.querySelector(".katex")).toBeTruthy();
    expect(container.textContent).not.toContain("$x^2 + 1$");
  });
});

describe("ChoiceOptionCard — toggling", () => {
  it("calls onToggle when an enabled option is clicked", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    renderWithProviders(<ChoiceOptionCard {...baseProps({ onToggle })} />);
    await user.click(screen.getByRole("radio"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("does not fire onToggle when disabled", async () => {
    // A disabled option sets pointer-events:none, so user-event refuses the click
    // by default. Force past that guard to prove that even a synthetic click on the
    // disabled input never reaches onToggle — the observable "locked" behavior.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onToggle = vi.fn();
    renderWithProviders(<ChoiceOptionCard {...baseProps({ disabled: true, onToggle })} />);
    await user.click(screen.getByRole("radio"));
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByRole("radio")).toBeDisabled();
  });
});

describe("ChoiceOptionCard — graded affordances", () => {
  it("shows a check icon for a picked-correct option", () => {
    const { container } = renderWithProviders(
      <ChoiceOptionCard {...baseProps({ checked: true, disabled: true, state: "correct" })} />,
    );
    expect(container.querySelector(`path[d="${CHECK_PATH}"]`)).toBeTruthy();
    expect(container.querySelector(`path[d="${X_PATH}"]`)).toBeNull();
  });

  it("shows an X icon for a picked-wrong option", () => {
    const { container } = renderWithProviders(
      <ChoiceOptionCard {...baseProps({ checked: true, disabled: true, state: "wrong" })} />,
    );
    expect(container.querySelector(`path[d="${X_PATH}"]`)).toBeTruthy();
    expect(container.querySelector(`path[d="${CHECK_PATH}"]`)).toBeNull();
  });

  it("renders neutral (no icon) when the caller passes no state", () => {
    // ChoiceOptionCard itself is a dumb renderer of whatever `state` it's given —
    // the caller (QuizQuestionItem) decides when that's "correct"/"wrong"/undefined
    // (D-213 follow-up: it now reveals the answer key, marking unpicked-correct
    // options "correct" too — but that's the caller's logic, not this component's).
    const { container } = renderWithProviders(
      <ChoiceOptionCard {...baseProps({ checked: false, disabled: true, state: undefined })} />,
    );
    expect(container.querySelector(`path[d="${CHECK_PATH}"]`)).toBeNull();
    expect(container.querySelector(`path[d="${X_PATH}"]`)).toBeNull();
  });
});

/**
 * Đ-7 / D-384 — CHỐT HỒI QUY, không phải bản vá.
 *
 * Tôi đã báo sai đây là bug: probe đầu tiên cho `aria-label = null` và
 * `closest("label")` có tồn tại, tôi kết luận label đó là label nội bộ của MUI
 * `SwitchBase` và không chứa chữ. **Sai** — `closest("label")` trả về chính THẺ
 * CARD, vì thẻ bọc ngoài là `component="label"`, nên cả chữ đáp án cũng nằm
 * trong `<label>` và ô tích LUÔN có tên. Bản vá `aria-labelledby` tôi thêm vào
 * đã được hoàn nguyên: đo được là test vẫn xanh khi xoá nó, tức nó không sửa gì.
 *
 * Ba test dưới đây được giữ vì chúng ĐỎ được thật: đổi `component="label"` thành
 * `"div"` làm cả ba fail. Chúng chốt rằng cái tên đó đến từ NỘI DUNG thẻ — và
 * đó là lý do không được thêm `aria-label` ở đây, vì nó sẽ đè lên nội dung và
 * làm đáp án có công thức đọc thành LaTeX thô.
 */
describe("ChoiceOptionCard — tên khả truy cập của ô tích (Đ-7)", () => {
  it("radio (câu một đáp án) mang tên là nội dung đáp án", () => {
    renderWithProviders(<ChoiceOptionCard {...baseProps({ multiple: false })} />);
    expect(screen.getByRole("radio", { name: "Option A" })).toBeInTheDocument();
  });

  it("checkbox (câu nhiều đáp án) cũng vậy", () => {
    renderWithProviders(<ChoiceOptionCard {...baseProps({ multiple: true })} />);
    expect(screen.getByRole("checkbox", { name: "Option A" })).toBeInTheDocument();
  });

  it("hai thẻ khác nội dung ⇒ hai tên KHÁC nhau (id không được cứng)", () => {
    renderWithProviders(
      <>
        <ChoiceOptionCard {...baseProps({ text: "Hà Nội" })} />
        <ChoiceOptionCard {...baseProps({ text: "Huế" })} />
      </>,
    );
    expect(screen.getByRole("radio", { name: "Hà Nội" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Huế" })).toBeInTheDocument();
  });
});

describe("ChoiceOptionCard — description (D-420)", () => {
  it("T-24: renders the description under the text, inside the same label", () => {
    renderWithProviders(
      <ChoiceOptionCard
        text="Cách 1"
        description="Leo cầu thang liên tục"
        checked={false}
        multiple={false}
        disabled={false}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getByText("Leo cầu thang liên tục")).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Cách 1.*Leo cầu thang liên tục/ }),
    ).toBeInTheDocument();
  });

  it("T-24: without a description the card renders no extra node", () => {
    const { container } = renderWithProviders(
      <ChoiceOptionCard
        text="A"
        checked={false}
        multiple={false}
        disabled={false}
        onToggle={vi.fn()}
      />,
    );
    expect(container.querySelector("[data-choice-description]")).toBeNull();
  });
});
