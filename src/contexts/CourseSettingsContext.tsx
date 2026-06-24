"use client";

import { createContext, useCallback, useContext, useState } from "react";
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
  children,
}: {
  courseId: string;
  initial: CourseSettings;
  resetDefaults: CourseSettings;
  children: React.ReactNode;
}) {
  const [settings, setSettings] = useState<CourseSettings>(initial);

  const update = useCallback(
    (patch: Partial<CourseSettings>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
      void fetch(`/api/courses/${courseId}/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => {
        /* best-effort; local state already updated */
      });
    },
    [courseId],
  );

  return (
    <Ctx.Provider value={{ settings, update, resetDefaults }}>{children}</Ctx.Provider>
  );
}

export function useCourseSettings(): CourseSettingsCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCourseSettings must be used within CourseSettingsProvider");
  return ctx;
}
