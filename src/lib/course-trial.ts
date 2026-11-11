import "server-only";
import { cache } from "react";
import type { Visibility } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { computeAccessLock, lessonLockTiers } from "@/lib/module-gating";
import { NO_OVERRIDES } from "@/lib/class-schedule-core";

type LockCols = {
  passwordHash: string | null;
  availableFrom: Date | null;
  availableUntil: Date | null;
};

export interface TrialCourseShape {
  visibility: Visibility;
  modules: Array<
    { id: string; sortOrder: number } & LockCols & {
        sections: Array<{ id: string; sortOrder: number } & LockCols>;
        lessons: Array<{ id: string; sortOrder: number; sectionId: string | null } & LockCols>;
      }
  >;
}

function bySortOrder(a: { sortOrder: number }, b: { sortOrder: number }): number {
  return a.sortOrder - b.sortOrder;
}

function firstLessonOfModule(mod: TrialCourseShape["modules"][number]): {
  lesson: TrialCourseShape["modules"][number]["lessons"][number];
  section: TrialCourseShape["modules"][number]["sections"][number] | null;
} | null {
  const ungrouped = mod.lessons.filter((lesson) => lesson.sectionId === null).sort(bySortOrder);
  if (ungrouped.length > 0) {
    return { lesson: ungrouped[0], section: null };
  }

  const sections = [...mod.sections].sort(bySortOrder);
  for (const section of sections) {
    const lessons = mod.lessons
      .filter((lesson) => lesson.sectionId === section.id)
      .sort(bySortOrder);
    if (lessons.length > 0) {
      return { lesson: lessons[0], section };
    }
  }

  return null;
}

/**
 * Một hàm server duy nhất quyết định bài học thử; trang và mọi API đều gọi hàm này,
 * không nơi nào tự tính lại.
 */
export function pickTrialLessonId(course: TrialCourseShape, now: Date): string | null {
  if (course.visibility !== "PUBLIC") return null;

  const modules = [...course.modules].sort(bySortOrder);
  for (const mod of modules) {
    const first = firstLessonOfModule(mod);
    if (!first) continue;

    const lock = computeAccessLock({
      tiers: lessonLockTiers(
        { module: mod, section: first.section, lesson: first.lesson },
        NO_OVERRIDES,
      ),
      unlockedIds: new Set<string>(),
      isOwnerOrAdmin: false,
      now,
    });
    return lock.locked ? null : first.lesson.id;
  }

  return null;
}

async function fetchTrialLesson(
  where: { id: string } | { slug: string },
  now: Date,
): Promise<{ courseId: string; slug: string; lessonId: string } | null> {
  const course = await prisma.course.findUnique({
    where,
    select: {
      id: true,
      slug: true,
      visibility: true,
      modules: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          sortOrder: true,
          passwordHash: true,
          availableFrom: true,
          availableUntil: true,
          sections: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              sortOrder: true,
              passwordHash: true,
              availableFrom: true,
              availableUntil: true,
            },
          },
          lessons: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              sortOrder: true,
              sectionId: true,
              passwordHash: true,
              availableFrom: true,
              availableUntil: true,
            },
          },
        },
      },
    },
  });

  if (!course) return null;
  const lessonId = pickTrialLessonId(course, now);
  if (!lessonId) return null;

  return { courseId: course.id, slug: course.slug, lessonId };
}

const getTrialLessonCached = cache(
  async (
    keyType: "id" | "slug",
    keyVal: string,
  ): Promise<{ courseId: string; slug: string; lessonId: string } | null> => {
    const where = keyType === "id" ? { id: keyVal } : { slug: keyVal };
    return fetchTrialLesson(where, new Date());
  },
);

/**
 * Một hàm server duy nhất quyết định bài học thử; trang và mọi API đều gọi hàm này,
 * không nơi nào tự tính lại. Bọc React `cache()` theo khoá id/slug để trong một
 * request (layout, page, attachments, lesson-gate) chỉ truy vấn DB một lần (D-444 M4).
 */
export async function getTrialLesson(
  where: { id: string } | { slug: string },
  now?: Date,
): Promise<{ courseId: string; slug: string; lessonId: string } | null> {
  if (now !== undefined) {
    return fetchTrialLesson(where, now);
  }
  const keyType = "id" in where ? "id" : "slug";
  const keyVal = "id" in where ? where.id : where.slug;
  return getTrialLessonCached(keyType, keyVal);
}
