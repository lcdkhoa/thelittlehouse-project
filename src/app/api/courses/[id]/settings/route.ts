import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { normalizeCourseSettings } from "@/lib/course-settings";
import { prisma } from "@/lib/prisma";
import { courseSettingSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/settings ───────────────────────────────────────────
// The current user's personal viewing settings for this course (defaults if
// none saved yet). Personal prefs — any signed-in user reads/writes their own.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const row = await prisma.courseSetting.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
    });
    return jsonOk(normalizeCourseSettings(row));
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/settings");
  }
}

// ─── PUT /api/courses/[id]/settings ───────────────────────────────────────────
// Upsert the current user's settings for this course.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);

    const course = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
    if (!course) return jsonError(404, "Course not found");

    const data = courseSettingSchema.parse(await req.json());
    const saved = await prisma.courseSetting.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      update: data,
      create: { userId: user.id, courseId, ...data },
    });
    return jsonOk(normalizeCourseSettings(saved));
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/settings");
  }
}
