import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { deviceApproveSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ requestId: string }> };

// ─── POST /api/device-link/[requestId]/approve ────────────────────────────────
// The authenticated (phone) device approves a pending request, attaching the
// Better Auth one-time token it generated. The desktop then claims that token.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { requestId } = await params;
    const user = await requireAuth(req);
    const { token } = deviceApproveSchema.parse(await req.json());

    const r = await getTenantDb().deviceLoginRequest.findUnique({ where: { requestId } });
    if (!r) return jsonError(404, "Request not found");
    if (r.status !== "PENDING") return jsonError(400, "Yêu cầu đã được xử lý.");
    if (r.expiresAt < new Date()) return jsonError(400, "Yêu cầu đã hết hạn.");

    await getTenantDb().deviceLoginRequest.update({
      where: { requestId },
      data: { status: "APPROVED", token, approvedById: user.id },
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "POST /api/device-link/[requestId]/approve");
  }
}

export const POST = withTenant(POST$route);
