import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveSessionClassId } from "@/lib/live-session-class";
import { deleteLiveSessionReminder, upsertLiveSessionReminder } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { liveSessionUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Resolve a session's course context for auth. */
async function getSessionContext(sessionId: string) {
  return prisma.liveSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      courseId: true,
      classId: true,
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
export async function PATCH(req: NextRequest, { params }: Params) {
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

    // classId: undefined = keep; null = whole course; string = that class.
    // Re-validate only on a real change, so editing a session of an ENDED class
    // (or re-sending its current classId) still works.
    let nextClassId: string | null | undefined = undefined;
    if (updates.classId !== undefined && updates.classId !== session.classId) {
      nextClassId = await resolveSessionClassId(session.courseId, updates.classId);
    }

    const updated = await prisma.liveSession.update({
      where: { id },
      data: {
        ...(nextClassId !== undefined ? { classId: nextClassId } : {}),
        ...(updates.title !== undefined ? { title: updates.title } : {}),
        ...(updates.url !== undefined ? { url: updates.url } : {}),
        ...(updates.note !== undefined ? { note: updates.note ?? null } : {}),
        ...(updates.startsAt !== undefined ? { startsAt: updates.startsAt } : {}),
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
      classId: nextClassId !== undefined ? nextClassId : session.classId,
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
    return handleApiError(error, "PATCH /api/sessions/[id]", req);
  }
}

// ─── DELETE /api/sessions/[id] ────────────────────────────────────────────────
// Delete a live session + its reminder notification. Owner/co-teacher.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const session = await getSessionContext(id);
    if (!session) return jsonError(404, "Session not found");

    await requirePermission(req, "delete", "course", {
      courseId: session.courseId,
    });

    // Delete the linked reminder first, then the session.
    await deleteLiveSessionReminder(id);
    await prisma.liveSession.delete({ where: { id } });

    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/sessions/[id]", req);
  }
}
