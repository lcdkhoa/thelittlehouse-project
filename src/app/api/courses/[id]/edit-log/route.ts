import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { listCourseEditLog } from "@/lib/course-edit-log";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function parsePage(raw: string | undefined): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.floor(parsed);
}

// GET /api/courses/[id]/edit-log?page=N — chủ khoá + admin xem nhật ký chỉnh sửa (D-476).
// Người ngoài khoá trả 404 (không để lộ khoá tồn tại), trợ giảng ACCEPTED trả 403.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const user = await requireAuth(req);
    const { id: courseId } = await params;

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { ownerId: true },
    });
    if (!course) return jsonError(404, "Course not found");

    const isAdmin = user.role === "admin";
    const isOwner = course.ownerId === user.id;
    if (!isAdmin && !isOwner) {
      if (await isCourseTeacher(user.id, courseId)) {
        return jsonError(403, "Forbidden");
      }
      return jsonError(404, "Course not found");
    }

    const page = parsePage(req.nextUrl.searchParams.getAll("page").at(-1));
    const data = await listCourseEditLog(courseId, page, { viewerIsAdmin: isAdmin });
    return jsonOk(data);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/edit-log", req);
  }
}
