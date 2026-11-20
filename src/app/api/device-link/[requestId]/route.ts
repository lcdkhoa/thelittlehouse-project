import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { matchesPollSecret, pollCookieName } from "@/lib/device-link";
import { prisma } from "@/lib/prisma";
import type { DeviceLoginStatus } from "@/lib/status-values";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ requestId: string }> };

// ─── GET /api/device-link/[requestId] ─────────────────────────────────────────
// Poll endpoint. Device info (status/userAgent/ipAddress) is readable by anyone
// holding the requestId — the approval screen on the OTHER device needs it. The
// one-time `token`, however, is returned ONLY to the creating device (matching
// pollSecret cookie) and is single-use: on delivery the request is atomically
// flipped to CONSUMED and the token cleared. See SEC-H3.
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const { requestId } = await params;
    const r = await prisma.deviceLoginRequest.findUnique({ where: { requestId } });
    if (!r) return jsonError(404, "Request not found");

    const status = r.status === "PENDING" && r.expiresAt < new Date() ? "EXPIRED" : r.status;

    const base = {
      status,
      userAgent: r.userAgent,
      ipAddress: r.ipAddress,
      createdAt: r.createdAt,
    };

    if (status !== "APPROVED") {
      return jsonOk({ ...base, token: null });
    }

    // Only the creating device (holding the pollSecret cookie) may claim the token.
    const cookie = (await cookies()).get(pollCookieName(requestId))?.value;
    if (!matchesPollSecret(cookie, r.pollSecret)) {
      return jsonOk({ ...base, token: null });
    }

    // Single-use claim: only the poll that wins this update gets the token.
    const claimed = await prisma.deviceLoginRequest.updateMany({
      where: { requestId, status: "APPROVED" },
      data: { status: "CONSUMED" satisfies DeviceLoginStatus, token: null },
    });
    return jsonOk({ ...base, token: claimed.count === 1 ? r.token : null });
  } catch (error) {
    return handleApiError(error, "GET /api/device-link/[requestId]", _req);
  }
}
