import "server-only";
import { cache } from "react";
import type { Visibility } from "@prisma/client";
import type { AuthUser } from "@/lib/auth";
import { canViewCourse } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { computeCourseProgress, type CourseProgress } from "@/utils/course-progress";
import { courseListWhere } from "@/utils/get-course";

/**
 * Data for the public course overview (landing) page — D-147. Select-only and
 * metadata-only by construction: no lesson bodies, no videoUrl, no passwordHash
 * ever leave this loader, so the page is safe to serve to anonymous visitors.
 *
 * Returns null when the course doesn't exist or the viewer may not see it
 * (PRIVATE without invite/enrollment, DRAFT for non-staff) — callers 404.
 */

export interface OverviewLesson {
  id: string;
  title: string;
  type: string;
  estimatedMinutes: number | null;
  optional: boolean;
  sectionId: string | null;
}

export interface OverviewModule {
  id: string;
  title: string;
  summary: string | null;
  sections: { id: string; title: string }[];
  lessons: OverviewLesson[];
}

export interface OverviewSeriesCourse {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  coverPosition: string | null;
  level: string;
  seriesOrder: number;
}

export interface CourseOverviewData {
  course: {
    id: string;
    slug: string;
    title: string;
    excerpt: string;
    description: string | null;
    outcomes: string[];
    coverImage: string | null;
    coverPosition: string | null;
    category: { slug: string; name: unknown; group: string; groupName: unknown } | null;
    level: string;
    tags: string[];
    accentKey: string | null;
    visibility: Visibility;
    updatedAt: Date;
  };
  instructor: { id: string; name: string; image: string | null; bio: string | null } | null;
  /** Server-only inputs to resolve the owner's theme skin (D-181); never sent to the client. */
  ownerTheme: { themePreset: string | null; tier: string | null; tierExpiresAt: Date | null };
  stats: { moduleCount: number; lessonCount: number; totalMinutes: number };
  isOwnerOrAdmin: boolean;
  enrolled: boolean;
  favorited: boolean;
  resumeLessonId: string | null;
  /** The module holding `resumeLessonId` — lets "Continue learning"/"Preview"
   * (D-222) land `/home` on the in-progress module instead of always the
   * first one. */
  resumeModuleId: string | null;
  /** Present only when the viewer is enrolled. */
  progress: CourseProgress | null;
  /**
   * Server-computed unenroll eligibility (D-151): enrolled AND not completed
   * (100% required lessons or an issued non-revoked certificate). Mirrors the
   * DELETE /enroll guard exactly so the UI never offers a doomed action.
   */
  canUnenroll: boolean;
  modules: OverviewModule[];
  /** Present only when the course belongs to a series (chuyên đề). */
  series: {
    id: string;
    slug: string;
    title: string;
    excerpt: string | null;
    courses: OverviewSeriesCourse[];
  } | null;
}

/**
 * Wrapped in React `cache()` so a page and its `generateMetadata` share one DB
 * round-trip per request (getCurrentUser is likewise cached, so the `user` arg
 * is a stable reference — cache hits). See D-147 review P2.
 */
export const getCourseOverviewData = cache(_getCourseOverviewData);

