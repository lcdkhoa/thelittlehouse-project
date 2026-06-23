import "server-only";
import type { AuthUser } from "@/lib/auth";
import { computeModuleLock, type ModuleLock } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";

/**
 * Assemble everything the course player needs for one viewer: course meta,
 * module tree with per-module lock state, per-lesson progress, enrollment, and
 * the resume pointer. Gated content (videoUrl) is omitted for locked modules;
 * reading bodies are fetched separately through the gated content endpoint.
 *
 * Returns null when the course doesn't exist or is a draft the viewer can't see.
 */

export type LessonStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

export interface PlayerLesson {
  id: string;
  title: string;
  type: string;
  sortOrder: number;
  sectionId: string | null;
  optional: boolean;
  estimatedMinutes: number | null;
  videoUrl: string | null;
  completionRule: string;
  completionThreshold: number | null;
  completionEnforced: boolean;
  status: LessonStatus;
}

/** A lesson group within a module. `id`/`title` null = the ungrouped lessons. */
export interface PlayerGroup {
  id: string | null;
  title: string | null;
  lessons: PlayerLesson[];
}

export interface PlayerModule {
  id: string;
  title: string;
  summary: string | null;
  sortOrder: number;
  lock: ModuleLock;
  // Lessons grouped into sub-modules for display (ungrouped first).
  groups: PlayerGroup[];
  // Flat lesson list in display order (ungrouped → sections), for nav/progress.
  lessons: PlayerLesson[];
}

export interface CoursePlayerData {
  course: {
    id: string;
    slug: string;
    title: string;
    excerpt: string;
    description: string | null;
    coverImage: string | null;
    category: string | null;
    tags: string[];
    published: boolean;
    ownerId: string | null;
  };
  isOwnerOrAdmin: boolean;
  enrolled: boolean;
  resumeLessonId: string | null;
  progress: {
    total: number;
    completed: number;
    // Per-lesson-type breakdown (only types present in the course), for the
    // progress popover. Ordered READING → VIDEO → QUIZ → DISCUSSION.
    byType: { type: string; total: number; completed: number }[];
  };
  modules: PlayerModule[];
}

const TYPE_ORDER = ["READING", "VIDEO", "QUIZ", "DISCUSSION"];

export async function getCoursePlayerData(
  slug: string,
  user: AuthUser | null,
): Promise<CoursePlayerData | null> {
  const course = await prisma.course.findUnique({
    where: { slug },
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
  if (!course) return null;

  const isOwnerOrAdmin = !!user && (user.role === "admin" || user.id === course.ownerId);
  if (!course.published && !isOwnerOrAdmin) return null;

  // Viewer-specific state.
  let enrolled = false;
  let resumeLessonId: string | null = null;
  const unlockedModuleIds = new Set<string>();
  const progressByLesson = new Map<string, LessonStatus>();

  if (user) {
    const [enrollment, unlocks, progress] = await Promise.all([
      prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: user.id, courseId: course.id } },
        select: { lastLessonId: true },
      }),
      prisma.moduleUnlock.findMany({
        where: { userId: user.id, module: { courseId: course.id } },
        select: { moduleId: true },
      }),
      prisma.lessonProgress.findMany({
        where: { userId: user.id, lesson: { module: { courseId: course.id } } },
        select: { lessonId: true, status: true },
      }),
    ]);
    enrolled = enrollment != null;
    resumeLessonId = enrollment?.lastLessonId ?? null;
    unlocks.forEach((u) => unlockedModuleIds.add(u.moduleId));
    progress.forEach((p) => progressByLesson.set(p.lessonId, p.status as LessonStatus));
  }

  const now = new Date();
  let total = 0;
  let completed = 0;
  const byTypeMap = new Map<string, { total: number; completed: number }>();

  const modules: PlayerModule[] = course.modules.map((m) => {
    const lock = computeModuleLock({
      passwordHash: m.passwordHash,
      availableFrom: m.availableFrom,
      availableUntil: m.availableUntil,
      isUnlocked: unlockedModuleIds.has(m.id),
      isOwnerOrAdmin,
      now,
    });

    const allLessons: PlayerLesson[] = m.lessons.map((l) => {
      total += 1;
      const status = progressByLesson.get(l.id) ?? "NOT_STARTED";
      if (status === "COMPLETED") completed += 1;
      const tc = byTypeMap.get(l.type) ?? { total: 0, completed: 0 };
      tc.total += 1;
      if (status === "COMPLETED") tc.completed += 1;
      byTypeMap.set(l.type, tc);
      return {
        id: l.id,
        title: l.title,
        type: l.type,
        sortOrder: l.sortOrder,
        sectionId: l.sectionId,
        optional: l.optional,
        estimatedMinutes: l.estimatedMinutes,
        videoUrl: lock.locked ? null : l.videoUrl,
        completionRule: l.completionRule,
        completionThreshold: l.completionThreshold,
        completionEnforced: l.completionEnforced,
        status,
      };
    });

    // Group: ungrouped lessons first, then each section in order.
    const groups: PlayerGroup[] = [];
    const ungrouped = allLessons.filter((l) => l.sectionId == null);
    if (ungrouped.length > 0) groups.push({ id: null, title: null, lessons: ungrouped });
    for (const s of m.sections) {
      groups.push({
        id: s.id,
        title: s.title,
        lessons: allLessons.filter((l) => l.sectionId === s.id),
      });
    }
    const lessons = groups.flatMap((g) => g.lessons);

    return {
      id: m.id,
      title: m.title,
      summary: m.summary,
      sortOrder: m.sortOrder,
      lock,
      groups,
      lessons,
    };
  });

  return {
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
      excerpt: course.excerpt,
      description: course.description,
      coverImage: course.coverImage,
      category: course.category,
      tags: course.tags,
      published: course.published,
      ownerId: course.ownerId,
    },
    isOwnerOrAdmin,
    enrolled,
    resumeLessonId,
    progress: {
      total,
      completed,
      byType: TYPE_ORDER.filter((type) => byTypeMap.has(type)).map((type) => ({
        type,
        ...byTypeMap.get(type)!,
      })),
    },
    modules,
  };
}
