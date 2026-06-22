import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ requestId: string }> };

// ─── GET /api/device-link/[requestId] ─────────────────────────────────────────
// Poll endpoint. Returns the device info (for the approval screen) and, once
// APPROVED, the one-time token the desktop claims to sign in. Possession of the
// (high-entropy) requestId is the authorization to read this.
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const { requestId } = await params;
    const r = await prisma.deviceLoginRequest.findUnique({ where: { requestId } });
    if (!r) return jsonError(404, "Request not found");

    const status = r.status === "PENDING" && r.expiresAt < new Date() ? "EXPIRED" : r.status;
    return jsonOk({
      status,
      userAgent: r.userAgent,
      createdAt: r.createdAt,
      token: status === "APPROVED" ? r.token : null,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/device-link/[requestId]");
  }
}
