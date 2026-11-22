import "server-only";
import {
  CLASS_OVERRIDE_SELECT,
  collectOverrides,
  NO_OVERRIDES,
  type ClassOverride,
  type ClassOverrideMap,
} from "@/lib/class-schedule-core";
import type { LockScope } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";

/**
 * Override rows of the MANAGED class `userId` is enrolled in. A learner is in at most
 * one class per course (`Enrollment @@unique([userId, courseId])`), so this matches at
 * most one class once the target narrows it to a course.
 */
export function viewerOverrideWhere(userId: string | null) {
  return {
    class: { kind: "MANAGED" as const, enrollments: { some: { userId: userId ?? "" } } },
  };
}

/** Staff and unenrolled viewers always see the course schedule (spec §4.2). */
export async function loadViewerOverrides(
  userId: string | null,
  courseId: string,
  opts: { isStaff: boolean },
): Promise<ClassOverrideMap> {
  if (!userId || opts.isStaff) return NO_OVERRIDES;
  const rows = await prisma.classScheduleOverride.findMany({
    where: { class: { courseId, kind: "MANAGED", enrollments: { some: { userId } } } },
    select: CLASS_OVERRIDE_SELECT,
  });
  return collectOverrides(rows);
}

export async function loadClassOverrides(classId: string): Promise<ClassOverrideMap> {
  const rows = await prisma.classScheduleOverride.findMany({
    where: { classId },
    select: CLASS_OVERRIDE_SELECT,
  });
  return collectOverrides(rows);
}

export async function loadViewerTargetOverride(
  userId: string,
  scope: LockScope,
  targetId: string,
): Promise<ClassOverride | null> {
  const column =
    scope === "module"
      ? { moduleId: targetId }
      : scope === "section"
        ? { sectionId: targetId }
        : { lessonId: targetId };
  return prisma.classScheduleOverride.findFirst({
    where: { ...column, ...viewerOverrideWhere(userId) },
    select: CLASS_OVERRIDE_SELECT,
  });
}
