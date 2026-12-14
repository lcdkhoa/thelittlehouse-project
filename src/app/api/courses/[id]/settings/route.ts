import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { courseDefaultsFromOwner, normalizeCourseSettings } from "@/lib/course-settings";
import { prisma } from "@/lib/prisma";
import { courseSettingSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/settings ───────────────────────────────────────────
// The current user's personal viewing settings for this course (defaults if
// none saved yet). Requires content-view access to the course.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const access = await getCourseViewAccess(courseId, user);
    if (!access || !access.canView) return jsonError(404, "Course not found");
    if (!access.canViewContent) return jsonError(403, "You do not have access to this course");

    const row = await prisma.courseSetting.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
    });
    return jsonOk(normalizeCourseSettings(row));
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/settings", req);
  }
}

// ─── PUT /api/courses/[id]/settings ───────────────────────────────────────────
// Upsert the current user's settings for this course.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const access = await getCourseViewAccess(courseId, user);
    if (!access || !access.canView) return jsonError(404, "Course not found");
    if (!access.canViewContent) return jsonError(403, "You do not have access to this course");

    const data = courseSettingSchema.parse(await req.json());

    // Nothing here is plan-gated: these are free personal reading prefs. The one
    // gated bit of the player look — the content background — moved onto the
    // course itself on 2026-07-28 and is written through PATCH /api/courses/[id].

    // Seed a new personal row from the course default (the owner's appearance) so
    // a learner's first change keeps inheriting the author's look for the fields
    // they didn't touch. An existing row is just patched. Owners seed from system
    // defaults (they don't inherit from themselves).
    const ownerRow =
      access.ownerId && access.ownerId !== user.id
        ? await prisma.courseSetting.findUnique({
            where: { userId_courseId: { userId: access.ownerId, courseId } },
          })
        : null;
    const seed = courseDefaultsFromOwner(normalizeCourseSettings(ownerRow));

    const saved = await prisma.courseSetting.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      update: data,
      create: { userId: user.id, courseId, ...seed, ...data },
    });
    return jsonOk(normalizeCourseSettings(saved));
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/settings", req);
  }
}
