import { after, type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { admitToClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { classMembersSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/classes/[id]/members ───────────────────────────────────────────
// Nhận học viên vào lớp — MỘT trong hai chỗ TIÊU GHẾ (§5.1).
//
// Tự rẽ theo email (§5.4, D-288):
//   đã ghi danh khoá              → nhận vào lớp ngay, TIÊU GHẾ
//   mọi email khác (chưa có tài khoản / có tài khoản chưa ghi danh /
//   tài khoản giáo viên)          → ClassInvite PENDING, CHƯA tiêu ghế;
//                                   phản hồi GIỐNG NHAU nên không dò được
//                                   email nào có tài khoản
//   đang ở lớp MANAGED ACTIVE khác → rejected IN_OTHER_CLASS, trừ khi body có
//                                    `transfer: true` (P3-8, nút "Chuyển sang lớp…")
//
// Ghế chỉ bị tiêu khi CHẤP NHẬN, không phải khi MỜI — nếu không, giáo viên "giữ
// chỗ" bằng 200 lời mời không ai nhận và trần thành vô nghĩa.
//
// F2 (owner chốt b): lô invite-only (userIds rỗng) early-return TRƯỚC
// assertSeatsAvailable — cố ý. Ghế chỉ đếm lúc accept (§5.1); tạo ClassInvite
// khi hết ghế không phải lỗi. Comment cũ ("không để lại lời mời rác") chỉ đúng
// khi lô còn ≥1 người được admit (lúc đó assertSeats chặn cả lô trước khi tạo
// invite).
//
// H3: chỉ email của học sinh ĐÃ GHI DANH khoá mới được nhận ngay; mọi email
// khác nhận ClassInvite và phải tự bấm chấp nhận. Nhờ vậy cả 200 lẫn 403 khi
// hết ghế đều không tiết lộ email nào có tài khoản.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "create", "class", { courseId });
    await enforceRateLimit(ctx.user!.id, { name: "class-members", limit: 30, windowSec: 60 });
    const body = classMembersSchema.parse(await req.json().catch(() => ({})));

    const emails = body.emails ?? [];
    const requestedIds = body.userIds ?? [];

    const known = emails.length
      ? await prisma.user.findMany({
          where: { email: { in: emails } },
          select: { id: true, email: true, role: true },
        })
      : [];

    type Reject = {
      email: string;
      userId?: string;
      reason: "TEACHER_ACCOUNT" | "NOT_ENROLLED" | "IN_OTHER_CLASS";
      classTitle?: string | null;
    };
    const rejected: Reject[] = [];

    // D-288: chỉ học sinh ĐÃ GHI DANH khoá mới được nhận ngay; mọi email khác
    // (chưa có tài khoản / có tài khoản chưa ghi danh / tài khoản giáo viên) đi
    // qua ClassInvite. Phản hồi giống nhau nên không dò được tài khoản.
    // H3: timing oracle defense — chạy truy vấn enrollment trên mọi request có email,
    // kể cả khi không email nào khớp user (in: []), để known/unknown emails tốn cùng số round-trip.
    const enrolledRows = emails.length
      ? ((await prisma.enrollment.findMany({
          where: { courseId, userId: { in: known.map((u) => u.id) } },
          select: { userId: true },
        })) ?? [])
      : [];
    const enrolledByEmail = new Set(enrolledRows.map((e) => e.userId));

    const fromEmails = known
      .filter((u) => u.role !== "teacher" && enrolledByEmail.has(u.id))
      .map((u) => u.id);
    const admittedIds = new Set(fromEmails);
    const knownByEmail = new Map(known.map((u) => [u.email, u]));
    const inviteEmails = emails.filter((email) => {
      const u = knownByEmail.get(email);
      return !u || !admittedIds.has(u.id);
    });

    // F1 (D-289 / D-150): userIds is an API surface, not a UI trust boundary.
    // Only accept ids that (1) are not role=teacher and (2) already have an
    // Enrollment on this course — the sole legitimate UI source is the
    // "open learners" panel (getOpenLearners → Task 17).
    const fromUserIds: string[] = [];
    if (requestedIds.length > 0) {
      const byId = new Map(
        (
          await prisma.user.findMany({
            where: { id: { in: requestedIds } },
            select: { id: true, email: true, role: true },
          })
        ).map((u) => [u.id, u]),
      );
      const enrolled = new Set(
        (
          await prisma.enrollment.findMany({
            where: { courseId, userId: { in: requestedIds } },
            select: { userId: true },
          })
        ).map((e) => e.userId),
      );

      for (const id of requestedIds) {
        const u = byId.get(id);
        if (!u) {
          rejected.push({ email: "", userId: id, reason: "NOT_ENROLLED" });
          continue;
        }
        if (u.role === "teacher") {
          rejected.push({ email: u.email, reason: "TEACHER_ACCOUNT" });
          continue;
        }
        if (!enrolled.has(id)) {
          rejected.push({ email: u.email, reason: "NOT_ENROLLED" });
          continue;
        }
        fromUserIds.push(id);
      }
    }

    // Seat check (assertSeatsAvailable, inside admitToClass) runs BEFORE any
    // invite write (H3): a batch with no seats left fails as a whole with 403
    // and writes no invites. Only already-enrolled emails can be admitted, so
    // that 403 says nothing about unknown emails.
    const result = await admitToClass({
      classId,
      userIds: [...fromUserIds, ...fromEmails],
      actorId: ctx.user?.id as string,
      allowTransfer: body.transfer === true,
    });

    // P3-8: learners kept in their current class come back as rejections the UI can name.
    if (result.inOtherClass.length > 0) {
      const emailById = new Map(
        (
          await prisma.user.findMany({
            where: { id: { in: result.inOtherClass.map((r) => r.userId) } },
            select: { id: true, email: true },
          })
        ).map((u) => [u.id, u.email]),
      );
      for (const r of result.inOtherClass) {
        rejected.push({
          email: emailById.get(r.userId) ?? "",
          userId: r.userId,
          reason: "IN_OTHER_CLASS",
          classTitle: r.classTitle,
        });
      }
    }

    // ClassInvite for every email that was not admitted — all-or-nothing (F3).
    // Covers unknown emails, known-but-not-enrolled accounts and teacher
    // accounts (D-288). Seats are NOT re-checked here for invite-only batches
    // (F2/b); see header comment.
    if (inviteEmails.length > 0) {
      const invitedById = ctx.user?.id ?? null;
      await prisma.$transaction(async (tx) => {
        await tx.classInvite.updateMany({
          where: { classId, email: { in: inviteEmails } },
          data: { status: "PENDING", respondedAt: null, invitedById },
        });
        await tx.classInvite.createMany({
          data: inviteEmails.map((email) => ({
            classId,
            courseId,
            email,
            invitedById,
          })),
          skipDuplicates: true,
        });
      });

      // Same delivery path as POST …/invites. Only invitees that already have a
      // non-teacher account get a notification — teacher accounts must accept
      // nothing (acceptClassInvite refuses them).
      // H3: chuyển loop gửi thông báo ra khỏi response path dùng after() từ next/server
      // để response không phải chờ thông báo và tránh rò rỉ timing.
      const inviteEmailsForNotify = [...inviteEmails];
      const inviterId = ctx.user?.id ?? null;
      after(async () => {
        try {
          const invitees = await prisma.user.findMany({
            where: { email: { in: inviteEmailsForNotify } },
            select: { id: true, role: true },
          });
          const courseForInvite = await prisma.course.findUnique({
            where: { id: courseId },
            select: { title: true },
          });
          for (const u of invitees.filter((i) => i.role !== "teacher")) {
            try {
              await createTransactionalNotification({
                userId: u.id,
                title: "Bạn được mời vào một lớp",
                body: `Bạn được mời vào một lớp của khoá "${courseForInvite?.title ?? ""}".`,
                ctaUrl: "/my-learning",
                icon: "GroupsOutlined",
                data: { courseId, classId },
                createdBy: inviterId,
              });
            } catch (err) {
              console.error("[class:invites] invite notification failed:", err);
            }
          }
        } catch (err) {
          console.error("[class:invites] invite notification task failed:", err);
        }
      });
    }

    // One createMany for all admits. Best-effort: notification failure must not
    // undo a committed admit (F3).
    // Notification body is intentionally hard-coded Vietnamese: the text is
    // persisted in DB and rendered later without t(), so i18n-at-render would
    // need a whole notification i18n system (out of scope; same precedent as
    // DELETE /api/courses/[id]/enroll staff-removal copy).
    if (result.admitted.length > 0) {
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { title: true, slug: true },
      });
      try {
        await prisma.notification.createMany({
          data: result.admitted.map((userId) => ({
            type: "TRANSACTIONAL" as const,
            audience: "USER" as const,
            userId,
            title: "Bạn đã được thêm vào lớp",
            body: `Bạn đã được thêm vào một lớp của khoá "${course?.title ?? ""}".`,
            ctaUrl: course ? `/courses/${course.slug}/learn` : "/my-learning",
            icon: "GroupsOutlined",
            data: { courseId, classId },
            createdBy: ctx.user?.id ?? null,
          })),
        });
      } catch (err) {
        console.error("[class:members] student notification failed:", err);
      }
    }

    return jsonOk({ ...result, invited: inviteEmails, rejected });
  } catch (error) {
    return handleApiError(error, "POST /api/classes/[id]/members", req);
  }
}
