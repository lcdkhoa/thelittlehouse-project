"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { CourseSettings } from "@/lib/course-settings";

interface CourseSettingsCtx {
  settings: CourseSettings;
  update: (patch: Partial<CourseSettings>) => void;
  /** The course default to restore on "Reset" (inherited from the author). */
  resetDefaults: CourseSettings;
}

const Ctx = createContext<CourseSettingsCtx | null>(null);

/**
 * Holds the learner's per-course viewing settings. Updates apply locally
 * (instant preview) and persist to the account (PUT, fire-and-forget). Seeded
 * with the server-loaded values so SSR and first render agree.
 */
export function CourseSettingsProvider({
  courseId,
  initial,
  resetDefaults,
  isGuest = false,
  children,
}: {
  courseId: string;
  initial: CourseSettings;
  resetDefaults: CourseSettings;
  isGuest?: boolean;
  children: React.ReactNode;
}) {
  const [settings, setSettings] = useState<CourseSettings>(initial);

  // Khách (D-443 #15): đọc cài đặt từ localStorage, không gọi server
  useEffect(() => {
    if (!isGuest) return;
    try {
      const raw = localStorage.getItem(`guest-settings:${courseId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        setSettings((prev) => ({ ...prev, ...parsed }));
      }
    } catch {
      /* ignore */
    }
  }, [courseId, isGuest]);

  const update = useCallback(
    (patch: Partial<CourseSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (isGuest) {
          try {
            localStorage.setItem(`guest-settings:${courseId}`, JSON.stringify(next));
          } catch {
            /* ignore */
          }
        }
        return next;
      });
      if (isGuest) return;
      void fetch(`/api/courses/${courseId}/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => {
        /* best-effort; local state already updated */
      });
    },
    [courseId, isGuest],
  );

  return <Ctx.Provider value={{ settings, update, resetDefaults }}>{children}</Ctx.Provider>;
}

export function useCourseSettings(): CourseSettingsCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCourseSettings must be used within CourseSettingsProvider");
  return ctx;
}
