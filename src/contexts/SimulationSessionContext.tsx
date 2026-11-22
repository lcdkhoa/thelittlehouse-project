"use client";

import { createContext, useContext } from "react";
import { type SimulationMode, useSimulationSession } from "@/hooks/useSimulationSession";

/**
 * Phiên học ephemeral ở cấp TRÌNH PHÁT (D-237, D-349).
 *
 * Chỉ còn chế độ "simulate" cho giáo viên mô phỏng (D-349).
 */
export type SimulationSessionValue = ReturnType<typeof useSimulationSession> & {
  /** `"simulate"` = giáo viên mô phỏng; null = người dùng thật. */
  mode: SimulationMode | null;
  /** Tiện ích giữ tương thích cho các consumer còn lại (luôn false). */
  isGuest?: boolean;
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
  const session = useSimulationSession(courseId, mode ?? "simulate");
  return (
    <SimulationSessionContext.Provider value={{ ...session, mode, isGuest: false }}>
      {children}
    </SimulationSessionContext.Provider>
  );
}

export function useSimulationSessionContext(): SimulationSessionValue | null {
  return useContext(SimulationSessionContext);
}
