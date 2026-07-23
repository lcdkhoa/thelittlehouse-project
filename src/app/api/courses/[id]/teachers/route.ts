import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { requireWithinForTier } from "@/lib/entitlements";
import { createTransactionalNotification } from "@/lib/notifications";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { effectiveTier } from "@/lib/subscription-core";
import { coTeacherInviteSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/teachers ───────────────────────────────────────────
// List co-teachers (PENDING + ACCEPTED + DECLINED) for a course. Owner/admin.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    // Owner-only: co-teachers may NOT manage co-teachers.
    await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });

    const rows = await getTenantDb().courseTeacher.findMany({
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
    return handleApiError(error, "GET /api/courses/[id]/teachers");
  }
}

// ─── POST /api/courses/[id]/teachers ──────────────────────────────────────────
// Invite a teacher-role user by email. Owner-only. Counts PENDING+ACCEPTED
// against the `co_teachers_per_course` quota resolved on the OWNER's tier.
async function POST$route(req: NextRequest, { params }: Params) {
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
    // `email` is re-scoped to the composite `tenant_email` (P1a) — findFirst
    // so the tenant extension scopes the lookup to the current tenant.
    const invitee = await getTenantDb().user.findFirst({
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

    // Quota gate: count PENDING + ACCEPTED against owner's tier.
    const course = await getTenantDb().course.findUnique({
      where: { id },
      select: {
        title: true,
        owner: { select: { tier: true, tierExpiresAt: true } },
      },
    });
    // Admin requesters bypass, matching the other owner-tier gates.
    if (ctx.user!.role !== "admin") {
      const ownerTier = effectiveTier(
        course?.owner?.tier,
        course?.owner?.tierExpiresAt,
        new Date(),
      );
      const current = await getTenantDb().courseTeacher.count({
        where: { courseId: id, status: { in: ["PENDING", "ACCEPTED"] } },
      });
      await requireWithinForTier(ownerTier, FEATURES.CO_TEACHERS_PER_COURSE, current);
    }

    // Upsert: re-invite a DECLINED co-teacher resets to PENDING.
    await getTenantDb().courseTeacher.upsert({
      where: { courseId_userId: { courseId: id, userId: invitee.id } },
      create: {
        courseId: id,
        userId: invitee.id,
        invitedById: ctx.user!.id,
        status: "PENDING",
      },
      update: {
        status: "PENDING",
        invitedById: ctx.user!.id,
      },
    });

    // Send a USER notification to the invitee.
    await createTransactionalNotification({
      userId: invitee.id,
      title: "Lời mời làm trợ giảng",
      body: `Bạn được mời làm trợ giảng cho khóa "${course?.title ?? ""}".`,
      ctaUrl: `/teach/courses/${id}`,
      data: { courseId: id, type: "co_teacher_invite" },
      createdBy: ctx.user!.id,
    });

    return jsonOk({ invited: true }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/teachers");
  }
}

export const GET = withTenant(GET$route);
export const POST = withTenant(POST$route);
