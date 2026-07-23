import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({ sessionToken: z.string().min(1, "sessionToken is required") });

// ─── POST /api/admin/users/[id]/sessions/revoke ───────────────────────────────
// Revoke one of a user's sessions (sign them out on that device). Admin-only.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { sessionToken } = bodySchema.parse(await req.json());

    const target = await getTenantDb().user.findUnique({ where: { id }, select: { email: true } });
    if (!target) return jsonError(404, "User not found");

    await auth.api.revokeUserSession({ body: { sessionToken }, headers: req.headers });
    await logAdminAction({
      actor: admin,
      action: "sessions.revoke",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
    });
    return jsonOk({ id, revoked: true });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/users/[id]/sessions/revoke");
  }
}

export const POST = withTenant(POST$route);
