import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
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
