import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { certRevokeResolveSchema } from "@/lib/validation";
import type { AdminAuditAction, AdminAuditResource } from "@/configs/admin-audit-actions";
import type { CertRevocationStatus } from "@/lib/status-values";

// Typed against the shared registry so a renamed/typo'd action would fail to
// compile rather than silently vanish from the /admin/audits filter.
const AUDIT_RESOURCE: AdminAuditResource = "certificate";
const AUDIT_ACTION_REVOKE: AdminAuditAction = "cert.revoke";
const AUDIT_ACTION_REJECT: AdminAuditAction = "cert.revoke.reject";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ code: string }> };

// ─── PATCH /api/admin/certificates/[code]/revoke ──────────────────────────────
// Admin resolves a revocation request: "approve" revokes the certificate,
// "reject" leaves it valid. Both close any pending request and are audit-logged.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { code } = await params;
    const admin = await requireAdmin(req);
    const { action } = certRevokeResolveSchema.parse(await req.json());

    const cert = await prisma.certificate.findUnique({
      where: { code },
      select: {
        id: true,
        userId: true,
        courseId: true,
        code: true,
        courseTitle: true,
        revoked: true,
      },
    });
    if (!cert) return jsonError(404, "Certificate not found");

    if (action === "approve") {
      await prisma.$transaction([
        prisma.certificate.update({
          where: { id: cert.id },
          data: { revoked: true, revokedAt: new Date(), revokedById: admin.id },
        }),
        prisma.certRevocationRequest.updateMany({
          where: { certificateId: cert.id, status: "pending" },
          data: {
            status: "approved" satisfies CertRevocationStatus,
            resolvedById: admin.id,
            resolvedAt: new Date(),
          },
        }),
        prisma.adminAuditLog.create({
          data: {
            actorId: admin.id,
            actorEmail: admin.email,
            action: AUDIT_ACTION_REVOKE,
            resource: AUDIT_RESOURCE,
            targetId: cert.id,
            targetLabel: cert.code,
            detail: { code: cert.code, courseId: cert.courseId },
          },
        }),
      ]);
      await createTransactionalNotification({
        userId: cert.userId,
        title: "Chứng chỉ đã bị thu hồi",
        body: `Chứng chỉ khoá học "${cert.courseTitle}" đã bị thu hồi.`,
        icon: "GppBad",
        data: { code: cert.code },
      });
    } else {
      await prisma.$transaction([
        prisma.certRevocationRequest.updateMany({
          where: { certificateId: cert.id, status: "pending" },
          data: {
            status: "rejected" satisfies CertRevocationStatus,
            resolvedById: admin.id,
            resolvedAt: new Date(),
          },
        }),
        prisma.adminAuditLog.create({
          data: {
            actorId: admin.id,
            actorEmail: admin.email,
            action: AUDIT_ACTION_REJECT,
            resource: AUDIT_RESOURCE,
            targetId: cert.id,
            targetLabel: cert.code,
            detail: { code: cert.code },
          },
        }),
      ]);
    }
    return jsonOk({ code: cert.code, action });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/certificates/[code]/revoke", req);
  }
}
