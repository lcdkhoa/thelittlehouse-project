import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth, requirePermission } from "@/lib/auth";
import { isCourseComplete } from "@/lib/cert-service";
import { getOrCreateOpenClass } from "@/lib/class-service";
import { getCourseViewAccess } from "@/lib/course-access";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { resolveSharedCourse } from "@/lib/share-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/enroll ────────────────────────────────────────────
// Enroll the current user in a course. Idempotent. PUBLIC courses are open;
// PRIVATE courses require an invite **or a valid `?share=` token** (owners/admins
// always may); drafts are owner/admin only. Mirrors course view-access (see
// getCourseViewAccess).
//
// **Không kiểm sức chứa ở đây** (pha 2 của epic Lớp học). Ghi danh tự do rơi
// vào lớp OPEN ("học tự do") và **luôn miễn phí**: ghế chỉ bị tiêu khi giáo viên
// nhận học viên vào một lớp MANAGED, hoặc khi học viên chấp nhận `ClassInvite`
// (§5.1). Tiền gắn với DỊCH VỤ (roster, sổ điểm, chấm bài), không gắn với việc
// có bao nhiêu người xem khóa (Đ3) — nên cả trần mỗi-khóa lẫn cửa sổ 30 ngày
// đều đã bị gỡ khỏi đường này.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    // Teachers author, they don't learn (D-150) — no enrollments for the role.
    assertLearner(user);

    // Mức OVERVIEW, cố ý: người được mời khóa PRIVATE chưa xem được nội dung
    // (`canViewContent`) và ghi danh chính là đường để họ tự cứu. Bám vào mức
    // content ở đây là khoá chết tính năng chia sẻ khóa PRIVATE.
    const access = await getCourseViewAccess(courseId, user);
    // Khóa không tồn tại: 404 ngay, KHÔNG hỏi tới token — nếu không thì một token
    // đoán mò trên một slug bịa cũng đi được thêm một bước và lộ ra sự khác biệt.
    if (!access) return jsonError(404, "Course not found");

    // Link chia sẻ "Bất kỳ ai có link" (2026-08-16). D-233 đã chốt rằng một token
    // hợp lệ ĐỨNG THAY cho một lời mời; trước đây điều đó chỉ đúng với khách vô
    // danh, nên người vừa đăng nhập theo link mất sạch quyền và 404. Token được
    // KIỂM ở đây, không tin `?share=` có mặt là đủ.
    //
    // `assertLearner` ở trên vẫn là chốt chặn vai `teacher`: token KHÔNG lách nó.
    const shareToken = new URL(req.url).searchParams.get("share");
    const shared = shareToken ? await resolveSharedCourse(courseId, shareToken) : null;
    const sharedGrant = shared != null;

    if (!access.canView && !sharedGrant) return jsonError(404, "Course not found");

    // Phải giải quyết TRƯỚC mọi transaction — getOrCreateOpenClass mở
    // transaction riêng, lồng vào là không chạy được. Khóa cũ chưa có lớp OPEN
    // (tạo trước epic này) được tạo bù ngay tại đây.
    const openClassId = await getOrCreateOpenClass(courseId);

    const enrollment = await prisma.enrollment.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      // `update: {}` cố ý rỗng: ghi danh lại KHÔNG được đổi lớp của học viên
      // đang ở trong một lớp MANAGED — nếu không, mọi lần bấm lại nút ghi danh
      // sẽ đá họ ra khỏi lớp thật về lớp học tự do.
      update: {},
      create: {
        userId: user.id,
        courseId,
        classId: openClassId,
        classJoinedAt: new Date(),
      },
      select: { id: true, courseId: true, enrolledAt: true, lastLessonId: true },
    });
    return jsonOk(enrollment, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/enroll", req);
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
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);

    // Staff removal: a teacher/admin unenrolls a specific student off the roster.
    const targetUserId = new URL(req.url).searchParams.get("userId");
    if (targetUserId && targetUserId !== user.id) {
      // admin bypass + owner/co-teacher for this course (throws AuthError otherwise).
      await requirePermission(req, "delete", "course", { courseId });
      // Roster/sổ điểm đọc ClassMembership chứ không đọc Enrollment (§3.3). Xoá ghi
      // danh mà không đóng leftAt ⇒ học viên "ma" ở lại roster mãi mãi. Cùng khuôn
      // endClass mode="remove" (class-lifecycle.ts:160).
      const removed = await prisma.$transaction(async (tx) => {
        const deleted = await tx.enrollment.deleteMany({
          where: { userId: targetUserId, courseId },
        });
        if (deleted.count > 0) {
          await tx.classMembership.updateMany({
            where: { courseId, userId: targetUserId, leftAt: null },
            data: { leftAt: new Date() },
          });
        }
        return deleted;
      });
      if (removed.count === 0) return jsonOk({ removed: false });

      // Best-effort: let the removed learner know. Never fail the removal over it.
      try {
        const course = await prisma.course.findUnique({
          where: { id: courseId },
          select: { title: true },
        });
        if (course) {
          await createTransactionalNotification({
            userId: targetUserId,
            title: "Bạn đã bị hủy ghi danh",
            body: `Bạn đã được gỡ khỏi khoá học "${course.title}".`,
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

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { id: true },
    });
    if (!enrollment) return jsonOk({ removed: false });

    const cert = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { revoked: true },
    });
    if ((cert && !cert.revoked) || (await isCourseComplete(user.id, courseId))) {
      return jsonError(409, "You have already completed this course");
    }

    // Same ghost-membership fix as staff removal (see above).
    await prisma.$transaction(async (tx) => {
      const deleted = await tx.enrollment.deleteMany({
        where: { userId: user.id, courseId },
      });
      if (deleted.count > 0) {
        await tx.classMembership.updateMany({
          where: { courseId, userId: user.id, leftAt: null },
          data: { leftAt: new Date() },
        });
      }
      return deleted;
    });

    // Notify the teaching team (owner + accepted co-teachers). Best-effort —
    // never fail the unenroll over a notification.
    try {
      const course = await prisma.course.findUnique({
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
        const student = await prisma.user.findUnique({
          where: { id: user.id },
          select: { name: true },
        });
        const who = student?.name?.trim() || user.email;
        await Promise.all(
          [...recipients].map((recipientId) =>
            createTransactionalNotification({
              userId: recipientId,
              title: "Học sinh hủy ghi danh",
              body: `${who} đã hủy ghi danh khoá học "${course.title}".`,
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
    return handleApiError(error, "DELETE /api/courses/[id]/enroll", req);
  }
}
