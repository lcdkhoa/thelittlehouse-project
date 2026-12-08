import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { FEATURES } from "@/configs/features";
import { getCourseViewAccess } from "@/lib/course-access";
import { requireFeature, requireWithinForTier } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { changedFields, recordCourseEdit } from "@/lib/course-edit-log";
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

    // shareToken không bao giờ được trả ra ngoài qua GET /api/courses/[id] (D-444 R2-C1).
    const { shareToken: _shareToken, ...cleanCourse } = course as Record<string, unknown>;

    // Người không phiên: trả metadata, che hết media bài học (không còn ngoại lệ bài học thử).
    if (!ctx.user && course.modules) {
      const safeModules = course.modules.map((m) => ({
        ...m,
        lessons: (m.lessons ?? []).map((l) => ({
          ...l,
          videoUrl: null,
          bunnyVideoId: null,
          audioUrl: null,
          audioTranscript: null,
        })),
      }));
      return jsonOk({ ...cleanCourse, modules: safeModules });
    }

    return jsonOk(cleanCourse);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]", req);
  }
}

// ─── PATCH /api/courses/[id] ──────────────────────────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await prisma.course.findUnique({
      where: { id },
      select: {
        ownerId: true,
        slug: true,
        title: true,
        excerpt: true,
        description: true,
        coverImage: true,
        coverPosition: true,
        categoryId: true,
        level: true,
        tags: true,
        visibility: true,
        sortOrder: true,
        accentKey: true,
        bgType: true,
        bgColor: true,
        bgImage: true,
        outcomes: true,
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

    // Global catalog order is admin-curated (H6 / D-464); drop non-admin sortOrder.
    if (ctx.user?.role !== "admin") {
      delete data.sortOrder;
    }

    // Owner-only settings: re-scoping (visibility), re-branding (accent) or
    // re-shelving (series, D-147) a course is reserved for the owner — a
    // co-teacher authors content but does not change these (13b allowlist).
    const changingVisibility =
      data.visibility !== undefined && data.visibility !== existing.visibility;
    const changingAccent = data.accentKey !== undefined && data.accentKey !== existing.accentKey;
    // The content background is course branding just like the accent — the owner
    // sets the look every learner sees, so a co-teacher must not change it.
    const changingBg =
      (data.bgType !== undefined && data.bgType !== existing.bgType) ||
      (data.bgColor !== undefined && (data.bgColor ?? null) !== existing.bgColor) ||
      (data.bgImage !== undefined && (data.bgImage ?? null) !== existing.bgImage);
    const changingSeries =
      (data.seriesId !== undefined && (data.seriesId ?? null) !== existing.seriesId) ||
      (data.seriesOrder !== undefined && data.seriesOrder !== existing.seriesOrder);
    if (changingVisibility || changingAccent || changingBg || changingSeries) {
      await requirePermission(req, "update", "course", { courseId: id, requireOwner: true });
    }

    // A course may only be shelved into a NEW series the actor owns (admin
    // bypass). null unassigns and a re-sent unchanged seriesId stays untouched
    // — neither is gated beyond the owner-only check above.
    if (typeof data.seriesId === "string" && data.seriesId !== existing.seriesId) {
      const series = await prisma.courseSeries.findUnique({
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
      const current = await prisma.course.count({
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

    // Gate TURNING ON a content background (customize_appearance, same umbrella
    // as the accent — D-152). The check is on the actor's plan, which IS the
    // owner's here: the block above already restricts this change to the owner
    // (admin bypasses both). Going back to "none" is never gated, so an owner
    // whose plan lapsed can always switch it off.
    if (changingBg && (data.bgType ?? existing.bgType) !== "none") {
      await requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE);
    }

    const updated = await prisma.course.update({ where: { id }, data, select: COURSE_CARD_SELECT });
    const fields = changedFields(
      existing as Record<string, unknown>,
      data as Record<string, unknown>,
    );
    if (fields.length > 0) {
      try {
        await recordCourseEdit({
          courseId: id,
          actor: { id: ctx.user!.id, impersonatedBy: ctx.user!.impersonatedBy },
          targetType: "COURSE",
          targetId: id,
          targetLabel: updated.title ?? existing.title,
          action: "UPDATE",
          fields,
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/courses/[id]", req);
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
    return handleApiError(error, "DELETE /api/courses/[id]", req);
  }
}
