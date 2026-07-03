import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { FEATURES } from "@/configs/features";
import { getCourseViewAccess } from "@/lib/course-access";
import { requireFeature, requireWithin } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { courseUpdateSchema } from "@/lib/validation";
import { COURSE_CARD_SELECT, getCourseDetailById } from "@/utils/get-course";
import { deleteLessonContent } from "@/utils/lesson-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id] ────────────────────────────────────────────────────
// Full structure (passwordHash never exposed → hasPassword). Published courses
// are readable by anyone; drafts only by owner/admin (404 otherwise to avoid
// leaking existence).
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const access = await getCourseViewAccess(id, ctx.user);
    if (!access?.canView) return jsonError(404, "Course not found");

    // Pass the viewer so locked modules have their videoUrl stripped for
    // non-owner/admin learners (module gating is server-enforced).
    const course = await getCourseDetailById(id, ctx.user);
    if (!course) return jsonError(404, "Course not found");

    return jsonOk(course);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]");
  }
}

// ─── PATCH /api/courses/[id] ──────────────────────────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await prisma.course.findUnique({
      where: { id },
      select: { ownerId: true, visibility: true, accentKey: true },
    });
    if (!existing) return jsonError(404, "Course not found");

    await requirePermission(req, "update", "course", { ownerId: existing.ownerId });
    const data = courseUpdateSchema.parse(await req.json());

    // Gate the transition INTO Private by the owner's plan (max_private_courses).
    // Only when actually flipping to PRIVATE — editing an already-private course
    // must not be blocked. Count the owner's OTHER private courses.
    if (data.visibility === "PRIVATE" && existing.visibility !== "PRIVATE") {
      const current = await prisma.course.count({
        where: { ownerId: existing.ownerId, visibility: "PRIVATE", id: { not: id } },
      });
      await requireWithin(req, FEATURES.MAX_PRIVATE_COURSES, current);
    }

    // Gate SETTING a course accent by the owner's plan (customize_appearance,
    // same umbrella as the player background — D-121). Clearing (null) and
    // saves that don't touch the accent are never gated.
    if (data.accentKey != null && data.accentKey !== existing.accentKey) {
      await requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE);
    }

    const updated = await prisma.course.update({ where: { id }, data, select: COURSE_CARD_SELECT });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/courses/[id]");
  }
}

// ─── DELETE /api/courses/[id] ─────────────────────────────────────────────────
// Cascades modules/lessons/quizzes/etc in the DB; lesson bodies in R2 are
// removed best-effort (a failure there must not fail the request).
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await prisma.course.findUnique({ where: { id }, select: { ownerId: true } });
    if (!existing) return jsonError(404, "Course not found");

    await requirePermission(req, "delete", "course", { ownerId: existing.ownerId });

    const lessons = await prisma.lesson.findMany({
      where: { module: { courseId: id } },
      select: { id: true },
    });
    await prisma.course.delete({ where: { id } });

    let filesDeleted = true;
    for (const lesson of lessons) {
      try {
        await deleteLessonContent(id, lesson.id);
      } catch (err) {
        filesDeleted = false;
        console.error("[DELETE /api/courses/[id]] R2 delete failed:", lesson.id, err);
      }
    }
    return jsonOk({ id, filesDeleted });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]");
  }
}
