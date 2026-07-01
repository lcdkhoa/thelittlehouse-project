import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { prisma } from "@/lib/prisma";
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
    return handleApiError(error, "GET /api/courses");
  }
}

// ─── POST /api/courses ────────────────────────────────────────────────────────
// Teacher/admin only. The creator becomes the owner.
export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission(req, "create", "course");
    const data = courseCreateSchema.parse(await req.json());

    // Cap the number of courses a teacher may own, per their plan.
    const owned = await prisma.course.count({ where: { ownerId: ctx.user!.id } });
    await requireWithin(req, FEATURES.MAX_COURSES, owned);

    const created = await prisma.course.create({
      data: { ...data, ownerId: ctx.user!.id },
      select: COURSE_CARD_SELECT,
    });
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses");
  }
}
