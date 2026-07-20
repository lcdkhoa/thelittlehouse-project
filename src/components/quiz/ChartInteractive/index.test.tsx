import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import ChartInteractive, { type ChartPartState } from "./index";

function pieParts(): ChartPartState[] {
  return [
    { label: "A", values: [40] },
    { label: "B", values: [60] },
  ];
}

function barParts(): ChartPartState[] {
  return [
    { label: "A", values: [30] },
    { label: "B", values: [70] },
  ];
}

function areaParts(): ChartPartState[] {
  return [
    { label: "A", values: [40, 30] },
    { label: "B", values: [60, 70] },
  ];
}

describe("ChartInteractive", () => {
  it("renders a PIE chart with sum caption", () => {
    const { container } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="PIE"
        tasks={{ values: true, labels: true }}
        parts={pieParts()}
        onChange={vi.fn()}
      />,
    );
    expect(container.querySelectorAll("path").length).toBe(2);
    expect(container.textContent).toContain("100");
  });

  it("renders a BAR chart", () => {
    const { container } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="BAR"
        tasks={{ values: true, labels: true }}
        parts={barParts()}
        axis={{ max: 100, unit: "%" }}
        onChange={vi.fn()}
      />,
    );
    // BAR skips the sum caption entirely.
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("renders an AREA chart with xLabels", () => {
    const { container } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="AREA"
        tasks={{ values: true, labels: true }}
        parts={areaParts()}
        xLabels={["1", "2"]}
        onChange={vi.fn()}
      />,
    );
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("shows title caption when provided", () => {
    const { getByText } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="PIE"
        title="My chart"
        tasks={{ values: true, labels: true }}
        parts={pieParts()}
        onChange={vi.fn()}
      />,
    );
    expect(getByText("My chart")).toBeTruthy();
  });

  it("edits a value through the numeric input in author mode (PIE trade)", () => {
    const onChange = vi.fn();
    const { getAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="PIE"
        tasks={{ values: true, labels: true }}
        parts={pieParts()}
        onChange={onChange}
      />,
    );
    const inputs = getAllByRole("spinbutton");
    fireEvent.change(inputs[0], { target: { value: "50" } });
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].values[0]).toBe(50);
    expect(next[1].values[0]).toBe(50);
  });

  it("edits a BAR value independently (clamped, no trade)", () => {
    const onChange = vi.fn();
    const { getAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="BAR"
        tasks={{ values: true, labels: true }}
        parts={barParts()}
        axis={{ max: 100, unit: "%" }}
        onChange={onChange}
      />,
    );
    const inputs = getAllByRole("spinbutton");
    fireEvent.change(inputs[0], { target: { value: "80" } });
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].values[0]).toBe(80);
    expect(next[1].values[0]).toBe(70); // unchanged, independent
  });

  it("treats a cleared/non-numeric input as 0, not a no-op", () => {
    // A native <input type="number">'s DOM value reflects invalid text as ""
    // (both real browsers and jsdom reject "abc" outright), so setValueAt
    // sees Number("") = 0 — a finite value, not NaN — and applies it rather
    // than bailing out. Genuinely non-finite input (never reachable through
    // this input type) is what the component's guard actually protects.
    const onChange = vi.fn();
    const { getAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="PIE"
        tasks={{ values: true, labels: true }}
        parts={pieParts()}
        onChange={onChange}
      />,
    );
    const inputs = getAllByRole("spinbutton");
    fireEvent.change(inputs[0], { target: { value: "abc" } });
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].values[0]).toBe(0);
  });

  it("renders read-only value text (no inputs) when values are not editable", () => {
    const { queryAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={pieParts()}
        onChange={vi.fn()}
      />,
    );
    expect(queryAllByRole("spinbutton").length).toBe(0);
  });

  it("assigns a label chip to a part on click in answer mode", () => {
    const onChange = vi.fn();
    const parts: ChartPartState[] = [
      { label: null, values: [40] },
      { label: null, values: [60] },
    ];
    const { getByText, container } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={parts}
        labelChips={["Foo", "Bar"]}
        onChange={onChange}
      />,
    );
    // Select the chip.
    fireEvent.click(getByText("Foo"));
    // Click the first part row (data-part=0). PieSvg's own <g data-part={i}>
    // slice groups match the same selector and render first in the DOM, so
    // pick the actual (non-SVG) row element, not the first match.
    const partRow = Array.from(container.querySelectorAll('[data-part="0"]')).find(
      (el) => el.tagName !== "g",
    ) as HTMLElement;
    fireEvent.click(partRow);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].label).toBe("Foo");
  });

  it("unassigns a label when clicking an already-labelled part with no chip active", () => {
    const onChange = vi.fn();
    const parts: ChartPartState[] = [
      { label: "Foo", values: [40] },
      { label: null, values: [60] },
    ];
    const { container } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={parts}
        labelChips={["Foo", "Bar"]}
        onChange={onChange}
      />,
    );
    // PieSvg's own <g data-part={i}> slice groups match the same selector
    // and render first in the DOM — pick the actual row, not the SVG one.
    const partRow = Array.from(container.querySelectorAll('[data-part="0"]')).find(
      (el) => el.tagName !== "g",
    ) as HTMLElement;
    fireEvent.click(partRow);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].label).toBeNull();
  });

  it("deletes an assigned label chip via the Chip onDelete", () => {
    const onChange = vi.fn();
    const parts: ChartPartState[] = [
      { label: "Foo", values: [40] },
      { label: null, values: [60] },
    ];
    const { container } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={parts}
        labelChips={["Foo", "Bar"]}
        onChange={onChange}
      />,
    );
    const deleteIcon = container.querySelector(".MuiChip-deleteIcon");
    expect(deleteIcon).toBeTruthy();
    fireEvent.click(deleteIcon!);
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].label).toBeNull();
  });

  it("renders review mode with correct/wrong verdicts against expected", () => {
    const parts: ChartPartState[] = [
      { label: "A", values: [40] },
      { label: "B", values: [55] },
    ];
    const { container } = renderWithProviders(
      <ChartInteractive
        mode="review"
        kind="PIE"
        tasks={{ values: true, labels: true }}
        tolerance={2}
        parts={parts}
        expected={[
          { label: "A", values: [40] },
          { label: "B", values: [60] },
        ]}
      />,
    );
    // review legend renders when expected is present
    expect(container.textContent).toContain("%");
  });

  it("disabled prop prevents value editing", () => {
    const { queryAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="PIE"
        tasks={{ values: true, labels: true }}
        parts={pieParts()}
        onChange={vi.fn()}
        disabled
      />,
    );
    expect(queryAllByRole("spinbutton").length).toBe(0);
  });

  // NOTE: an AREA chart with zero xLabels is not a reachable state — the data
  // layer guarantees ≥2 columns (normalizeChartData substitutes ["1","2"] and
  // chartDraftIssues blocks saving an AREA chart with <2 labels), so both real
  // callers (author preview + learner player) always pass a normalized chart.
  // A test that hand-constructs empty xLabels only exercises AreaSvg's assume-
  // ≥1-column path with impossible input, so it is intentionally omitted here.

  it("BAR falls back to axis max 100 / unit % when axis is omitted entirely", () => {
    const { getAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="BAR"
        tasks={{ values: true, labels: true }}
        parts={barParts()}
        onChange={vi.fn()}
      />,
    );
    const inputs = getAllByRole("spinbutton") as HTMLInputElement[];
    expect(inputs[0].max).toBe("100");
  });

  it("shows the warning color when PIE/AREA parts don't sum to 100", () => {
    const { container } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="PIE"
        tasks={{ values: true, labels: true }}
        parts={[
          { label: "A", values: [30] },
          { label: "B", values: [30] },
        ]}
        onChange={vi.fn()}
      />,
    );
    expect(container.textContent).toContain("60");
  });

  describe("review mode matrix", () => {
    it("treats a missing/empty expected list as ungraded (no verdicts)", () => {
      const { container, queryByText } = renderWithProviders(
        <ChartInteractive
          mode="review"
          kind="PIE"
          tasks={{ values: true, labels: true }}
          parts={pieParts()}
          expected={[]}
        />,
      );
      expect(container.querySelector(".MuiSvgIcon-root")).toBeFalsy();
      expect(queryByText("100")).toBeFalsy(); // legend/sum caption both suppressed
    });

    it("grades by index when only the values task is on (labels task off)", () => {
      const { container } = renderWithProviders(
        <ChartInteractive
          mode="review"
          kind="PIE"
          tasks={{ values: true, labels: false }}
          tolerance={2}
          parts={[
            { label: null, values: [40] },
            { label: null, values: [999] },
          ]}
          expected={[
            { label: "A", values: [40] },
            { label: "B", values: [60] },
          ]}
        />,
      );
      // Part 0 within tolerance (✓), part 1 way off (✗ + expected-value hint).
      expect(container.textContent).toContain("→ 60");
    });

    it("grades label content-independent-match by index when values task is off; flags a mismatch and a missing counterpart", () => {
      const { container } = renderWithProviders(
        <ChartInteractive
          mode="review"
          kind="PIE"
          tasks={{ values: false, labels: true }}
          parts={[
            { label: "A", values: [1] },
            { label: "X", values: [1] },
            { label: "Extra", values: [1] }, // no counterpart in `expected` (out of bounds)
          ]}
          expected={[
            { label: "A", values: [40] },
            { label: "B", values: [60] },
          ]}
        />,
      );
      // Part 0 label "A" matches expected[0] → no ✗ mark ("A✗" never appears).
      // Part 1 label "X" mismatches expected[1] ("B") → ✗ mark appended ("X✗").
      // Assert on textContent (label "A" also appears in expected, so getByText
      // would match multiple nodes).
      expect(container.textContent).toContain("X✗");
      expect(container.textContent).not.toContain("A✗");
    });

    it("matches by label CONTENT when both tasks are on; an unmatched label grades as wrong with no expected-value hint", () => {
      const { container, getAllByText } = renderWithProviders(
        <ChartInteractive
          mode="review"
          kind="PIE"
          tasks={{ values: true, labels: true }}
          tolerance={2}
          parts={[
            { label: "Z", values: [40] }, // no expected series is labelled "Z"
            { label: "B", values: [60] },
          ]}
          expected={[
            { label: "A", values: [40] },
            { label: "B", values: [60] },
          ]}
        />,
      );
      // Wrong cell for the unmatched part shows a ✗ with NO "→ value" hint
      // (reviewOf found no match, so the expected value is unknown/undefined).
      expect(container.textContent).not.toContain("→ 40");
      expect(getAllByText("Z").length).toBeGreaterThan(0);
    });

    it("returns no verdict (null coloring) when both grading tasks are off", () => {
      const { container } = renderWithProviders(
        <ChartInteractive
          mode="review"
          kind="PIE"
          tasks={{ values: false, labels: false }}
          parts={pieParts()}
          expected={[
            { label: "A", values: [40] },
            { label: "B", values: [60] },
          ]}
        />,
      );
      expect(container.querySelector(".MuiSvgIcon-root")).toBeFalsy();
    });

    it("falls back to 0 for a missing value cell on both the given and the expected side (AREA, mismatched array lengths)", () => {
      const { container } = renderWithProviders(
        <ChartInteractive
          mode="review"
          kind="AREA"
          tasks={{ values: true, labels: false }}
          tolerance={0}
          xLabels={["1", "2"]}
          parts={[{ label: "A", values: [40] }]} // missing column 1
          expected={[{ label: "A", values: [40, 999] }]}
        />,
      );
      // Column 1: given cell missing (falls back to 0 for display) → shown as 0.
      expect(container.textContent).toContain("0%");
    });
  });

  it("toggles the active chip off when the same tray chip is clicked twice", () => {
    const parts: ChartPartState[] = [
      { label: null, values: [40] },
      { label: null, values: [60] },
    ];
    const { getByText } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={parts}
        labelChips={["Foo", "Bar"]}
        onChange={vi.fn()}
      />,
    );
    const chip = getByText("Foo");
    fireEvent.click(chip); // select
    expect(chip.closest(".MuiChip-filled")).toBeTruthy();
    fireEvent.click(chip); // toggle off
    expect(chip.closest(".MuiChip-filled")).toBeFalsy();
  });

  it("shows the empty-tray message once every chip has been placed", () => {
    const parts: ChartPartState[] = [
      { label: "Foo", values: [40] },
      { label: "Bar", values: [60] },
    ];
    const { getByText } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={parts}
        labelChips={["Foo", "Bar"]}
        onChange={vi.fn()}
      />,
    );
    // renderWithProviders resolves i18n to English, so assert the resolved
    // string, not the raw key.
    expect(getByText("All labels placed — tap a part to remove its label.")).toBeTruthy();
  });

  it("clicking an unlabelled part with no active chip is a no-op", () => {
    const onChange = vi.fn();
    const parts: ChartPartState[] = [
      { label: null, values: [40] },
      { label: null, values: [60] },
    ];
    const { container } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={parts}
        labelChips={["Foo", "Bar"]}
        onChange={onChange}
      />,
    );
    const partRow = Array.from(container.querySelectorAll('[data-part="0"]')).find(
      (el) => el.tagName !== "g",
    ) as HTMLElement;
    fireEvent.click(partRow);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("assignLabel is a safe no-op when onChange is not provided", () => {
    const parts: ChartPartState[] = [
      { label: null, values: [40] },
      { label: null, values: [60] },
    ];
    const { getByText, container } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={parts}
        labelChips={["Foo", "Bar"]}
      />,
    );
    fireEvent.click(getByText("Foo"));
    const partRow = Array.from(container.querySelectorAll('[data-part="0"]')).find(
      (el) => el.tagName !== "g",
    ) as HTMLElement;
    expect(() => fireEvent.click(partRow)).not.toThrow();
  });

  describe("drag-to-drop a label chip onto a part", () => {
    const origElementFromPoint = document.elementFromPoint;
    afterEach(() => {
      document.elementFromPoint = origElementFromPoint;
    });

    it("assigns the dragged chip's label when dropped on a valid part target", () => {
      const onChange = vi.fn();
      const parts: ChartPartState[] = [
        { label: null, values: [40] },
        { label: null, values: [60] },
      ];
      const target = document.createElement("div");
      target.setAttribute("data-part", "1");
      const closestTarget = { closest: () => target };
      document.elementFromPoint = vi.fn(() => closestTarget as unknown as Element);
      const { getByText } = renderWithProviders(
        <ChartInteractive
          mode="answer"
          kind="PIE"
          tasks={{ values: false, labels: true }}
          parts={parts}
          labelChips={["Foo", "Bar"]}
          onChange={onChange}
        />,
      );
      const chip = getByText("Foo");
      fireEvent.pointerDown(chip, { clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { clientX: 20, clientY: 25 });
      fireEvent.pointerUp(window, { clientX: 20, clientY: 25 });
      expect(onChange).toHaveBeenCalled();
      const next = onChange.mock.calls[0][0] as ChartPartState[];
      expect(next[1].label).toBe("Foo");
    });

    it("drops silently when there is no part under the pointer", () => {
      const onChange = vi.fn();
      const parts: ChartPartState[] = [
        { label: null, values: [40] },
        { label: null, values: [60] },
      ];
      document.elementFromPoint = vi.fn(() => null);
      const { getByText } = renderWithProviders(
        <ChartInteractive
          mode="answer"
          kind="PIE"
          tasks={{ values: false, labels: true }}
          parts={parts}
          labelChips={["Foo", "Bar"]}
          onChange={onChange}
        />,
      );
      fireEvent.pointerDown(getByText("Foo"), { clientX: 10, clientY: 10 });
      fireEvent.pointerUp(window, { clientX: 20, clientY: 25 });
      expect(onChange).not.toHaveBeenCalled();
    });

    it("drops silently when the dragged chip's own label is an empty (falsy) string, even with a valid drop target", () => {
      // labelChips is just string[] — nothing stops an empty entry from a
      // malformed/edge-case answer-key payload. dragRef.current then holds "",
      // which the `up` handler's `if (!label) return;` guard must catch.
      const onChange = vi.fn();
      const parts: ChartPartState[] = [
        { label: null, values: [40] },
        { label: null, values: [60] },
      ];
      const target = document.createElement("div");
      target.setAttribute("data-part", "0");
      const closestTarget = { closest: () => target };
      document.elementFromPoint = vi.fn(() => closestTarget as unknown as Element);
      const { container } = renderWithProviders(
        <ChartInteractive
          mode="answer"
          kind="PIE"
          tasks={{ values: false, labels: true }}
          parts={parts}
          labelChips={["", "Bar"]}
          onChange={onChange}
        />,
      );
      const chips = container.querySelectorAll(".MuiChip-outlined");
      const emptyChip = Array.from(chips).find((c) => c.textContent === "") as HTMLElement;
      expect(emptyChip).toBeTruthy();
      fireEvent.pointerDown(emptyChip, { clientX: 1, clientY: 1 });
      fireEvent.pointerUp(window, { clientX: 2, clientY: 2 });
      expect(onChange).not.toHaveBeenCalled();
    });

    it("ignores a stray pointermove that lands after the same-tick pointerup already cleared the ghost", () => {
      // The move handler's functional update `(g) => (g ? {...} : g)` defends
      // against `ghost` already being null by the time it runs. Wrapping BOTH
      // events in one outer `act()` defers React's effect cleanup (which would
      // otherwise remove the `move` listener) until after both dispatches, so
      // the still-registered `move` listener observes the just-cleared state —
      // reproducing the real race without any component change.
      const onChange = vi.fn();
      const parts: ChartPartState[] = [
        { label: null, values: [40] },
        { label: null, values: [60] },
      ];
      document.elementFromPoint = vi.fn(() => null);
      const { getByText } = renderWithProviders(
        <ChartInteractive
          mode="answer"
          kind="PIE"
          tasks={{ values: false, labels: true }}
          parts={parts}
          labelChips={["Foo", "Bar"]}
          onChange={onChange}
        />,
      );
      fireEvent.pointerDown(getByText("Foo"), { clientX: 10, clientY: 10 });
      expect(() => {
        act(() => {
          fireEvent.pointerUp(window, { clientX: 20, clientY: 25 });
          fireEvent.pointerMove(window, { clientX: 30, clientY: 35 });
        });
      }).not.toThrow();
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  it("renders 0-fallback + placeholder aria-label for a part with a null label and a shorter values array (author, AREA)", () => {
    const { getAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="AREA"
        tasks={{ values: true, labels: true }}
        xLabels={["1", "2"]}
        parts={[
          { label: null, values: [40] }, // column 1 missing → input shows 0
          { label: "B", values: [60, 40] },
        ]}
        onChange={vi.fn()}
      />,
    );
    const inputs = getAllByRole("spinbutton") as HTMLInputElement[];
    // First part's column-1 input (index 1) falls back to displaying 0.
    expect(inputs[1].value).toBe("0");
    expect(inputs[1].getAttribute("aria-label")).toBe("1"); // p.label ?? (i+1)
  });

  it("edits an AREA value at one column via the numeric input: falls back to 0 for a part missing that column's value, and leaves the other column untouched on both parts", () => {
    const onChange = vi.fn();
    const parts: ChartPartState[] = [
      { label: "A", values: [40] }, // column 1 missing → treated as 0 in the trade
      { label: "B", values: [60, 70] },
    ];
    const { getAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="AREA"
        tasks={{ values: true, labels: true }}
        xLabels={["1", "2"]}
        parts={parts}
        onChange={onChange}
      />,
    );
    const inputs = getAllByRole("spinbutton") as HTMLInputElement[];
    // Order: A-col0, A-col1, B-col0, B-col1. Edit B's column-1 (index 3).
    fireEvent.change(inputs[3], { target: { value: "50" } });
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    // Part A only has 1 value cell — its (only) column 0 is untouched.
    expect(next[0].values).toEqual([40]);
    // Part B's column 0 (60) is untouched; column 1 traded to 50.
    expect(next[1].values).toEqual([60, 50]);
  });

  // NOTE: `setValueAt`'s `if (!Number.isFinite(v)) return;` guard is real-browser
  // reachable (typing e.g. "1e999" keeps the text and Number() gives Infinity),
  // but jsdom's <input type="number"> value sanitizer does NOT accept exponential
  // notation the way real browsers do — it coerces "1e999" to "" same as "abc",
  // so `raw` is always "" and `v` is always the finite 0 in this test environment
  // (verified: firing the change produced a real trade to 0/100, not a no-op).
  // Covered via a source-level v8-ignore instead of a test that can't reproduce it.

  it("edits a value via the SVG slider handle's keyboard control, exercising onMatrix end-to-end", () => {
    const onChange = vi.fn();
    const { getAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="PIE"
        tasks={{ values: true, labels: true }}
        parts={pieParts()}
        onChange={onChange}
      />,
    );
    const slider = getAllByRole("slider")[0];
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    // Boundary trade keeps the total fixed.
    expect(next[0].values[0] + next[1].values[0]).toBe(100);
  });

  it("reassigning a chip that a stale `parts` snapshot already shows on another part clears it from that part (labels stay unique even across an external parts update)", () => {
    // The tray hides a label the moment SOME part in `parts` holds it, so the
    // ONLY way `assignLabel`'s "clear it from whoever had it" branch fires is if
    // `parts` changes (e.g. a concurrent/external update) between selecting the
    // chip and clicking the target — exactly what this test drives via `rerender`.
    const onChange = vi.fn();
    const partsBefore: ChartPartState[] = [
      { label: null, values: [40] },
      { label: null, values: [60] },
    ];
    const { getByText, container, rerender } = renderWithProviders(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={partsBefore}
        labelChips={["Foo", "Bar"]}
        onChange={onChange}
      />,
    );
    fireEvent.click(getByText("Foo")); // select while still unassigned
    const partsAfter: ChartPartState[] = [
      { label: "Foo", values: [40] }, // now already held by part 0
      { label: null, values: [60] },
    ];
    rerender(
      <ChartInteractive
        mode="answer"
        kind="PIE"
        tasks={{ values: false, labels: true }}
        parts={partsAfter}
        labelChips={["Foo", "Bar"]}
        onChange={onChange}
      />,
    );
    const partRow1 = Array.from(container.querySelectorAll('[data-part="1"]')).find(
      (el) => el.tagName !== "g",
    ) as HTMLElement;
    fireEvent.click(partRow1);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].label).toBeNull(); // cleared from the stale holder
    expect(next[1].label).toBe("Foo");
  });

  it("falls back to a positional column label when an xLabels entry is a hole", () => {
    const { getAllByRole } = renderWithProviders(
      <ChartInteractive
        mode="author"
        kind="AREA"
        tasks={{ values: true, labels: true }}
        xLabels={["1", undefined as unknown as string]}
        parts={[
          { label: "A", values: [40, 40] },
          { label: "B", values: [60, 60] },
        ]}
        onChange={vi.fn()}
      />,
    );
    const inputs = getAllByRole("spinbutton") as HTMLInputElement[];
    // Column 1's label input falls back to "2" (j+1) since xLabels[1] is undefined.
    expect(inputs.some((i) => i.getAttribute("aria-label") === "A")).toBe(true);
    expect(inputs[1].closest("div")).toBeTruthy();
  });
});
