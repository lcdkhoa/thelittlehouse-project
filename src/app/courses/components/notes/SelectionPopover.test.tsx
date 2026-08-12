import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../../test/render";
import SelectionPopover, { type VirtualAnchor } from "./SelectionPopover";

/**
 * SelectionPopover (D-145): a floating toolbar over a fresh text selection.
 * Behaviour forks on (a) anchor present vs null and (b) the collapsed swatch
 * bar vs the expanded note composer. We assert the callbacks fire with the
 * right payload and the composer's visible state, not implementation details.
 */

function makeAnchor(): VirtualAnchor {
  return {
    getBoundingClientRect: () =>
      ({
        top: 0,
        left: 0,
        bottom: 10,
        right: 10,
        width: 10,
        height: 10,
        x: 0,
        y: 0,
        toJSON() {},
      }) as DOMRect,
  };
}

function setup(over: Partial<Parameters<typeof SelectionPopover>[0]> = {}) {
  const onHighlight = vi.fn();
  const onNote = vi.fn();
  const onDismiss = vi.fn();
  const anchor = over.anchor === undefined ? makeAnchor() : over.anchor;
  const result = renderWithProviders(
    <SelectionPopover
      anchor={anchor}
      onHighlight={onHighlight}
      onNote={onNote}
      onDismiss={onDismiss}
    />,
  );
  return { onHighlight, onNote, onDismiss, anchor, ...result };
}

describe("SelectionPopover", () => {
  it("renders nothing when there is no selection anchor", () => {
    setup({ anchor: null });
    expect(screen.queryByRole("button", { name: "Yellow" })).not.toBeInTheDocument();
  });

  it("shows the four highlighter swatches and the add-note button on a selection", () => {
    setup();
    for (const name of ["Yellow", "Green", "Blue", "Pink"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Add note" })).toBeInTheDocument();
  });

  it("tapping a swatch highlights immediately with that color key", async () => {
    const user = userEvent.setup();
    const { onHighlight, onNote } = setup();
    await user.click(screen.getByRole("button", { name: "Blue" }));
    expect(onHighlight).toHaveBeenCalledWith("blue");
    expect(onNote).not.toHaveBeenCalled();
  });

  it("expands the composer when add-note is pressed", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    // The add-note trigger collapses once composing.
    expect(screen.queryByRole("button", { name: "Add note" })).not.toBeInTheDocument();
  });

  it("keeps Save disabled until a non-empty note is typed, then saves the trimmed body with the chosen color", async () => {
    const user = userEvent.setup();
    const { onNote, onHighlight } = setup();
    await user.click(screen.getByRole("button", { name: "Add note" }));

    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();

    // While composing, a swatch selects the color instead of highlighting.
    await user.click(screen.getByRole("button", { name: "Green" }));
    expect(onHighlight).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox"), "  my note  ");
    expect(save).toBeEnabled();
    await user.click(save);
    expect(onNote).toHaveBeenCalledWith("green", "my note");
  });

  it("dismisses from the composer's cancel action", async () => {
    const user = userEvent.setup();
    const { onDismiss } = setup();
    await user.click(screen.getByRole("button", { name: "Add note" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it("resets the composer when a new selection anchor arrives", async () => {
    const user = userEvent.setup();
    const { rerender, onHighlight } = setup();
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(screen.getByRole("textbox")).toBeInTheDocument();

    // A brand-new anchor object should collapse back to the swatch bar.
    rerender(
      <SelectionPopover
        anchor={makeAnchor()}
        onHighlight={onHighlight}
        onNote={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add note" })).toBeInTheDocument();
  });
});
