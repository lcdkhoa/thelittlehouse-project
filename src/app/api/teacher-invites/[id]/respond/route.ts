import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { teacherInviteRespondSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/teacher-invites/[id]/respond ───────────────────────────────────
// Accept or decline a co-teacher invite. `id` is the CourseTeacher row id.
// Only the invited user may respond.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const { action } = teacherInviteRespondSchema.parse(await req.json());

    const invite = await prisma.courseTeacher.findUnique({
      where: { id },
      select: { userId: true, status: true },
    });
    if (!invite) return jsonError(404, "Invite not found");
    if (invite.userId !== user.id) {
      return jsonError(403, "You are not the invitee");
    }
    if (invite.status !== "PENDING") {
      return jsonError(400, "ALREADY_RESPONDED");
    }

    await prisma.courseTeacher.update({
      where: { id },
      data: { status: action === "accept" ? "ACCEPTED" : "DECLINED" },
    });

    return jsonOk({ status: action === "accept" ? "ACCEPTED" : "DECLINED" });
  } catch (error) {
    return handleApiError(error, "POST /api/teacher-invites/[id]/respond", req);
  }
}
