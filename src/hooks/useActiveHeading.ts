"use client";

import { useEffect, useRef, useState } from "react";

// Distance from the top of the viewport where the reading band starts.
// Mirrors the `-90px` top offset in the observer's rootMargin below, so a
// non-intersecting entry's side of the band can be read straight off this
// one number instead of duplicating the magic value.
const BAND_TOP_PX = 90;

interface HeadingState {
  top: number;
  isIntersecting: boolean;
}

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
    const targets = ids.map((id) => document.getElementById(id)).filter((el) => el !== null);
    if (targets.length === 0) return;

    // IntersectionObserver only delivers entries whose intersection *changed*,
    // not every currently-intersecting target. Keep a running record of every
    // observed heading's last-known state so "topmost intersecting" is always
    // derived from the full picture, not just the latest batch — otherwise a
    // heading that leaves the band alone (a long section, a content gap,
    // scrolling back up) leaves activeId stuck on a heading no longer on
    // screen, and a lower heading entering alone can wrongly win over a
    // higher one that's still intersecting but simply wasn't touched in this
    // batch.
    const states = new Map<string, HeadingState>();

    observerRef.current?.disconnect();
    observerRef.current = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          states.set(entry.target.id, {
            top: entry.boundingClientRect.top,
            isIntersecting: entry.isIntersecting,
          });
        }

        let topmost: { id: string; top: number } | null = null;
        let lastPassed: { id: string; top: number } | null = null;
        for (const [id, state] of states) {
          if (state.isIntersecting) {
            if (topmost === null || state.top < topmost.top) topmost = { id, top: state.top };
            continue;
          }

          // Not intersecting: which edge of the band did it leave through?
          // `boundingClientRect.top` is the heading's live position, so this
          // is a geometry check, not an assumption about `ids` order.
          //
          // top < BAND_TOP_PX  → the heading scrolled off through the *top*
          //   of the band, i.e. the reader scrolled *down* past it. They are
          //   now reading that section's body, so it's the section they're
          //   "in" until something lower enters the band.
          // top >= BAND_TOP_PX → the heading hasn't reached the band's top
          //   edge (or the reader scrolled back *up* past it, moving it back
          //   down out of the band). Either way it's not a candidate — the
          //   *previous* heading (if any) is the one whose body we're in.
          //
          // Among headings passed this way, the one nearest the band (the
          // largest/least-negative top) is the most recently passed, i.e.
          // the section the reader is currently inside.
          if (state.top < BAND_TOP_PX) {
            if (lastPassed === null || state.top > lastPassed.top)
              lastPassed = { id, top: state.top };
          }
        }

        // Prefer a heading actually in the band. Otherwise fall back to the
        // nearest one the reader has scrolled past — keeping that section
        // highlighted through its whole body instead of clearing between
        // headings. Only clear when neither exists: the reader hasn't
        // reached any heading yet (above the first one).
        setActiveId(topmost?.id ?? lastPassed?.id ?? "");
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
