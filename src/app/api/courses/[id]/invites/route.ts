import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { courseInviteSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const INVITE_SELECT = { id: true, email: true, createdAt: true } as const;

// ─── GET /api/courses/[id]/invites ────────────────────────────────────────────
// List the invite allowlist for a PRIVATE course. Owner/admin only (gated as a
// course write so students can't read who's invited).
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    await requirePermission(req, "update", "course", { ownerId: owner.ownerId });
    const invites = await prisma.courseInvite.findMany({
      where: { courseId: id },
      orderBy: { createdAt: "desc" },
      select: INVITE_SELECT,
    });
    return jsonOk(invites);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/invites", req);
  }
}

// ─── POST /api/courses/[id]/invites ───────────────────────────────────────────
// Invite a learner by email (idempotent). Owner/admin only.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    const ctx = await requirePermission(req, "update", "course", { ownerId: owner.ownerId });
    const { email } = courseInviteSchema.parse(await req.json());

    const invite = await prisma.courseInvite.upsert({
      where: { courseId_email: { courseId: id, email } },
      update: {},
      create: { courseId: id, email, invitedBy: ctx.user!.id },
      select: INVITE_SELECT,
    });

    // If the invitee already has an account, drop a transactional notification in
    // their inbox. Pre-signup invites stay as the CourseInvite row alone — the
    // notification can be backfilled at signup (slice 2 follow-up).
    const [invitee, course] = await Promise.all([
      prisma.user.findUnique({ where: { email }, select: { id: true } }),
      prisma.course.findUnique({ where: { id }, select: { slug: true, title: true } }),
    ]);
    if (invitee && course) {
      await createTransactionalNotification({
        userId: invitee.id,
        title: `You're invited to ${course.title}`,
        body: `You've been invited to join the course "${course.title}".`,
        ctaUrl: `/courses/${course.slug}`,
        data: { courseId: id, inviteId: invite.id },
        createdBy: ctx.user!.id,
      });
    }
    return jsonOk(invite, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/invites", req);
  }
}
