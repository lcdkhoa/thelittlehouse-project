import type { CSSProperties } from "react";

/**
 * Shared image-frame primitives used by both the editor (ImageNode NodeView) and
 * the player (renderDoc). Kept in a non-"use client" module so the server-side
 * renderer can import the layout helper without pulling in client code.
 */

export type ImageRotation = 0 | 90 | 180 | 270;
export type ImageAlign = "left" | "center" | "right";

export const ROTATIONS: ImageRotation[] = [0, 90, 180, 270];

function clampPct(n: number): number {
  return Math.min(Math.max(n, 5), 100);
}

/**
 * Layout for the image "frame" (the box wrapping image + caption). `center` is a
 * block centered at `width`% of the column (no wrap); `left`/`right` float the
 * image so following paragraphs wrap into the freed space (Word-style). Returns
 * plain CSS so it works as both a MUI `sx` object and a DOM `style`.
 */
export function imageFrameSx(align: ImageAlign, width: number): CSSProperties {
  const w = `${clampPct(width)}%`;
  if (align === "left") {
    return {
      float: "left",
      width: w,
      maxWidth: "100%",
      marginTop: "8px",
      marginRight: "24px",
      marginBottom: "12px",
      marginLeft: 0,
    };
  }
  if (align === "right") {
    return {
      float: "right",
      width: w,
      maxWidth: "100%",
      marginTop: "8px",
      marginLeft: "24px",
      marginBottom: "12px",
      marginRight: 0,
    };
  }
  return {
    display: "block",
    width: w,
    maxWidth: "100%",
    marginLeft: "auto",
    marginRight: "auto",
    marginTop: "32px",
    marginBottom: "32px",
  };
}
