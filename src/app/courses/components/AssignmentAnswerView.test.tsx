import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentAnswerView from "./AssignmentAnswerView";

vi.mock("@/components/BlockEditor/render/renderDoc", () => ({
  isEmptyDoc: (doc: unknown) => !doc,
  renderDoc: () => <div>rendered doc</div>,
}));

const question = {
  choice: {
    multiple: true,
    options: [
      { id: "o1", text: "Vận động đều đặn" },
      { id: "o2", text: "Ăn uống đủ chất" },
    ],
    allowOther: true,
    explainLabel: "Vì sao em chọn việc này?",
  },
};

describe("AssignmentAnswerView", () => {
  it("T-19: shows the picked options' text, the 'other' answer and the explanation", () => {
    renderWithProviders(
      <AssignmentAnswerView
        value={{ selected: ["o2"], other: "Ngủ sớm", text: "Dòng 1\nDòng 2" }}
        question={question}
        emptyLabel="EMPTY"
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Ăn uống đủ chất")).toBeInTheDocument();
    expect(screen.queryByText("Vận động đều đặn")).not.toBeInTheDocument();
    expect(screen.getByText(/Other:\s*Ngủ sớm/)).toBeInTheDocument();
    expect(screen.getByText("Vì sao em chọn việc này?")).toBeInTheDocument();
    const reason = screen.getByText(/Dòng 1/);
    expect(reason.textContent).toBe("Dòng 1\nDòng 2");
    expect(getComputedStyle(reason).whiteSpace).toBe("pre-wrap");
  });

  it("T-19: a pick whose option was deleted is labelled, never dropped", () => {
    renderWithProviders(
      <AssignmentAnswerView
        value={{ selected: ["gone"] }}
        question={question}
        emptyLabel="EMPTY"
      />,
      { locale: "en" },
    );
    expect(screen.getByText("(option was removed)")).toBeInTheDocument();
  });

  it("T-19: an orphan answer (no question) still shows its text parts", () => {
    renderWithProviders(
      <AssignmentAnswerView value={{ selected: ["o1"], text: "Lý do" }} emptyLabel="EMPTY" />,
      { locale: "en" },
    );
    expect(screen.getByText("(option was removed)")).toBeInTheDocument();
    expect(screen.getByText("Lý do")).toBeInTheDocument();
  });

  it("T-19: strings and docs render as before; empty values show the empty label", () => {
    const { rerender } = renderWithProviders(
      <AssignmentAnswerView value="Câu trả lời ngắn" emptyLabel="EMPTY" />,
    );
    expect(screen.getByText("Câu trả lời ngắn")).toBeInTheDocument();
    rerender(<AssignmentAnswerView value={{ type: "doc", content: [] }} emptyLabel="EMPTY" />);
    expect(screen.getByText("rendered doc")).toBeInTheDocument();
    rerender(<AssignmentAnswerView value="   " emptyLabel="EMPTY" />);
    expect(screen.getByText("EMPTY")).toBeInTheDocument();
    rerender(<AssignmentAnswerView value={{ selected: [], other: " " }} emptyLabel="EMPTY" />);
    expect(screen.getByText("EMPTY")).toBeInTheDocument();
    rerender(<AssignmentAnswerView value={null} emptyLabel="EMPTY" />);
    expect(screen.getByText("EMPTY")).toBeInTheDocument();
  });
});
