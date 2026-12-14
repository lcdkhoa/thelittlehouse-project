import type { NextRequest } from "next/server";
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";
import { adminUpdateUserSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/admin/users/[id] ──────────────────────────────────────────────
// Edit a user's profile (name / email / tier). Role/ban/password have their own
// endpoints. Admin-only; audited.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const data = adminUpdateUserSchema.parse(await req.json());

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, tier: true, role: true },
    });
    if (!target) return jsonError(404, "User not found");

    // #110: changing another admin's email would let admin A route a password
    // reset link to an address they control and take over admin B. Same-email
    // payloads (the profile form submits name + email together) stay allowed.
    if (
      target.role === "admin" &&
      target.id !== admin.id &&
      data.email !== undefined &&
      data.email !== target.email.toLowerCase()
    ) {
      throw new DomainError("CANNOT_CHANGE_ADMIN_EMAIL", 403, "email");
    }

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
    return handleApiError(error, "PATCH /api/admin/users/[id]", req);
  }
}

// ─── DELETE /api/admin/users/[id] ─────────────────────────────────────────────
// Delete a user account. Admin-only; audited.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);

    // Prevent self-deletion
    if (id === admin.id) {
      return jsonError(400, "Cannot delete your own admin account");
    }

    const target = await prisma.user.findUnique({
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
    return handleApiError(error, "DELETE /api/admin/users/[id]", req);
  }
}
