import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Restricted to the impersonation events the admin UI records from the client.
// Impersonation must set a session cookie, so it runs client-side via the auth
// client; the UI calls this FIRST (while still admin) to record it, then swaps
// the session. Other admin actions audit themselves server-side.
const bodySchema = z.object({
  targetUserId: z.string().min(1),
  action: z.enum(["impersonate.start"]),
});

// ─── POST /api/admin/audit ────────────────────────────────────────────────────
async function POST$route(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const { targetUserId, action } = bodySchema.parse(await req.json());

    const target = await getTenantDb().user.findUnique({
      where: { id: targetUserId },
      select: { email: true },
    });
    if (!target) return jsonError(404, "User not found");

    await logAdminAction({
      actor: admin,
      action,
      resource: "user",
      targetId: targetUserId,
      targetLabel: target.email,
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/audit");
  }
}

export const POST = withTenant(POST$route);
