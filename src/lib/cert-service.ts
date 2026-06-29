import "server-only";
import { generateCertPdf } from "./cert-generator";
import { createTransactionalNotification } from "./notifications";
import { prisma } from "./prisma";
import { uploadCert } from "@/utils/cert-storage";

/**
 * Certificate service (Phase 9 — D-46).
 *
 * `checkAndIssueCert` is called after every lesson-completion write. It checks
 * whether the user has now completed ALL required lessons in the course; if so,
 * it generates the PDF, stores it in R2, persists the URL on the Enrollment row,
 * and sends the learner a TRANSACTIONAL notification with a download CTA.
 *
 * The function is idempotent: if `Enrollment.certUrl` is already set it returns
 * immediately without re-generating.
 */

// ─── Progress check ──────────────────────────────────────────────────────────

/**
 * Returns true when the user has completed every required (non-optional) lesson
 * in the course, i.e. the course is 100% done. Uses only server-side Prisma
 * queries — never trusts the client-supplied progress count.
 */
async function isCourseComplete(userId: string, courseId: string): Promise<boolean> {
  // Count required lessons in the course.
  const requiredTotal = await prisma.lesson.count({
    where: {
      module: { courseId },
      optional: false,
    },
  });

  if (requiredTotal === 0) return false; // no lessons → never auto-issue

  // Count how many of those the user has completed.
  const completedCount = await prisma.lessonProgress.count({
    where: {
      userId,
      status: "COMPLETED",
      lesson: {
        optional: false,
        module: { courseId },
      },
    },
  });

  return completedCount >= requiredTotal;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Called after any lesson-progress write that sets status = COMPLETED.
 * Safe to call from both the reading-progress route and the quiz-submit route.
 *
 * @param userId   The learner who just completed a lesson.
 * @param courseId The course the lesson belongs to.
 */
export async function checkAndIssueCert(userId: string, courseId: string): Promise<void> {
  try {
    // 1. Guard: check if cert already issued (idempotent).
    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { certUrl: true },
    });

    if (!enrollment) return; // not enrolled — shouldn't happen but guard anyway
    if (enrollment.certUrl) return; // cert already generated

    // 2. Check 100% completion.
    const done = await isCourseComplete(userId, courseId);
    if (!done) return;

    // 3. Fetch user name and course title for the cert.
    const [user, course] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
      prisma.course.findUnique({ where: { id: courseId }, select: { title: true } }),
    ]);

    const studentName = user?.name?.trim() || "Học viên";
    const courseTitle = course?.title?.trim() || "Khóa học";

    // 4. Generate PDF.
    const pdfBuffer = await generateCertPdf({ studentName });

    // 5. Upload to R2 and get the object key.
    const certKey = await uploadCert(userId, courseId, pdfBuffer);

    // 6. Persist the R2 key on the Enrollment row.
    await prisma.enrollment.update({
      where: { userId_courseId: { userId, courseId } },
      data: { certUrl: certKey, certIssuedAt: new Date() },
    });

    // 7. Notify the learner.
    await createTransactionalNotification({
      userId,
      title: "🎓 Chứng chỉ của bạn đã sẵn sàng!",
      body: `Chúc mừng! Bạn đã hoàn thành khóa học "${courseTitle}". Nhấn vào đây để tải chứng chỉ.`,
      ctaUrl: `/my-learning/certificates`,
      icon: "EmojiEvents",
      data: { courseId },
    });
  } catch (err) {
    // Never let cert generation crash the lesson-completion response.
    // Log the error but don't re-throw.
    console.error("[cert-service] Failed to issue certificate:", err);
  }
}
