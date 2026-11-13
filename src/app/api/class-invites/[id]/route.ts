import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── DELETE /api/class-invites/[id] ───────────────────────────────────────────
// Giáo viên thu hồi lời mời. S4: giải courseId từ classId của lời mời, không tin
// courseId client.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const invite = await prisma.classInvite.findUnique({
      where: { id },
      select: { id: true, classId: true },
    });
    if (!invite) return jsonError(404, "CLASS_INVITE_NOT_FOUND");

    const { courseId } = await resolveClassCourse(invite.classId);
    await requirePermission(req, "delete", "class", { courseId });
    await prisma.classInvite.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/class-invites/[id]", req);
  }
}
