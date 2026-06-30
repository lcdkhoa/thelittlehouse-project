import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { getLimitForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/enroll ────────────────────────────────────────────
// Enroll the current user in a course. Idempotent. PUBLIC courses are open;
// PRIVATE courses require an invite (owners/admins always may); drafts are
// owner/admin only. Mirrors course view-access (see getCourseViewAccess).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);

    const access = await getCourseViewAccess(courseId, user);
    if (!access?.canView) return jsonError(404, "Course not found");

    // Capacity cap by the COURSE OWNER's plan (a free teacher's class is limited).
    // This is NOT an upsell to the student — they can't fix the owner's plan — so
    // it returns a plain 403, not FEATURE_LOCKED. Skip for re-enroll (idempotent),
    // the owner, and admins.
    const already = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { id: true },
    });
    if (!already) {
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { ownerId: true, owner: { select: { tier: true } } },
      });
      const isOwner = course?.ownerId === user.id;
      if (!isOwner && user.role !== "admin") {
        const limit = await getLimitForTier(course?.owner?.tier, FEATURES.MAX_STUDENTS_PER_COURSE);
        const count = await prisma.enrollment.count({ where: { courseId } });
        if (count >= limit) return jsonError(403, "This class has reached its capacity");
      }
    }

    const enrollment = await prisma.enrollment.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      update: {},
      create: { userId: user.id, courseId },
      select: { id: true, courseId: true, enrolledAt: true, lastLessonId: true },
    });
    return jsonOk(enrollment, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/enroll");
  }
}
