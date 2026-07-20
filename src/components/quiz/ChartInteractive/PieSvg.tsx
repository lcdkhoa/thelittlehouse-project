"use client";

import { useRef } from "react";
import { prefixSums, tradeBoundary } from "./chart-math";
import type { ChartSvgCommon } from "./types";

const CX = 130;
const CY = 130;
const R = 100;

/** Point on the circle at cumulative fraction f (0..1), starting at 12 o'clock. */
function pt(f: number, r = R): { x: number; y: number } {
  const a = f * 2 * Math.PI - Math.PI / 2;
  return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) };
}

/** SVG path for the slice spanning cumulative fractions f0 → f1. */
function slicePath(f0: number, f1: number): string {
  const span = f1 - f0;
  if (span <= 0) return "";
  if (span >= 0.9999) {
    // Full circle — two arcs (a single arc with equal ends renders nothing).
    const a = pt(0);
    const b = pt(0.5);
    return `M ${a.x} ${a.y} A ${R} ${R} 0 1 1 ${b.x} ${b.y} A ${R} ${R} 0 1 1 ${a.x} ${a.y} Z`;
  }
  const a = pt(f0);
  const b = pt(f1);
  const largeArc = span > 0.5 ? 1 : 0;
  return `M ${CX} ${CY} L ${a.x} ${a.y} A ${R} ${R} 0 ${largeArc} 1 ${b.x} ${b.y} Z`;
}

/**
 * Interactive pie. Dragging the handle on the boundary between two adjacent
 * slices rotates that boundary, trading value between exactly those slices
 * (the 12-o'clock anchor is fixed). Handles are focusable sliders: arrow keys
 * move the boundary by ±step.
 */
export default function PieSvg({
  parts,
  editable,
  step,
  onMatrix,
  expected,
  onPartClick,
  dropActive,
  paper,
  textColor,
  textMuted,
  contrastText,
}: ChartSvgCommon) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const values = parts.map((p) => p.values[0] ?? 0);
  const total = values.reduce((t, v) => t + v, 0) || 100;
  const cum = prefixSums(values);
  const dragK = useRef<number | null>(null);

  const emit = (k: number, newCum: number) => {
    onMatrix?.(tradeBoundary(values, k, newCum, step, total).map((v) => [v]));
  };

  /** Cumulative position (0..total) under the pointer, measured from 12 o'clock. */
  const pointerCum = (e: React.PointerEvent): number | null => {
    const svg = svgRef.current;
    /* v8 ignore next -- svgRef is only read from a pointer handler on the mounted <svg> itself, so the ref is always attached; defensive null-check for the RefObject's type only. */
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 260 - CX;
    const y = ((e.clientY - rect.top) / rect.height) * 260 - CY;
    const deg = (Math.atan2(y, x) * 180) / Math.PI + 90; // 0 at 12 o'clock
    return ((((deg % 360) + 360) % 360) / 360) * total;
  };

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 260 260"
      role="img"
      style={{ width: "100%", maxWidth: 300, height: "auto", touchAction: "none" }}
      onPointerMove={(e) => {
        if (dragK.current == null) return;
        const c = pointerCum(e);
        /* v8 ignore next -- c is only null when pointerCum's own unreachable ref-null guard fires. */
        if (c != null) emit(dragK.current, c);
      }}
      onPointerUp={() => (dragK.current = null)}
      onPointerLeave={() => (dragK.current = null)}
    >
      {parts.map((p, i) => {
        const f0 = (i > 0 ? cum[i - 1] : 0) / total;
        const f1 = cum[i] / total;
        const mid = (f0 + f1) / 2;
        const lp = pt(mid, R * 0.62);
        const frac = f1 - f0;
        return (
          <g key={i} data-part={i}>
            <path
              d={slicePath(f0, f1)}
              fill={p.color}
              stroke={paper}
              strokeWidth={2}
              style={{ cursor: onPartClick && dropActive ? "copy" : undefined }}
              onClick={() => onPartClick?.(i)}
            />
            {frac >= 0.05 ? (
              <text
                x={lp.x}
                y={lp.y}
                textAnchor="middle"
                fontSize={13}
                fontWeight={700}
                fill={contrastText(p.color)}
                style={{ pointerEvents: "none" }}
              >
                {Math.round(values[i] * 10) / 10}%
              </text>
            ) : null}
            {frac >= 0.09 && p.label ? (
              <text
                x={lp.x}
                y={lp.y + 14}
                textAnchor="middle"
                fontSize={10}
                fill={contrastText(p.color)}
                opacity={0.9}
                style={{ pointerEvents: "none" }}
              >
                {p.label.length > 14 ? `${p.label.slice(0, 13)}…` : p.label}
              </text>
            ) : null}
          </g>
        );
      })}

      {/* Review overlay: dashed radial lines at the EXPECTED boundaries. */}
      {expected?.length
        ? prefixSums(expected.map((s) => s.values[0] ?? 0)).map((c, i) => {
            const p = pt(c / 100);
            return (
              <line
                key={`exp-${i}`}
                x1={CX}
                y1={CY}
                x2={p.x}
                y2={p.y}
                stroke={textColor}
                strokeWidth={1.5}
                strokeDasharray="4 3"
                style={{ pointerEvents: "none" }}
              />
            );
          })
        : null}

      {/* Drag handles on the interior boundaries (anchor at 12 o'clock stays fixed). */}
      {editable && parts.length >= 2
        ? parts.slice(0, -1).map((_, k) => {
            const h = pt(cum[k] / total);
            return (
              <g
                key={`h-${k}`}
                role="slider"
                tabIndex={0}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={Math.round(cum[k])}
                aria-label={`${parts[k].label ?? k + 1} / ${parts[k + 1].label ?? k + 2}`}
                style={{ cursor: "grab", outline: "none" }}
                onPointerDown={(e) => {
                  dragK.current = k;
                  /* v8 ignore next -- currentTarget is always this <g>, nested inside the root <svg>, so ownerSVGElement is never null here; the ?? fallback only guards environments without SVG DOM support. */
                  (e.currentTarget.ownerSVGElement ?? e.currentTarget).setPointerCapture?.(
                    e.pointerId,
                  );
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                    e.preventDefault();
                    emit(k, cum[k] + step);
                  } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                    e.preventDefault();
                    emit(k, cum[k] - step);
                  }
                }}
              >
                {/* Big invisible hit target + visible knob. */}
                <circle cx={h.x} cy={h.y} r={16} fill="transparent" />
                <circle cx={h.x} cy={h.y} r={7} fill={paper} stroke={textMuted} strokeWidth={2} />
                <circle cx={h.x} cy={h.y} r={3} fill={textColor} />
              </g>
            );
          })
        : null}
    </svg>
  );
}
