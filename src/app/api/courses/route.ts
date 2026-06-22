import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { courseCreateSchema } from "@/lib/validation";
import { COURSE_CARD_SELECT } from "@/utils/get-course";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/courses ─────────────────────────────────────────────────────────
// Published courses are public. Teachers also see their own drafts; admins see
// everything.
export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthContext(req);
    let where: Prisma.CourseWhereInput;
    if (ctx.user?.role === "admin") where = {};
    else if (ctx.user) where = { OR: [{ published: true }, { ownerId: ctx.user.id }] };
    else where = { published: true };

    const courses = await prisma.course.findMany({
      where,
      select: COURSE_CARD_SELECT,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return jsonOk(courses);
  } catch (error) {
    return handleApiError(error, "GET /api/courses");
  }
}

// ─── POST /api/courses ────────────────────────────────────────────────────────
// Teacher/admin only. The creator becomes the owner.
export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission(req, "create", "course");
    const data = courseCreateSchema.parse(await req.json());

    const created = await prisma.course.create({
      data: { ...data, ownerId: ctx.user!.id },
      select: COURSE_CARD_SELECT,
    });
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses");
  }
}
