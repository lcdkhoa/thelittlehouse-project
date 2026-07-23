import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { requireAdmin } from "@/lib/auth";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { adminAuditLogsQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/admin/audit-logs ─────────────────────────────────────────────────
// Server-side filtered + paginated view of the unified admin audit trail
// (D-156 — merged the narrow course-backup log into AdminAuditLog). Query
// params: page, pageSize, action, actor (email substring), from, to (ISO).
async function GET$route(req: NextRequest) {
  try {
    await requireAdmin(req);

    const { page, pageSize, action, actor, from, to } = adminAuditLogsQuerySchema.parse(
      Object.fromEntries(new URL(req.url).searchParams),
    );

    const where: Prisma.AdminAuditLogWhereInput = {};
    if (action) where.action = action;
    if (actor) where.actorEmail = { contains: actor, mode: "insensitive" };
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }

    const [logs, total] = await Promise.all([
      getTenantDb().adminAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      getTenantDb().adminAuditLog.count({ where }),
    ]);

    return jsonOk({ logs, total });
  } catch (err) {
    return handleApiError(err, "admin:list-audit-logs");
  }
}

export const GET = withTenant(GET$route);
