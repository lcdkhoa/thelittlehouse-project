import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { FEATURES } from "@/configs/features";
import { requireWithin } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { courseCreateSchema } from "@/lib/validation";
import { COURSE_CARD_SELECT, courseListWhere } from "@/utils/get-course";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/courses ─────────────────────────────────────────────────────────
// Published courses are public. Teachers also see their own drafts; admins see
// everything.
export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthContext(req);
    const courses = await prisma.course.findMany({
      where: courseListWhere(ctx.user),
      select: COURSE_CARD_SELECT,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return jsonOk(courses);
  } catch (error) {
    return handleApiError(error, "GET /api/courses", req);
  }
}

// ─── POST /api/courses ────────────────────────────────────────────────────────
// Teacher/admin only. The creator becomes the owner.
export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission(req, "create", "course");
    const data = courseCreateSchema.parse(await req.json());

    // Global catalog order is admin-curated (H6 / D-464) — drop teacher-supplied sortOrder.
    if (ctx.user!.role !== "admin") {
      delete data.sortOrder;
    }

    // A course may only be shelved into a series the creator owns (admin bypass)
    // — mirrors the owner-only check in PATCH so create can't be used to attach a
    // course to someone else's series (D-147 review S2).
    if (typeof data.seriesId === "string") {
      const series = await prisma.courseSeries.findUnique({
        where: { id: data.seriesId },
        select: { ownerId: true },
      });
      if (!series) return jsonError(404, "Series not found");
      if (ctx.user!.role !== "admin" && series.ownerId !== ctx.user!.id) {
        return jsonError(403, "You can only assign your own series");
      }
    }

    // Gate private courses by the owner's plan (max_private_courses). A new
    // PRIVATE course would be the (count+1)th; requireWithin throws FEATURE_LOCKED
    // when the current count already meets the limit (free = 0 → any is blocked).
    if (data.visibility === "PRIVATE") {
      const current = await prisma.course.count({
        where: { ownerId: ctx.user!.id, visibility: "PRIVATE" },
      });
      await requireWithin(req, FEATURES.MAX_PRIVATE_COURSES, current);
    }

    // Khóa và lớp OPEN của nó phải sinh ra CÙNG LÚC: một khóa không có lớp OPEN
    // sẽ làm lần ghi danh tự do đầu tiên nổ vì không có classId hợp lệ.
    const created = await prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: { ...data, ownerId: ctx.user!.id },
        select: COURSE_CARD_SELECT,
      });
      const openClass = await tx.class.create({
        data: { courseId: course.id, kind: "OPEN", status: "ACTIVE" },
        select: { id: true },
      });
      await tx.course.update({ where: { id: course.id }, data: { openClassId: openClass.id } });
      return course;
    });
    try {
      await recordCourseEdit({
        courseId: created.id,
        actor: { id: ctx.user!.id, impersonatedBy: ctx.user!.impersonatedBy },
        targetType: "COURSE",
        targetId: created.id,
        targetLabel: data.title,
        action: "CREATE",
      });
    } catch {
      /* best-effort */
    }
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses", req);
  }
}
