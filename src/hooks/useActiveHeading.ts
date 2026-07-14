"use client";

import { useEffect, useRef, useState } from "react";

// Distance from the top of the viewport where the reading band starts.
// Mirrors the `-90px` top offset in the observer's rootMargin below, so a
// non-intersecting entry's side of the band can be read straight off this
// one number instead of duplicating the magic value.
const BAND_TOP_PX = 90;

// A heading's status, derived only from its *own* latest IntersectionObserver
// entry (never from another heading's entry, and never from an older entry
// of its own):
//   "in"        — currently intersecting the reading band.
//   "passed"    — left the band through the *top* (reader scrolled down past
//                 it; they're now in that section's body).
//   "unreached" — hasn't reached the band yet, or left through the *bottom*
//                 (reader scrolled back up past it). Not a candidate.
type HeadingStatus = "in" | "passed" | "unreached";

/**
 * The id of the heading section the reader is currently on.
 *
 * While a heading intersects the reading band, it wins (topmost, if several).
 * Once it scrolls out through the *top* of the band, the reader is now in
 * that section's body — with long sections and full-width screenshots,
 * nothing may intersect the ~250px band for most of the time spent reading a
 * section, so the heading must stay active rather than blink off. It only
 * clears once the reader scrolls back above the very first heading.
 *
 * Shared by the help rail and the table of contents so both highlight the same
 * section from a single IntersectionObserver.
 */
export function useActiveHeading(ids: string[]): string {
  const [activeId, setActiveId] = useState("");
  const observerRef = useRef<IntersectionObserver | null>(null);
  const key = ids.join("|");

  useEffect(() => {
    const targets = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (targets.length === 0) return;

    // "Which heading is topmost/last-passed" must be decided by *document
    // order*, not by comparing `boundingClientRect.top` across headings.
    // A rect is a snapshot of where a heading was at the instant its
    // intersection state last changed — it never updates again while the
    // reader keeps scrolling. Two headings' rects were captured at two
    // different scroll positions (possibly batches apart), so comparing them
    // compares unrelated measurements: a heading that happens to overshoot
    // the band edge by more (e.g. because the reader was scrolling faster at
    // that instant) can end up with a "further past" rect than a heading
    // that was actually passed later. Document order has no such staleness
    // problem — a heading's position in the DOM is fixed for the life of the
    // article, so it can always answer "which of these came first/last on
    // the page" correctly, regardless of when each one's rect was captured.
    // `ids` itself isn't trusted to be in document order (callers may pass
    // it any way they like), so order is derived straight from the DOM.
    const orderedIds = targets
      .slice()
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map((el) => el.id);

    // Per-heading status, updated from each callback batch using only that
    // entry's own fresh `isIntersecting`/`boundingClientRect` — legitimate
    // because those two fields describe that single entry at the moment it
    // was delivered. What's never done is comparing one heading's stored
    // status/rect against another's: only document order (`orderedIds`)
    // combines statuses across headings.
    const status = new Map<string, HeadingStatus>(orderedIds.map((id) => [id, "unreached"]));

    observerRef.current?.disconnect();
    observerRef.current = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).id;
          if (entry.isIntersecting) {
            status.set(id, "in");
          } else if (entry.boundingClientRect.top < BAND_TOP_PX) {
            status.set(id, "passed");
          } else {
            status.set(id, "unreached");
          }
        }

        // Earliest-in-document-order heading currently in the band wins.
        let inBand: string | null = null;
        // Last-in-document-order passed heading — the section nearest the
        // band the reader has scrolled through, i.e. the one they're inside.
        let lastPassed: string | null = null;
        for (const id of orderedIds) {
          const s = status.get(id);
          if (s === "in" && inBand === null) inBand = id;
          if (s === "passed") lastPassed = id;
        }

        // Prefer a heading actually in the band. Otherwise fall back to the
        // nearest one (in document order) the reader has scrolled past —
        // keeping that section highlighted through its whole body instead of
        // clearing between headings. Only clear when neither exists: the
        // reader hasn't reached any heading yet (above the first one).
        setActiveId(inBand ?? lastPassed ?? "");
      },
      { rootMargin: `-${BAND_TOP_PX}px 0px -60% 0px`, threshold: 0 },
    );

    targets.forEach((target) => observerRef.current?.observe(target));
    return () => observerRef.current?.disconnect();
    // `key` stands in for `ids` so a new array with the same contents doesn't re-observe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return activeId;
}
