import "server-only";
import { assertSeatsAvailable, withSerializableRetry } from "@/lib/class-seats";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";

/**
 * Học viên chấp nhận lời mời vào lớp — chỗ TIÊU GHẾ thứ hai (§5.1).
 *
 * Ba bẫy của S7, cả ba đều là bug nếu bỏ sót:
 *
 * 1. **Phải chặn role `teacher`.** `assertLearner` cấm giáo viên ghi danh (D-150);
 *    nếu đường này không chặn thì nó tạo ra đúng cái `Enrollment` mà cả hệ thống
 *    còn lại giả định không tồn tại.
 * 2. **KHÔNG đi qua `getCourseViewAccess.canView`.** Người được mời vào lớp của
 *    khóa PRIVATE chưa có `CourseInvite` sẽ bị 404 — chính lời mời LÀ giấy phép,
 *    không phải điều kiện. Đó là lý do file này không import `course-access`.
 * 3. **Hết ghế thì `403` TRƠN, không upsell** (`asStudent: true`, §5.3): học viên
 *    không sửa được gói của giáo viên.
 */
export async function acceptClassInvite(
  inviteId: string,
  user: { id: string; email: string; role: string },
): Promise<{ classId: string; courseId: string }> {
  const invite = (await prisma.classInvite.findUnique({
    where: { id: inviteId },
    select: {
      id: true,
      classId: true,
      courseId: true,
      email: true,
      status: true,
      class: {
        select: {
          kind: true,
          status: true,
          course: {
            select: {
              ownerId: true,
              owner: {
                select: {
                  tier: true,
                  tierExpiresAt: true,
                  bonusSeats: true,
                  bonusSeatsExpiresAt: true,
                },
              },
            },
          },
        },
      },
    },
  })) as {
    id: string;
    classId: string;
    courseId: string;
    email: string;
    status: string;
    class: {
      kind: string;
      status: string;
      course: {
        ownerId: string | null;
        owner: {
          tier: string | null;
          tierExpiresAt: Date | null;
          bonusSeats: number;
          bonusSeatsExpiresAt: Date | null;
        } | null;
      };
    };
  } | null;

  if (!invite) throw new DomainError("CLASS_INVITE_NOT_FOUND", 404);
  // Giáo viên soạn bài, không học (D-150) — chặn TRƯỚC mọi thứ khác.
  if (user.role === "teacher") throw new DomainError("TEACHERS_CANNOT_ENROLL", 403);
  if (invite.email !== user.email.toLowerCase()) {
    throw new DomainError("CLASS_INVITE_NOT_YOURS", 403);
  }
  if (invite.status !== "PENDING") throw new DomainError("CLASS_INVITE_ALREADY_ANSWERED", 409);
  if (invite.class.kind === "OPEN") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
  if (invite.class.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);

  const now = new Date();
  const ownerTier = effectiveTier(
    invite.class.course.owner?.tier,
    invite.class.course.owner?.tierExpiresAt,
    now,
  );

  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const existing = await tx.enrollment.findUnique({
          where: { userId_courseId: { userId: user.id, courseId: invite.courseId } },
          select: { id: true, classId: true, class: { select: { kind: true, status: true } } },
        });
        const already = existing?.classId === invite.classId;
        // Moving from another ACTIVE MANAGED class keeps the account seat it already holds.
        const holdsAccountSeat =
          !already && existing?.class?.kind === "MANAGED" && existing.class.status === "ACTIVE";

        await assertSeatsAvailable({
          ownerId: invite.class.course.ownerId,
          ownerTier,
          bonusSeats: invite.class.course.owner?.bonusSeats ?? 0,
          bonusExpiresAt: invite.class.course.owner?.bonusSeatsExpiresAt ?? null,
          classId: invite.classId,
          adding: already ? 0 : 1,
          addingToAccount: already || holdsAccountSeat ? 0 : 1,
          asStudent: true,
          db: tx,
          now,
        });

        if (!already) {
          await tx.enrollment.upsert({
            where: { userId_courseId: { userId: user.id, courseId: invite.courseId } },
            update: { classId: invite.classId, classJoinedAt: now },
            create: {
              userId: user.id,
              courseId: invite.courseId,
              classId: invite.classId,
              classJoinedAt: now,
            },
          });
          await tx.classMembership.updateMany({
            where: {
              courseId: invite.courseId,
              userId: user.id,
              classId: { not: invite.classId },
              leftAt: null,
            },
            data: { leftAt: now },
          });
          await tx.classMembership.create({
            data: {
              classId: invite.classId,
              courseId: invite.courseId,
              ownerId: invite.class.course.ownerId,
              userId: user.id,
            },
          });
        }

        await tx.classInvite.update({
          where: { id: invite.id },
          data: { status: "ACCEPTED", respondedAt: now },
        });

        return { classId: invite.classId, courseId: invite.courseId };
      },
      { isolationLevel: "Serializable" },
    ),
  );
}
