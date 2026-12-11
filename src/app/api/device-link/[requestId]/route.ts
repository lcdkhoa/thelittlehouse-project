import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ requestId: string }> };

// ─── GET /api/device-link/[requestId] ─────────────────────────────────────────
// Poll endpoint. Returns { status } to anyone holding the unguessable requestId,
// and { status, userAgent, ipAddress, createdAt } only to a signed-in caller
// (the approving device) — never returns a token or claims sessions (H1).
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { requestId } = await params;
    const { user } = await getAuthContext(req);
    const r = await prisma.deviceLoginRequest.findUnique({ where: { requestId } });
    if (!r) return jsonError(404, "Request not found");

    const isPendingOrApproved = r.status === "PENDING" || r.status === "APPROVED";
    const status = isPendingOrApproved && r.expiresAt < new Date() ? "EXPIRED" : r.status;

    if (!user) {
      return jsonOk({ status });
    }

    return jsonOk({
      status,
      userAgent: r.userAgent,
      ipAddress: r.ipAddress,
      createdAt: r.createdAt,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/device-link/[requestId]", req);
  }
}
