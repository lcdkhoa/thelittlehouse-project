import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { requireWithinForTier } from "@/lib/entitlements";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";
import { coTeacherInviteSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/teachers ───────────────────────────────────────────
// List co-teachers (PENDING + ACCEPTED + DECLINED) for a course. Owner/admin.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    // Owner-only: co-teachers may NOT manage co-teachers.
    await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });

    const rows = await prisma.courseTeacher.findMany({
      where: { courseId: id },
      orderBy: { createdAt: "desc" },
      select: {
        userId: true,
        status: true,
        createdAt: true,
        user: { select: { email: true, name: true, image: true } },
      },
    });

    return jsonOk(rows);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/teachers", req);
  }
}

// ─── POST /api/courses/[id]/teachers ──────────────────────────────────────────
// Invite a teacher-role user by email. Owner-only. Counts PENDING+ACCEPTED
// against the `co_teachers_per_course` quota resolved on the OWNER's tier.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    const ctx = await requirePermission(req, "create", "course", {
      courseId: id,
      requireOwner: true,
    });

    const { email } = coTeacherInviteSchema.parse(await req.json());

    // Must resolve to an existing teacher-role user (no pre-signup backfill).
    const invitee = await prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true, name: true },
    });
    if (!invitee || invitee.role !== "teacher") {
      return jsonError(400, "NOT_TEACHER");
    }
    // Can't invite the owner.
    if (invitee.id === owner.ownerId) {
      return jsonError(400, "ALREADY_OWNER");
    }

    const existing = await prisma.courseTeacher.findUnique({
      where: { courseId_userId: { courseId: id, userId: invitee.id } },
      select: { status: true },
    });
    if (existing?.status === "ACCEPTED") {
      return jsonError(409, "ALREADY_CO_TEACHER");
    }

    // Quota gate: count PENDING + ACCEPTED against owner's tier.
    const course = await prisma.course.findUnique({
      where: { id },
      select: {
        title: true,
        owner: { select: { tier: true, tierExpiresAt: true } },
      },
    });
    // Admin requesters bypass, matching the other owner-tier gates.
    // Re-inviting a PENDING row skips the quota check since it is already counted.
    if (existing?.status !== "PENDING" && ctx.user!.role !== "admin") {
      const ownerTier = effectiveTier(
        course?.owner?.tier,
        course?.owner?.tierExpiresAt,
        new Date(),
      );
      const current = await prisma.courseTeacher.count({
        where: { courseId: id, status: { in: ["PENDING", "ACCEPTED"] } },
      });
      await requireWithinForTier(ownerTier, FEATURES.CO_TEACHERS_PER_COURSE, current);
    }

    if (existing) {
      const { count } = await prisma.courseTeacher.updateMany({
        where: { courseId: id, userId: invitee.id, status: { not: "ACCEPTED" } },
        data: { status: "PENDING", invitedById: ctx.user!.id },
      });
      if (count === 0) {
        return jsonError(409, "ALREADY_CO_TEACHER");
      }
    } else {
      await prisma.courseTeacher.create({
        data: {
          courseId: id,
          userId: invitee.id,
          invitedById: ctx.user!.id,
          status: "PENDING",
        },
      });
    }

    // Send a USER notification to the invitee.
    await createTransactionalNotification({
      userId: invitee.id,
      title: "Lời mời làm giáo viên phụ",
      body: `Bạn được mời làm giáo viên phụ cho khoá "${course?.title ?? ""}".`,
      ctaUrl: `/teach/courses/${id}`,
      data: { courseId: id, type: "co_teacher_invite" },
      createdBy: ctx.user!.id,
    });

    return jsonOk({ invited: true }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/teachers", req);
  }
}
