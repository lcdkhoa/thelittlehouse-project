import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ requestId: string }> };

// ─── GET /api/device-link/[requestId] ─────────────────────────────────────────
// Poll endpoint. Status check only. The device claiming the session calls
// POST /api/auth/device-link/claim with its pollSecret cookie once APPROVED.
// Returns { status, userAgent, ipAddress, createdAt } — no token or cookie read (H1).
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const { requestId } = await params;
    const r = await prisma.deviceLoginRequest.findUnique({ where: { requestId } });
    if (!r) return jsonError(404, "Request not found");

    const isPendingOrApproved = r.status === "PENDING" || r.status === "APPROVED";
    const status = isPendingOrApproved && r.expiresAt < new Date() ? "EXPIRED" : r.status;

    return jsonOk({
      status,
      userAgent: r.userAgent,
      ipAddress: r.ipAddress,
      createdAt: r.createdAt,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/device-link/[requestId]", _req);
  }
}
