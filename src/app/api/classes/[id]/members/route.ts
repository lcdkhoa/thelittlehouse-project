import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { admitToClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { classMembersSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/classes/[id]/members ───────────────────────────────────────────
// Nhận học viên vào lớp — MỘT trong hai chỗ TIÊU GHẾ (§5.1).
//
// Tự rẽ theo email (§5.4):
//   đã có tài khoản (role student/admin) → nhận vào lớp ngay, TIÊU GHẾ
//   là tài khoản giáo viên               → rejected (S7: assertLearner cấm họ học)
//   chưa có tài khoản                    → ClassInvite PENDING, CHƯA tiêu ghế
//
// Ghế chỉ bị tiêu khi CHẤP NHẬN, không phải khi MỜI — nếu không, giáo viên "giữ
// chỗ" bằng 200 lời mời không ai nhận và trần thành vô nghĩa.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "create", "class", { courseId });
    const body = classMembersSchema.parse(await req.json());

    const emails = body.emails ?? [];
    const requestedIds = body.userIds ?? [];

    const known = emails.length
      ? await prisma.user.findMany({
          where: { email: { in: emails } },
          select: { id: true, email: true, role: true },
        })
      : [];

    type Reject = { email: string; reason: "TEACHER_ACCOUNT" | "NOT_ENROLLED" };
    const rejected: Reject[] = known
      .filter((u) => u.role === "teacher")
      .map((u) => ({ email: u.email, reason: "TEACHER_ACCOUNT" as const }));
    const fromEmails = known.filter((u) => u.role !== "teacher").map((u) => u.id);
    const knownEmails = new Set(known.map((u) => u.email));
    const unknownEmails = emails.filter((e) => !knownEmails.has(e));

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
          rejected.push({ email: id, reason: "NOT_ENROLLED" });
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

    const result = await admitToClass({
      classId,
      userIds: [...fromUserIds, ...fromEmails],
      actorId: ctx.user?.id as string,
    });

    // Lời mời cho email chưa có tài khoản — tạo SAU khi phép kiểm ghế đã đi qua,
    // để một lô bị chặn vì hết ghế không để lại lời mời rác.
    for (const email of unknownEmails) {
      await prisma.classInvite.upsert({
        where: { classId_email: { classId, email } },
        update: { status: "PENDING", respondedAt: null, invitedById: ctx.user?.id ?? null },
        create: { classId, courseId, email, invitedById: ctx.user?.id ?? null },
      });
    }

    // Thông báo cho từng em được nhận. Best-effort: một thông báo lỗi không được
    // làm hỏng việc nhận lớp đã commit.
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { title: true, slug: true },
    });
    for (const userId of result.admitted) {
      try {
        await createTransactionalNotification({
          userId,
          title: "Bạn đã được thêm vào lớp",
          body: `Bạn đã được thêm vào một lớp của khóa "${course?.title ?? ""}".`,
          ctaUrl: course ? `/courses/${course.slug}/learn` : "/my-learning",
          icon: "GroupsOutlined",
          data: { courseId, classId },
          createdBy: ctx.user?.id ?? null,
        });
      } catch (err) {
        console.error("[class:members] student notification failed:", err);
      }
    }

    return jsonOk({ ...result, invited: unknownEmails, rejected });
  } catch (error) {
    return handleApiError(error, "POST /api/classes/[id]/members");
  }
}
