import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { buildGradebook } from "@/lib/gradebook";
import { gradebookQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Dữ liệu ô điểm trả về cho học sinh theo danh sách cho phép — owner 2026-11-09, D-442.
const ALLOWED_STUDENT_CELL_KEYS = ["score", "status", "missing", "audio"] as const;

function sanitizeStudentCells(cells: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(cells).map(([itemId, rawCell]) => {
      const cell = (rawCell ?? {}) as Record<string, unknown>;
      const picked: Record<string, unknown> = {};
      for (const key of ALLOWED_STUDENT_CELL_KEYS) {
        if (key in cell && cell[key] !== undefined) {
          picked[key] = cell[key];
        }
      }
      return [itemId, picked];
    }),
  );
}

// ─── GET /api/courses/[id]/gradebook ──────────────────────────────────────────
// Teacher/owner/admin: the students × graded-items matrix, students paginated.
// Enrolled student: their own single row only.
export async function GET(req: NextRequest, { params }: Params) {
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
    const row = gb.students[0];
    // Dữ liệu giám sát chỉ dành cho giáo viên — owner 2026-11-09, D-442.
    const student = row
      ? { ...row, cells: sanitizeStudentCells(row.cells ?? {}) }
      : {
          user: { id: user.id, name: "", email: "", image: null },
          cells: {},
        };
    return jsonOk({ role: "student", items: gb.items, student });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/gradebook", req);
  }
}
