import "server-only";
import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { AuthError, requireAuth, type AuthUser } from "./auth";
import { requireFeature } from "./entitlements";
import { prisma } from "./prisma";

/**
 * Ensures the caller owns the course (or is admin) AND is entitled to the
 * certificate feature. For a non-admin the caller is the owner, so gating on the
 * caller's tier via `requireFeature` is equivalent to gating on the owner's tier;
 * admins bypass the tier check inside `requireFeature`. Throws AuthError (403) on
 * ownership failure and FeatureError (403) when the plan lacks the feature.
 */
export async function requireCertOwner(
  req: NextRequest,
  courseId: string,
): Promise<{ user: AuthUser; ownerId: string | null }> {
  const user = await requireAuth(req);
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { ownerId: true },
  });
  if (!course) throw new AuthError(403, "Course not found");
  const isOwner = course.ownerId === user.id;
  if (!isOwner && user.role !== "admin") {
    throw new AuthError(403, "You can only modify your own content");
  }
  await requireFeature(req, FEATURES.COURSE_CERTIFICATE);
  return { user, ownerId: course.ownerId };
}
