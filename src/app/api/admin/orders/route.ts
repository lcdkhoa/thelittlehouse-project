import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { handleApiError, jsonOk } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    // Project only the columns the admin table/detail modal render. Notably this
    // drops `rawPayload` (full gateway IPN blobs) which the UI never uses and
    // which otherwise ships on every row of every page load.
    // NOTE: filtering/search is still client-side; server-side pagination is a
    // follow-up (see audit PERF-H1) once the table grows.
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: "desc" },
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
    });

    return jsonOk(orders);
  } catch (err) {
    return handleApiError(err, "admin:list-orders");
  }
}
