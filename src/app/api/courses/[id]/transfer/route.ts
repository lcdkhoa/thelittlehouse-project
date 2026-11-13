import type { NextRequest } from "next/server";
import { getBrand } from "@/brands/registry";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { ownerTransferInviteEmail } from "@/lib/email/templates";
import { createTransactionalNotification } from "@/lib/notifications";
import { evaluateForCourse, getCooldown, resolveRecipient } from "@/lib/owner-transfer";
import { TRANSFER_INVITE_TTL_MS } from "@/lib/owner-transfer-core";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ownerTransferCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const PENDING_SELECT = {
  id: true,
  toUserId: true,
  keepAsCoTeacher: true,
  message: true,
  expiresAt: true,
  createdAt: true,
  to: { select: { email: true, name: true } },
} as const;

/**
 * Expire a stale PENDING invite. Must run OUTSIDE the accept transaction — a
 * flip that rolls back would leave the row PENDING forever and, through the
 * partial unique index, block every future invite for the course.
 */
async function expireIfStale(courseId: string): Promise<void> {
  await prisma.courseOwnerTransfer.updateMany({
    where: { courseId, status: "PENDING", expiresAt: { lt: new Date() } },
    data: { status: "EXPIRED" },
  });
}

// ─── GET /api/courses/[id]/transfer ───────────────────────────────────────────
// Current pending invite (if any) + cooldown state. Owner-only: action "update"
// rather than "read", because requirePermission lets every read through.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    await requirePermission(req, "update", "course", { courseId: id, requireOwner: true });
    await expireIfStale(id);

    const [pending, cooldown] = await Promise.all([
      prisma.courseOwnerTransfer.findFirst({
        where: { courseId: id, status: "PENDING" },
        select: PENDING_SELECT,
      }),
      getCooldown(id),
    ]);

    return jsonOk({
      pending,
      cooldown: { blocked: cooldown.blocked, availableAt: cooldown.availableAt },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/transfer", req);
  }
}

// ─── POST /api/courses/[id]/transfer ──────────────────────────────────────────
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });
    const data = ownerTransferCreateSchema.parse(await req.json());

    // Keyed by course, not by user: an admin acting for the owner would
    // otherwise get a fresh budget. Mirrors the course-backup brake.
    await enforceRateLimit(id, { name: "course-owner-transfer", limit: 5, windowSec: 86_400 });

    const course = await prisma.course.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        ownerId: true,
        owner: { select: { name: true, email: true } },
      },
    });
    if (!course?.ownerId) return jsonError(404, "Course not found");

    const recipient = await resolveRecipient(data.email);
    if (!recipient.ok) return jsonError(400, "NOT_TEACHER");
    if (recipient.user.id === course.ownerId) return jsonError(400, "ALREADY_OWNER");

    await expireIfStale(id);
    const existing = await prisma.courseOwnerTransfer.findFirst({
      where: { courseId: id, status: "PENDING" },
      select: { id: true },
    });
    if (existing) return jsonError(409, "ACTIVE_TRANSFER_EXISTS");

    // Cooldown, with the one exception that keeps a mis-sent transfer fixable:
    // handing the course straight back to the previous owner (spec §6).
    const cooldown = await getCooldown(id);
    if (cooldown.blocked && recipient.user.id !== cooldown.lastFromUserId) {
      return jsonError(409, "TRANSFER_COOLDOWN", { availableAt: cooldown.availableAt });
    }

    const evaluation = await evaluateForCourse(id, recipient.user, data.keepAsCoTeacher);
    if (!evaluation) return jsonError(404, "Course not found");
    if (evaluation.blockers.length > 0) {
      return jsonError(409, "TRANSFER_BLOCKED", { blockers: evaluation.blockers });
    }

    const expiresAt = new Date(Date.now() + TRANSFER_INVITE_TTL_MS);
    // fromUserId is the COURSE OWNER, not the caller: an admin may act on the
    // owner's behalf (requireOwner admin-bypasses) and must not become the
    // outgoing party.
    const created = await prisma.courseOwnerTransfer.create({
      data: {
        courseId: id,
        fromUserId: course.ownerId,
        toUserId: recipient.user.id,
        keepAsCoTeacher: data.keepAsCoTeacher,
        message: data.message ?? null,
        expiresAt,
      },
      select: { id: true },
    });

    const ctaUrl = `/teach/transfers/${created.id}`;
    await createTransactionalNotification({
      userId: recipient.user.id,
      title: "Lời mời nhận quyền sở hữu khoá học",
      body: `Bạn được mời nhận quyền sở hữu khoá "${course.title}".`,
      ctaUrl,
      data: { courseId: id, transferId: created.id, type: "owner_transfer_invite" },
      createdBy: ctx.user!.id,
    });

    try {
      // The recipient's brand styles the mail. The LINK stays on the canonical
      // app origin: the app serves every brand domain, and a brand's hostname
      // list mixes dev and production hosts, so there is no safe per-brand
      // origin to derive outside a request (the auth emails take theirs from
      // the request host, which here is the SENDER's, not the recipient's).
      const brand = getBrand(recipient.user.brandId);
      const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
        /\/$/,
        "",
      );
      await sendEmail(
        ownerTransferInviteEmail(
          recipient.user.email,
          {
            courseTitle: course.title,
            fromName: course.owner?.name ?? course.owner?.email ?? "",
            url: `${origin}${ctaUrl}`,
            expiresAt,
          },
          brand,
        ),
      );
    } catch (err) {
      // The invite exists and the bell already carries it; a mail failure must
      // not fail the request.
      console.error("[owner-transfer] invite email failed:", err);
    }

    await logAdminAction({
      actor: ctx.user!,
      action: "course.transfer.request",
      resource: "course",
      targetId: id,
      targetLabel: course.title,
      detail: { toUserId: recipient.user.id, keepAsCoTeacher: data.keepAsCoTeacher },
    });

    return jsonOk({ id: created.id, expiresAt, warnings: evaluation.warnings }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/transfer", req);
  }
}

// ─── DELETE /api/courses/[id]/transfer ────────────────────────────────────────
// Idempotent: nothing pending is a successful no-op, not an error.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    // "update", not "delete": cancelling an invite changes the course's transfer
    // state — it is not a course deletion, and must not inherit that capability.
    const ctx = await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });

    const pending = await prisma.courseOwnerTransfer.findFirst({
      where: { courseId: id, status: "PENDING" },
      select: { id: true, toUserId: true, course: { select: { title: true } } },
    });
    if (!pending) return jsonOk({ cancelled: false });

    await prisma.courseOwnerTransfer.update({
      where: { id: pending.id },
      data: { status: "CANCELLED", respondedAt: new Date() },
    });

    await createTransactionalNotification({
      userId: pending.toUserId,
      title: "Lời mời chuyển quyền đã bị huỷ",
      body: `Lời mời nhận quyền sở hữu khoá "${pending.course.title}" đã bị huỷ.`,
      data: { courseId: id, type: "owner_transfer_cancelled" },
      createdBy: ctx.user!.id,
    });

    await logAdminAction({
      actor: ctx.user!,
      action: "course.transfer.cancel",
      resource: "course",
      targetId: id,
      targetLabel: pending.course.title,
    });

    return jsonOk({ cancelled: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/transfer", req);
  }
}
