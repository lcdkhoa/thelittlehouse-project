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
  sessionId: z.string().min(1, "sessionId is required").max(200),
});

// ─── POST /api/admin/users/[id]/sessions/revoke ───────────────────────────────
// Revoke one of a user's sessions (sign them out on that device). Admin-only.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { sessionId } = revokeSessionBodySchema.parse(await req.json());

    const target = await prisma.user.findUnique({ where: { id }, select: { email: true } });
    if (!target) return jsonError(404, "User not found");

    // #113: resolve sessionId against {id}'s own session list so an admin
    // cannot pass another user's session token/id and forge the audit target.
    const listed = await auth.api.listUserSessions({
      body: { userId: id },
      headers: req.headers,
    });
    const found = (listed.sessions ?? []).find((s) => s.id === sessionId);
    if (!found) return jsonError(404, "Session not found");

    await auth.api.revokeUserSession({
      body: { sessionToken: found.token },
      headers: req.headers,
    });
    await logAdminAction({
      actor: admin,
      action: "sessions.revoke",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
      detail: { sessionId },
    });
    return jsonOk({ id, revoked: true });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/users/[id]/sessions/revoke", req);
  }
}
