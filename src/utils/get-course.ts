import "server-only";
import { Prisma } from "@prisma/client";
import type { CourseViewer } from "@/lib/course-access";
import { loadViewerOverrides } from "@/lib/class-schedule";
import { applyLockOverride, type ClassOverrideMap } from "@/lib/class-schedule-core";
import { computeAccessLock, computeModuleLock, lessonLockTiers } from "@/lib/module-gating";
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
 *   user   → PUBLIC, owned (any visibility), enrolled (unless DRAFT), or
 *            PRIVATE-and-invited
 * DRAFT is owner/admin-only per canViewOverview — an enrollment or invite from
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
    teachers: { select: { id: true } };
    modules: {
      include: {
        lessons: { include: { unlocks: { select: { id: true } } } };
        sections: { include: { unlocks: { select: { id: true } } } };
        unlocks: { select: { id: true } };
      };
    };
  };
}>;

/**
 * Strip `passwordHash` from a module / section / lesson row, exposing only
 * `hasPassword` (BR-9, D-410). Works for flat rows and rows-with-children alike.
 */
export function serializeLockable<T extends { passwordHash?: string | null }>(
  row: T,
): Omit<T, "passwordHash"> & { hasPassword: boolean } {
  const { passwordHash, ...rest } = row;
  return { ...rest, hasPassword: passwordHash != null };
}

/** Giữ tên cũ cho các route chương đang dùng. */
export const serializeModule = serializeLockable;

function isStaffViewer(course: CourseTree, viewer: CourseViewer | null): boolean {
  return (
    !!viewer &&
    (viewer.role === "admin" ||
      (viewer.role === "teacher" && (viewer.id === course.ownerId || course.teachers.length > 0)))
  );
}

function toSafeModule(
  mod: CourseTree["modules"][number],
  isOwnerOrAdmin: boolean,
  overrides: ClassOverrideMap,
) {
  const { lessons, sections, unlocks, ...flat } = mod;
  const flatEff = applyLockOverride(flat, overrides);
  const now = new Date();
  const lock = computeModuleLock({
    passwordHash: flatEff.passwordHash,
    availableFrom: flatEff.availableFrom,
    availableUntil: flatEff.availableUntil,
    isUnlocked: unlocks.length > 0,
    isOwnerOrAdmin,
    now,
  });

  // Id đã mở của người xem ở cả ba tầng (D-410).
  const unlockedIds = new Set<string>();
  if (unlocks.length > 0) unlockedIds.add(flat.id);
  for (const s of sections) if (s.unlocks.length > 0) unlockedIds.add(s.id);
  for (const l of lessons) if (l.unlocks.length > 0) unlockedIds.add(l.id);
  const sectionById = new Map(sections.map((s) => [s.id, s]));

  // Flat lesson list (each carries `sectionId`); the editor groups by section.
  // Module gating is server-enforced: a lesson locked at ANY tier (module / section /
  // lesson) never leaks its primary paid content. Giữ lại đúng bốn trường mà player
  // giữ lại (BR-10): trước D-410 chỉ có `videoUrl` và chỉ khi CHƯƠNG khoá. Reading
  // bodies live in R2 and stay gated by the content route.
  const safeLessons = [...lessons]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ unlocks: _unlocks, ...l }) => {
      const lessonLock = computeAccessLock({
        tiers: lessonLockTiers(
          {
            module: flat,
            section: l.sectionId ? (sectionById.get(l.sectionId) ?? null) : null,
            lesson: l,
          },
          overrides,
        ),
        unlockedIds,
        isOwnerOrAdmin,
        now,
      });
      const safe = serializeLockable(applyLockOverride(l, overrides));
      return lessonLock.locked
        ? { ...safe, videoUrl: null, bunnyVideoId: null, audioUrl: null, audioTranscript: null }
        : safe;
    });

  return {
    ...serializeLockable(flatEff),
    locked: lock.locked,
    lockReasons: lock.reasons,
    lessons: safeLessons,
    sections: [...sections]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ unlocks: _unlocks, ...s }) => serializeLockable(applyLockOverride(s, overrides))),
  };
}

export function toSafeCourse(
  course: CourseTree,
  viewer: CourseViewer | null,
  overrides: ClassOverrideMap,
) {
  // `teachers` chỉ phục vụ phép kiểm nhân sự — không đưa ra output.
  // `shareToken` không bao giờ đưa ra payload khoá học chung (chỉ nhân sự lấy qua
  // trang /teach/courses/[id] hoặc route /api/courses/[id]/share) — D-444 (R2-C1).
  const { teachers: _teachers, shareToken: _shareToken, ...rest } = course;
  // Team-aware (owner / admin / co-teacher ACCEPTED), giống getCourseViewAccess
  // (course-access.ts). Trước D-411 thiếu co-teacher ⇒ co-teacher mở editor bị xoá
  // videoUrl của bài trong chương khoá. Staff always see the course values.
  const isOwnerOrAdmin = isStaffViewer(course, viewer);
  return {
    ...rest,
    modules: [...course.modules]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => toSafeModule(m, isOwnerOrAdmin, overrides)),
  };
}

export type SafeCourseDetail = ReturnType<typeof toSafeCourse>;

async function fetchCourseTree(
  where: Prisma.CourseWhereUniqueInput,
  viewerId: string | null,
): Promise<CourseTree | null> {
  return prisma.course.findUnique({
    where,
    include: {
      // Co-teacher ACCEPTED là nhân sự (D-411) — cùng luật với getCourseViewAccess.
      teachers: { where: { userId: viewerId ?? "", status: "ACCEPTED" }, select: { id: true } },
      modules: {
        orderBy: { sortOrder: "asc" },
        include: {
          lessons: {
            orderBy: { sortOrder: "asc" },
            include: { unlocks: { where: { userId: viewerId ?? "" }, select: { id: true } } },
          },
          sections: {
            orderBy: { sortOrder: "asc" },
            include: { unlocks: { where: { userId: viewerId ?? "" }, select: { id: true } } },
          },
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
  if (!course) return null;
  const overrides = await loadViewerOverrides(viewer?.id ?? null, course.id, {
    isStaff: isStaffViewer(course, viewer),
  });
  return toSafeCourse(course, viewer, overrides);
}

export async function getCourseDetailBySlug(
  slug: string,
  viewer: CourseViewer | null = null,
): Promise<SafeCourseDetail | null> {
  const course = await fetchCourseTree({ slug }, viewer?.id ?? null);
  if (!course) return null;
  const overrides = await loadViewerOverrides(viewer?.id ?? null, course.id, {
    isStaff: isStaffViewer(course, viewer),
  });
  return toSafeCourse(course, viewer, overrides);
}
