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

/**
 * `where` filter for listing courses a viewer is allowed to see (cards/index).
 * Mirrors the view-access rule in course-access.ts but expressed as a Prisma
 * query so listing stays a single round-trip. Used by /courses, /api/courses and
 * anywhere else that lists courses for a viewer.
 *   admin  → everything
 *   anon   → PUBLIC only
 *   user   → PUBLIC, owned (any visibility), enrolled, or PRIVATE-and-invited
 */
export function courseListWhere(
  user: { id: string; email: string; role: string } | null,
): Prisma.CourseWhereInput {
  if (user?.role === "admin") return {};
  if (!user) return { visibility: "PUBLIC" };
  return {
    OR: [
      { visibility: "PUBLIC" },
      { ownerId: user.id },
      { enrollments: { some: { userId: user.id } } },
      { visibility: "PRIVATE", invites: { some: { email: user.email } } },
    ],
  };
}

export const COURSE_CARD_SELECT = {
  id: true,
  slug: true,
  title: true,
  excerpt: true,
  coverImage: true,
  coverPosition: true,
  categoryId: true,
  category: { select: { slug: true, name: true, group: true, groupName: true } },
  level: true,
  tags: true,
  visibility: true,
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
