import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentQuestionList from "./AssignmentQuestionList";

const qs = [
  { id: "a", prompt: "Hà nên chọn cách nào?\nLí do.", inputKind: "CHOICE" as const, maxPoints: 40 },
  { id: "b", prompt: "", inputKind: "LONG" as const, maxPoints: 60 },
];

describe("AssignmentQuestionList", () => {
  it("hiện tiêu đề dòng đầu, kiểu + điểm; câu trống hiện chữ thay thế; câu đang chọn có aria-current", () => {
    renderWithProviders(
      <AssignmentQuestionList
        questions={qs}
        selectedId="a"
        onSelect={() => {}}
        onAdd={() => {}}
        canAdd
      />,
      { locale: "en" },
    );
    const nav = screen.getByRole("navigation", { name: "Question list" });
    expect(nav).toBeInTheDocument();
    const first = screen.getByRole("button", { name: /Hà nên chọn cách nào\?/ });
    expect(first).toHaveAttribute("aria-current", "true");
    expect(screen.queryByText("Lí do.")).toBeNull();
    expect(screen.getByText("(No question text yet)")).toBeInTheDocument();
  });

  it("bấm câu ⇒ onSelect(id); hết chỗ ⇒ nút Thêm bị khoá", () => {
    const onSelect = vi.fn();
    renderWithProviders(
      <AssignmentQuestionList
        questions={qs}
        selectedId="a"
        onSelect={onSelect}
        onAdd={() => {}}
        canAdd={false}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("button", { name: /No question text yet/ }));
    expect(onSelect).toHaveBeenCalledWith("b");
    expect(screen.getByRole("button", { name: "Add question" })).toBeDisabled();
  });
});
