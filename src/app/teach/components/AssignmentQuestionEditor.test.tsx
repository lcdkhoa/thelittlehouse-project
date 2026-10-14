import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentQuestionEditor from "./AssignmentQuestionEditor";

const base = { id: "a", prompt: "P", inputKind: "LONG" as const, maxPoints: 10 };
function setup(over = {}, overrides: Record<string, unknown> = {}) {
  const props = {
    question: { ...base, ...over },
    index: 1,
    total: 3,
    onPatch: vi.fn(),
    onSetInputKind: vi.fn(),
    onPatchChoice: vi.fn(),
    onPatchOption: vi.fn(),
    onNewOption: vi.fn(() => ({ id: "n", text: "" })),
    onMove: vi.fn(),
    onRemove: vi.fn(),
    ...overrides,
  };
  renderWithProviders(<AssignmentQuestionEditor {...props} />, { locale: "en" });
  return props;
}

describe("AssignmentQuestionEditor", () => {
  it("có 3 nhóm, nhóm đáp án ghi rõ học sinh chỉ thấy sau khi nộp", () => {
    setup();
    expect(screen.getByRole("group", { name: "Question 2" })).toBeInTheDocument();
    expect(screen.getByText("Reference answer")).toBeInTheDocument();
    expect(screen.getByText("Learners see this only after they submit.")).toBeInTheDocument();
  });

  it("icon Lên chỉ lên, icon Xuống chỉ xuống (ChevronIcon gốc chỉ xuống)", () => {
    setup();
    const up = screen.getByRole("button", { name: "Move up" }).querySelector("svg")!;
    const down = screen.getByRole("button", { name: "Move down" }).querySelector("svg")!;
    expect(getComputedStyle(up).transform).toBe("rotate(180deg)");
    expect(["", "none"]).toContain(getComputedStyle(down).transform);
  });

  it("sửa đề, đổi kiểu, lên/xuống/xoá gọi đúng callback", () => {
    const p = setup();
    fireEvent.change(screen.getByLabelText(/^Question prompt/), { target: { value: "New" } });
    expect(p.onPatch).toHaveBeenCalledWith({ prompt: "New" });
    fireEvent.click(screen.getByRole("button", { name: "Choice" }));
    expect(p.onSetInputKind).toHaveBeenCalledWith("CHOICE");
    fireEvent.click(screen.getByRole("button", { name: "Move up" }));
    expect(p.onMove).toHaveBeenCalledWith(-1);
    fireEvent.click(screen.getByRole("button", { name: "Remove question" }));
    expect(p.onRemove).toHaveBeenCalled();
  });

  it("câu cuối ⇒ nút Xuống bị khoá; CHOICE không có ô giải thích ⇒ không có ô giới hạn", () => {
    setup(
      {
        inputKind: "CHOICE",
        choice: {
          multiple: false,
          allowOther: false,
          options: [
            { id: "o1", text: "A" },
            { id: "o2", text: "B" },
          ],
        },
      },
      { index: 2, total: 3 },
    );
    expect(screen.getByRole("button", { name: "Move down" })).toBeDisabled();
    expect(screen.queryByLabelText(/^Max characters/)).toBeNull();
  });
});
