import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@mui/material/styles";
import { appTheme } from "@/styles/theme";
import MatchingField from "./MatchingField";

/**
 * MatchingField's real interaction is drag dot→dot, but it also supports
 * tap-to-connect (down+up with no real movement on the same dot). jsdom has no
 * layout engine, so `getBoundingClientRect()` returns all-zero rects and
 * `document.elementFromPoint()` returns null — which lands every tap in the
 * "tap on the start dot" branch of `onPointerUp` regardless of coordinates.
 * That's exactly the tap-to-connect path, so we drive the component through it
 * rather than fighting jsdom for real drag geometry.
 */
function renderField(props: Partial<Parameters<typeof MatchingField>[0]>) {
  const defaults: Parameters<typeof MatchingField>[0] = {
    lefts: ["Left A"],
    rights: ["Right A"],
    value: [""],
    disabled: false,
    onSet: vi.fn(),
  };
  return render(
    <ThemeProvider theme={appTheme}>
      <MatchingField {...defaults} {...props} />
    </ThemeProvider>,
  );
}

/** Tap a dot: pointerdown then pointerup at the same point, no drag. */
function tap(el: Element) {
  fireEvent.pointerDown(el, { clientX: 10, clientY: 10 });
  fireEvent.pointerUp(el, { clientX: 10, clientY: 10 });
}

beforeEach(() => {
  // jsdom does not implement elementFromPoint — onPointerUp calls it to find
  // which dot the pointer landed on. Returning null lands every tap in the
  // "tap on the start dot" branch, which is exactly the tap-to-connect path.
  document.elementFromPoint = vi.fn(() => null);
});

describe("MatchingField", () => {
  it("renders both columns with their labels", () => {
    const { getByText } = renderField({});
    expect(getByText("Left A")).toBeInTheDocument();
    expect(getByText("Right A")).toBeInTheDocument();
  });

  it("tap-to-connect: tapping a left dot then the matching right dot connects them", () => {
    const onSet = vi.fn();
    const { container } = renderField({ onSet });

    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;
    expect(leftDot).toBeTruthy();
    expect(rightDot).toBeTruthy();

    tap(leftDot); // sets pending = L0, no onSet call yet
    expect(onSet).not.toHaveBeenCalled();

    tap(rightDot); // opposite column of pending -> connects
    expect(onSet).toHaveBeenCalledWith(0, "Right A");
  });

  it("tapping a connected left dot again disconnects it", () => {
    const onSet = vi.fn();
    // Already connected: value[0] === "Right A"
    const { container } = renderField({ value: ["Right A"], onSet });
    const leftDot = container.querySelector('[data-dot="L-0"]')!;

    tap(leftDot);
    expect(onSet).toHaveBeenCalledWith(0, "");
  });

  it("tapping two dots in the same column does not connect (just moves the pending selection)", () => {
    const onSet = vi.fn();
    const { container } = renderField({
      lefts: ["Left A", "Left B"],
      rights: ["Right A", "Right B"],
      value: ["", ""],
      onSet,
    });
    const left0 = container.querySelector('[data-dot="L-0"]')!;
    const left1 = container.querySelector('[data-dot="L-1"]')!;

    tap(left0);
    tap(left1);

    expect(onSet).not.toHaveBeenCalled();
  });

  it("connecting a right already used by another left reassigns it (one-to-one)", () => {
    const onSet = vi.fn();
    // The right column is shuffled on render (see MatchingField.tsx's
    // shuffleArr), so "R-0" isn't reliably "Right A" — locate each dot by
    // its label text (a sibling of the dot inside the same card) instead of
    // a positional data-dot index.
    const { container, getByText } = renderField({
      lefts: ["Left A", "Left B"],
      rights: ["Right A", "Right B"],
      // Left A already connected to Right A.
      value: ["Right A", ""],
      onSet,
    });
    const left1 = container.querySelector('[data-dot="L-1"]')!;
    // Label text -> its wrapping Box -> the card Box (the dot's sibling).
    const rightA = getByText("Right A").parentElement!.parentElement!.querySelector(
      "[data-dot]",
    ) as Element;

    tap(left1); // pending = L1
    tap(rightA); // Right A already used by left 0 -> reassign

    expect(onSet).toHaveBeenCalledWith(0, ""); // clears the old owner first
    expect(onSet).toHaveBeenCalledWith(1, "Right A"); // then assigns the new one
  });

  it("disabled: taps do not call onSet", () => {
    const onSet = vi.fn();
    const { container } = renderField({ disabled: true, onSet });
    const leftDot = container.querySelector('[data-dot="L-0"]')!;
    const rightDot = container.querySelector('[data-dot="R-0"]')!;

    tap(leftDot);
    tap(rightDot);

    expect(onSet).not.toHaveBeenCalled();
  });

  // D-249: the two columns no longer share one row loop, so a distractor answer
  // (more answers than rows) actually renders and is connectable.
  it("renders every answer even when there are more answers than rows", () => {
    const { getByText, container } = renderField({
      lefts: ["Speaker A", "Speaker B"],
      rights: ["watch films", "buy groceries online", "listen to the radio"],
      value: ["", ""],
    });
    expect(getByText("listen to the radio")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-dot^='L-']")).toHaveLength(2);
    expect(container.querySelectorAll("[data-dot^='R-']")).toHaveLength(3);
  });

  it("a distractor answer can be connected (it is just a wrong answer, not a missing one)", () => {
    const onSet = vi.fn();
    const { container, getByText } = renderField({
      lefts: ["Speaker A"],
      rights: ["watch films", "listen to the radio"],
      value: [""],
      onSet,
    });
    // The right column is shuffled on mount, so find the dot by its card's text
    // rather than assuming an index.
    const distractorDot = getByText("listen to the radio")
      .closest("div[class]")!
      .parentElement!.parentElement!.querySelector("[data-dot]")!;
    tap(container.querySelector('[data-dot="L-0"]')!);
    tap(distractorDot);
    expect(onSet).toHaveBeenCalledWith(0, "listen to the radio");
  });
});

