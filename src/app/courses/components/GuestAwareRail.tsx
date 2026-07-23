"use client";

import { useGuestSessionContext } from "@/contexts/GuestSessionContext";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import PlayerRail from "./PlayerRail";

/**
 * Thin adapter (D-237): for a share-link guest it overlays the localStorage
 * completion set onto the server module tree (which has no DB progress for a
 * guest) so the rail shows ✓ + module %. For a real user it passes straight
 * through, leaving `PlayerRail` untouched.
 */
export default function GuestAwareRail(props: React.ComponentProps<typeof PlayerRail>) {
  const guest = useGuestSessionContext();
  if (!guest?.isGuest) return <PlayerRail {...props} />;

  const done = new Set(guest.completedLessonIds);
  const markLesson = (l: PlayerLesson): PlayerLesson =>
    done.has(l.id) ? { ...l, status: "COMPLETED" } : l;
  const modules: PlayerModule[] = props.modules.map((m) => ({
    ...m,
    lessons: m.lessons.map(markLesson),
    groups: m.groups.map((g) => ({ ...g, lessons: g.lessons.map(markLesson) })),
  }));
  return <PlayerRail {...props} modules={modules} />;
}
