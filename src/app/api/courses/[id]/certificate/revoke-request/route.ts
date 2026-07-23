import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { sendEmail } from "@/lib/email";
import { createTransactionalNotification } from "@/lib/notifications";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { certRevokeRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";

// ─── POST /api/courses/[id]/certificate/revoke-request ────────────────────────
// A teacher requests revocation of an issued certificate. Teachers cannot revoke
// directly; this records a request and notifies admins (in-app + email). An admin
// approves/rejects via /api/admin/certificates/[code]/revoke.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const { user } = await requireCertOwner(req, courseId);
    const { certificateId, reason } = certRevokeRequestSchema.parse(await req.json());

    const cert = await getTenantDb().certificate.findUnique({
      where: { id: certificateId },
      select: { id: true, courseId: true, code: true, studentName: true, revoked: true },
    });
    if (!cert || cert.courseId !== courseId) return jsonError(404, "Certificate not found");
    if (cert.revoked) return jsonError(409, "Certificate already revoked");

    const request = await getTenantDb().certRevocationRequest.create({
      data: { certificateId: cert.id, requestedById: user.id, reason },
      select: { id: true },
    });

    const admins = await getTenantDb().user.findMany({
      where: { role: "admin" },
      select: { id: true, email: true },
    });

    await Promise.all(
      admins.map((a) =>
        createTransactionalNotification({
          userId: a.id,
          title: "Yêu cầu thu hồi chứng chỉ",
          body: `Giáo viên yêu cầu thu hồi chứng chỉ ${cert.code} (${cert.studentName}). Lý do: ${reason}`,
          ctaUrl: "/admin/certificates",
          icon: "GppMaybe",
          data: { code: cert.code, requestId: request.id },
        }),
      ),
    );

    await Promise.all(
      admins.map((a) =>
        sendEmail({
          to: a.email,
          subject: `[Little House] Yêu cầu thu hồi chứng chỉ ${cert.code}`,
          html: `<p>Giáo viên yêu cầu thu hồi chứng chỉ <b>${cert.code}</b> của học viên <b>${cert.studentName}</b>.</p><p>Lý do: ${reason}</p><p><a href="${APP_URL}/admin/certificates">Xử lý tại trang quản trị</a></p>`,
          text: `Yêu cầu thu hồi chứng chỉ ${cert.code} (${cert.studentName}). Lý do: ${reason}`,
        }),
      ),
    );

    return jsonOk({ id: request.id });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/certificate/revoke-request");
  }
}

export const POST = withTenant(POST$route);
