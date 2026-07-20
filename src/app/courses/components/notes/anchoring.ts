import type { NoteAnchor } from "@/lib/validation";

/**
 * Text-quote anchoring over the rendered lesson body (D-145).
 *
 * The reading content is server-rendered ProseMirror JSON with no stable node
 * ids, so highlights are stored as W3C-style text-quote selectors
 * ({ exact, prefix, suffix, blockIndex }) and re-resolved against the DOM on
 * every visit. Pure DOM helpers — no React.
 */

const PREFIX_LEN = 64;
const SUFFIX_LEN = 64;
export const MAX_EXACT_LEN = 1000;

/** Flattened text of `container` plus a map from string offsets to text nodes. */
interface TextIndex {
  text: string;
  nodes: { node: Text; start: number; end: number }[];
}

function buildTextIndex(container: HTMLElement): TextIndex {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const nodes: TextIndex["nodes"] = [];
  let text = "";
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    nodes.push({ node: t, start: text.length, end: text.length + t.data.length });
    text += t.data;
  }
  return { text, nodes };
}

/** Map a string offset back to a (text node, local offset) DOM position. */
function positionAt(index: TextIndex, offset: number): { node: Text; offset: number } | null {
  for (const e of index.nodes) {
    if (offset >= e.start && offset <= e.end) return { node: e.node, offset: offset - e.start };
  }
  /* v8 ignore next -- unreachable: both call sites in resolveAnchor pass an
     offset produced by String.indexOf against this same index's flattened
     text, and index.nodes covers [0, text.length] contiguously, so some
     node's [start,end] always contains it. */
  return null;
}

/** String offset of a DOM position inside the index (null if outside). */
function offsetOf(index: TextIndex, node: Node, nodeOffset: number): number | null {
  // Selections may land on element nodes; normalize to the text-node level by
  // walking to the child boundary.
  if (node.nodeType === Node.TEXT_NODE) {
    const e = index.nodes.find((x) => x.node === node);
    /* v8 ignore next -- unreachable: describeRange's container.contains()
       guard means any text-node startContainer/endContainer reaching here is
       always a descendant of `container`, so buildTextIndex's walk over the
       same container always indexed it. */
    return e ? e.start + nodeOffset : null;
  }
  // Element position: resolve to the start of the nodeOffset-th child's first
  // text node (or the end of the container's text when past the last child).
  const el = node as Element;
  for (let i = nodeOffset; i < el.childNodes.length; i++) {
    const w = document.createTreeWalker(el.childNodes[i], NodeFilter.SHOW_TEXT);
    const first = w.nextNode() as Text | null;
    if (first) {
      const e = index.nodes.find((x) => x.node === first);
      /* v8 ignore next -- unreachable: `first` is a text descendant of
         `container` (found via a walker rooted at one of container's own
         childNodes), so it is always present in buildTextIndex's index. */
      if (e) return e.start;
    }
  }
  // Past the last text content of this element: use the end of its last text node.
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  for (let t = w.nextNode(); t; t = w.nextNode()) last = t as Text;
  if (last) {
    const e = index.nodes.find((x) => x.node === last);
    /* v8 ignore next -- unreachable: `last` is a text descendant of `el`
       (itself a descendant of `container`), so it is always present in
       buildTextIndex's index built over the same container. */
    if (e) return e.end;
  }
  return null;
}

/** Index of the top-level block of `container` that contains `node`. */
function blockIndexOf(container: HTMLElement, node: Node): number | undefined {
  let cur: Node | null = node;
  while (cur && cur.parentNode !== container) cur = cur.parentNode;
  if (!cur) return undefined;
  const idx = Array.prototype.indexOf.call(container.childNodes, cur);
  /* v8 ignore next -- unreachable: the while loop above only exits with a
     non-null `cur` when `cur.parentNode === container`, which guarantees
     `cur` is one of container.childNodes, so idx is always >= 0. */
  return idx >= 0 ? idx : undefined;
}

/**
 * Describe a user Selection range as a text-quote anchor. Returns null when the
 * range is empty, outside the container, or longer than MAX_EXACT_LEN.
 */
export function describeRange(container: HTMLElement, range: Range): NoteAnchor | null {
  if (range.collapsed) return null;
  if (!container.contains(range.commonAncestorContainer)) return null;

  const index = buildTextIndex(container);
  const start = offsetOf(index, range.startContainer, range.startOffset);
  const end = offsetOf(index, range.endContainer, range.endOffset);
  if (start == null || end == null || end <= start) return null;

  const exact = index.text.slice(start, end);
  if (!exact.trim() || exact.length > MAX_EXACT_LEN) return null;

  return {
    exact,
    prefix: index.text.slice(Math.max(0, start - PREFIX_LEN), start) || undefined,
    suffix: index.text.slice(end, end + SUFFIX_LEN) || undefined,
    blockIndex: blockIndexOf(container, range.startContainer),
  };
}

/**
 * Re-resolve a stored anchor to a live DOM Range. Strategy: find every
 * occurrence of `exact`; score candidates by prefix/suffix agreement, breaking
 * ties with proximity to the hinted block. Returns null when the quote no
 * longer exists (orphaned — the content changed).
 */
export function resolveAnchor(container: HTMLElement, anchor: NoteAnchor): Range | null {
  const index = buildTextIndex(container);
  const { text } = index;
  if (!anchor.exact) return null;

  // Preferred: full prefix+exact+suffix match.
  const candidates: number[] = [];
  for (let i = text.indexOf(anchor.exact); i !== -1; i = text.indexOf(anchor.exact, i + 1)) {
    candidates.push(i);
    if (candidates.length > 200) break; // pathological content — give up on extras
  }
  if (candidates.length === 0) return null;

  let best = candidates[0];
  if (candidates.length > 1) {
    const hintPos = hintOffset(container, index, anchor.blockIndex);
    let bestScore = -Infinity;
    for (const pos of candidates) {
      let score = 0;
      if (
        anchor.prefix &&
        text.slice(Math.max(0, pos - anchor.prefix.length), pos) === anchor.prefix
      )
        score += 2;
      if (anchor.suffix && text.startsWith(anchor.suffix, pos + anchor.exact.length)) score += 2;
      if (hintPos != null) score -= Math.abs(pos - hintPos) / Math.max(text.length, 1);
      if (score > bestScore) {
        bestScore = score;
        best = pos;
      }
    }
  }

  const startPos = positionAt(index, best);
  const endPos = positionAt(index, best + anchor.exact.length);
  /* v8 ignore next -- unreachable: positionAt cannot return null for `best`
     (found via indexOf) or `best + anchor.exact.length` (indexOf guarantees
     the match fits in the text) — see positionAt's own ignore comment. */
  if (!startPos || !endPos) return null;

  const range = document.createRange();
  range.setStart(startPos.node, startPos.offset);
  range.setEnd(endPos.node, endPos.offset);
  return range;
}

/** Approximate string offset where the hinted top-level block starts. */
function hintOffset(
  container: HTMLElement,
  index: TextIndex,
  blockIndex: number | undefined,
): number | null {
  if (blockIndex == null) return null;
  const block = container.childNodes[blockIndex];
  if (!block) return null;
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const first = w.nextNode() as Text | null;
  if (!first) return null;
  const e = index.nodes.find((x) => x.node === first);
  /* v8 ignore next -- unreachable: `first` is a text descendant of `block`,
     which is one of container's own childNodes, so buildTextIndex's walk over
     the same container always indexed it. */
  return e ? e.start : null;
}
