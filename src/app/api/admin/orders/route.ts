import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { requireAdmin } from "@/lib/auth";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { adminOrdersQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/admin/orders ────────────────────────────────────────────────────
// Server-side filtered + paginated order list (PERF-H1). Query params: page,
// pageSize, q (orderCode/email), status, plan, from, to (ISO). Returns
// { orders, total }. `rawPayload` is never projected.
async function GET$route(req: NextRequest) {
  try {
    await requireAdmin(req);

    const { page, pageSize, q, status, plan, from, to } = adminOrdersQuerySchema.parse(
      Object.fromEntries(new URL(req.url).searchParams),
    );

    const where: Prisma.OrderWhereInput = {};
    if (status) where.status = status;
    if (plan) where.planKey = { equals: plan, mode: "insensitive" };
    if (q) {
      where.OR = [
        { orderCode: { contains: q, mode: "insensitive" } },
        { user: { email: { contains: q, mode: "insensitive" } } },
      ];
    }
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }

    const [orders, total] = await Promise.all([
      getTenantDb().order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          orderCode: true,
          planKey: true,
          interval: true,
          amount: true,
          provider: true,
          status: true,
          createdAt: true,
          user: { select: { id: true, name: true, email: true } },
        },
      }),
      getTenantDb().order.count({ where }),
    ]);

    return jsonOk({ orders, total });
  } catch (err) {
    return handleApiError(err, "admin:list-orders");
  }
}

export const GET = withTenant(GET$route);
