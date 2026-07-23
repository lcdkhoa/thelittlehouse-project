"use client";

import { createContext, useContext } from "react";
import { useGuestSession } from "@/hooks/useGuestSession";

/**
 * Player-level guest session (D-233 / D-237). Lifting the guest's identity +
 * localStorage progress OUT of the per-lesson `LessonPane` (which remounts on
 * every `?lesson=` change) into one provider around the whole player fixes two
 * bugs at once:
 *   1. the entry gate re-mounted on each navigation — a rapid MUI-modal
 *      open/close that left the page scroll-locked ("frozen" next lesson);
 *   2. progress lived only inside LessonPane, so the rail + top progress bar
 *      (fed server data = 0 for a guest) never reflected it.
 * Now the rail, progress bar and pane all read the same live session here.
 */
export type GuestSessionValue = ReturnType<typeof useGuestSession> & {
  /** True only for an anonymous share-link guest — false for real users. */
  isGuest: boolean;
};

const GuestSessionContext = createContext<GuestSessionValue | null>(null);

export function GuestSessionProvider({
  courseId,
  isGuest,
  children,
}: {
  courseId: string;
  isGuest: boolean;
  children: React.ReactNode;
}) {
  const session = useGuestSession(courseId);
  return (
    <GuestSessionContext.Provider value={{ ...session, isGuest }}>
      {children}
    </GuestSessionContext.Provider>
  );
}

/**
 * Read the guest session. Returns null when rendered outside a provider (e.g.
 * unit tests that mount a consumer alone) so callers can no-op safely; inside
 * the player it is always present. Consumers should treat a null return, or
 * `isGuest === false`, as "not a guest — use the server-rendered data".
 */
export function useGuestSessionContext(): GuestSessionValue | null {
  return useContext(GuestSessionContext);
}
