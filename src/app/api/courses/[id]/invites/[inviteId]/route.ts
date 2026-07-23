import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; inviteId: string }> };

// ─── DELETE /api/courses/[id]/invites/[inviteId] ──────────────────────────────
// Revoke an invite. Owner/admin only. Scoped by courseId so an invite id can't
// be used to delete another course's invite.
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id, inviteId } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    await requirePermission(req, "delete", "course", { ownerId: owner.ownerId });
    const { count } = await getTenantDb().courseInvite.deleteMany({
      where: { id: inviteId, courseId: id },
    });
    if (count === 0) return jsonError(404, "Invite not found");
    return jsonOk({ id: inviteId });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/invites/[inviteId]");
  }
}

export const DELETE = withTenant(DELETE$route);
