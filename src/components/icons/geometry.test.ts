import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Structural invariants for the icon set (bản soát 02).
 *
 * These are the rules the 24×24 grid is built on. Every one of them was written
 * against a real defect found in the set — a dot rendered as a Ø4.8 ring because
 * `stroke="none"` was missing, a `data-draw` path longer than the hard-coded
 * dasharray so the stroke never closed, an arc whose chord exceeded its own
 * diameter so the browser silently rescaled the radius. Asserting the invariant
 * (rather than a snapshot of `d`) means the next hand-drawn glyph cannot
 * reintroduce the same class of bug.
 *
 * Read alongside `icons.test.tsx`, which asserts that each component renders its
 * own distinctive markup. This file asserts the geometry is *sound*.
 */

const ICON_DIR = dirname(fileURLToPath(import.meta.url));

const ICON_FILES = readdirSync(ICON_DIR)
  .filter((f) => f.endsWith("Icon.tsx") && !f.startsWith("IconBase"))
  .sort();

const SOURCES = ICON_FILES.map((file) => ({
  file,
  src: readFileSync(join(ICON_DIR, file), "utf8"),
}));

/** The whole set is drawn inside one 24×24 box; nothing may reach outside it. */
const VIEWBOX = 24;
/** The single keyline circle every full-bleed ring in the set snaps to. */
const KEYLINE_R = 9;
/** A circle at or below this radius is a dot, not a ring, and must be filled. */
const DOT_MAX_R = 1.5;

/** `d="…"` payloads in a source file. */
function pathData(src: string): string[] {
  return [...src.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);
}

/** Whole `<circle …/>` tags in a source file. */
function circles(src: string): string[] {
  return src.match(/<circle[^>]*\/>/g) ?? [];
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
}

/** Tokenise a path into [command, ...numbers] tuples, honouring repeated params. */
function commands(d: string): Array<[string, ...number[]]> {
  const ARITY: Record<string, number> = {
    M: 2,
    L: 2,
    H: 1,
    V: 1,
    C: 6,
    S: 4,
    Q: 4,
    T: 2,
    A: 7,
    Z: 0,
  };
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?\d*\.?\d+/g) ?? [];
  const out: Array<[string, ...number[]]> = [];
  let i = 0;
  let implied: string | null = null;

  while (i < tokens.length) {
    let letter = implied;
    if (/[a-z]/i.test(tokens[i])) {
      letter = tokens[i];
      i += 1;
    }
    if (!letter) throw new Error(`path does not open with a command: ${d}`);
    // A repeated M continues as L (per the SVG spec), everything else repeats itself.
    implied = letter === "M" ? "L" : letter === "m" ? "l" : letter;

    const arity = ARITY[letter.toUpperCase()];
    const args: number[] = [];
    for (let k = 0; k < arity; k += 1) {
      expect(i, `${d} — missing argument for "${letter}"`).toBeLessThan(tokens.length);
      args.push(Number.parseFloat(tokens[i]));
      i += 1;
    }
    out.push([letter, ...args]);
  }
  return out;
}

/** Every elliptical arc in a path, with the chord it has to span. */
function arcs(d: string): Array<{ rx: number; ry: number; chord: number }> {
  const found: Array<{ rx: number; ry: number; chord: number }> = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;

  for (const [cmd, ...a] of commands(d)) {
    const rel = cmd === cmd.toLowerCase();
    const u = cmd.toUpperCase();
    const to = (dx: number, dy: number) => {
      x = rel ? x + dx : dx;
      y = rel ? y + dy : dy;
    };

    if (u === "M") {
      to(a[0], a[1]);
      sx = x;
      sy = y;
    } else if (u === "L" || u === "T") to(a[0], a[1]);
    else if (u === "H") x = rel ? x + a[0] : a[0];
    else if (u === "V") y = rel ? y + a[0] : a[0];
    else if (u === "C") to(a[4], a[5]);
    else if (u === "S" || u === "Q") to(a[2], a[3]);
    else if (u === "A") {
      const [rx, ry] = a;
      const px = x;
      const py = y;
      to(a[5], a[6]);
      found.push({ rx, ry, chord: Math.hypot(x - px, y - py) });
    } else if (u === "Z") {
      x = sx;
      y = sy;
    }
  }
  return found;
}

