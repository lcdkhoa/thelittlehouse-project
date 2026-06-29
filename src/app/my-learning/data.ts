import "server-only";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Shared loader for the My Learning sub-routes (In Progress / Completed). Returns
 * the user's enrollments (with the lesson ids needed for progress) plus their
 * completed-lesson ids. Serialized for the client boundary (same approach as the
 * course index). The Certificates route reads `/api/account/courses` separately
 * via `CertificatesSection`, so it doesn't use this.
 */
export async function getMyLearning(): Promise<{
  completedLessonIds: string[];
  enrollments: SerializedEnrollment[];
}> {
  const user = await getCurrentUser();
  if (!user) return { completedLessonIds: [], enrollments: [] };

  const [progressRows, enrollments] = await Promise.all([
    prisma.lessonProgress.findMany({
      where: { userId: user.id, status: "COMPLETED" },
      select: { lessonId: true },
    }),
    prisma.enrollment.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: {
        certUrl: true,
        lastLessonId: true,
        course: {
          select: {
            id: true,
            slug: true,
            title: true,
            coverImage: true,
            category: true,
            owner: { select: { name: true } },
            modules: {
              orderBy: { sortOrder: "asc" },
              select: {
                id: true,
                lessons: {
                  orderBy: { sortOrder: "asc" },
                  select: { id: true },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    completedLessonIds: progressRows.map((r) => r.lessonId),
    enrollments: enrollments as SerializedEnrollment[],
  };
}

export interface SerializedEnrollment {
  certUrl: string | null;
  lastLessonId: string | null;
  course: {
    id: string;
    slug: string;
    title: string;
    coverImage: string | null;
    category: string | null;
    owner: { name: string } | null;
    modules: { id: string; lessons: { id: string }[] }[];
  };
}
