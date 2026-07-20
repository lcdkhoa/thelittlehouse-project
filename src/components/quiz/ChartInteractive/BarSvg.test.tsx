import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import BarSvg from "./BarSvg";
import type { SvgPart } from "./types";

const common = {
  step: 1,
  paper: "#ffffff",
  textColor: "#111111",
  textMuted: "#666666",
  contrastText: (bg: string) => bg,
  axisMax: 100,
  unit: "%",
};

function parts(): SvgPart[] {
  return [
    { label: "A", values: [30], color: "#123456", state: null },
    { label: "B", values: [70], color: "#654321", state: null },
  ];
}

describe("BarSvg", () => {
  it("renders one bar rect per part with value and label text", () => {
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.querySelectorAll("rect").length).toBeGreaterThanOrEqual(2);
    expect(container.textContent).toContain("30");
    expect(container.textContent).toContain("70");
    expect(container.textContent).toContain("A");
    expect(container.textContent).toContain("B");
  });

  it("shows '?' for an unlabeled part", () => {
    const unlabeled: SvgPart[] = [{ label: null, values: [10], color: "#123456", state: null }];
    const { container } = render(
      <BarSvg {...common} parts={unlabeled} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.textContent).toContain("?");
  });

  it("renders no slider handles when not editable", () => {
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.querySelectorAll('[role="slider"]').length).toBe(0);
  });

  it("renders one drag handle per part when editable", () => {
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.querySelectorAll('[role="slider"]').length).toBe(2);
  });

  it("increments a bar's value via ArrowUp, clamped to axisMax and snapped", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const handles = container.querySelectorAll('[role="slider"]');
    (handles[0] as SVGGElement).dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
    );
    expect(onMatrix).toHaveBeenCalledTimes(1);
    const result = onMatrix.mock.calls[0][0] as number[][];
    expect(result[0][0]).toBe(31);
    expect(result[1][0]).toBe(70);
  });

  it("decrements via ArrowDown and clamps at 0", () => {
    const onMatrix = vi.fn();
    const zero: SvgPart[] = [{ label: "A", values: [0], color: "#123456", state: null }];
    const { container } = render(
      <BarSvg {...common} parts={zero} editable onMatrix={onMatrix} expected={null} />,
    );
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    const result = onMatrix.mock.calls[0][0] as number[][];
    expect(result[0][0]).toBe(0);
  });

  it("renders a dashed expected line per part when review overlay is provided", () => {
    const { container } = render(
      <BarSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={[{ values: [50] }, { values: [60] }] as never}
      />,
    );
    const dashed = Array.from(container.querySelectorAll("line")).filter(
      (l) => l.getAttribute("stroke-dasharray") === "4 3",
    );
    expect(dashed.length).toBe(2);
  });

  it("invokes onPartClick when a bar rect is clicked", () => {
    const onPartClick = vi.fn();
    const { container } = render(
      <BarSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={null}
        onPartClick={onPartClick}
        dropActive
      />,
    );
    const rect = container.querySelector("g[data-part] rect") as SVGRectElement;
    rect.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onPartClick).toHaveBeenCalledWith(0);
  });

  it("updates a bar's value while dragging via pointer move", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 220 }) as DOMRect;
    const handle = container.querySelectorAll('[role="slider"]')[0] as SVGGElement;
    (handle as unknown as { setPointerCapture?: () => void }).setPointerCapture = vi.fn();
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, clientX: 60, clientY: 100 }),
    );
    svg.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 60, clientY: 20 }));
    expect(onMatrix).toHaveBeenCalled();
    svg.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true }));
  });

  it("treats a missing per-part value as 0", () => {
    const empty: SvgPart[] = [{ label: "A", values: [], color: "#123456", state: null }];
    const { container } = render(
      <BarSvg {...common} parts={empty} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.textContent).toContain("0");
  });

  it("truncates a long part label with an ellipsis", () => {
    const long: SvgPart[] = [
      { label: "A Very Long Bar Label", values: [30], color: "#123456", state: null },
    ];
    const { container } = render(
      <BarSvg {...common} parts={long} editable={false} onMatrix={vi.fn()} expected={null} />,
    );
    expect(container.textContent).toContain("…");
    expect(container.textContent).not.toContain("A Very Long Bar Label");
  });

  it("treats a missing expected value at a bar as 0 in the review overlay", () => {
    const { container } = render(
      <BarSvg
        {...common}
        parts={parts()}
        editable={false}
        onMatrix={vi.fn()}
        expected={[{ values: [] }, { values: [60] }] as never}
      />,
    );
    const dashed = Array.from(container.querySelectorAll("line")).filter(
      (l) => l.getAttribute("stroke-dasharray") === "4 3",
    );
    expect(dashed.length).toBe(2);
  });

  it("falls back to a numeric aria-label position when a part has no label", () => {
    const unlabeled: SvgPart[] = [{ label: null, values: [10], color: "#123456", state: null }];
    const { container } = render(
      <BarSvg {...common} parts={unlabeled} editable onMatrix={vi.fn()} expected={null} />,
    );
    const handle = container.querySelector('[role="slider"]') as SVGGElement;
    expect(handle.getAttribute("aria-label")).toBe("1");
  });

  it("decrements via ArrowLeft the same as ArrowDown", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const handle = container.querySelectorAll('[role="slider"]')[0] as SVGGElement;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
    );
    expect(onMatrix).toHaveBeenCalledTimes(1);
    const result = onMatrix.mock.calls[0][0] as number[][];
    expect(result[0][0]).toBe(29);
  });

  it("ignores unrelated keys on the drag handle", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const handle = container.querySelectorAll('[role="slider"]')[0] as SVGGElement;
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(onMatrix).not.toHaveBeenCalled();
  });

  it("does not emit while pointer-moving without a prior pointerdown", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 220 }) as DOMRect;
    svg.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 60, clientY: 20 }));
    expect(onMatrix).not.toHaveBeenCalled();
  });

  it("stops dragging on pointer leave, so a later pointer move is a no-op", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 220 }) as DOMRect;
    const handle = container.querySelectorAll('[role="slider"]')[0] as SVGGElement;
    (handle as unknown as { setPointerCapture?: () => void }).setPointerCapture = vi.fn();
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, clientX: 60, clientY: 100 }),
    );
    // React derives onPointerLeave from native pointerout + relatedTarget, not a raw
    // "pointerleave" dispatch.
    svg.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: null }));
    onMatrix.mockClear();
    svg.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 60, clientY: 20 }));
    expect(onMatrix).not.toHaveBeenCalled();
  });

  it("stops dragging on pointer up, so a later pointer move is a no-op", () => {
    const onMatrix = vi.fn();
    const { container } = render(
      <BarSvg {...common} parts={parts()} editable onMatrix={onMatrix} expected={null} />,
    );
    const svg = container.querySelector("svg") as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 220 }) as DOMRect;
    const handle = container.querySelectorAll('[role="slider"]')[0] as SVGGElement;
    (handle as unknown as { setPointerCapture?: () => void }).setPointerCapture = vi.fn();
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, clientX: 60, clientY: 100 }),
    );
    svg.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    onMatrix.mockClear();
    svg.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 60, clientY: 20 }));
    expect(onMatrix).not.toHaveBeenCalled();
  });
});