describe("icon set · geometry invariants", () => {
  it("finds every icon component", () => {
    // Guards against the glob silently going empty and turning this file green.
    expect(ICON_FILES.length).toBeGreaterThanOrEqual(82);
  });

  it("draws small circles as filled dots, never as hairline rings", () => {
    // A r≤1.5 circle inheriting IconBase's stroke renders as a ring up to Ø4.8
    // wide with a pinhole centre — the MoreVertIcon / GripIcon bug.
    const offenders = SOURCES.flatMap(({ file, src }) =>
      circles(src)
        .filter((tag) => {
          const r = Number.parseFloat(attr(tag, "r") ?? "99");
          return r <= DOT_MAX_R;
        })
        .filter((tag) => attr(tag, "fill") !== "currentColor" || attr(tag, "stroke") !== "none")
        .map((tag) => `${file}: ${tag}`),
    );
    expect(offenders).toEqual([]);
  });

  it("never fills a shape without also disabling its stroke", () => {
    // `fill="currentColor"` alone still inherits the 2-unit stroke, which doubles
    // the shape's visual size — the TargetIcon / AlertIcon / HelpIcon bug.
    const offenders = SOURCES.flatMap(({ file, src }) =>
      [...(src.match(/<(?:circle|path|rect)[^>]*\/>/g) ?? [])]
        .filter((tag) => attr(tag, "fill") === "currentColor" && attr(tag, "stroke") !== "none")
        .map((tag) => `${file}: ${tag}`),
    );
    expect(offenders).toEqual([]);
  });

  it("normalises every [data-draw] path length so the dash maths is exact", () => {
    // IconBase hard-codes strokeDasharray:24. Without pathLength="24" a shorter
    // path finishes drawing early and a longer one (HeadphonesIcon's 29-unit
    // headband) keeps a permanent gap once the animation ends.
    const offenders = SOURCES.filter(({ src }) => src.includes("data-draw"))
      .filter(({ src }) => !/data-draw[^>]*pathLength="24"/.test(src))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("leaves stroke width to IconBase", () => {
    const offenders = SOURCES.filter(({ src }) => /strokeWidth|stroke-width/.test(src)).map(
      ({ file }) => file,
    );
    expect(offenders).toEqual([]);
  });

  it("contains no zero-length segments", () => {
    // `M12 14v0` draws an unintended round-cap dot — the MedalIcon bug.
    const offenders = SOURCES.flatMap(({ file, src }) =>
      pathData(src)
        .filter((d) => /[vhVH]\s*-?0(?=[\s"A-Za-z]|$)/.test(d))
        .map((d) => `${file}: ${d}`),
    );
    expect(offenders).toEqual([]);
  });

  it("keeps every arc chord within its own diameter", () => {
    // When the chord exceeds 2r the browser silently scales the radius up, so the
    // rendered curve stops matching the authored one — the HelpIcon bug.
    const offenders = SOURCES.flatMap(({ file, src }) =>
      pathData(src).flatMap((d) =>
        arcs(d)
          .filter(({ rx, ry, chord }) => chord > 2 * Math.min(rx, ry) + 1e-9)
          .map(
            ({ rx, ry, chord }) =>
              `${file}: chord ${chord.toFixed(2)} > diameter ${2 * Math.min(rx, ry)} (r=${rx} ${ry})`,
          ),
      ),
    );
    expect(offenders).toEqual([]);
  });

  it("snaps every container ring to the one keyline radius", () => {
    // The set used to carry two parallel keylines, r=9 and r=8.5, so rings that
    // should look identical differed by a whole unit.
    const offenders = SOURCES.flatMap(({ file, src }) =>
      circles(src)
        .filter((tag) => attr(tag, "cx") === "12" && attr(tag, "cy") === "12")
        .filter((tag) => {
          const r = Number.parseFloat(attr(tag, "r") ?? "0");
          return r > 5 && r !== KEYLINE_R;
        })
        .map((tag) => `${file}: ${tag}`),
    );
    expect(offenders).toEqual([]);
  });

  it("stays inside the 24-unit box", () => {
    const offenders = SOURCES.flatMap(({ file, src }) =>
      pathData(src)
        .flatMap((d) => (d.match(/-?\d*\.?\d+/g) ?? []).map(Number.parseFloat))
        .filter((n) => n < -VIEWBOX || n > VIEWBOX + 1)
        .map((n) => `${file}: ${n}`),
    );
    expect(offenders).toEqual([]);
  });
});