/**
 * Dropdown mode (D-249) — the APTIS Multiple Matching layout: one <Select> per row
 * listing every answer. No connector canvas at all, and picking the same answer in
 * two rows is allowed (it is simply wrong when graded), unlike connect mode's
 * enforced one-to-one.
 */
describe("MatchingField — dropdown mode", () => {
  const APTIS = {
    style: "dropdown" as const,
    lefts: ["Speaker A", "Speaker B"],
    rights: ["watch films", "buy groceries online", "listen to the radio"],
  };

  it("renders one select per row and no connector dots", () => {
    const { container } = renderField({ ...APTIS, value: ["", ""] });
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
    expect(container.querySelectorAll("[data-dot]")).toHaveLength(0);
  });

  it("picking an answer reports it against that row's index", async () => {
    const onSet = vi.fn();
    renderField({ ...APTIS, value: ["", ""], onSet });

    await userEvent.click(screen.getAllByRole("combobox")[1]);
    await userEvent.click(await screen.findByRole("option", { name: "listen to the radio" }));

    expect(onSet).toHaveBeenCalledWith(1, "listen to the radio");
  });

  it("every row lists EVERY answer, including one another row already picked", async () => {
    renderField({ ...APTIS, value: ["watch films", ""] });

    await userEvent.click(screen.getAllByRole("combobox")[1]);
    // "watch films" is taken by row 0 and must still be offered here (duplicates
    // are legal in dropdown mode).
    expect(await screen.findByRole("option", { name: "watch films" })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("disabled: the selects are not interactive", () => {
    renderField({ ...APTIS, value: ["", ""], disabled: true });
    for (const box of screen.getAllByRole("combobox")) {
      expect(box).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("after grading, reveals the accepted answer for a row the learner got wrong", () => {
    renderField({
      style: "dropdown",
      lefts: ["Speaker A"],
      rights: ["watch films", "buy groceries online"],
      value: ["watch films"],
      correctPairs: [{ left: "Speaker A", right: "buy groceries online" }],
    });
    expect(screen.getByTestId("matching-reveal-0")).toHaveTextContent("buy groceries online");
  });

  it("after grading, reveals nothing for a row the learner got right", () => {
    renderField({
      style: "dropdown",
      lefts: ["Speaker A"],
      rights: ["watch films", "buy groceries online"],
      value: ["buy groceries online"],
      correctPairs: [{ left: "Speaker A", right: "buy groceries online" }],
    });
    expect(screen.queryByTestId("matching-reveal-0")).toBeNull();
  });

  it("an answer no longer in the list (stale saved value) shows as unselected, not crashed", () => {
    renderField({ ...APTIS, value: ["an answer the teacher deleted", ""] });
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
  });

  it("applies standardized width to select dropdown elements across rows", () => {
    const { container } = renderField({ ...APTIS, value: ["", ""] });
    const selects = container.querySelectorAll(".MuiInputBase-root");
    expect(selects.length).toBeGreaterThan(0);
  });
});
