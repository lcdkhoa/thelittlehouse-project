import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { auth } from "@/lib/auth-server";
import { selfRoleSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/account/role ───────────────────────────────────────────────────
// Applies the student/teacher choice made at signup to the CURRENT user. There
// is no gatekeeping between student and teacher (product decision D-07), but
// "admin" can never be self-assigned — only these two values are accepted.
// Admins are excluded from being downgraded through this endpoint.
async function POST$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { role } = selfRoleSchema.parse(await req.json());

    // Never let an admin silently demote themselves via the signup flow.
    if (user.role === "admin") {
      return jsonOk({ id: user.id, role: user.role });
    }

    // Update using Better Auth API to invalidate/update session cache (Redis)
    await auth.api.updateUser({
      body: { role },
      headers: req.headers,
    });

    const updated = await getTenantDb().user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, role: true },
    });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "POST /api/account/role");
  }
}

export const POST = withTenant(POST$route);
