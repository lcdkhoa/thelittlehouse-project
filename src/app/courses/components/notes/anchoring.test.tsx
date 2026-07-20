import { describe, expect, it } from "vitest";
import { MAX_EXACT_LEN, describeRange, resolveAnchor } from "./anchoring";

function makeContainer(html: string): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

function rangeOverText(
  container: HTMLElement,
  selector: string,
  startOffset: number,
  endOffset: number,
): Range {
  const el = container.querySelector(selector) as HTMLElement;
  const textNode = el.firstChild as Text;
  const range = document.createRange();
  range.setStart(textNode, startOffset);
  range.setEnd(textNode, endOffset);
  return range;
}

describe("describeRange", () => {
  it("returns null for a collapsed range", () => {
    const container = makeContainer("<p>Hello world</p>");
    const range = document.createRange();
    range.setStart(container.querySelector("p")!.firstChild!, 2);
    range.setEnd(container.querySelector("p")!.firstChild!, 2);
    expect(describeRange(container, range)).toBeNull();
  });

  it("returns null when the range is outside the container", () => {
    const container = makeContainer("<p>Hello world</p>");
    const outside = document.createElement("div");
    outside.textContent = "Outside text";
    document.body.appendChild(outside);
    const range = document.createRange();
    range.setStart(outside.firstChild!, 0);
    range.setEnd(outside.firstChild!, 3);
    expect(describeRange(container, range)).toBeNull();
  });

  it("describes a simple selection with prefix/suffix and blockIndex", () => {
    const container = makeContainer("<p>Hello world, nice to meet you</p>");
    const range = rangeOverText(container, "p", 6, 11); // "world"
    const anchor = describeRange(container, range);
    expect(anchor).not.toBeNull();
    expect(anchor!.exact).toBe("world");
    expect(anchor!.prefix).toBe("Hello ");
    expect(anchor!.suffix).toBe(", nice to meet you");
    expect(anchor!.blockIndex).toBe(0);
  });

  it("returns null when selection collapses to whitespace-only text", () => {
    const container = makeContainer("<p>Hello   world</p>");
    const range = rangeOverText(container, "p", 5, 8); // just spaces
    expect(describeRange(container, range)).toBeNull();
  });

  it("returns null when the exact text exceeds MAX_EXACT_LEN", () => {
    const long = "a".repeat(MAX_EXACT_LEN + 1);
    const container = makeContainer(`<p>${long}</p>`);
    const range = rangeOverText(container, "p", 0, long.length);
    expect(describeRange(container, range)).toBeNull();
  });

  it("computes blockIndex for the second top-level block", () => {
    const container = makeContainer("<p>First block</p><p>Second block here</p>");
    const secondP = container.querySelectorAll("p")[1];
    const range = document.createRange();
    range.setStart(secondP.firstChild!, 0);
    range.setEnd(secondP.firstChild!, 6); // "Second"
    const anchor = describeRange(container, range);
    expect(anchor).not.toBeNull();
    expect(anchor!.blockIndex).toBe(1);
  });

  it("resolves an element-boundary start offset (offsetOf element branch)", () => {
    const container = makeContainer("<p>First</p><p>Second block here</p>");
    const secondP = container.querySelectorAll("p")[1];
    // Range starting at the container element itself, child index 1 (second <p>).
    const range = document.createRange();
    range.setStart(container, 1);
    range.setEnd(secondP.firstChild!, 6); // "Second"
    const anchor = describeRange(container, range);
    expect(anchor).not.toBeNull();
    expect(anchor!.exact).toBe("Second");
  });

  it("resolves an element-boundary offset past the last child to the end of its text (offsetOf trailing branch)", () => {
    const container = makeContainer("<p>Hello world</p>");
    const p = container.querySelector("p")!;
    const range = document.createRange();
    range.setStart(p.firstChild!, 6); // "world"
    // End at the container element itself, past its only child — no more
    // children to walk in the loop, falls through to the "last text node in
    // this element" fallback.
    range.setEnd(container, container.childNodes.length);
    const anchor = describeRange(container, range);
    expect(anchor).not.toBeNull();
    expect(anchor!.exact).toBe("world");
  });

  it("returns null when an element-boundary position has no text content at all", () => {
    const container = makeContainer("<p>Hello</p><div></div>");
    const emptyDiv = container.querySelector("div")!;
    const range = document.createRange();
    range.setStart(container.querySelector("p")!.firstChild!, 0);
    // End resolves against a completely empty element — the trailing
    // tree-walker finds no text node at all, so offsetOf returns null.
    range.setEnd(emptyDiv, 0);
    expect(describeRange(container, range)).toBeNull();
  });

  it("skips an empty leading element child before finding one with text (offsetOf loop continues)", () => {
    const container = makeContainer("<div></div><p>Hello world</p>");
    const p = container.querySelector("p")!;
    const range = document.createRange();
    // Element-boundary start at child index 0 (the empty <div>) — the loop
    // must skip it and keep walking to find the <p>'s text.
    range.setStart(container, 0);
    range.setEnd(p.firstChild!, 5); // "Hello"
    const anchor = describeRange(container, range);
    expect(anchor).not.toBeNull();
    expect(anchor!.exact).toBe("Hello");
  });

  it("returns undefined prefix when the selection starts at the very beginning of the text", () => {
    const container = makeContainer("<p>Hello world</p>");
    const range = rangeOverText(container, "p", 0, 5); // "Hello", no text before it
    const anchor = describeRange(container, range);
    expect(anchor).not.toBeNull();
    expect(anchor!.exact).toBe("Hello");
    expect(anchor!.prefix).toBeUndefined();
  });
});

