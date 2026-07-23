import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { FEATURES } from "@/configs/features";
import { courseDefaultsFromOwner, normalizeCourseSettings } from "@/lib/course-settings";
import { requireFeatureForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { courseSettingSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/settings ───────────────────────────────────────────
// The current user's personal viewing settings for this course (defaults if
// none saved yet). Personal prefs — any signed-in user reads/writes their own.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const row = await getTenantDb().courseSetting.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
    });
    return jsonOk(normalizeCourseSettings(row));
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/settings");
  }
}

// ─── PUT /api/courses/[id]/settings ───────────────────────────────────────────
// Upsert the current user's settings for this course.
async function PUT$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);

    const course = await getTenantDb().course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        ownerId: true,
        owner: { select: { tier: true, tierExpiresAt: true } },
      },
    });
    if (!course) return jsonError(404, "Course not found");

    const data = courseSettingSchema.parse(await req.json());

    // A custom content background (color/image) is a gated capability
    // (customize_appearance) resolved on the course OWNER's effective tier —
    // a premium+ teacher unlocks it for every learner in their course; learners
    // are never upsold for it themselves (D-152). Admin requesters bypass.
    // "none" and the other reading prefs stay free.
    if ((data.bgType && data.bgType !== "none") || data.bgColor || data.bgImage) {
      if (user.role !== "admin") {
        const ownerTier = effectiveTier(
          course.owner?.tier,
          course.owner?.tierExpiresAt,
          new Date(),
        );
        await requireFeatureForTier(ownerTier, FEATURES.CUSTOMIZE_APPEARANCE);
      }
    }

    // Seed a new personal row from the course default (the owner's appearance) so
    // a learner's first change keeps inheriting the author's look for the fields
    // they didn't touch. An existing row is just patched. Owners seed from system
    // defaults (they don't inherit from themselves).
    const ownerRow =
      course.ownerId && course.ownerId !== user.id
        ? await getTenantDb().courseSetting.findUnique({
            where: { userId_courseId: { userId: course.ownerId, courseId } },
          })
        : null;
    const seed = courseDefaultsFromOwner(normalizeCourseSettings(ownerRow));

    const saved = await getTenantDb().courseSetting.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      update: data,
      create: { userId: user.id, courseId, ...seed, ...data },
    });
    return jsonOk(normalizeCourseSettings(saved));
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/settings");
  }
}

export const GET = withTenant(GET$route);
export const PUT = withTenant(PUT$route);
