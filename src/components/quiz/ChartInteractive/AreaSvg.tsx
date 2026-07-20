"use client";

import { useRef } from "react";
import { prefixSums, tradeBoundary } from "./chart-math";
import type { ChartSvgCommon } from "./types";

interface AreaProps extends ChartSvgCommon {
  xLabels: string[];
}

const H = 240;
const TOP = 14;
const BOTTOM = 26;
const LEFT = 38;
const RIGHT = 14;

/**
 * Interactive stacked-area ("biểu đồ miền") chart. Every column sums to 100.
 * Dragging the boundary point between two regions at a column trades value
 * between exactly those two series at that x-point. Boundary points are
 * focusable sliders (arrow keys ± step).
 */
export default function AreaSvg({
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
  xLabels,
}: AreaProps) {
  const n = parts.length;
  const nx = xLabels.length;
  const W = Math.max(320, LEFT + RIGHT + nx * 88);
  const plotW = W - LEFT - RIGHT;
  const plotH = H - TOP - BOTTOM;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drag = useRef<{ i: number; j: number } | null>(null);

  const xAt = (j: number) => LEFT + (nx === 1 ? plotW / 2 : (plotW * j) / (nx - 1));
  const yAt = (v: number) => TOP + plotH * (1 - Math.min(1, Math.max(0, v / 100)));

  // matrix[i][j] = series i's value at column j; cums[j] = prefix sums per column.
  const matrix = parts.map((p) => xLabels.map((_, j) => p.values[j] ?? 0));
  const colCums = xLabels.map((_, j) => prefixSums(matrix.map((row) => row[j])));

  const emit = (i: number, j: number, newCum: number) => {
    const col = matrix.map((row) => row[j]);
    const traded = tradeBoundary(col, i, newCum, step, 100);
    const next = matrix.map((row, si) => row.map((v, sj) => (sj === j ? traded[si] : v)));
    onMatrix?.(next);
  };

  const pointerCum = (e: React.PointerEvent): number | null => {
    const svg = svgRef.current;
    /* v8 ignore next -- svgRef is only read from a pointer handler on the mounted <svg> itself, so the ref is always attached; defensive null-check for the RefObject's type only. */
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const py = ((e.clientY - rect.top) / rect.height) * H;
    // Boundary i is drawn at cumulative height from the TOP of the stack
    // (region 0 renders topmost), so pointer distance from TOP maps directly.
    return ((py - TOP) / plotH) * 100;
  };

  /** Boundary polyline i (cumulative of series 0..i), rendered top-down. */
  const boundaryY = (cums: number[][], i: number, j: number) => yAt(100 - cums[j][i]);

  const regionPath = (i: number): string => {
    // Region i sits between boundary i-1 (above) and boundary i (below).
    const topPts = xLabels.map(
      (_, j) => `${xAt(j)},${i === 0 ? yAt(100) : boundaryY(colCums, i - 1, j)}`,
    );
    const botPts = xLabels.map((_, j) => `${xAt(j)},${boundaryY(colCums, i, j)}`).reverse();
    return `M ${topPts.join(" L ")} L ${botPts.join(" L ")} Z`;
  };

  const ticks = [0, 25, 50, 75, 100];

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      style={{ width: "100%", maxWidth: W + 40, height: "auto", touchAction: "none" }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const c = pointerCum(e);
        /* v8 ignore next -- c is only null when pointerCum's own unreachable ref-null guard fires. */
        if (c != null) emit(drag.current.i, drag.current.j, c);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerLeave={() => (drag.current = null)}
    >
      {ticks.map((tv) => (
        <g key={tv}>
          <line
            x1={LEFT}
            x2={W - RIGHT}
            y1={yAt(tv)}
            y2={yAt(tv)}
            stroke={textMuted}
            strokeWidth={tv === 0 ? 1.25 : 0.5}
            opacity={tv === 0 ? 0.9 : 0.35}
          />
          <text x={LEFT - 5} y={yAt(tv) + 3.5} textAnchor="end" fontSize={9.5} fill={textMuted}>
            {tv}%
          </text>
        </g>
      ))}
      {xLabels.map((xl, j) => (
        <text key={j} x={xAt(j)} y={H - 8} textAnchor="middle" fontSize={10.5} fill={textMuted}>
          {xl}
        </text>
      ))}

      {parts.map((p, i) => {
        // Label at the mid column, vertically centred inside the region.
        const jMid = Math.floor((nx - 1) / 2);
        const topC = i === 0 ? 0 : colCums[jMid][i - 1];
        const botC = colCums[jMid][i];
        const avg = matrix[i].reduce((t, v) => t + v, 0) / nx;
        const ly = yAt(100 - (topC + botC) / 2);
        return (
          <g key={i} data-part={i}>
            <path
              d={regionPath(i)}
              fill={p.color}
              stroke={paper}
              strokeWidth={2}
              style={{ cursor: onPartClick && dropActive ? "copy" : undefined }}
              onClick={() => onPartClick?.(i)}
            />
            {avg >= 8 ? (
              <text
                x={xAt(jMid)}
                y={ly + 4}
                textAnchor="middle"
                fontSize={11}
                fontWeight={700}
                fill={contrastText(p.color)}
                style={{ pointerEvents: "none" }}
              >
                {p.label
                  ? p.label.length > 14
                    ? `${p.label.slice(0, 13)}…`
                    : p.label
                  : `${Math.round(matrix[i][jMid])}%`}
              </text>
            ) : null}
          </g>
        );
      })}

      {/* Review overlay: dashed expected boundary polylines. */}
      {expected?.length
        ? expected.slice(0, -1).map((_, i) => {
            const expCums = xLabels.map((_, j) =>
              prefixSums(expected.map((s) => s.values[j] ?? 0)),
            );
            const d = xLabels.map((_, j) => `${xAt(j)},${boundaryY(expCums, i, j)}`).join(" L ");
            return (
              <path
                key={`exp-${i}`}
                d={`M ${d}`}
                fill="none"
                stroke={textColor}
                strokeWidth={1.5}
                strokeDasharray="4 3"
                style={{ pointerEvents: "none" }}
              />
            );
          })
        : null}

      {/* Boundary handles: one per interior boundary per column. */}
      {editable && n >= 2
        ? parts.slice(0, -1).flatMap((_, i) =>
            xLabels.map((xl, j) => {
              const hx = xAt(j);
              const hy = boundaryY(colCums, i, j);
              return (
                <g
                  key={`h-${i}-${j}`}
                  role="slider"
                  tabIndex={0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(colCums[j][i])}
                  aria-label={`${parts[i].label ?? i + 1} / ${parts[i + 1].label ?? i + 2} — ${xl}`}
                  style={{ cursor: "ns-resize", outline: "none" }}
                  onPointerDown={(e) => {
                    drag.current = { i, j };
                    /* v8 ignore next -- currentTarget is always this <g>, nested inside the root <svg>, so ownerSVGElement is never null here; the ?? fallback only guards environments without SVG DOM support. */
                    (e.currentTarget.ownerSVGElement ?? e.currentTarget).setPointerCapture?.(
                      e.pointerId,
                    );
                  }}
                  onKeyDown={(e) => {
                    // Up = grow the upper region (boundary moves down the % axis).
                    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
                      e.preventDefault();
                      emit(i, j, colCums[j][i] + step);
                    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
                      e.preventDefault();
                      emit(i, j, colCums[j][i] - step);
                    }
                  }}
                >
                  <circle cx={hx} cy={hy} r={14} fill="transparent" />
                  <circle cx={hx} cy={hy} r={6} fill={paper} stroke={textMuted} strokeWidth={2} />
                  <circle cx={hx} cy={hy} r={2.5} fill={textColor} />
                </g>
              );
            }),
          )
        : null}
    </svg>
  );
}
