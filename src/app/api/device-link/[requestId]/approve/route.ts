import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import type { DeviceLoginStatus } from "@/lib/status-values";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ requestId: string }> };

// ─── POST /api/device-link/[requestId]/approve ────────────────────────────────
// The authenticated (phone) device approves a pending request.
// It does not receive or store any token (H1): it only marks the request
// APPROVED with approvedById = user.id. The claiming device will mint a NEW session.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { requestId } = await params;
    const user = await requireAuth(req);

    const session = await auth.api.getSession({ headers: req.headers });
    if ((session?.session as { impersonatedBy?: string | null } | undefined)?.impersonatedBy) {
      return jsonError(403, "DEVICE_LINK_IMPERSONATION_FORBIDDEN");
    }

    const r = await prisma.deviceLoginRequest.findUnique({ where: { requestId } });
    if (!r) return jsonError(404, "Request not found");
    if (r.status !== "PENDING") return jsonError(400, "DEVICE_LINK_ALREADY_HANDLED");
    if (r.expiresAt < new Date()) return jsonError(400, "DEVICE_LINK_EXPIRED");

    // Atomic update: only one concurrent approval may win (H1 / D-464).
    const updated = await prisma.deviceLoginRequest.updateMany({
      where: { requestId, status: "PENDING", expiresAt: { gt: new Date() } },
      data: { status: "APPROVED" satisfies DeviceLoginStatus, approvedById: user.id },
    });
    if (updated.count === 0) return jsonError(400, "DEVICE_LINK_ALREADY_HANDLED");

    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "POST /api/device-link/[requestId]/approve", req);
  }
}
