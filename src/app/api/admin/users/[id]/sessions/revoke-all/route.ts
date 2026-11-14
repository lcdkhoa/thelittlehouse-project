import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { logAdminAction } from "@/lib/admin-audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/admin/users/[id]/sessions/revoke-all ───────────────────────────
// Sign out all devices for a user. Admin-only; guarded against self-revocation
// matching the pattern of /ban.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    if (id === admin.id) throw new AuthError(403, "You cannot sign yourself out of all devices");

    const target = await prisma.user.findUnique({ where: { id }, select: { email: true } });
    if (!target) return jsonError(404, "User not found");

    await auth.api.revokeUserSessions({ body: { userId: id }, headers: req.headers });
    await logAdminAction({
      actor: admin,
      action: "sessions.revoke_all",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
    });
    return jsonOk({ id, revokedAll: true });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/users/[id]/sessions/revoke-all", req);
  }
}
