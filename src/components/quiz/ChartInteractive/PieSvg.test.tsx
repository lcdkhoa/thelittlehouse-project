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
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 260, height: 260 }) as DOMRect;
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
});
