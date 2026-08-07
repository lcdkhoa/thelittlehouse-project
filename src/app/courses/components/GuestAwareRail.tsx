"use client";

import { useSimulationSessionContext } from "@/contexts/SimulationSessionContext";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import PlayerRail from "./PlayerRail";

/**
 * Thin adapter (D-237, mở rộng D-349): với một phiên ephemeral — khách vào bằng
 * link HOẶC giáo viên đang mô phỏng — trạng thái hoàn thành lấy TỪ phiên, không
 * phải từ server. Người dùng thật đi thẳng qua, `PlayerRail` không đổi gì.
 *
 * Cố ý THAY THẾ chứ không phủ chồng: một giáo viên có thể đã có `LessonProgress`
 * cũ trên chính khóa của mình, và nút "Bắt đầu lại" phải xoá được dấu ✓ đó —
 * phủ chồng thì dấu cũ dính vĩnh viễn. Với khách thì hai cách tương đương vì
 * server không gửi tiến độ nào.
 */
export default function GuestAwareRail(props: React.ComponentProps<typeof PlayerRail>) {
  const session = useSimulationSessionContext();
  if (!session?.mode) return <PlayerRail {...props} />;

  const done = new Set(session.completedLessonIds);
  const markLesson = (l: PlayerLesson): PlayerLesson => ({
    ...l,
    status: done.has(l.id) ? "COMPLETED" : "NOT_STARTED",
  });
  const modules: PlayerModule[] = props.modules.map((m) => ({
    ...m,
    lessons: m.lessons.map(markLesson),
    groups: m.groups.map((g) => ({ ...g, lessons: g.lessons.map(markLesson) })),
  }));
  return <PlayerRail {...props} modules={modules} />;
}
