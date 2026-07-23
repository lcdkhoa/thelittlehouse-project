import "server-only";
import { Prisma } from "@prisma/client";
import type { CourseViewer } from "@/lib/course-access";
import { computeModuleLock } from "@/lib/module-gating";
import { getTenantDb } from "@/lib/tenant/db";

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
 *   user   → PUBLIC, owned (any visibility), enrolled (unless DRAFT), or
 *            PRIVATE-and-invited
 * DRAFT is owner/admin-only per canViewCourse — an enrollment or invite from
 * before the course was drafted must not keep surfacing it in listings.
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
      { visibility: { not: "DRAFT" }, enrollments: { some: { userId: user.id } } },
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
  accentKey: true,
  visibility: true,
  sortOrder: true,
  ownerId: true,
  createdAt: true,
  updatedAt: true,
} as const;

type CourseTree = Prisma.CourseGetPayload<{
  include: {
    modules: {
      include: { lessons: true; sections: true; unlocks: { select: { id: true } } };
    };
  };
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

function toSafeModule(mod: CourseTree["modules"][number], isOwnerOrAdmin: boolean) {
  const { lessons, sections, unlocks, ...flat } = mod;
  const lock = computeModuleLock({
    passwordHash: flat.passwordHash,
    availableFrom: flat.availableFrom,
    availableUntil: flat.availableUntil,
    isUnlocked: unlocks.length > 0,
    isOwnerOrAdmin,
  });

  // Flat lesson list (each carries `sectionId`); the editor groups by section.
  const sorted = [...lessons].sort((a, b) => a.sortOrder - b.sortOrder);
  // Module gating is server-enforced: when a module is locked for this viewer,
  // never leak its primary paid content. Strip each lesson's videoUrl here — the
  // single-lesson route does the same, but this tree route previously did not,
  // letting a learner read video URLs of password/scheduled modules. Reading
  // bodies live in R2 and stay gated by the content route.
  const safeLessons = lock.locked ? sorted.map((l) => ({ ...l, videoUrl: null })) : sorted;

  return {
    ...serializeModule(flat),
    locked: lock.locked,
    lockReasons: lock.reasons,
    lessons: safeLessons,
    sections: [...sections].sort((a, b) => a.sortOrder - b.sortOrder),
  };
}

function toSafeCourse(course: CourseTree, viewer: CourseViewer | null) {
  const isOwnerOrAdmin = !!viewer && (viewer.role === "admin" || viewer.id === course.ownerId);
  return {
    ...course,
    modules: [...course.modules]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => toSafeModule(m, isOwnerOrAdmin)),
  };
}

export type SafeCourseDetail = ReturnType<typeof toSafeCourse>;

async function fetchCourseTree(
  // `WhereInput` (not `WhereUniqueInput`) + findFirst: callers look up by `id`
  // OR by `slug`, and `slug` is re-scoped to the composite `tenant_course_slug`
  // (P1a) so it is no longer a standalone unique. findFirst lets the tenant
  // extension scope either lookup to the current tenant.
  where: Prisma.CourseWhereInput,
  viewerId: string | null,
): Promise<CourseTree | null> {
  return getTenantDb().course.findFirst({
    where,
    include: {
      modules: {
        orderBy: { sortOrder: "asc" },
        include: {
          lessons: { orderBy: { sortOrder: "asc" } },
          sections: { orderBy: { sortOrder: "asc" } },
          unlocks: { where: { userId: viewerId ?? "" }, select: { id: true } },
        },
      },
    },
  });
}

export async function getCourseDetailById(
  id: string,
  viewer: CourseViewer | null = null,
): Promise<SafeCourseDetail | null> {
  const course = await fetchCourseTree({ id }, viewer?.id ?? null);
  return course ? toSafeCourse(course, viewer) : null;
}

export async function getCourseDetailBySlug(
  slug: string,
  viewer: CourseViewer | null = null,
): Promise<SafeCourseDetail | null> {
  const course = await fetchCourseTree({ slug }, viewer?.id ?? null);
  return course ? toSafeCourse(course, viewer) : null;
}
