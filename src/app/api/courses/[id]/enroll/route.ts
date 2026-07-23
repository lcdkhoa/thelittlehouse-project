import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth, requirePermission } from "@/lib/auth";
import { isCourseComplete } from "@/lib/cert-service";
import { getCourseViewAccess } from "@/lib/course-access";
import { getLimitForTier } from "@/lib/entitlements";
import { createTransactionalNotification } from "@/lib/notifications";
import { effectiveTier } from "@/lib/subscription-core";
import { FEATURES } from "@/configs/features";
import { getTenantDb } from "@/lib/tenant/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/enroll ────────────────────────────────────────────
// Enroll the current user in a course. Idempotent. PUBLIC courses are open;
// PRIVATE courses require an invite (owners/admins always may); drafts are
// owner/admin only. Mirrors course view-access (see getCourseViewAccess).
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    // Teachers author, they don't learn (D-150) — no enrollments for the role.
    assertLearner(user);

    const access = await getCourseViewAccess(courseId, user);
    if (!access?.canView) return jsonError(404, "Course not found");

    // Capacity cap by the COURSE OWNER's plan (a free teacher's class is limited).
    // This is NOT an upsell to the student — they can't fix the owner's plan — so
    // it returns a plain 403, not FEATURE_LOCKED. Skip for re-enroll (idempotent),
    // the owner, and admins.
    const enrollmentSelect = {
      id: true,
      courseId: true,
      enrolledAt: true,
      lastLessonId: true,
    } as const;

    const already = await getTenantDb().enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { id: true },
    });
    if (!already) {
      const course = await getTenantDb().course.findUnique({
        where: { id: courseId },
        select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
      });
      const isOwner = course?.ownerId === user.id;
      if (!isOwner && user.role !== "admin") {
        // Resolve the OWNER's *effective* tier (an expired paid tier no longer
        // grants the larger class cap).
        const ownerTier = effectiveTier(
          course?.owner?.tier,
          course?.owner?.tierExpiresAt,
          new Date(),
        );
        const limit = await getLimitForTier(ownerTier, FEATURES.MAX_STUDENTS_PER_COURSE);
        // Count + create atomically (Serializable) so concurrent first-time
        // enrollments can't push the class past its cap.
        const enrollment = await getTenantDb().$transaction(
          async (tx) => {
            const count = await tx.enrollment.count({ where: { courseId } });
            if (count >= limit) return null;
            return tx.enrollment.create({
              data: { userId: user.id, courseId },
              select: enrollmentSelect,
            });
          },
          { isolationLevel: "Serializable" },
        );
        if (!enrollment) return jsonError(403, "This class has reached its capacity");
        return jsonOk(enrollment, 201);
      }
    }

    // Owner / admin / re-enroll: plain idempotent upsert (no cap).
    const enrollment = await getTenantDb().enrollment.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      update: {},
      create: { userId: user.id, courseId },
      select: enrollmentSelect,
    });
    return jsonOk(enrollment, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/enroll");
  }
}

// ─── DELETE /api/courses/[id]/enroll ──────────────────────────────────────────
// Unenroll a learner (D-150). Coursera-style: only the Enrollment row is
// removed — LessonProgress / QuizAttempt / notes are kept, so re-enrolling
// resumes where the learner left off.
//
// Two modes:
//   • self-unenroll (default): the current user leaves. Refused with 409 once
//     the course is completed (100% required lessons, or an issued non-revoked
//     certificate).
//   • staff removal (`?userId=<studentId>`): an admin or the course teaching
//     team (owner/co-teacher) removes another learner from the roster. No
//     completion guard — staff may remove anyone.
// Idempotent: deleting a non-existent enrollment is a no-op, not an error.
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);

    // Staff removal: a teacher/admin unenrolls a specific student off the roster.
    const targetUserId = new URL(req.url).searchParams.get("userId");
    if (targetUserId && targetUserId !== user.id) {
      // admin bypass + owner/co-teacher for this course (throws AuthError otherwise).
      await requirePermission(req, "delete", "course", { courseId });
      const removed = await getTenantDb().enrollment.deleteMany({
        where: { userId: targetUserId, courseId },
      });
      if (removed.count === 0) return jsonOk({ removed: false });

      // Best-effort: let the removed learner know. Never fail the removal over it.
      try {
        const course = await getTenantDb().course.findUnique({
          where: { id: courseId },
          select: { title: true },
        });
        if (course) {
          await createTransactionalNotification({
            userId: targetUserId,
            title: "Bạn đã bị hủy ghi danh",
            body: `Bạn đã được gỡ khỏi khóa học "${course.title}".`,
            ctaUrl: `/courses`,
            icon: "PersonRemoveOutlined",
            data: { courseId },
            createdBy: user.id,
          });
        }
      } catch (err) {
        console.error("[unenroll:staff] student notification failed:", err);
      }

      return jsonOk({ removed: true });
    }

    const enrollment = await getTenantDb().enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { id: true },
    });
    if (!enrollment) return jsonOk({ removed: false });

    const cert = await getTenantDb().certificate.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { revoked: true },
    });
    if ((cert && !cert.revoked) || (await isCourseComplete(user.id, courseId))) {
      return jsonError(409, "You have already completed this course");
    }

    await getTenantDb().enrollment.delete({ where: { id: enrollment.id } });

    // Notify the teaching team (owner + accepted co-teachers). Best-effort —
    // never fail the unenroll over a notification.
    try {
      const course = await getTenantDb().course.findUnique({
        where: { id: courseId },
        select: {
          title: true,
          ownerId: true,
          teachers: { where: { status: "ACCEPTED" }, select: { userId: true } },
        },
      });
      if (course) {
        const recipients = new Set(course.teachers.map((t) => t.userId));
        if (course.ownerId) recipients.add(course.ownerId);
        recipients.delete(user.id);
        const student = await getTenantDb().user.findUnique({
          where: { id: user.id },
          select: { name: true },
        });
        const who = student?.name?.trim() || user.email;
        await Promise.all(
          [...recipients].map((recipientId) =>
            createTransactionalNotification({
              userId: recipientId,
              title: "Học viên hủy ghi danh",
              body: `${who} đã hủy ghi danh khóa học "${course.title}".`,
              ctaUrl: `/teach/courses/${courseId}`,
              icon: "PersonRemoveOutlined",
              data: { courseId },
              createdBy: user.id,
            }),
          ),
        );
      }
    } catch (err) {
      console.error("[unenroll] teacher notification failed:", err);
    }

    return jsonOk({ removed: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/enroll");
  }
}

export const POST = withTenant(POST$route);
export const DELETE = withTenant(DELETE$route);
