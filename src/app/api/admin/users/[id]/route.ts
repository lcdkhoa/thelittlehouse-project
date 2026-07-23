import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { adminUpdateUserSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/admin/users/[id] ──────────────────────────────────────────────
// Edit a user's profile (name / email / tier). Role/ban/password have their own
// endpoints. Admin-only; audited.
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const data = adminUpdateUserSchema.parse(await req.json());

    const target = await getTenantDb().user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, tier: true },
    });
    if (!target) return jsonError(404, "User not found");

    await auth.api.adminUpdateUser({ body: { userId: id, data }, headers: req.headers });
    await logAdminAction({
      actor: admin,
      action: "user.update",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
      detail: { changed: data },
    });
    return jsonOk({ id, ...data });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/users/[id]");
  }
}

// ─── DELETE /api/admin/users/[id] ─────────────────────────────────────────────
// Delete a user account. Admin-only; audited.
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    // Prevent self-deletion
    if (id === admin.id) {
      return jsonError(400, "Cannot delete your own admin account");
    }

    const target = await getTenantDb().user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true },
    });
    if (!target) return jsonError(404, "User not found");

    // Deletes user from DB (Prisma cascade onDelete deletes referencing rows)
    // and cleans up Better Auth session caches
    await auth.api.removeUser({ body: { userId: id }, headers: req.headers });

    await logAdminAction({
      actor: admin,
      action: "user.delete",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
      detail: { email: target.email, name: target.name },
    });

    return jsonOk({ id, deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/users/[id]");
  }
}

export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
