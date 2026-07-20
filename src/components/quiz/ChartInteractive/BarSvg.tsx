"use client";

import { useRef } from "react";
import { clampBar } from "./chart-math";
import type { ChartSvgCommon } from "./types";

interface BarProps extends ChartSvgCommon {
  axisMax: number;
  unit: string;
}

const H = 220;
const TOP = 14;
const BOTTOM = 26;
const LEFT = 38;
const RIGHT = 10;

/**
 * Interactive column chart. Dragging a bar's top edge sets its value
 * (independent per bar, clamped to 0..axisMax, snapped to step). Each top edge
 * is a focusable slider: arrow keys ± step.
 */
export default function BarSvg({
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
  axisMax,
  unit,
}: BarProps) {
  const n = parts.length;
  const W = Math.max(280, LEFT + RIGHT + n * 64);
  const plotW = W - LEFT - RIGHT;
  const plotH = H - TOP - BOTTOM;
  const band = plotW / n;
  const barW = Math.min(44, band * 0.6);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragI = useRef<number | null>(null);

  const y = (v: number) => TOP + plotH * (1 - Math.min(1, Math.max(0, v / axisMax)));
  const values = parts.map((p) => p.values[0] ?? 0);

  const emit = (i: number, v: number) => {
    const next = values.map((x) => [x]);
    next[i] = [clampBar(v, step, axisMax)];
    onMatrix?.(next);
  };

  const pointerValue = (e: React.PointerEvent): number | null => {
    const svg = svgRef.current;
    /* v8 ignore next -- svgRef is only read from a pointer handler on the mounted <svg> itself, so the ref is always attached; defensive null-check for the RefObject's type only. */
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const py = ((e.clientY - rect.top) / rect.height) * H;
    return ((TOP + plotH - py) / plotH) * axisMax;
  };

  // Recessive gridlines at quarter intervals.
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * axisMax);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      style={{ width: "100%", maxWidth: W + 40, height: "auto", touchAction: "none" }}
      onPointerMove={(e) => {
        if (dragI.current == null) return;
        const v = pointerValue(e);
        /* v8 ignore next -- v is only null when pointerValue's own unreachable ref-null guard fires. */
        if (v != null) emit(dragI.current, v);
      }}
      onPointerUp={() => (dragI.current = null)}
      onPointerLeave={() => (dragI.current = null)}
    >
      {ticks.map((tv) => (
        <g key={tv}>
          <line
            x1={LEFT}
            x2={W - RIGHT}
            y1={y(tv)}
            y2={y(tv)}
            stroke={textMuted}
            strokeWidth={tv === 0 ? 1.25 : 0.5}
            opacity={tv === 0 ? 0.9 : 0.35}
          />
          <text x={LEFT - 5} y={y(tv) + 3.5} textAnchor="end" fontSize={9.5} fill={textMuted}>
            {Math.round(tv)}
            {unit}
          </text>
        </g>
      ))}

      {parts.map((p, i) => {
        const cx = LEFT + band * i + band / 2;
        const by = y(values[i]);
        const bh = Math.max(0, TOP + plotH - by);
        return (
          <g key={i} data-part={i}>
            <rect
              x={cx - barW / 2}
              y={by}
              width={barW}
              height={bh}
              rx={3}
              fill={p.color}
              stroke={paper}
              strokeWidth={1}
              style={{ cursor: onPartClick && dropActive ? "copy" : undefined }}
              onClick={() => onPartClick?.(i)}
            />
            {/* Value above the bar. */}
            <text
              x={cx}
              y={by - 5}
              textAnchor="middle"
              fontSize={11.5}
              fontWeight={700}
              fill={textColor}
              style={{ pointerEvents: "none" }}
            >
              {Math.round(values[i] * 10) / 10}
            </text>
            {/* Part label under the axis. */}
            <text
              x={cx}
              y={H - 8}
              textAnchor="middle"
              fontSize={10.5}
              fill={p.label ? textColor : textMuted}
              style={{ pointerEvents: "none" }}
            >
              {p.label ? (p.label.length > 11 ? `${p.label.slice(0, 10)}…` : p.label) : "?"}
            </text>
            {/* Review overlay: dashed line at the expected height. */}
            {expected?.[i] ? (
              <line
                x1={cx - barW / 2 - 6}
                x2={cx + barW / 2 + 6}
                y1={y(expected[i].values[0] ?? 0)}
                y2={y(expected[i].values[0] ?? 0)}
                stroke={textColor}
                strokeWidth={1.5}
                strokeDasharray="4 3"
                style={{ pointerEvents: "none" }}
              />
            ) : null}
            {/* Drag handle on the top edge. */}
            {editable ? (
              <g
                role="slider"
                tabIndex={0}
                aria-valuemin={0}
                aria-valuemax={axisMax}
                aria-valuenow={Math.round(values[i])}
                aria-label={p.label ?? String(i + 1)}
                style={{ cursor: "ns-resize", outline: "none" }}
                onPointerDown={(e) => {
                  dragI.current = i;
                  /* v8 ignore next -- currentTarget is always this <g>, nested inside the root <svg>, so ownerSVGElement is never null here; the ?? fallback only guards environments without SVG DOM support. */
                  (e.currentTarget.ownerSVGElement ?? e.currentTarget).setPointerCapture?.(
                    e.pointerId,
                  );
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp" || e.key === "ArrowRight") {
                    e.preventDefault();
                    emit(i, values[i] + step);
                  } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
                    e.preventDefault();
                    emit(i, values[i] - step);
                  }
                }}
              >
                <rect
                  x={cx - barW / 2 - 4}
                  y={by - 10}
                  width={barW + 8}
                  height={20}
                  fill="transparent"
                />
                <rect
                  x={cx - 11}
                  y={by - 2.5}
                  width={22}
                  height={5}
                  rx={2.5}
                  fill={paper}
                  stroke={textMuted}
                  strokeWidth={1.5}
                />
              </g>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
