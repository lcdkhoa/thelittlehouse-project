import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserDeviceStats } from "@/lib/device-signal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    await requireAdmin(req);

    const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!target) return jsonError(404, "User not found");

    const now = new Date();
    const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [stats, rawItems] = await Promise.all([
      getUserDeviceStats(id, now),
      prisma.loginEvent.findMany({
        where: {
          userId: id,
          createdAt: { gte: since30d },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    ]);

    const items = rawItems.map((item) => {
      const { deviceId, ...rest } = item;
      return {
        ...rest,
        deviceShort: deviceId ? deviceId.slice(0, 6) : null,
      };
    });

    return jsonOk({ stats, items });
  } catch (error) {
    return handleApiError(error, "GET /api/admin/users/[id]/logins", req);
  }
}
