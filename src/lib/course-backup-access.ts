import "server-only";
import type { NextRequest } from "next/server";
import { AuthError, requireAuth, type AuthUser } from "@/lib/auth";
import { requireFeatureForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";
import { prisma } from "@/lib/prisma";
import { FEATURES } from "@/configs/features";

/**
 * Owner-only + Ultra gate shared by all three backup/restore routes.
 * Deliberately stricter than `getCourseViewAccess.isOwnerOrAdmin`, which also
 * admits accepted co-teachers — this feature is literal-owner-only by design
 * (docs/superpowers/specs/2026-07-06-course-backup-restore-design.md, RBAC).
 */
export async function requireCourseBackupAccess(
  req: NextRequest,
  courseId: string,
): Promise<{ user: AuthUser; course: { id: string; title: string; ownerId: string | null } }> {
  const user = await requireAuth(req);
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      title: true,
      ownerId: true,
      owner: { select: { tier: true, tierExpiresAt: true } },
    },
  });
  if (!course) throw new AuthError(403, "Course not found");

  if (user.role !== "admin" && user.id !== course.ownerId) {
    throw new AuthError(403, "Only the course owner can back up or restore this course");
  }

  const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
  await requireFeatureForTier(ownerTier, FEATURES.COURSE_BACKUP_RESTORE, {
    isAdmin: user.role === "admin",
  });

  return { user, course: { id: course.id, title: course.title, ownerId: course.ownerId } };
}
