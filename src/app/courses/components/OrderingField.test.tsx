import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../test/render";
import OrderingField from "./OrderingField";

const t = (key: string) => key;

function renderField(props: Partial<Parameters<typeof OrderingField>[0]> = {}) {
  const defaults: Parameters<typeof OrderingField>[0] = {
    items: ["First", "Second", "Third"],
    value: ["", "", ""],
    onChange: vi.fn(),
    t,
  };
  return renderWithProviders(<OrderingField {...defaults} {...props} />, { locale: "en" });
}

/** Locate a tray/slot sentence by its MathText text content. */
function sentenceEl(text: string) {
  return screen.getByText(text).closest("[draggable]") as HTMLElement;
}

beforeEach(() => {
  // Deterministic Fisher–Yates: always swap with index 0 → reverse-ish but stable.
  vi.spyOn(Math, "random").mockReturnValue(0);
});

describe("OrderingField", () => {
  it("renders numbered slots, tray label, and tap hint while interactive", () => {
    renderField();
    expect(screen.getByText("courses.quiz.orderingTapHint")).toBeInTheDocument();
    expect(screen.getByText("courses.quiz.orderingSlotsLabel")).toBeInTheDocument();
    expect(screen.getByText("courses.quiz.orderingTrayLabel")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("First")).toBeInTheDocument();
  });

  it("tap-select then tap empty slot places the sentence", () => {
    const onChange = vi.fn();
    renderField({ onChange });

    fireEvent.click(sentenceEl("First"));
    // Empty slot caption when something is selected
    fireEvent.click(screen.getAllByText("courses.quiz.orderingSlotEmptyTap")[0]!);

    expect(onChange).toHaveBeenCalledWith(["First", "", ""]);
  });

  it("tapping the same sentence again deselects without placing", () => {
    const onChange = vi.fn();
    renderField({ onChange });

    fireEvent.click(sentenceEl("First"));
    fireEvent.click(sentenceEl("First"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("placing onto an occupied slot swaps the two sentences", () => {
    const onChange = vi.fn();
    renderField({ value: ["First", "", ""], onChange });

    fireEvent.click(sentenceEl("Second"));
    // Click the row that already holds First (NumberBadge "1" sibling zone)
    const slot1 = screen.getByText("1").parentElement!;
    fireEvent.click(slot1);

    expect(onChange).toHaveBeenCalledWith(["Second", "", ""]);
  });

  it("swap between two filled slots exchanges them", () => {
    const onChange = vi.fn();
    renderField({ value: ["First", "Second", ""], onChange });

    fireEvent.click(sentenceEl("First"));
    fireEvent.click(screen.getByText("2").parentElement!);

    expect(onChange).toHaveBeenCalledWith(["Second", "First", ""]);
  });

  it("with a selected placed sentence, tapping the tray un-places it", () => {
    const onChange = vi.fn();
    renderField({ value: ["First", "", ""], onChange });

    fireEvent.click(sentenceEl("First"));
    const trayZone = screen.getByText("courses.quiz.orderingTrayLabel").nextElementSibling!;
    fireEvent.click(trayZone);

    expect(onChange).toHaveBeenCalledWith(["", "", ""]);
  });

  it("drag-and-drop places text from dataTransfer into a slot", () => {
    const onChange = vi.fn();
    renderField({ onChange });

    const chip = sentenceEl("Third");
    fireEvent.dragStart(chip, {
      dataTransfer: { setData: vi.fn(), getData: () => "Third" },
    });
    // Force setData/getData to cooperate in jsdom
    const dt = {
      data: "" as string,
      setData(_type: string, v: string) {
        this.data = v;
      },
      getData() {
        return this.data;
      },
    };
    fireEvent.dragStart(chip, { dataTransfer: dt });
    const slot = screen.getByText("1").parentElement!;
    fireEvent.dragOver(slot);
    fireEvent.drop(slot, { dataTransfer: dt });

    expect(onChange).toHaveBeenCalledWith(["Third", "", ""]);
  });

  it("treats stale value text that is no longer in items as an empty slot", () => {
    renderField({
      items: ["Alpha", "Beta"],
      value: ["DELETED_SENTENCE", ""],
    });
    // The ghost sentence must not render in a slot
    expect(screen.queryByText("DELETED_SENTENCE")).not.toBeInTheDocument();
    expect(screen.getAllByText("courses.quiz.orderingSlotEmpty").length).toBeGreaterThan(0);
  });

  it("disabled mode hides tap hint and ignores clicks", () => {
    const onChange = vi.fn();
    renderField({ disabled: true, onChange });

    expect(screen.queryByText("courses.quiz.orderingTapHint")).not.toBeInTheDocument();
    fireEvent.click(sentenceEl("First"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("graded review reveals correct text for wrong and empty slots (D-216)", () => {
    renderField({
      value: ["Second", "", "First"],
      correctOrdering: ["First", "Second", "Third"],
    });

    expect(screen.queryByText("courses.quiz.orderingTapHint")).not.toBeInTheDocument();
    expect(screen.getByTestId("ordering-reveal-0")).toHaveTextContent("1.");
    expect(screen.getByTestId("ordering-reveal-0")).toHaveTextContent("First");
    expect(screen.getByTestId("ordering-reveal-1")).toHaveTextContent("Second");
    expect(screen.getByTestId("ordering-reveal-2")).toHaveTextContent("Third");
  });

  it("graded fully-correct answer shows no reveal list", () => {
    renderField({
      value: ["First", "Second", "Third"],
      correctOrdering: ["First", "Second", "Third"],
    });
    expect(screen.queryByTestId("ordering-reveal-0")).not.toBeInTheDocument();
  });

  it("shows empty-tray caption when every sentence is placed", () => {
    renderField({ value: ["First", "Second", "Third"] });
    expect(screen.getByText("courses.quiz.orderingTrayEmpty")).toBeInTheDocument();
  });

  it("reshuffles tray when the item set changes (itemsKey)", () => {
    const { rerender } = renderField({ items: ["A", "B"], value: ["", ""] });
    expect(screen.getByText("A")).toBeInTheDocument();

    rerender(
      <OrderingField
        items={["X", "Y", "Z"]}
        value={["", "", ""]}
        onChange={vi.fn()}
        t={t}
      />,
    );
    expect(screen.getByText("X")).toBeInTheDocument();
    expect(screen.queryByText("A")).not.toBeInTheDocument();
  });

  it("graded mode ignores further tap interactions", () => {
    const onChange = vi.fn();
    renderField({
      value: ["First", "", ""],
      correctOrdering: ["First", "Second", "Third"],
      onChange,
    });
    fireEvent.click(sentenceEl("Second"));
    fireEvent.click(screen.getByText("2").parentElement!);
    expect(onChange).not.toHaveBeenCalled();
  });
});
