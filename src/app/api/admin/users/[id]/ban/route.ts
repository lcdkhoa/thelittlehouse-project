import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";
import { adminBanSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function targetEmail(id: string): Promise<string | null> {
  const u = await prisma.user.findUnique({ where: { id }, select: { email: true } });
  return u?.email ?? null;
}

// ─── POST /api/admin/users/[id]/ban ───────────────────────────────────────────
// Ban a user (optionally with a reason + expiry). Can't ban yourself. Audited.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    if (id === admin.id) throw new AuthError(403, "You cannot ban yourself");

    const { reason, banExpiresIn } = adminBanSchema.parse(await req.json().catch(() => ({})));
    const email = await targetEmail(id);
    if (!email) return jsonError(404, "User not found");

    await auth.api.banUser({
      body: { userId: id, banReason: reason, banExpiresIn },
      headers: req.headers,
    });
    await logAdminAction({
      actor: admin,
      action: "user.ban",
      resource: "user",
      targetId: id,
      targetLabel: email,
      detail: { reason: reason ?? null, banExpiresIn: banExpiresIn ?? null },
    });
    return jsonOk({ id, banned: true });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/users/[id]/ban", req);
  }
}

// ─── DELETE /api/admin/users/[id]/ban ─────────────────────────────────────────
// Lift a ban. Audited.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const email = await targetEmail(id);
    if (!email) return jsonError(404, "User not found");

    await auth.api.unbanUser({ body: { userId: id }, headers: req.headers });
    await logAdminAction({
      actor: admin,
      action: "user.unban",
      resource: "user",
      targetId: id,
      targetLabel: email,
    });
    return jsonOk({ id, banned: false });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/users/[id]/ban", req);
  }
}
