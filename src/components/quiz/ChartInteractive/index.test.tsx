import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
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
});
