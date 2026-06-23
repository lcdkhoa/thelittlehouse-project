import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Course read helpers. The DB row is the source of truth for course structure;
 * reading bodies live in R2 (see lesson-content.ts). `passwordHash` is NEVER
 * returned — callers get a `hasPassword` boolean instead.
 *
 * The detail shape here is the AUTHORING view (owner/admin): full structure plus
 * gating config. The public/player read path with gating enforcement lands in
 * Phase 3.
 */

export const COURSE_CARD_SELECT = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  coverImage: true,
  category: true,
  tags: true,
  published: true,
  sortOrder: true,
  ownerId: true,
  createdAt: true,
  updatedAt: true,
} as const;

type CourseTree = Prisma.CourseGetPayload<{
  include: { modules: { include: { lessons: true; sections: true } } };
}>;

/**
 * Strip `passwordHash` from a module row, exposing only `hasPassword`. Works for
 * flat module rows and module-with-lessons alike; reused by the module routes.
 */
export function serializeModule<T extends { passwordHash: string | null }>(
  mod: T,
): Omit<T, "passwordHash"> & { hasPassword: boolean } {
  const { passwordHash, ...rest } = mod;
  return { ...rest, hasPassword: passwordHash != null };
}

function toSafeModule(mod: CourseTree["modules"][number]) {
  const { lessons, sections, ...flat } = mod;
  return {
    ...serializeModule(flat),
    // Flat lesson list (each carries `sectionId`); the editor groups by section.
    lessons: [...lessons].sort((a, b) => a.sortOrder - b.sortOrder),
    sections: [...sections].sort((a, b) => a.sortOrder - b.sortOrder),
  };
}

function toSafeCourse(course: CourseTree) {
  return {
    ...course,
    modules: [...course.modules].sort((a, b) => a.sortOrder - b.sortOrder).map(toSafeModule),
  };
}

export type SafeCourseDetail = ReturnType<typeof toSafeCourse>;

async function fetchCourseTree(where: Prisma.CourseWhereUniqueInput): Promise<CourseTree | null> {
  return prisma.course.findUnique({
    where,
    include: {
      modules: {
        orderBy: { sortOrder: "asc" },
        include: {
          lessons: { orderBy: { sortOrder: "asc" } },
          sections: { orderBy: { sortOrder: "asc" } },
        },
      },
    },
  });
}

export async function getCourseDetailById(id: string): Promise<SafeCourseDetail | null> {
  const course = await fetchCourseTree({ id });
  return course ? toSafeCourse(course) : null;
}

export async function getCourseDetailBySlug(slug: string): Promise<SafeCourseDetail | null> {
  const course = await fetchCourseTree({ slug });
  return course ? toSafeCourse(course) : null;
}
