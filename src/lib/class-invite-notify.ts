import "server-only";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

/**
 * Best-effort notification to non-teacher invitees after a class invite batch.
 * Teacher accounts are skipped because acceptClassInvite refuses them.
 * Text stays Vietnamese on purpose (persisted in DB, rendered without t()).
 */
export async function notifyClassInvitees(params: {
  emails: string[];
  courseId: string;
  classId: string;
  createdBy: string | null;
}): Promise<void> {
  const { emails, courseId, classId, createdBy } = params;
  if (emails.length === 0) return;
  try {
    const invitees = await prisma.user.findMany({
      where: { email: { in: emails } },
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
          createdBy,
        });
      } catch (err) {
        console.error("[class:invites] invite notification failed:", err);
      }
    }
  } catch (err) {
    console.error("[class:invites] invite notification task failed:", err);
  }
}
