import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import PieSvg from "./PieSvg";
import type { SvgPart } from "./types";

const common = {
  step: 1,
  paper: "#ffffff",
  textColor: "#111111",
  textMuted: "#666666",
  contrastText: (bg: string) => (bg === "#ffffff" ? "#111111" : "#ffffff"),
};

function parts(): SvgPart[] {
  return [
    { label: "A", values: [40], color: "#123456", state: null },
    { label: "B", values: [60], color: "#654321", state: null },
  ];
}

describe("PieSvg", () => {
  it("renders one path per part and value labels for large-enough slices", () => {
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.querySelectorAll("path").length).toBe(2);
    expect(container.textContent).toContain("40%");
    expect(container.textContent).toContain("60%");
    expect(container.textContent).toContain("A");
    expect(container.textContent).toContain("B");
  });

  it("omits the value/label text for a very thin slice", () => {
    const thin: SvgPart[] = [
      { label: "Tiny", values: [1], color: "#123456", state: null },
      { label: "Rest", values: [99], color: "#654321", state: null },
    ];
    const { container } = render(
      <PieSvg {...common} parts={thin} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.textContent).not.toContain("Tiny");
  });

  it("renders no drag handles when not editable", () => {
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.querySelectorAll('[role="slider"]').length).toBe(0);
  });

  it("renders one drag handle per interior boundary when editable", () => {
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.querySelectorAll('[role="slider"]').length).toBe(1);
  });

  it("moves the boundary via ArrowRight and calls onMatrix with traded values", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    handle.focus();
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    expect(onMatrix).toHaveBeenCalledTimes(1);
    const result = onMatrix.mock.calls[0][0] as number[][];
    expect(result[0][0]).toBeCloseTo(41);
    expect(result[1][0]).toBeCloseTo(59);
  });

  it("moves the boundary via ArrowLeft in the other direction", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
    );
    const result = onMatrix.mock.calls[0][0] as number[][];
    expect(result[0][0]).toBeCloseTo(39);
    expect(result[1][0]).toBeCloseTo(61);
  });

  it("renders dashed review overlay lines when expected is provided", () => {
    const { container } = render(
      <PieSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={[{ values: [50] }, { values: [50] }] as never}
      />,
    );
    expect(container.querySelectorAll("line").length).toBeGreaterThan(0);
  });

  it("invokes onPartClick when a slice path is clicked", () => {
    const onPartClick = vi.fn();
    const { container } = render(
      <PieSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={null}
        onPartClick={onPartClick}
        dropActive
      />,
    );
    const path = container.querySelectorAll("path")[0];
    path.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onPartClick).toHaveBeenCalledWith(0);
  });

  it("handles a single full-circle part without crashing", () => {
    const full: SvgPart[] = [{ label: "All", values: [100], color: "#123456", state: null }];
    const { container } = render(
      <PieSvg {...common} parts={full} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.querySelectorAll("path").length).toBe(1);
  });

  it("updates the boundary while dragging via pointer move", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 260, height: 260 }) as DOMRect;
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    (handle as unknown as { setPointerCapture?: () => void }).setPointerCapture = vi.fn();
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, clientX: 130, clientY: 30 }),
    );
    svg.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, clientX: 200, clientY: 130 }),
    );
    expect(onMatrix).toHaveBeenCalled();
    svg.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  });

  it("renders a zero-width slice (0-value part) without crashing", () => {
    const zeroSlice: SvgPart[] = [
      { label: "Zero", values: [0], color: "#123456", state: null },
      { label: "Rest", values: [100], color: "#654321", state: null },
    ];
    const { container } = render(
      <PieSvg {...common} parts={zeroSlice} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.querySelectorAll("path").length).toBe(2);
  });

  it("treats a missing part value as 0 and falls back total to 100 when all values are 0", () => {
    const empty: SvgPart[] = [
      { label: "A", values: [], color: "#123456", state: null },
      { label: "B", values: [0], color: "#654321", state: null },
    ];
    const { container } = render(
      <PieSvg {...common} parts={empty} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    // Both parts contribute 0 → total falls back to 100; renders without crashing.
    expect(container.querySelectorAll("path").length).toBe(2);
  });

  it("truncates a long slice label with an ellipsis", () => {
    const long: SvgPart[] = [
      { label: "A Very Long Series Label", values: [40], color: "#123456", state: null },
      { label: "B", values: [60], color: "#654321", state: null },
    ];
    const { container } = render(
      <PieSvg {...common} parts={long} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.textContent).toContain("…");
    expect(container.textContent).not.toContain("A Very Long Series Label");
  });

  it("treats a missing expected value as 0 in the review overlay", () => {
    const { container } = render(
      <PieSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={[{ values: [] }, { values: [50] }] as never}
      />,
    );
    expect(container.querySelectorAll("line").length).toBeGreaterThan(0);
  });

  it("renders no review-overlay lines when expected is an empty (non-null) array", () => {
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable={false} onMatrix={vi.fn()} expected={[]} />,
    );
    expect(container.querySelectorAll("line").length).toBe(0);
  });

  it("falls back to numeric aria-label positions when handle-adjacent labels are null", () => {
    const noLabels: SvgPart[] = [
      { label: null, values: [40], color: "#123456", state: null },
      { label: null, values: [60], color: "#654321", state: null },
    ];
    const { container } = render(
      <PieSvg {...common} parts={noLabels} editable onMatrix={vi.fn()} expected={null} />,
    );
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    expect(handle.getAttribute("aria-label")).toBe("1 / 2");
  });

  it("moves the boundary via ArrowDown the same direction as ArrowLeft", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    const result = onMatrix.mock.calls[0][0] as number[][];
    expect(result[0][0]).toBeCloseTo(39);
    expect(result[1][0]).toBeCloseTo(61);
  });

  it("ignores unrelated keys on the drag handle", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(onMatrix).not.toHaveBeenCalled();
  });

  it("does not emit while pointer-moving without a prior pointerdown", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 260, height: 260 }) as DOMRect;
    svg.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, clientX: 200, clientY: 130 }),
    );
    expect(onMatrix).not.toHaveBeenCalled();
  });

  it("stops dragging on pointer leave, so a later pointer move is a no-op", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <PieSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 260, height: 260 }) as DOMRect;
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    (handle as unknown as { setPointerCapture?: () => void }).setPointerCapture = vi.fn();
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, clientX: 130, clientY: 30 }),
    );
    // React derives onPointerLeave from native pointerout + relatedTarget, not a raw
    // "pointerleave" dispatch.
    svg.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: null }));
    onMatrix.mockClear();
    svg.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, clientX: 200, clientY: 130 }),
    );
    expect(onMatrix).not.toHaveBeenCalled();
  });
});
