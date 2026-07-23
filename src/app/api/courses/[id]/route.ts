import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { FEATURES } from "@/configs/features";
import { getCourseViewAccess } from "@/lib/course-access";
import { requireFeature, requireWithinForTier } from "@/lib/entitlements";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { effectiveTier } from "@/lib/subscription-core";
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
async function GET$route(req: NextRequest, { params }: Params) {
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
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await getTenantDb().course.findUnique({
      where: { id },
      select: {
        ownerId: true,
        visibility: true,
        accentKey: true,
        seriesId: true,
        seriesOrder: true,
        owner: { select: { tier: true, tierExpiresAt: true } },
      },
    });
    if (!existing) return jsonError(404, "Course not found");

    // Base write is team-aware: owner/admin/accepted co-teacher may edit course
    // metadata (title/description/category…) — Phase 13b.
    const ctx = await requirePermission(req, "update", "course", { courseId: id });
    const data = courseUpdateSchema.parse(await req.json());

    // Owner-only settings: re-scoping (visibility), re-branding (accent) or
    // re-shelving (series, D-147) a course is reserved for the owner — a
    // co-teacher authors content but does not change these (13b allowlist).
    const changingVisibility =
      data.visibility !== undefined && data.visibility !== existing.visibility;
    const changingAccent = data.accentKey !== undefined && data.accentKey !== existing.accentKey;
    const changingSeries =
      (data.seriesId !== undefined && (data.seriesId ?? null) !== existing.seriesId) ||
      (data.seriesOrder !== undefined && data.seriesOrder !== existing.seriesOrder);
    if (changingVisibility || changingAccent || changingSeries) {
      await requirePermission(req, "update", "course", { courseId: id, requireOwner: true });
    }

    // A course may only be shelved into a NEW series the actor owns (admin
    // bypass). null unassigns and a re-sent unchanged seriesId stays untouched
    // — neither is gated beyond the owner-only check above.
    if (typeof data.seriesId === "string" && data.seriesId !== existing.seriesId) {
      const series = await getTenantDb().courseSeries.findUnique({
        where: { id: data.seriesId },
        select: { ownerId: true },
      });
      if (!series) return jsonError(404, "Series not found");
      if (ctx.user?.role !== "admin" && series.ownerId !== ctx.user?.id) {
        return jsonError(403, "You can only assign your own series");
      }
    }

    // Gate the transition INTO Private by the OWNER's plan (max_private_courses),
    // resolved on the owner's effective tier — never the acting requester's, so
    // the count (owner's private courses) and the limit come from the same person
    // (the D-203 actor-vs-owner rule). Only when actually flipping to PRIVATE —
    // editing an already-private course must not be blocked. Admin bypasses.
    if (data.visibility === "PRIVATE" && existing.visibility !== "PRIVATE") {
      const current = await getTenantDb().course.count({
        where: { ownerId: existing.ownerId, visibility: "PRIVATE", id: { not: id } },
      });
      if (ctx.user?.role !== "admin") {
        const ownerTier = effectiveTier(
          existing.owner?.tier,
          existing.owner?.tierExpiresAt,
          new Date(),
        );
        await requireWithinForTier(ownerTier, FEATURES.MAX_PRIVATE_COURSES, current);
      }
    }

    // Gate SETTING a course accent by the owner's plan (customize_appearance,
    // same umbrella as the player background — D-121). Clearing (null) and
    // saves that don't touch the accent are never gated.
    if (data.accentKey != null && data.accentKey !== existing.accentKey) {
      await requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE);
    }

    const updated = await getTenantDb().course.update({ where: { id }, data, select: COURSE_CARD_SELECT });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/courses/[id]");
  }
}

// ─── DELETE /api/courses/[id] ─────────────────────────────────────────────────
// Cascades modules/lessons/quizzes/etc in the DB; lesson bodies in R2 are
// removed best-effort (a failure there must not fail the request).
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await getTenantDb().course.findUnique({ where: { id }, select: { ownerId: true } });
    if (!existing) return jsonError(404, "Course not found");

    await requirePermission(req, "delete", "course", { ownerId: existing.ownerId });

    const lessons = await getTenantDb().lesson.findMany({
      where: { module: { courseId: id } },
      select: { id: true },
    });
    await getTenantDb().course.delete({ where: { id } });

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

export const GET = withTenant(GET$route);
export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
