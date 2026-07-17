import "server-only";
import type { LessonType, Visibility } from "@prisma/client";
import { computeModuleLock, type ModuleLock } from "./module-gating";
import { prisma } from "./prisma";
import { effectiveTier } from "./subscription-core";

export interface CourseViewer {
  id: string;
  email: string;
  role: string;
}

/**
 * Whether `viewer` may VIEW a course, given its visibility + the viewer's
 * relationship to it. Single source of truth for course-level access; the
 * listing query in `courseListWhere` (get-course.ts) mirrors this rule.
 *   PUBLIC  → anyone
 *   DRAFT   → owner/admin only
 *   PRIVATE → owner/admin, an invited email, or an enrolled learner
 */
export function canViewCourse(
  course: { visibility: Visibility; ownerId: string | null },
  viewer: CourseViewer | null,
  rel: { invited: boolean; enrolled: boolean },
): boolean {
  const isOwnerOrAdmin = !!viewer && (viewer.role === "admin" || viewer.id === course.ownerId);
  if (isOwnerOrAdmin) return true;
  if (course.visibility === "PUBLIC") return true;
  if (course.visibility === "PRIVATE") return rel.invited || rel.enrolled;
  return false; // DRAFT
}

/**
 * Ownership lookups for course-tree write authorization. Modules and lessons
 * inherit their owner from the parent course; these helpers resolve that owner
 * so route handlers can pass `ownerId` to `requirePermission`. Return null when
 * the target does not exist (handler maps to 404).
 */

export async function getCourseOwner(
  courseId: string,
): Promise<{ courseId: string; ownerId: string | null; ownerTier: string } | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
  });
  return course
    ? {
        courseId: course.id,
        ownerId: course.ownerId,
        // See getLessonContext's ownerTier — course-scoped capabilities gate on
        // the owner's plan, not the acting author's (D-203).
        ownerTier: effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date()),
      }
    : null;
}

export async function getModuleContext(moduleId: string): Promise<{
  moduleId: string;
  courseId: string;
  ownerId: string | null;
  ownerTier: string;
} | null> {
  const mod = await prisma.module.findUnique({
    where: { id: moduleId },
    select: {
      id: true,
      courseId: true,
      course: { select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } } },
    },
  });
  return mod
    ? {
        moduleId: mod.id,
        courseId: mod.courseId,
        ownerId: mod.course.ownerId,
        ownerTier: effectiveTier(
          mod.course.owner?.tier,
          mod.course.owner?.tierExpiresAt,
          new Date(),
        ),
      }
    : null;
}

export async function getSectionContext(sectionId: string): Promise<{
  sectionId: string;
  moduleId: string;
  courseId: string;
  ownerId: string | null;
} | null> {
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    select: {
      id: true,
      moduleId: true,
      module: { select: { courseId: true, course: { select: { ownerId: true } } } },
    },
  });
  return section
    ? {
        sectionId: section.id,
        moduleId: section.moduleId,
        courseId: section.module.courseId,
        ownerId: section.module.course.ownerId,
      }
    : null;
}

export async function getLessonContext(lessonId: string): Promise<{
  lessonId: string;
  moduleId: string;
  courseId: string;
  ownerId: string | null;
  /**
   * The course OWNER's effective tier. Course-scoped authoring capabilities
   * (quiz media/chart/groups, rubrics, module locks) resolve on this, never on
   * the acting author's — an ACCEPTED co-teacher passes `requirePermission`, so
   * gating on the actor let a free co-teacher be blocked from editing content
   * the Ultra owner paid for, and an Ultra co-teacher add Ultra-only content to
   * a Premium owner's course (D-203, extending D-152).
   */
  ownerTier: string;
} | null> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      moduleId: true,
      module: {
        select: {
          courseId: true,
          course: {
            select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
          },
        },
      },
    },
  });
  return lesson
    ? {
        lessonId: lesson.id,
        moduleId: lesson.moduleId,
        courseId: lesson.module.courseId,
        ownerId: lesson.module.course.ownerId,
        ownerTier: effectiveTier(
          lesson.module.course.owner?.tier,
          lesson.module.course.owner?.tierExpiresAt,
          new Date(),
        ),
      }
    : null;
}

