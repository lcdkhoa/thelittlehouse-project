import "server-only";
import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { AuthError, requireAuth, type AuthUser } from "./auth";
import { requireFeatureForTier } from "./entitlements";
import { prisma } from "./prisma";
import { effectiveTier } from "./subscription-core";
import type { ProctorPolicy } from "./quiz-proctor";

export type { ProctorPolicy };

/**
 * Ensures the caller owns the course (or is admin). When `gate` is true, ALSO
 * requires the quiz_proctoring feature on the OWNER's tier.
 *
 * `gate` is false when disabling: a teacher who downgrades must always be able to
 * turn proctoring off, otherwise their course stays proctored forever (the
 * module_access_lock pattern). Throws AuthError(403) on ownership failure and
 * FeatureError(403) when the owner's plan lacks the feature.
 */
export async function requireProctorOwner(
  req: NextRequest,
  courseId: string,
  opts: { gate: boolean },
): Promise<{ user: AuthUser; ownerId: string | null }> {
  const user = await requireAuth(req);
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
  });
  if (!course) throw new AuthError(403, "Course not found");
  const isOwner = course.ownerId === user.id;
  if (!isOwner && user.role !== "admin") {
    throw new AuthError(403, "You can only modify your own content");
  }
  // Admin bypasses the tier check entirely. Gate on the owner's EFFECTIVE tier —
  // a paid tier that has expired (before the daily cron flips the column) reads
  // as free, so an expired owner cannot re-enable proctoring.
  if (opts.gate && user.role !== "admin") {
    const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
    await requireFeatureForTier(ownerTier, FEATURES.QUIZ_PROCTORING);
  }
  return { user, ownerId: course.ownerId };
}

/**
 * Loads the course's proctoring policy, collapsing "no row" and "disabled" into
 * null so a caller only has to check `if (policy)`.
 *
 * Deliberately does NOT re-check the owner's tier: if an owner downgrades, courses
 * they already enabled stay proctored until they turn it off themselves. Silently
 * un-proctoring a live exam would be worse than leaving it on, and proctoring costs
 * the platform nothing to keep running.
 */
export async function getProctorPolicy(courseId: string): Promise<ProctorPolicy | null> {
  const cfg = await prisma.courseProctorConfig.findUnique({
    where: { courseId },
    select: { enabled: true, awayGraceSeconds: true, pledgeText: true },
  });
  if (!cfg?.enabled) return null;
  return { enabled: true, awayGraceSeconds: cfg.awayGraceSeconds, pledgeText: cfg.pledgeText };
}
