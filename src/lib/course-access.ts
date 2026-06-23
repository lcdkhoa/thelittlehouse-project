import "server-only";
import { computeModuleLock, type ModuleLock } from "./module-gating";
import { prisma } from "./prisma";

/**
 * Ownership lookups for course-tree write authorization. Modules and lessons
 * inherit their owner from the parent course; these helpers resolve that owner
 * so route handlers can pass `ownerId` to `requirePermission`. Return null when
 * the target does not exist (handler maps to 404).
 */

export async function getCourseOwner(
  courseId: string,
): Promise<{ courseId: string; ownerId: string | null } | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, ownerId: true },
  });
  return course ? { courseId: course.id, ownerId: course.ownerId } : null;
}

export async function getModuleContext(
  moduleId: string,
): Promise<{ moduleId: string; courseId: string; ownerId: string | null } | null> {
  const mod = await prisma.module.findUnique({
    where: { id: moduleId },
    select: { id: true, courseId: true, course: { select: { ownerId: true } } },
  });
  return mod ? { moduleId: mod.id, courseId: mod.courseId, ownerId: mod.course.ownerId } : null;
}

export async function getSectionContext(
  sectionId: string,
): Promise<{ sectionId: string; moduleId: string; ownerId: string | null } | null> {
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    select: { id: true, moduleId: true, module: { select: { course: { select: { ownerId: true } } } } },
  });
  return section
    ? { sectionId: section.id, moduleId: section.moduleId, ownerId: section.module.course.ownerId }
    : null;
}

export async function getLessonContext(lessonId: string): Promise<{
  lessonId: string;
  moduleId: string;
  courseId: string;
  ownerId: string | null;
} | null> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      moduleId: true,
      module: { select: { courseId: true, course: { select: { ownerId: true } } } },
    },
  });
  return lesson
    ? {
        lessonId: lesson.id,
        moduleId: lesson.moduleId,
        courseId: lesson.module.courseId,
        ownerId: lesson.module.course.ownerId,
      }
    : null;
}

/**
 * Resolve a lesson's access gate for a viewer: course publish state, ownership,
 * and the computed module lock (schedule + password + unlock). Used by the
 * content route and lesson GET to enforce gating server-side.
 */
export async function getLessonGate(
  lessonId: string,
  user: { id: string; role: string } | null,
): Promise<{
  courseId: string;
  ownerId: string | null;
  published: boolean;
  isOwnerOrAdmin: boolean;
  lock: ModuleLock;
} | null> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      module: {
        select: {
          passwordHash: true,
          availableFrom: true,
          availableUntil: true,
          courseId: true,
          course: { select: { published: true, ownerId: true } },
          unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
        },
      },
    },
  });
  if (!lesson) return null;

  const mod = lesson.module;
  const isOwnerOrAdmin = !!user && (user.role === "admin" || user.id === mod.course.ownerId);
  const lock = computeModuleLock({
    passwordHash: mod.passwordHash,
    availableFrom: mod.availableFrom,
    availableUntil: mod.availableUntil,
    isUnlocked: mod.unlocks.length > 0,
    isOwnerOrAdmin,
  });

  return {
    courseId: mod.courseId,
    ownerId: mod.course.ownerId,
    published: mod.course.published,
    isOwnerOrAdmin,
    lock,
  };
}
