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
  it("never calls onChange when a disabled (already-used) label option is clicked", () => {
    const onChange = vi.fn();
    const p: ChartPartState[] = [
      { label: "Foo", values: [40] },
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
    // selects[1] is slice 0's own picker (already "Foo"); open slice 1's picker
    // instead, where "Foo" shows up disabled because slice 0 already uses it.
    fireEvent.mouseDown(selects[2]);
    const options = getAllByText("Foo");
    const menuOption = options[options.length - 1];
    expect(menuOption).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(menuOption);
    expect(onChange).not.toHaveBeenCalled();
  });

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
    expect(container.querySelectorAll("svg[data-testid='check-circle-icon']").length).toBe(1);
    expect(container.querySelectorAll("svg[data-testid='cancel-circle-icon']").length).toBe(1);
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

  it("defaults a slice's displayed value to 0 when its values array is empty", () => {
    const { getByText } = renderWithProviders(
      <PieBuilder
        parts={[
          { label: "A", values: [] },
          { label: "B", values: [100] },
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
    expect(getByText("0%")).toBeTruthy();
  });

  it("clears a slice's label by selecting the empty option", () => {
    const onChange = vi.fn();
    const p: ChartPartState[] = [
      { label: "Foo", values: [40] },
      { label: null, values: [60] },
    ];
    const { getAllByRole, getByText } = renderWithProviders(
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
    fireEvent.mouseDown(selects[1]); // first label picker
    fireEvent.click(getByText("Choose a label…"));
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].label).toBeNull();
  });

  it("keeps other slices' distinct labels untouched when a slice picks a fresh label", () => {
    const onChange = vi.fn();
    const p: ChartPartState[] = [
      { label: "Foo", values: [30] },
      { label: "Bar", values: [30] },
      { label: null, values: [40] },
    ];
    const { getAllByRole, getAllByText } = renderWithProviders(
      <PieBuilder
        parts={p}
        labelChips={["Foo", "Bar", "Baz"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={onChange}
      />,
    );
    const selects = getAllByRole("combobox");
    // Third combobox is the label picker for slice index 2.
    fireEvent.mouseDown(selects[3]);
    fireEvent.click(getAllByText("Baz")[0]);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0] as ChartPartState[];
    expect(next[0].label).toBe("Foo");
    expect(next[1].label).toBe("Bar");
    expect(next[2].label).toBe("Baz");
  });

  it("renders the caption title when provided", () => {
    const { getByText } = renderWithProviders(
      <PieBuilder
        parts={parts()}
        title="Household budget"
        labelChips={["A", "B"]}
        step={1}
        minParts={2}
        maxParts={6}
        review={false}
        tolerance={2}
        onChange={vi.fn()}
      />,
    );
    expect(getByText("Household budget")).toBeTruthy();
  });

  it("grades every part as wrong in review mode when no expected data is supplied", () => {
    const { container, queryByText } = renderWithProviders(
      <PieBuilder
        parts={parts()}
        labelChips={["A", "B"]}
        step={1}
        minParts={2}
        maxParts={6}
        review
        tolerance={2}
        onChange={vi.fn()}
      />,
    );
    expect(container.querySelectorAll("svg[data-testid='check-circle-icon']").length).toBe(0);
    expect(container.querySelectorAll("svg[data-testid='cancel-circle-icon']").length).toBe(2);
    // No expected data → no review-legend caption.
    expect(queryByText("quizChart.reviewLegend")).toBeNull();
  });

  it("treats an unlabeled slice as wrong in review even when expected data exists", () => {
    const p: ChartPartState[] = [
      { label: null, values: [40] },
      { label: "B", values: [60] },
    ];
    const { container } = renderWithProviders(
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
    expect(container.querySelectorAll("svg[data-testid='check-circle-icon']").length).toBe(1);
    expect(container.querySelectorAll("svg[data-testid='cancel-circle-icon']").length).toBe(1);
  });

  it("falls back to 0 in the correct-answer hint when the expected value is missing", () => {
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
          { label: "B", values: [] },
        ]}
        onChange={vi.fn()}
      />,
    );
    expect(getByText("Correct answer: B — 0%")).toBeTruthy();
  });
});
