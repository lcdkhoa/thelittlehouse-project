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
  /** ISO completedAt of every COMPLETED lesson (for the Momentum streak, D-172). */
  completedAt: string[];
  /** Non-revoked certificates earned (for the Momentum badges, D-172). */
  certificateCount: number;
  enrollments: SerializedEnrollment[];
}> {
  const user = await getCurrentUser();
  if (!user)
    return { completedLessonIds: [], completedAt: [], certificateCount: 0, enrollments: [] };

  const [progressRows, certRows, enrollments] = await Promise.all([
    prisma.lessonProgress.findMany({
      where: { userId: user.id, status: "COMPLETED" },
      select: { lessonId: true, completedAt: true },
    }),
    prisma.certificate.findMany({
      where: { userId: user.id, revoked: false },
      select: { courseId: true },
    }),
    prisma.enrollment.findMany({
      // A course drafted after enrollment is owner/admin-only (canViewOverview) —
      // exclude it here too, since every card here links into /learn and would
      // otherwise 404 on click. Owner/admin bypass, matching courseListWhere.
      where: {
        userId: user.id,
        course:
          user.role === "admin"
            ? {}
            : { OR: [{ visibility: { not: "DRAFT" } }, { ownerId: user.id }] },
      },
      orderBy: { updatedAt: "desc" },
      select: {
        lastLessonId: true,
        class: {
          select: { title: true, kind: true, status: true },
        },
        course: {
          select: {
            id: true,
            slug: true,
            title: true,
            coverImage: true,
            owner: { select: { name: true } },
            modules: {
              orderBy: { sortOrder: "asc" },
              select: {
                id: true,
                lessons: {
                  orderBy: { sortOrder: "asc" },
                  select: { id: true, title: true, optional: true },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  // Unenroll eligibility per enrollment (D-151) — same rule as DELETE /enroll:
  // blocked once 100% of required lessons are COMPLETED or a certificate stands.
  const doneSet = new Set(progressRows.map((r) => r.lessonId));
  const certified = new Set(certRows.map((r) => r.courseId));
  const withEligibility = enrollments.map((e) => {
    const required = e.course.modules.flatMap((m) => m.lessons).filter((l) => !l.optional);
    const requiredComplete = required.length > 0 && required.every((l) => doneSet.has(l.id));
    return { ...e, canUnenroll: !certified.has(e.course.id) && !requiredComplete };
  });

  return {
    completedLessonIds: progressRows.map((r) => r.lessonId),
    completedAt: progressRows
      .map((r) => r.completedAt)
      .filter((d): d is Date => d != null)
      .map((d) => d.toISOString()),
    certificateCount: certRows.length,
    enrollments: withEligibility as SerializedEnrollment[],
  };
}

export interface SerializedEnrollment {
  lastLessonId: string | null;
  /** Server-computed: the course is not yet completed, so unenroll is allowed (D-151). */
  canUnenroll: boolean;
  class: {
    title: string;
    kind: "OPEN" | "MANAGED";
    status: "ACTIVE" | "ENDED";
  } | null;
  course: {
    id: string;
    slug: string;
    title: string;
    coverImage: string | null;
    owner: { name: string } | null;
    modules: { id: string; lessons: { id: string; title?: string; optional: boolean }[] }[];
  };
}
