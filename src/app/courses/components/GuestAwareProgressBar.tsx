"use client";

import { useGuestSessionContext } from "@/contexts/GuestSessionContext";
import PlayerProgressBar from "./PlayerProgressBar";

// Same ordering the server uses in get-course-player.ts, so a guest's breakdown
// rows read identically to a real learner's.
const TYPE_ORDER = ["READING", "VIDEO", "QUIZ", "DISCUSSION", "ASSIGNMENT"];

/**
 * Thin adapter (D-237): recomputes the top progress pill's completed / total /
 * by-type from the guest's localStorage completion set (the server sends 0 for a
 * guest). Real users pass through untouched.
 */
export default function GuestAwareProgressBar({
  lessonIndex,
  ...props
}: React.ComponentProps<typeof PlayerProgressBar> & {
  /** Every lesson's id + type in the course, for recomputing guest aggregates. */
  lessonIndex: { id: string; type: string }[];
}) {
  const guest = useGuestSessionContext();
  if (!guest?.isGuest) return <PlayerProgressBar {...props} />;

  const done = new Set(guest.completedLessonIds);
  const total = lessonIndex.length;
  const completed = lessonIndex.filter((l) => done.has(l.id)).length;

  const byTypeMap = new Map<string, { total: number; completed: number }>();
  for (const l of lessonIndex) {
    const tc = byTypeMap.get(l.type) ?? { total: 0, completed: 0 };
    tc.total += 1;
    if (done.has(l.id)) tc.completed += 1;
    byTypeMap.set(l.type, tc);
  }
  const byType = TYPE_ORDER.filter((ty) => byTypeMap.has(ty)).map((ty) => ({
    type: ty,
    ...byTypeMap.get(ty)!,
  }));

  return <PlayerProgressBar {...props} completed={completed} total={total} byType={byType} />;
}
