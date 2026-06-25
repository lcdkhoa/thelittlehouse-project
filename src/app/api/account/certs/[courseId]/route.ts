import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCertPresignedUrl } from "@/utils/cert-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ courseId: string }> };

// ─── GET /api/account/certs/[courseId] ────────────────────────────────────────
// Returns a short-lived presigned R2 download URL for the current user's
// certificate. 404 if not enrolled or cert not yet issued. The presigned URL
// is returned in the JSON body so the client can trigger a download without
// the browser needing to send auth cookies to R2.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { courseId } = await params;
    const user = await requireAuth(req);

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { certUrl: true, certIssuedAt: true },
    });

    if (!enrollment) return jsonError(404, "Enrollment not found");
    if (!enrollment.certUrl) return jsonError(404, "Certificate not yet issued");

    // Generate a 1-hour presigned URL from the stored R2 object key.
    const presignedUrl = await getCertPresignedUrl(user.id, courseId);
    if (!presignedUrl) return jsonError(404, "Certificate file not found");

    return jsonOk({
      url: presignedUrl,
      issuedAt: enrollment.certIssuedAt,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/account/certs/[courseId]");
  }
}
