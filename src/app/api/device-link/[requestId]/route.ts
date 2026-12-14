import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ requestId: string }> };

// ─── GET /api/device-link/[requestId] ─────────────────────────────────────────
// Poll endpoint (unguessable requestId; approving device reads UA/IP/createdAt).
// Returns { status } to anyone; device info only to a signed-in caller. Never a token (H1).
export async function GET(req: NextRequest, { params }: Params) {
  try {
    // 2 s poll × 20 screens behind one school NAT (plus approving phone's single GET).
    await enforceRateLimit("device-link-poll:" + clientIp(req), {
      name: "device-link-poll",
      limit: 600,
      windowSec: 60,
    });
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
