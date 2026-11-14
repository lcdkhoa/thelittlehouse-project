import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; userId: string }> };

// ─── DELETE /api/courses/[id]/teachers/[userId] ───────────────────────────────
// Remove a co-teacher. Owner-only (co-teachers may NOT manage each other).
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id, userId } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    await requirePermission(req, "delete", "course", {
      courseId: id,
      requireOwner: true,
    });

    // Silently succeed if the row doesn't exist (idempotent delete).
    await prisma.courseTeacher.deleteMany({
      where: { courseId: id, userId },
    });

    return jsonOk({ removed: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/teachers/[userId]", req);
  }
}
