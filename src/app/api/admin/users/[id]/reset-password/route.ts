import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/admin/users/[id]/reset-password ────────────────────────────────
// Send the user a password-reset email (reuses the configured email adapter).
// The admin never sees or sets the password — this only kicks off the standard
// reset flow on the user's behalf. Audited.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    const target = await getTenantDb().user.findUnique({ where: { id }, select: { email: true } });
    if (!target) return jsonError(404, "User not found");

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
    return handleApiError(error, "POST /api/admin/users/[id]/reset-password");
  }
}

export const POST = withTenant(POST$route);
