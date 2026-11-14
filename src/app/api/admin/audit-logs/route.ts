import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { adminAuditLogsQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/admin/audit-logs ─────────────────────────────────────────────────
// Server-side filtered + paginated view of the unified admin audit trail
// (D-156 — merged the narrow course-backup log into AdminAuditLog). Query
// params: page, pageSize, action, actor (email substring), from, to (ISO).
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const { page, pageSize, action, resource, actor, from, to } = adminAuditLogsQuerySchema.parse(
      Object.fromEntries(new URL(req.url).searchParams),
    );

    const where: Prisma.AdminAuditLogWhereInput = {};
    if (action?.length) where.action = { in: action };
    if (resource?.length) where.resource = { in: resource };
    if (actor) where.actorEmail = { contains: actor, mode: "insensitive" };
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }

    const [logs, total] = await Promise.all([
      prisma.adminAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.adminAuditLog.count({ where }),
    ]);

    return jsonOk({ logs, total });
  } catch (err) {
    return handleApiError(err, "admin:list-audit-logs", req);
  }
}
