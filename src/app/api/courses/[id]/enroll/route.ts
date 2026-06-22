import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/enroll ────────────────────────────────────────────
// Enroll the current user in a course. Idempotent. Students may enroll in
// published courses; owners/admins may also enroll in their own drafts.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { published: true, ownerId: true },
    });
    if (!course) return jsonError(404, "Course not found");

    const isOwnerOrAdmin = user.role === "admin" || user.id === course.ownerId;
    if (!course.published && !isOwnerOrAdmin) return jsonError(404, "Course not found");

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
