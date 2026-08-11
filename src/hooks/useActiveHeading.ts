"use client";

import { useEffect, useRef, useState } from "react";

// Distance from the top of the viewport where the reading band starts.
const BAND_TOP_PX = 120;

type HeadingStatus = "in" | "passed" | "unreached";

/**
 * The id of the heading section the reader is currently on.
 */
export function useActiveHeading(ids: string[]): string {
  const [activeId, setActiveId] = useState(() => {
    if (typeof window !== "undefined" && window.location.hash) {
      return decodeURIComponent(window.location.hash.replace(/^#/, ""));
    }
    return "";
  });
  const observerRef = useRef<IntersectionObserver | null>(null);
  const key = ids.join("|");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash) {
      const initialHash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      if (ids.some((id) => id === initialHash || decodeURIComponent(id) === initialHash)) {
        setActiveId(initialHash);
      }
    }

    const handleHashChange = () => {
      if (window.location.hash) {
        const currentHash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
        if (ids.some((id) => id === currentHash || decodeURIComponent(id) === currentHash)) {
          setActiveId(currentHash);
        }
      }
    };

    window.addEventListener("hashchange", handleHashChange);

    const targets = ids
      .map((id) => document.getElementById(id) || document.getElementById(decodeURIComponent(id)))
      .filter((el): el is HTMLElement => el !== null);

    if (targets.length === 0) {
      return () => window.removeEventListener("hashchange", handleHashChange);
    }

    const orderedIds = targets
      .slice()
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map((el) => el.id);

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

        let inBand: string | null = null;
        let lastPassed: string | null = null;
        for (const id of orderedIds) {
          const s = status.get(id);
          if (s === "in" && inBand === null) inBand = id;
          if (s === "passed") lastPassed = id;
        }

        const nextActive = inBand ?? lastPassed ?? "";
        setActiveId(nextActive);
      },
      { rootMargin: `-${BAND_TOP_PX}px 0px -50% 0px`, threshold: 0 },
    );

    targets.forEach((target) => observerRef.current?.observe(target));
    return () => {
      observerRef.current?.disconnect();
      window.removeEventListener("hashchange", handleHashChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return activeId;
}
