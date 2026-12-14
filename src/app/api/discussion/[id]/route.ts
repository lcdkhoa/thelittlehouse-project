import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { destroyUnreferencedDiscussionImages } from "@/lib/discussion-image";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── DELETE /api/discussion/[id] ──────────────────────────────────────────────
// Delete a message: allowed for its author, the course owner (moderation), or an
// admin. Replies cascade.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const message = await prisma.discussionMessage.findUnique({
      where: { id },
      select: {
        userId: true,
        parentId: true,
        fields: true,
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
    // A structured (field-based) top-level post carries lesson data, not just the
    // author's words — only the teaching team may remove it (spec 2026-11-23 §7).
    if (!canModerate && isAuthor && message.parentId === null && message.fields !== null) {
      return jsonError(403, "Structured posts cannot be deleted by their author");
    }

    const imageRows = await prisma.discussionMessage.findMany({
      where: { OR: [{ id }, { parentId: id }] },
      select: { imageUrl: true },
    });

    await prisma.discussionMessage.delete({ where: { id } });
    await destroyUnreferencedDiscussionImages(imageRows.map((r) => r.imageUrl));
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/discussion/[id]", req);
  }
}
