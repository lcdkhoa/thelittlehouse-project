"use client";

import { useEffect, useRef, useState } from "react";

interface HeadingState {
  top: number;
  isIntersecting: boolean;
}

/**
 * The id of the heading the reader is currently on — the topmost of the
 * headings intersecting the viewport band just under the sticky header.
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
        for (const [id, state] of states) {
          if (!state.isIntersecting) continue;
          if (topmost === null || state.top < topmost.top) topmost = { id, top: state.top };
        }

        // Nothing is currently intersecting the reading band — above the first
        // heading, past the last one, or in a gap between two headings neither
        // of which is near the band. Clear rather than keep pointing at a
        // heading that has scrolled out of view: a wrong highlight misleads
        // the reader about where they are, while briefly having none is
        // honest and self-corrects the moment the next heading enters.
        setActiveId(topmost?.id ?? "");
      },
      { rootMargin: "-90px 0px -60% 0px", threshold: 0 },
    );

    targets.forEach((target) => observerRef.current?.observe(target));
    return () => observerRef.current?.disconnect();
    // `key` stands in for `ids` so a new array with the same contents doesn't re-observe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return activeId;
}
