import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/class-invites/[id]/decline ─────────────────────────────────────
// Từ chối lời mời. Không tiêu ghế, không tạo Enrollment/Membership.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const invite = await prisma.classInvite.findUnique({
      where: { id },
      select: { id: true, email: true, status: true },
    });
    if (!invite) return jsonError(404, "CLASS_INVITE_NOT_FOUND");
    if (invite.email !== user.email.toLowerCase()) {
      throw new DomainError("CLASS_INVITE_NOT_YOURS", 403);
    }
    if (invite.status !== "PENDING") {
      throw new DomainError("CLASS_INVITE_ALREADY_ANSWERED", 409);
    }

    await prisma.classInvite.update({
      where: { id },
      data: { status: "DECLINED", respondedAt: new Date() },
    });
    return jsonOk({ declined: true });
  } catch (error) {
    return handleApiError(error, "POST /api/class-invites/[id]/decline", req);
  }
}
