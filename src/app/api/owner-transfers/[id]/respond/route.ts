import type { NextRequest } from "next/server";
import { getBrand } from "@/brands/registry";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { ownerTransferResultEmail } from "@/lib/email/templates";
import { createCourseAnnouncement, createTransactionalNotification } from "@/lib/notifications";
import { acceptOwnerTransfer } from "@/lib/owner-transfer";
import { prisma } from "@/lib/prisma";
import { ownerTransferRespondSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/owner-transfers/[id]/respond ───────────────────────────────────
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const { action } = ownerTransferRespondSchema.parse(await req.json());

    const row = await prisma.courseOwnerTransfer.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        toUserId: true,
        fromUserId: true,
        expiresAt: true,
        keepAsCoTeacher: true,
        courseId: true,
        course: { select: { title: true } },
        from: { select: { email: true, brandId: true } },
        to: { select: { name: true, email: true } },
      },
    });
    // Only the invitee may respond — an admin bypass here would let someone
    // else accept a course into the invitee's account and quota.
    if (!row || row.toUserId !== user.id) return jsonError(404, "Transfer not found");
    if (row.status !== "PENDING") return jsonError(400, "ALREADY_RESPONDED");

    // Expiry is settled BEFORE any transaction: a flip inside a transaction that
    // then aborts would roll back, leaving a stale PENDING row that blocks every
    // future invite through the partial unique index.
    if (row.expiresAt.getTime() < Date.now()) {
      await prisma.courseOwnerTransfer.update({
        where: { id: row.id },
        data: { status: "EXPIRED" },
      });
      return jsonError(400, "EXPIRED");
    }

    const responderName = row.to.name || row.to.email;

    if (action === "decline") {
      await prisma.courseOwnerTransfer.update({
        where: { id: row.id },
        data: { status: "DECLINED", respondedAt: new Date() },
      });
      await createTransactionalNotification({
        userId: row.fromUserId,
        title: "Lời mời chuyển quyền bị từ chối",
        body: `${responderName} đã từ chối nhận khoá "${row.course.title}".`,
        ctaUrl: `/teach/courses/${row.courseId}`,
        data: { courseId: row.courseId, type: "owner_transfer_declined" },
        createdBy: user.id,
      });
      try {
        await sendEmail(
          ownerTransferResultEmail(
            row.from.email,
            {
              courseTitle: row.course.title,
              toName: responderName,
              accepted: false,
              keepAsCoTeacher: row.keepAsCoTeacher,
            },
            getBrand(row.from.brandId),
          ),
        );
      } catch (err) {
        console.error("[owner-transfer] decline email failed:", err);
      }
      await logAdminAction({
        actor: user,
        action: "course.transfer.decline",
        resource: "course",
        targetId: row.courseId,
        targetLabel: row.course.title,
      });
      return jsonOk({ status: "DECLINED" });
    }

    const result = await acceptOwnerTransfer(row.id, { id: user.id, email: user.email });
    if (!result.ok) {
      return jsonError(
        result.status,
        result.code,
        result.blockers ? { blockers: result.blockers } : undefined,
      );
    }

    // Everything below is best-effort: the handover already committed, so a
    // notification or mail failure must not surface as a failed accept.
    try {
      await createTransactionalNotification({
        userId: result.fromUserId,
        title: "Khoá học đã được chuyển giao",
        body: `${responderName} đã nhận quyền sở hữu khoá "${result.courseTitle}".`,
        data: { courseId: result.courseId, type: "owner_transfer_accepted" },
        createdBy: user.id,
      });
      if (result.evaluation.effects.includes("STUDENTS_NOTIFIED")) {
        await createCourseAnnouncement({
          courseId: result.courseId,
          // Course-wide system notice: every enrolled learner (inbox classId=null branch).
          classId: null,
          title: "Khoá học có người phụ trách mới",
          body: `Từ nay khoá "${result.courseTitle}" do ${responderName} phụ trách.`,
          ctaUrl: null,
          data: { courseId: result.courseId, type: "owner_transfer_students" },
          createdBy: user.id,
        });
      }
      await sendEmail(
        ownerTransferResultEmail(
          row.from.email,
          {
            courseTitle: result.courseTitle,
            toName: responderName,
            accepted: true,
            keepAsCoTeacher: result.keepAsCoTeacher,
          },
          getBrand(row.from.brandId),
        ),
      );
    } catch (err) {
      console.error("[owner-transfer] post-accept notification failed:", err);
    }

    return jsonOk({ status: "ACCEPTED", courseId: result.courseId });
  } catch (error) {
    return handleApiError(error, "POST /api/owner-transfers/[id]/respond", req);
  }
}
