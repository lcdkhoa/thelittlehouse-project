import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { getCertDownloadUrl } from "@/utils/cert-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ courseId: string }> };

// ─── GET /api/account/certs/[courseId] ────────────────────────────────────────
// Returns a short-lived presigned R2 download URL for the current user's
// certificate. 404 if not issued, 410 if revoked.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { courseId } = await params;
    const user = await requireAuth(req);

    const cert = await getTenantDb().certificate.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { code: true, fileKey: true, issuedAt: true, revoked: true },
    });
    if (!cert) return jsonError(404, "Certificate not yet issued");
    if (cert.revoked) return jsonError(410, "Certificate has been revoked");

    const url = await getCertDownloadUrl(cert.fileKey, `certificate-${cert.code}.pdf`);
    if (!url) return jsonError(404, "Certificate file not found");

    return jsonOk({ url, issuedAt: cert.issuedAt, code: cert.code });
  } catch (error) {
    return handleApiError(error, "GET /api/account/certs/[courseId]");
  }
}

export const GET = withTenant(GET$route);
