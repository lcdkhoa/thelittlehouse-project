import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { adminSetRoleSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/admin/users/[id]/role ─────────────────────────────────────────
// Set a user's role (student↔teacher only; "admin" is never assignable here).
// Guardrails: an admin can't change their own role, and can't demote the last
// remaining admin (which would lock everyone out of user management).
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { role } = adminSetRoleSchema.parse(await req.json());

    if (id === admin.id) throw new AuthError(403, "You cannot change your own role");

    const target = await getTenantDb().user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true },
    });
    if (!target) return jsonError(404, "User not found");

    if (target.role === "admin") {
      const adminCount = await getTenantDb().user.count({ where: { role: "admin" } });
      if (adminCount <= 1) throw new AuthError(403, "Cannot demote the last admin");
    }

    // The admin plugin types `role` to its built-in roles, but roles are stored
    // as a plain string here (admin/teacher/student) — cast to satisfy the type.
    await auth.api.setRole({
      body: { userId: id, role: role as unknown as "admin" },
      headers: req.headers,
    });
    await logAdminAction({
      actor: admin,
      action: "role.set",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
      detail: { from: target.role, to: role },
    });
    return jsonOk({ id, role });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/users/[id]/role");
  }
}

export const PATCH = withTenant(PATCH$route);
