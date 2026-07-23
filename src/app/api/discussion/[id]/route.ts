import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── DELETE /api/discussion/[id] ──────────────────────────────────────────────
// Delete a message: allowed for its author, the course owner (moderation), or an
// admin. Replies cascade.
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const message = await getTenantDb().discussionMessage.findUnique({
      where: { id },
      select: {
        userId: true,
        lesson: {
          select: { module: { select: { course: { select: { id: true } } } } },
        },
      },
    });
    if (!message) return jsonError(404, "Message not found");

    // Moderation is allowed for the message author, an admin, or the teaching
    // team (owner/accepted co-teacher — Phase 13b).
    const isAuthor = message.userId === user.id;
    const canModerate =
      user.role === "admin" || (await isCourseTeacher(user.id, message.lesson.module.course.id));
    if (!isAuthor && !canModerate) {
      return jsonError(403, "You cannot delete this message");
    }

    await getTenantDb().discussionMessage.delete({ where: { id } });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/discussion/[id]");
  }
}

export const DELETE = withTenant(DELETE$route);
