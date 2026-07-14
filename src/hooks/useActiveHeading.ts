"use client";

import { useEffect, useRef, useState } from "react";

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

    observerRef.current?.disconnect();
    observerRef.current = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActiveId(visible[0].target.id);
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
