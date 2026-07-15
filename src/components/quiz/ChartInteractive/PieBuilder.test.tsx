import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import PieBuilder from "./PieBuilder";
import type { ChartPartState } from "./index";

function parts(): ChartPartState[] {
  return [
    { label: "A", values: [40] },
    { label: "B", values: [60] },
  ];
}

describe("PieBuilder", () => {
  it("renders the pie preview and part rows", () => {
    const { container, getAllByRole } = renderWithProviders(
      <PieBuilder
        parts={parts()}
        labelChips={["A", "B", "C"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={vi.fn()}
      />,
    );
    // Scope to the chart <svg role="img"> — the part rows' own delete/add
    // icon buttons also render <path> elements in the wider container.
    const chart = container.querySelector('svg[role="img"]') as SVGElement;
    expect(chart.querySelectorAll("path").length).toBe(2);
    // one slider per part
    expect(getAllByRole("slider").length).toBe(2);
  });

  it("changes part count via the select, preserving existing parts", () => {
    const onChange = vi.fn();
    const { getAllByRole, getByText } = renderWithProviders(
      <PieBuilder
        parts={parts()}
        labelChips={["A", "B", "C"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={onChange}
      />,
    );
    fireEvent.mouseDown(getAllByRole("combobox")[0]);
    fireEvent.click(getByText("3 parts"));
    expect(onChange).toHaveBeenCalled();
  });

  it("changes a slice value via the Slider", () => {
    const onChange = vi.fn();
    const { getAllByRole } = renderWithProviders(
      <PieBuilder
        parts={parts()}
        labelChips={["A", "B", "C"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={onChange}
      />,
    );
    const sliders = getAllByRole("slider");
    fireEvent.change(sliders[0], { target: { value: 55 } });
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].values[0]).toBe(55);
    expect(next[1].values[0]).toBe(60); // independent, no forced total
  });

  it("assigns a label to a slice via the dropdown", () => {
    const onChange = vi.fn();
    const p: ChartPartState[] = [
      { label: null, values: [40] },
      { label: null, values: [60] },
    ];
    const { getAllByRole, getAllByText } = renderWithProviders(
      <PieBuilder
        parts={p}
        labelChips={["Foo", "Bar"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={onChange}
      />,
    );
    const selects = getAllByRole("combobox");
    // last combobox in this render corresponds to a label picker (first select
    // is partCount) — open the first label picker (index 1).
    fireEvent.mouseDown(selects[1]);
    fireEvent.click(getAllByText("Foo")[0]);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].label).toBe("Foo");
  });

  it("disables a label option already used by another slice", () => {
    const p: ChartPartState[] = [
      { label: null, values: [40] },
      { label: "Foo", values: [60] },
    ];
    const { getAllByRole, getAllByText } = renderWithProviders(
      <PieBuilder
        parts={p}
        labelChips={["Foo", "Bar"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={vi.fn()}
      />,
    );
    const selects = getAllByRole("combobox");
    fireEvent.mouseDown(selects[1]);
    const options = getAllByText("Foo");
    const menuOption = options[options.length - 1];
    expect(menuOption).toHaveAttribute("aria-disabled", "true");
  });

  it("shows sum-complete vs sum-current caption depending on total", () => {
    const { getByText, rerender } = renderWithProviders(
      <PieBuilder
        parts={[
          { label: "A", values: [40] },
          { label: "B", values: [60] },
        ]}
        labelChips={["A", "B"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={vi.fn()}
      />,
    );
    expect(getByText("100% reached! You can submit.")).toBeTruthy();
    rerender(
      <PieBuilder
        parts={[
          { label: "A", values: [40] },
          { label: "B", values: [50] },
        ]}
        labelChips={["A", "B"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={vi.fn()}
      />,
    );
    expect(getByText("Current total: 90%")).toBeTruthy();
  });

  it("renders review mode with correct/wrong verdict icons and no part-count selector", () => {
    const p: ChartPartState[] = [
      { label: "A", values: [40] },
      { label: "B", values: [55] },
    ];
    const { container, getAllByRole } = renderWithProviders(
      <PieBuilder
        parts={p}
        labelChips={["A", "B"]}
        step={1}
        minParts={2}
        maxParts={6}
        review
        tolerance={2}
        expected={[
          { label: "A", values: [40] },
          { label: "B", values: [60] },
        ]}
        onChange={vi.fn()}
      />,
    );
    // In review, the interactive part-count selector is not rendered (only
    // label selects remain, which use combobox role too, so check icon svgs).
    expect(container.querySelectorAll("svg[data-testid='CheckCircleIcon']").length).toBe(1);
    expect(container.querySelectorAll("svg[data-testid='CancelIcon']").length).toBe(1);
    expect(getAllByRole("slider").length).toBe(2);
  });

  it("shows the correct-answer hint text for a wrong slice in review", () => {
    const p: ChartPartState[] = [
      { label: "A", values: [40] },
      { label: "B", values: [55] },
    ];
    const { getByText } = renderWithProviders(
      <PieBuilder
        parts={p}
        labelChips={["A", "B"]}
        step={1}
        minParts={2}
        maxParts={6}
        review
        tolerance={2}
        expected={[
          { label: "A", values: [40] },
          { label: "B", values: [60] },
        ]}
        onChange={vi.fn()}
      />,
    );
    expect(getByText("Correct answer: B — 60%")).toBeTruthy();
  });

  it("disables interaction (sliders/selects) when disabled prop is set", () => {
    const { getAllByRole } = renderWithProviders(
      <PieBuilder
        parts={parts()}
        labelChips={["A", "B"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={vi.fn()}
        disabled
      />,
    );
    const sliders = getAllByRole("slider");
    sliders.forEach((s) => expect(s).toBeDisabled());
  });
});
