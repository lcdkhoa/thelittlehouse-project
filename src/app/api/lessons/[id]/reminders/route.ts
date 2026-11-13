import type { NextRequest } from "next/server";
import { withAdvisoryLock } from "@/lib/advisory-lock";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getOverdueStudentsForLesson } from "@/lib/teacher-hub";
import { lessonReminderSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/reminders ─────────────────────────────────────────
// Remind overdue students to submit their assignment (teaching team / admin).
// Deduplicates reminders within 24h by checking existing notifications.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: lessonId } = await params;
    const user = await requireAuth(req);

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      select: {
        id: true,
        title: true,
        type: true,
        assignment: { select: { id: true } },
        module: {
          select: {
            courseId: true,
            course: { select: { id: true, title: true, slug: true } },
          },
        },
      },
    });
    if (!lesson || !lesson.assignment) {
      return jsonError(404, "Assignment not found");
    }

    const courseId = lesson.module.courseId;
    await requirePermission(req, "update", "submission", { courseId });

    const rawBody = (await req.json().catch(() => ({}))) ?? {};
    const { userIds } = lessonReminderSchema.parse(rawBody);

    const now = new Date();
    const overdueList = await getOverdueStudentsForLesson(user, lesson.id, now);
    if (overdueList.length === 0) {
      return jsonOk({ sent: 0, skipped: 0 });
    }

    let targets = overdueList;
    if (userIds && userIds.length > 0) {
      const filterSet = new Set(userIds);
      targets = overdueList.filter((s) => filterSet.has(s.userId));
    }

    if (targets.length === 0) {
      return jsonOk({ sent: 0, skipped: 0 });
    }

    const targetUserIds = targets.map((s) => s.userId);
    const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    // Khoá theo bài học: hai request nhắc cùng lúc không gửi trùng (D-441).
    const result = await withAdvisoryLock(`reminder:${lesson.id}`, async (tx) => {
      const recentNotifications = await tx.notification.findMany({
        where: {
          userId: { in: targetUserIds },
          createdAt: { gte: since24h },
        },
        select: { userId: true, data: true },
      });

      const recentlyRemindedUserIds = new Set<string>();
      for (const n of recentNotifications) {
        if (
          n.userId &&
          typeof n.data === "object" &&
          n.data !== null &&
          (n.data as Record<string, unknown>).kind === "submission_reminder" &&
          (n.data as Record<string, unknown>).lessonId === lesson.id
        ) {
          recentlyRemindedUserIds.add(n.userId);
        }
      }

      let sent = 0;
      let skipped = 0;

      for (const student of targets) {
        if (recentlyRemindedUserIds.has(student.userId)) {
          skipped++;
          continue;
        }

        await createTransactionalNotification(
          {
            userId: student.userId,
            title: "Nhắc nộp bài tập",
            body: `Bài tập "${lesson.title}" đã quá hạn nộp. Hãy hoàn thành và nộp bài nhé!`,
            ctaUrl: `/courses/${lesson.module.course.slug}/learn?lesson=${lesson.id}`,
            icon: "AssignmentOutlined",
            data: { kind: "submission_reminder", lessonId: lesson.id },
            createdBy: user.id,
          },
          tx,
        );
        sent++;
      }

      return { sent, skipped };
    });

    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/reminders", req);
  }
}