async function _getCourseOverviewData(
  slug: string,
  user: AuthUser | null,
): Promise<CourseOverviewData | null> {
  const course = await prisma.course.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      excerpt: true,
      description: true,
      outcomes: true,
      coverImage: true,
      coverPosition: true,
      category: { select: { slug: true, name: true, group: true, groupName: true } },
      level: true,
      tags: true,
      accentKey: true,
      visibility: true,
      ownerId: true,
      seriesOrder: true,
      updatedAt: true,
      owner: {
        select: {
          id: true,
          name: true,
          image: true,
          bio: true,
          // Owner-tier theme resolution (D-181) — kept OUT of `instructor` below
          // so tier/preset never reach the client.
          tier: true,
          tierExpiresAt: true,
          themePreset: true,
        },
      },
      // Viewer relationship (same shape as getCourseViewAccess).
      invites: { where: { email: user?.email ?? "" }, select: { id: true } },
      enrollments: { where: { userId: user?.id ?? "" }, select: { lastLessonId: true } },
      favorites: { where: { userId: user?.id ?? "" }, select: { id: true } },
      teachers: {
        where: { userId: user?.id ?? "", status: "ACCEPTED" },
        select: { id: true },
      },
      // Syllabus metadata only — titles/types/durations, never bodies or URLs.
      modules: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          title: true,
          summary: true,
          sections: { orderBy: { sortOrder: "asc" }, select: { id: true, title: true } },
          lessons: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              title: true,
              type: true,
              estimatedMinutes: true,
              optional: true,
              sectionId: true,
            },
          },
        },
      },
      // Sibling courses of the same series, pre-filtered to what THIS viewer
      // may see (courseListWhere mirrors the view-access rule).
      series: {
        select: {
          id: true,
          slug: true,
          title: true,
          excerpt: true,
          courses: {
            where: courseListWhere(user),
            orderBy: [{ seriesOrder: "asc" }, { createdAt: "asc" }],
            select: {
              id: true,
              slug: true,
              title: true,
              excerpt: true,
              coverImage: true,
              coverPosition: true,
              level: true,
              seriesOrder: true,
            },
          },
        },
      },
    },
  });
  if (!course) return null;

  // Privileged teacher = owner / admin / accepted co-teacher (Phase 13b).
  const isOwnerOrAdmin =
    (!!user && (user.role === "admin" || user.id === course.ownerId)) || course.teachers.length > 0;
  const enrollment = course.enrollments[0] ?? null;
  const enrolled = enrollment != null;
  if (
    !isOwnerOrAdmin &&
    !canViewCourse(course, user, { invited: course.invites.length > 0, enrolled })
  ) {
    return null;
  }

  // The viewer can always see the course they're on, so guarantee it appears in
  // its own series tab even when `courseListWhere` wouldn't surface it (e.g. a
  // co-teacher viewing a PRIVATE course — that clause isn't in the list filter).
  // See D-147 review D5.
  const series = course.series;
  if (series && !series.courses.some((c) => c.id === course.id)) {
    series.courses.push({
      id: course.id,
      slug: course.slug,
      title: course.title,
      excerpt: course.excerpt,
      coverImage: course.coverImage,
      coverPosition: course.coverPosition,
      level: course.level,
      seriesOrder: course.seriesOrder,
    });
    series.courses.sort((a, b) => a.seriesOrder - b.seriesOrder);
  }

  const allLessons = course.modules.flatMap((m) => m.lessons);
  const resumeLessonId = enrollment?.lastLessonId ?? allLessons[0]?.id ?? null;
  const stats = {
    moduleCount: course.modules.length,
    lessonCount: allLessons.length,
    totalMinutes: allLessons.reduce((sum, l) => sum + (l.estimatedMinutes ?? 0), 0),
  };

  // Enrolled viewers get their completion % for the hero CTA, plus the
  // unenroll eligibility (same rule as DELETE /enroll — D-151).
  let progress: CourseProgress | null = null;
  let canUnenroll = false;
  if (user && enrolled) {
    const [completedRows, cert] = await Promise.all([
      prisma.lessonProgress.findMany({
        where: {
          userId: user.id,
          status: "COMPLETED",
          lesson: { module: { courseId: course.id } },
        },
        select: { lessonId: true },
      }),
      prisma.certificate.findUnique({
        where: { userId_courseId: { userId: user.id, courseId: course.id } },
        select: { revoked: true },
      }),
    ]);
    const doneSet = new Set(completedRows.map((r) => r.lessonId));
    progress = computeCourseProgress(course.modules, doneSet);
    const required = allLessons.filter((l) => !l.optional);
    const requiredComplete = required.length > 0 && required.every((l) => doneSet.has(l.id));
    canUnenroll = !(cert && !cert.revoked) && !requiredComplete;
  }

  return {
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
      excerpt: course.excerpt,
      description: course.description,
      outcomes: course.outcomes,
      coverImage: course.coverImage,
      coverPosition: course.coverPosition,
      category: course.category,
      level: course.level,
      tags: course.tags,
      accentKey: course.accentKey,
      visibility: course.visibility,
      updatedAt: course.updatedAt,
    },
    // Public instructor card — explicitly sanitized (no tier/preset leak).
    instructor: course.owner
      ? {
          id: course.owner.id,
          name: course.owner.name,
          image: course.owner.image,
          bio: course.owner.bio,
        }
      : null,
    // Server-only: owner-tier theme skin inputs for the overview page (D-181).
    ownerTheme: {
      themePreset: course.owner?.themePreset ?? null,
      tier: course.owner?.tier ?? null,
      tierExpiresAt: course.owner?.tierExpiresAt ?? null,
    },
    stats,
    isOwnerOrAdmin,
    enrolled,
    favorited: course.favorites.length > 0,
    resumeLessonId,
    resumeModuleId:
      course.modules.find((m) => m.lessons.some((l) => l.id === resumeLessonId))?.id ?? null,
    progress,
    canUnenroll,
    modules: course.modules,
    series,
  };
}