/**
 * Resolve course-level view access for a viewer in one query: visibility,
 * ownership, and the invite/enroll relationship. Returns null when the course
 * does not exist. Reused by the course/module/enroll/unlock gating checks so the
 * visibility + invite rule lives in exactly one place.
 *
 * `isOwnerOrAdmin` is the **privileged-teacher** flag: true for the course owner,
 * an admin, OR an accepted co-teacher (Phase 13b). Co-teachers are staff — they
 * bypass visibility/module gating and get the teacher-side views just like the
 * owner. The literal owner id is still returned as `ownerId` for gates that must
 * resolve on the owner's plan.
 */
export async function getCourseViewAccess(
  courseId: string,
  viewer: CourseViewer | null,
): Promise<{
  visibility: Visibility;
  ownerId: string | null;
  isOwnerOrAdmin: boolean;
  canView: boolean;
} | null> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      visibility: true,
      ownerId: true,
      invites: { where: { email: viewer?.email ?? "" }, select: { id: true } },
      enrollments: { where: { userId: viewer?.id ?? "" }, select: { id: true } },
      teachers: {
        where: { userId: viewer?.id ?? "", status: "ACCEPTED" },
        select: { id: true },
      },
    },
  });
  if (!course) return null;

  const isOwnerOrAdmin =
    (!!viewer && (viewer.role === "admin" || viewer.id === course.ownerId)) ||
    course.teachers.length > 0;
  const canView =
    isOwnerOrAdmin ||
    canViewCourse(course, viewer, {
      invited: course.invites.length > 0,
      enrolled: course.enrollments.length > 0,
    });
  return { visibility: course.visibility, ownerId: course.ownerId, isOwnerOrAdmin, canView };
}

/**
 * Resolve a lesson's access gate for a viewer: course visibility + invite/enroll
 * (→ `canView`), ownership, and the computed module lock (schedule + password +
 * unlock). Used by the content route and lesson GET to enforce gating
 * server-side. `canView` replaces the old `published` flag (Decision Log D-41).
 */
export async function getLessonGate(
  lessonId: string,
  user: CourseViewer | null,
): Promise<{
  courseId: string;
  ownerId: string | null;
  canView: boolean;
  isOwnerOrAdmin: boolean;
  lock: ModuleLock;
  type: LessonType;
  completionRule: string;
} | null> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      type: true,
      completionRule: true,
      module: {
        select: {
          passwordHash: true,
          availableFrom: true,
          availableUntil: true,
          courseId: true,
          course: {
            select: {
              visibility: true,
              ownerId: true,
              invites: { where: { email: user?.email ?? "" }, select: { id: true } },
              enrollments: { where: { userId: user?.id ?? "" }, select: { id: true } },
              teachers: {
                where: { userId: user?.id ?? "", status: "ACCEPTED" },
                select: { id: true },
              },
            },
          },
          unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
        },
      },
    },
  });
  if (!lesson) return null;

  const mod = lesson.module;
  // Privileged teacher = owner / admin / accepted co-teacher (Phase 13b).
  const isOwnerOrAdmin =
    (!!user && (user.role === "admin" || user.id === mod.course.ownerId)) ||
    mod.course.teachers.length > 0;
  const canView =
    isOwnerOrAdmin ||
    canViewCourse(mod.course, user, {
      invited: mod.course.invites.length > 0,
      enrolled: mod.course.enrollments.length > 0,
    });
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
    canView,
    isOwnerOrAdmin,
    lock,
    type: lesson.type,
    completionRule: lesson.completionRule,
  };
}
