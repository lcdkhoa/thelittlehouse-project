import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { adminOrdersQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/admin/orders ────────────────────────────────────────────────────
// Server-side filtered + paginated order list (PERF-H1). Query params: page,
// pageSize, q (orderCode/email), status, plan, from, to (ISO). Returns
// { orders, total }. `rawPayload` is never projected.
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const { page, pageSize, q, status, plan, provider, from, to } = adminOrdersQuerySchema.parse(
      Object.fromEntries(new URL(req.url).searchParams),
    );

    const where: Prisma.OrderWhereInput = {};
    // `?.length` is required: `{ in: [] }` matches 0 rows, not "no filter".
    if (status?.length) where.status = { in: status };
    if (plan?.length) where.planKey = { in: plan, mode: "insensitive" };
    if (provider?.length) where.provider = { in: provider };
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
      prisma.order.findMany({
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
      prisma.order.count({ where }),
    ]);

    return jsonOk({ orders, total });
  } catch (err) {
    return handleApiError(err, "admin:list-orders", req);
  }
}
