import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const revokeSessionBodySchema = z.object({
  sessionToken: z.string().min(1, "sessionToken is required"),
});

// ─── POST /api/admin/users/[id]/sessions/revoke ───────────────────────────────
// Revoke one of a user's sessions (sign them out on that device). Admin-only.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { sessionToken } = revokeSessionBodySchema.parse(await req.json());

    const target = await prisma.user.findUnique({ where: { id }, select: { email: true } });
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
    return handleApiError(error, "POST /api/admin/users/[id]/sessions/revoke", req);
  }
}
