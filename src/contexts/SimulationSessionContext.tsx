"use client";

import { createContext, useContext } from "react";
import { type SimulationMode, useSimulationSession } from "@/hooks/useSimulationSession";

/**
 * Phiên học ephemeral ở cấp TRÌNH PHÁT (D-233 / D-237, mở rộng cho D-349).
 *
 * Nâng danh tính + tiến độ localStorage RA KHỎI `LessonPane` (component này
 * remount mỗi lần đổi `?lesson=`) lên một provider bọc cả trình phát đã sửa hai
 * bug cùng lúc:
 *   1. cổng nhập tên của khách remount theo mỗi lần điều hướng — mở/đóng modal
 *      MUI liên tục làm khoá scroll ("bài kế tiếp bị đơ");
 *   2. tiến độ chỉ nằm trong LessonPane nên thanh rail + thanh tiến độ (đọc dữ
 *      liệu server = 0 với khách) không bao giờ phản ánh nó.
 *
 * D-349 dùng lại NGUYÊN khung này cho chế độ mô phỏng học sinh: chỉ thêm một
 * `mode`. Cố ý KHÔNG dựng đường code thứ ba — hai đường ephemeral song song đã
 * từng là nguồn của D-213.
 */
export type SimulationSessionValue = ReturnType<typeof useSimulationSession> & {
  /** `"guest"` = khách vào bằng link chia sẻ; `"trial"` = khách học thử; `"simulate"` = giáo viên mô phỏng; null = người dùng thật. */
  mode: SimulationMode | null;
  /** Tiện ích giữ nguyên nghĩa cũ cho các nơi chỉ quan tâm tới khách. */
  isGuest: boolean;
};

const SimulationSessionContext = createContext<SimulationSessionValue | null>(null);

export function SimulationSessionProvider({
  courseId,
  mode,
  children,
}: {
  courseId: string;
  mode: SimulationMode | null;
  children: React.ReactNode;
}) {
  // `mode ?? "guest"` để số lượng hook KHÔNG đổi giữa các lần render — người
  // dùng thật vẫn dựng phiên, chỉ là không ai đọc tới (mode = null).
  const session = useSimulationSession(courseId, mode ?? "guest");
  return (
    <SimulationSessionContext.Provider
      value={{ ...session, mode, isGuest: mode === "guest" || mode === "trial" }}
    >
      {children}
    </SimulationSessionContext.Provider>
  );
}

/**
 * Đọc phiên ephemeral. Trả null khi render ngoài provider (vd. unit test mount
 * riêng một consumer) để nơi gọi no-op an toàn; bên trong trình phát thì luôn
 * có. Consumer phải coi null, hoặc `mode === null`, là "người dùng thật — dùng
 * dữ liệu server".
 */
export function useSimulationSessionContext(): SimulationSessionValue | null {
  return useContext(SimulationSessionContext);
}
