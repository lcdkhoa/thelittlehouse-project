import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { buildGradebook } from "@/lib/gradebook";
import { gradebookQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/gradebook ──────────────────────────────────────────
// Teacher/owner/admin: the students × graded-items matrix, students paginated.
// Enrolled student: their own single row only.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const access = await getCourseViewAccess(courseId, user);
    if (!access?.canView) return jsonError(404, "Course not found");

    if (access.isOwnerOrAdmin) {
      const { page, pageSize } = gradebookQuerySchema.parse(
        Object.fromEntries(req.nextUrl.searchParams),
      );
      const gb = await buildGradebook(courseId, { skip: (page - 1) * pageSize, take: pageSize });
      return jsonOk({
        role: "teacher",
        items: gb.items,
        students: gb.students,
        page,
        pageSize,
        total: gb.totalStudents,
      });
    }

    // Student: own row only.
    const gb = await buildGradebook(courseId, { userIds: [user.id] });
    return jsonOk({
      role: "student",
      items: gb.items,
      student: gb.students[0] ?? {
        user: { id: user.id, name: "", email: "", image: null },
        cells: {},
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/gradebook");
  }
}

export const GET = withTenant(GET$route);
