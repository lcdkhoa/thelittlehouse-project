import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import AreaSvg from "./AreaSvg";
import type { SvgPart } from "./types";

const common = {
  step: 1,
  paper: "#ffffff",
  textColor: "#111111",
  textMuted: "#666666",
  contrastText: (bg: string) => bg,
};

function parts(): SvgPart[] {
  return [
    { label: "A", values: [40, 40], color: "#123456", state: null },
    { label: "B", values: [60, 60], color: "#654321", state: null },
  ];
}

describe("AreaSvg", () => {
  it("renders one region path per part and x-axis labels", () => {
    const { container } = render(
      <AreaSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={null}
        xLabels={["Jan", "Feb"]}
      />,
    );
    expect(container.querySelectorAll("g[data-part] > path").length).toBe(2);
    expect(container.textContent).toContain("Jan");
    expect(container.textContent).toContain("Feb");
  });

  it("renders no boundary handles when not editable", () => {
    const { container } = render(
      <AreaSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={null}
        xLabels={["Jan", "Feb"]}
      />,
    );
    expect(container.querySelectorAll('[role="slider"]').length).toBe(0);
  });

  it("renders one boundary handle per interior-boundary × column when editable", () => {
    const { container } = render(
      <AreaSvg
        {...common}
        parts={parts()}
        editable
        onMatrix={vi.fn()}
        expected={null}
        xLabels={["Jan", "Feb"]}
      />,
    );
    // 2 parts => 1 interior boundary; 2 columns => 2 handles
    expect(container.querySelectorAll('[role="slider"]').length).toBe(2);
  });

  it("does not render handles for a single-part chart", () => {
    const one: SvgPart[] = [{ label: "Only", values: [100, 100], color: "#123456", state: null }];
    const { container } = render(
      <AreaSvg
        {...common}
        parts={one}
        editable
        onMatrix={vi.fn()}
        expected={null}
        xLabels={["Jan", "Feb"]}
      />,
    );
    expect(container.querySelectorAll('[role="slider"]').length).toBe(0);
  });

  it("trades value between adjacent series on ArrowUp", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <AreaSvg
        {...common}
        parts={parts()}
        editable
        onMatrix={onMatrix}
        expected={null}
        xLabels={["Jan", "Feb"]}
      />,
    );
    const handle = container.querySelectorAll('[role="slider"]')[0] as SVGGElement;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
    );
    expect(onMatrix).toHaveBeenCalledTimes(1);
    const result = onMatrix.mock.calls[0][0] as number[][];
    // column 0: A grows to 41, B shrinks to 59
    expect(result[0][0]).toBeCloseTo(41);
    expect(result[1][0]).toBeCloseTo(59);
    // column 1 untouched
    expect(result[0][1]).toBe(40);
    expect(result[1][1]).toBe(60);
  });

  it("trades value in the other direction on ArrowDown", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <AreaSvg
        {...common}
        parts={parts()}
        editable
        onMatrix={onMatrix}
        expected={null}
        xLabels={["Jan", "Feb"]}
      />,
    );
    const handle = container.querySelectorAll('[role="slider"]')[0] as SVGGElement;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    const result = onMatrix.mock.calls[0][0] as number[][];
    expect(result[0][0]).toBeCloseTo(39);
    expect(result[1][0]).toBeCloseTo(61);
  });

  it("renders dashed review overlay boundary lines when expected is provided", () => {
    const { container } = render(
      <AreaSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={[
          { values: [50, 50] },
          { values: [50, 50] },
        ] as never}
        xLabels={["Jan", "Feb"]}
      />,
    );
    const dashed = Array.from(container.querySelectorAll("path")).filter(
      (p) => p.getAttribute("stroke-dasharray") === "4 3",
    );
    expect(dashed.length).toBeGreaterThan(0);
  });

  it("invokes onPartClick when a region path is clicked", () => {
    const onPartClick = vi.fn();
    const { container } = render(
      <AreaSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={null}
        onPartClick={onPartClick}
        dropActive
        xLabels={["Jan", "Feb"]}
      />,
    );
    const path = container.querySelector("g[data-part] > path") as SVGPathElement;
    path.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onPartClick).toHaveBeenCalledWith(0);
  });

  it("updates the boundary while dragging via pointer move", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <AreaSvg
        {...common}
        parts={parts()}
        editable
        onMatrix={onMatrix}
        expected={null}
        xLabels={["Jan", "Feb"]}
      />,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 496, height: 240 }) as DOMRect;
    const handle = container.querySelectorAll('[role="slider"]')[0] as SVGGElement;
    (handle as unknown as { setPointerCapture?: () => void }).setPointerCapture = vi.fn();
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, clientX: 38, clientY: 100 }),
    );
    svg.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, clientX: 38, clientY: 30 }),
    );
    expect(onMatrix).toHaveBeenCalled();
    svg.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  });

  it("skips label text for a very thin region", () => {
    const thin: SvgPart[] = [
      { label: "Tiny", values: [1, 1], color: "#123456", state: null },
      { label: "Rest", values: [99, 99], color: "#654321", state: null },
    ];
    const { container } = render(
      <AreaSvg
        {...common}
        parts={thin}
        editable={false}
        onMatrix={vi.fn()}
        expected={null}
        xLabels={["Jan", "Feb"]}
      />,
    );
    expect(container.textContent).not.toContain("Tiny");
  });
});
