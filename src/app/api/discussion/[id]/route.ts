import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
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
        lesson: { select: { module: { select: { course: { select: { ownerId: true } } } } } },
      },
    });
    if (!message) return jsonError(404, "Message not found");

    const isAuthor = message.userId === user.id;
    const isCourseOwner = message.lesson.module.course.ownerId === user.id;
    if (!isAuthor && !isCourseOwner && user.role !== "admin") {
      return jsonError(403, "You cannot delete this message");
    }

    await prisma.discussionMessage.delete({ where: { id } });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/discussion/[id]");
  }
}
