import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/certificate/issued ─────────────────────────────────
// Lists certificates issued for the course (owner/admin only), with whether a
// revocation request is already pending, so the teacher UI can offer/disable the
// "request revocation" action.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const certs = await getTenantDb().certificate.findMany({
      where: { courseId },
      orderBy: { issuedAt: "desc" },
      select: {
        id: true,
        code: true,
        studentName: true,
        issuedAt: true,
        revoked: true,
        revocationRequests: { where: { status: "pending" }, select: { id: true } },
      },
    });
    return jsonOk(
      certs.map((c) => ({
        id: c.id,
        code: c.code,
        studentName: c.studentName,
        issuedAt: c.issuedAt,
        revoked: c.revoked,
        requestPending: c.revocationRequests.length > 0,
      })),
    );
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/certificate/issued");
  }
}

export const GET = withTenant(GET$route);