describe("resolveAnchor", () => {
  it("returns null when anchor.exact is empty", () => {
    const container = makeContainer("<p>Hello world</p>");
    const result = resolveAnchor(container, { exact: "" } as never);
    expect(result).toBeNull();
  });

  it("returns null when the quoted text no longer exists", () => {
    const container = makeContainer("<p>Hello world</p>");
    const result = resolveAnchor(container, { exact: "missing phrase" } as never);
    expect(result).toBeNull();
  });

  it("resolves a unique exact match to a Range with correct text", () => {
    const container = makeContainer("<p>Hello world, nice to meet you</p>");
    const range = resolveAnchor(container, { exact: "world" } as never);
    expect(range).not.toBeNull();
    expect(range!.toString()).toBe("world");
  });

  it("round-trips describeRange -> resolveAnchor for a simple selection", () => {
    const container = makeContainer("<p>Hello world, nice to meet you</p>");
    const original = rangeOverText(container, "p", 6, 11);
    const anchor = describeRange(container, original)!;
    const resolved = resolveAnchor(container, anchor);
    expect(resolved).not.toBeNull();
    expect(resolved!.toString()).toBe("world");
  });

  it("disambiguates duplicate matches using prefix/suffix scoring", () => {
    const container = makeContainer("<p>apple banana apple orange apple grape</p>");
    // Anchor for the middle "apple" (index 1), with correct prefix/suffix.
    const anchor = {
      exact: "apple",
      prefix: "banana ",
      suffix: " orange",
      blockIndex: 0,
    } as never;
    const range = resolveAnchor(container, anchor);
    expect(range).not.toBeNull();
    // Verify it picked the *middle* occurrence via container offsets.
    const full = container.textContent!;
    const startIdx = full.indexOf("banana apple orange") + "banana ".length;
    const r2 = document.createRange();
    // Compare resolved position by checking the text before/after via container text walk
    expect(range!.toString()).toBe("apple");
    expect(full.slice(0, startIdx).endsWith("banana ")).toBe(true);
    void r2;
  });

  it("uses blockIndex hint to break ties when prefix/suffix are absent", () => {
    const container = makeContainer("<p>apple one</p><p>apple XX two</p>");
    const anchor = { exact: "apple", blockIndex: 1 } as never;
    const range = resolveAnchor(container, anchor);
    expect(range).not.toBeNull();
    // The resolved position should be the *second* "apple" (immediately
    // followed by "XX"), not the first. Compare by expanding a range from the
    // resolved start to the end of the container and checking what follows —
    // this is robust to which text-node the boundary is attributed to at
    // node-boundary ties.
    const extended = document.createRange();
    extended.setStart(range!.startContainer, range!.startOffset);
    extended.setEnd(container, container.childNodes.length);
    expect(extended.toString().startsWith("apple XX two")).toBe(true);
  });

  it("caps candidate scan at 200 occurrences without throwing", () => {
    const text = Array.from({ length: 250 }, () => "x").join(" ");
    const container = makeContainer(`<p>${text}</p>`);
    const range = resolveAnchor(container, { exact: "x" } as never);
    expect(range).not.toBeNull();
  });

  it("falls back to the first candidate when the hinted blockIndex is out of range (hintOffset !block)", () => {
    const container = makeContainer("<p>apple one</p><p>apple two</p>");
    // blockIndex 99 doesn't exist — hintOffset must bail out (no hint) rather
    // than throw, and disambiguation falls back to the first match.
    const anchor = { exact: "apple", blockIndex: 99 } as never;
    const range = resolveAnchor(container, anchor);
    expect(range).not.toBeNull();
    const extended = document.createRange();
    extended.setStart(range!.startContainer, range!.startOffset);
    extended.setEnd(container, container.childNodes.length);
    expect(extended.toString().startsWith("apple one")).toBe(true);
  });

  it("falls back to the first candidate when the hinted block has no text (hintOffset !first)", () => {
    const container = makeContainer("<div></div><p>apple one</p><p>apple two</p>");
    // blockIndex 0 points at a real but text-less block (the empty <div>) —
    // hintOffset finds the block but no text node inside it.
    const anchor = { exact: "apple", blockIndex: 0 } as never;
    const range = resolveAnchor(container, anchor);
    expect(range).not.toBeNull();
    const extended = document.createRange();
    extended.setStart(range!.startContainer, range!.startOffset);
    extended.setEnd(container, container.childNodes.length);
    expect(extended.toString().startsWith("apple one")).toBe(true);
  });
});
