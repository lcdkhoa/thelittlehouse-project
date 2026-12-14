import type { NextRequest } from "next/server";
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/admin/users/[id]/reset-password ────────────────────────────────
// Send the user a password-reset email (reuses the configured email adapter).
// The admin never sees or sets the password — this only kicks off the standard
// reset flow on the user's behalf. Audited.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const target = await prisma.user.findUnique({
      where: { id },
      select: { email: true, role: true },
    });
    if (!target) return jsonError(404, "User not found");

    // #110: admins cannot trigger password resets for another admin account.
    if (target.role === "admin" && id !== admin.id) {
      throw new DomainError("CANNOT_RESET_ADMIN_PASSWORD", 403);
    }

    await auth.api.requestPasswordReset({
      body: { email: target.email, redirectTo: "/reset-password" },
    });
    await logAdminAction({
      actor: admin,
      action: "password.reset",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
    });
    return jsonOk({ id, sent: true });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/users/[id]/reset-password", req);
  }
}
