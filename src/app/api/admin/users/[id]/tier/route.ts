import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { grantTierByAdmin } from "@/lib/subscription";
import { adminSetTierSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/admin/users/[id]/tier ─────────────────────────────────────────
// Grant a subscription tier for a fixed number of months (or reset to free).
// Separate from the profile PATCH on purpose: a paid tier must always be granted
// WITH an expiry, and grantTierByAdmin is the only place that guarantees it.
// Admin-only; audited.
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { tier, months } = adminSetTierSchema.parse(await req.json());

    const target = await getTenantDb().user.findUnique({
      where: { id },
      select: { id: true, email: true, tier: true },
    });
    if (!target) return jsonError(404, "User not found");

    const result = await grantTierByAdmin(id, tier, months);

    await logAdminAction({
      actor: admin,
      action: "user.tier",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
      detail: {
        from: target.tier ?? "free",
        to: result.tier,
        months: months ?? null,
        expiresAt: result.tierExpiresAt?.toISOString() ?? null,
      },
    });

    return jsonOk({
      id,
      tier: result.tier,
      tierExpiresAt: result.tierExpiresAt?.toISOString() ?? null,
      tierStartedAt: result.tierStartedAt?.toISOString() ?? null,
    });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/users/[id]/tier");
  }
}

export const PATCH = withTenant(PATCH$route);
