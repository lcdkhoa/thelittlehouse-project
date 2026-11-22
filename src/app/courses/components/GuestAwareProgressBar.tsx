"use client";

import { useSimulationSessionContext } from "@/contexts/SimulationSessionContext";
import PlayerProgressBar from "./PlayerProgressBar";

// Same ordering the server uses in get-course-player.ts, so a simulation's breakdown
// rows read identically to a real learner's.
const TYPE_ORDER = ["READING", "VIDEO", "QUIZ", "DISCUSSION", "ASSIGNMENT"];

/**
 * Thin adapter (D-237, mở rộng D-349): tính lại completed / total / theo-loại
 * của thanh tiến độ TỪ phiên ephemeral (khách vào bằng link, hoặc giáo viên đang
 * mô phỏng). Người dùng thật đi thẳng qua. Xem `GuestAwareRail` để biết vì sao
 * phiên là nguồn sự thật chứ không phải lớp phủ.
 */
export default function GuestAwareProgressBar({
  lessonIndex,
  ...props
}: React.ComponentProps<typeof PlayerProgressBar> & {
  /** Every lesson's id + type in the course, for recomputing simulation aggregates. */
  lessonIndex: { id: string; type: string }[];
}) {
  const session = useSimulationSessionContext();
  if (!session?.mode) return <PlayerProgressBar {...props} />;

  const done = new Set(session.completedLessonIds);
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
