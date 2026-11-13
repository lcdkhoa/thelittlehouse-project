import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── DELETE /api/comment-templates/[id] ───────────────────────────────────────
// Owner deletes their own template. Admin may only delete their own templates.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    await requirePermission(req, "delete", "comment_template", { ownerId: user.id });

    const existing = await prisma.commentTemplate.findUnique({
      where: { id },
      select: { id: true, ownerId: true },
    });
    if (!existing) return jsonError(404, "Comment template not found");

    if (existing.ownerId !== user.id) {
      return jsonError(403, "You can only modify your own content");
    }

    await prisma.commentTemplate.delete({ where: { id } });
    return jsonOk({ id, deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/comment-templates/[id]", req);
  }
}
