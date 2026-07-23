import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { deleteLiveSessionReminder, upsertLiveSessionReminder } from "@/lib/notifications";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { liveSessionUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Resolve a session's course context for auth. */
async function getSessionContext(sessionId: string) {
  return getTenantDb().liveSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      courseId: true,
      title: true,
      url: true,
      note: true,
      startsAt: true,
      durationMinutes: true,
      course: {
        select: {
          title: true,
          slug: true,
          ownerId: true,
          owner: { select: { tier: true, tierExpiresAt: true } },
        },
      },
    },
  });
}

// ─── PATCH /api/sessions/[id] ─────────────────────────────────────────────────
// Update a live session. Owner/co-teacher.
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const session = await getSessionContext(id);
    if (!session) return jsonError(404, "Session not found");

    await requirePermission(req, "update", "course", {
      courseId: session.courseId,
    });

    const updates = liveSessionUpdateSchema.parse(await req.json());

    // If startsAt is being updated, ensure it's in the future.
    if (updates.startsAt && updates.startsAt.getTime() <= Date.now()) {
      return jsonError(400, "STARTS_AT_FUTURE");
    }

    const updated = await getTenantDb().liveSession.update({
      where: { id },
      data: {
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.url !== undefined ? { url: updates.url } : {}),
        ...(updates.note !== undefined ? { note: updates.note ?? null } : {}),
        ...(updates.startsAt !== undefined ? { startsAt: updates.startsAt } : {}),
        /* v8 ignore next -- liveSessionUpdateSchema's durationMinutes carries
           `.default(60)`, so zod always fills it in on parse; this field can
           never actually be `undefined` post-parse, making the `: {}` branch
           unreachable through any real request. */
        ...(updates.durationMinutes !== undefined
          ? { durationMinutes: updates.durationMinutes }
          : {}),
      },
    });

    // Re-upsert the reminder with potentially new startsAt.
    const effectiveStartsAt = updates.startsAt ?? session.startsAt;
    const effectiveTitle = updates.title ?? session.title;
    const reminderAt = new Date(new Date(effectiveStartsAt).getTime() - 30 * 60_000);

    await upsertLiveSessionReminder({
      liveSessionId: id,
      courseId: session.courseId,
      title: "Buổi học trực tuyến sắp bắt đầu",
      body: `"${effectiveTitle}" của ${session.course.title} sắp bắt đầu.`,
      // The player resolves by slug, not id (see /courses/[slug]).
      ctaUrl: session.course.slug
        ? `/courses/${session.course.slug}`
        : `/courses/${session.courseId}`,
      publishAt: reminderAt > new Date() ? reminderAt : new Date(),
    });

    return jsonOk({ id: updated.id });
  } catch (error) {
    return handleApiError(error, "PATCH /api/sessions/[id]");
  }
}

// ─── DELETE /api/sessions/[id] ────────────────────────────────────────────────
// Delete a live session + its reminder notification. Owner/co-teacher.
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const session = await getSessionContext(id);
    if (!session) return jsonError(404, "Session not found");

    await requirePermission(req, "delete", "course", {
      courseId: session.courseId,
    });

    // Delete the linked reminder first, then the session.
    await deleteLiveSessionReminder(session.courseId, id);
    await getTenantDb().liveSession.delete({ where: { id } });

    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/sessions/[id]");
  }
}

export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
