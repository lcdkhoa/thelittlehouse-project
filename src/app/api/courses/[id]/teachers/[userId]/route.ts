import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; userId: string }> };

// ─── DELETE /api/courses/[id]/teachers/[userId] ───────────────────────────────
// Remove a co-teacher. Owner-only (co-teachers may NOT manage each other).
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id, userId } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    await requirePermission(req, "delete", "course", {
      courseId: id,
      requireOwner: true,
    });

    // Silently succeed if the row doesn't exist (idempotent delete).
    await getTenantDb().courseTeacher.deleteMany({
      where: { courseId: id, userId },
    });

    return jsonOk({ removed: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/teachers/[userId]");
  }
}

export const DELETE = withTenant(DELETE$route);
