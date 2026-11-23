import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import DiscussionFieldsEditor from "./DiscussionFieldsEditor";
import type { DiscussionField } from "@/lib/discussion-fields";

const FIELDS: DiscussionField[] = [
  { id: "f1", label: "Tóm tắt", kind: "TEXT" },
  { id: "f2", label: "Số phút", kind: "NUMBER" },
];

describe("DiscussionFieldsEditor", () => {
  it("renders empty state when there are no fields", () => {
    renderWithProviders(<DiscussionFieldsEditor value={[]} onChange={vi.fn()} />, {
      locale: "en",
    });
    expect(screen.getByText("No structured fields yet")).toBeInTheDocument();
    expect(
      screen.getByText("Without fields, students will post free text as normal."),
    ).toBeInTheDocument();
  });

  it("adds a field when Add field button is clicked", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<DiscussionFieldsEditor value={FIELDS} onChange={onChange} />, {
      locale: "en",
    });

    const addBtn = screen.getByRole("button", { name: /add field/i });
    expect(addBtn).toBeEnabled();
    await user.click(addBtn);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0][0];
    expect(next).toHaveLength(3);
    expect(next[0]).toEqual(FIELDS[0]);
    expect(next[1]).toEqual(FIELDS[1]);
    expect(next[2].kind).toBe("TEXT");
    expect(next[2].label).toBe("");
    expect(typeof next[2].id).toBe("string");
    expect(next[2].id.length).toBeGreaterThan(0);
  });

  it("disables add button when 8 fields are reached", () => {
    const eightFields: DiscussionField[] = Array.from({ length: 8 }, (_, i) => ({
      id: `f${i}`,
      label: `Field ${i}`,
      kind: "TEXT",
    }));

    renderWithProviders(<DiscussionFieldsEditor value={eightFields} onChange={vi.fn()} />, {
      locale: "en",
    });

    const addBtn = screen.getByRole("button", { name: /add field/i });
    expect(addBtn).toBeDisabled();
  });

  it("removes a field when remove button is clicked", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<DiscussionFieldsEditor value={FIELDS} onChange={onChange} />, {
      locale: "en",
    });

    const removeButtons = screen.getAllByRole("button", { name: /remove field/i });
    await user.click(removeButtons[0]);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([FIELDS[1]]);
  });

  it("moves a field up and down", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const threeFields: DiscussionField[] = [
      { id: "f1", label: "Field 1", kind: "TEXT" },
      { id: "f2", label: "Field 2", kind: "NUMBER" },
      { id: "f3", label: "Field 3", kind: "TEXT" },
    ];

    renderWithProviders(<DiscussionFieldsEditor value={threeFields} onChange={onChange} />, {
      locale: "en",
    });

    const moveUpButtons = screen.getAllByRole("button", { name: /move up/i });
    const moveDownButtons = screen.getAllByRole("button", { name: /move down/i });

    // First item cannot move up
    expect(moveUpButtons[0]).toBeDisabled();
    // Last item cannot move down
    expect(moveDownButtons[2]).toBeDisabled();

    // Move second item up -> [f2, f1, f3]
    await user.click(moveUpButtons[1]);
    expect(onChange).toHaveBeenLastCalledWith([threeFields[1], threeFields[0], threeFields[2]]);

    // Move first item down -> [f2, f1, f3]
    await user.click(moveDownButtons[0]);
    expect(onChange).toHaveBeenLastCalledWith([threeFields[1], threeFields[0], threeFields[2]]);
  });

  it("changes field label", () => {
    const onChange = vi.fn();
    renderWithProviders(<DiscussionFieldsEditor value={FIELDS} onChange={onChange} />, {
      locale: "en",
    });

    const inputs = screen.getAllByDisplayValue(/tóm tắt|số phút/i);
    fireEvent.change(inputs[0], { target: { value: "Tóm tắt bài học" } });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([{ ...FIELDS[0], label: "Tóm tắt bài học" }, FIELDS[1]]);
  });

  it("changes field kind", async () => {
    const onChange = vi.fn();
    renderWithProviders(<DiscussionFieldsEditor value={FIELDS} onChange={onChange} />, {
      locale: "en",
    });

    const combos = screen.getAllByRole("combobox");
    fireEvent.mouseDown(combos[0]);
    fireEvent.click(await screen.findByRole("option", { name: "Number" }));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([{ ...FIELDS[0], kind: "NUMBER" }, FIELDS[1]]);
  });

  it("displays error under the editor via ModernField", () => {
    renderWithProviders(
      <DiscussionFieldsEditor
        value={FIELDS}
        onChange={vi.fn()}
        error="A field that students already answered can't be removed."
      />,
      { locale: "en" },
    );

    expect(
      screen.getByText("A field that students already answered can't be removed."),
    ).toBeInTheDocument();
  });
});
