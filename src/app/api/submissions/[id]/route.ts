import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth, requirePermission } from "@/lib/auth";
import { createTransactionalNotification } from "@/lib/notifications";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { getSubmissionFileUrl, readSubmissionContent } from "@/utils/submission-content";
import { submissionGradeSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
type Attachment = { key: string; name: string; size: number; mime: string };

/** Load a submission + the context needed for authz, grading and notifications. */
async function loadSubmission(id: string) {
  return getTenantDb().submission.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, image: true } },
      assignment: {
        select: {
          id: true,
          maxPoints: true,
          rubric: true,
          lesson: {
            select: {
              id: true,
              title: true,
              module: {
                select: { courseId: true, course: { select: { ownerId: true, slug: true } } },
              },
            },
          },
        },
      },
    },
  });
}

// ─── GET /api/submissions/[id] ────────────────────────────────────────────────
// Full submission for the grading drawer (teacher/owner/admin) or the student's
// own review: the row + R2 text body + presigned attachment URLs.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const sub = await loadSubmission(id);
    if (!sub) return jsonError(404, "Submission not found");

    const courseId = sub.assignment.lesson.module.courseId;
    // Teaching team (owner/admin/co-teacher — Phase 13b) may view any submission;
    // a student may view only their own.
    const isTeam = user.role === "admin" || (await isCourseTeacher(user.id, courseId));
    if (!isTeam && user.id !== sub.userId) {
      return jsonError(403, "You cannot view this submission");
    }

    const content = await readSubmissionContent(courseId, sub.assignment.id, sub.userId);
    const list = (Array.isArray(sub.attachments) ? sub.attachments : []) as unknown as Attachment[];
    const attachments = await Promise.all(
      list.map(async (a) => ({ ...a, url: await getSubmissionFileUrl(a.key, a.name) })),
    );
    return jsonOk({ ...sub, content, attachments });
  } catch (error) {
    return handleApiError(error, "GET /api/submissions/[id]");
  }
}

// ─── PATCH /api/submissions/[id] ──────────────────────────────────────────────
// Teacher/owner grades the submission: grade (≤ maxPoints), optional rubric
// scores (must sum to the grade when a rubric is set), feedback, and status
// (GRADED or RETURNED for revision). Notifies the student.
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const sub = await loadSubmission(id);
    if (!sub) return jsonError(404, "Submission not found");

    const ctx = await requirePermission(req, "update", "submission", {
      courseId: sub.assignment.lesson.module.courseId,
    });

    const data = submissionGradeSchema.parse(await req.json());
    if (data.grade > sub.assignment.maxPoints) {
      return jsonError(400, `Grade cannot exceed ${sub.assignment.maxPoints}`);
    }

    // Rubric scores (when the assignment has a rubric) must sum to the grade.
    const hasRubric = sub.assignment.rubric != null;
    let rubricScores: Prisma.InputJsonValue | typeof Prisma.JsonNull = Prisma.JsonNull;
    if (hasRubric && data.rubricScores) {
      const sum = data.rubricScores.reduce((acc, r) => acc + r.score, 0);
      if (sum !== data.grade) {
        return jsonError(400, "Rubric scores must sum to the total grade");
      }
      rubricScores = data.rubricScores as unknown as Prisma.InputJsonValue;
    }

    const updated = await getTenantDb().submission.update({
      where: { id },
      data: {
        grade: data.grade,
        rubricScores,
        feedback: data.feedback ?? null,
        status: data.status,
        gradedById: ctx.user?.id ?? null,
        gradedAt: new Date(),
      },
    });

    // Notify the student (transactional). CTA opens the lesson in the player.
    const lesson = sub.assignment.lesson;
    const ctaUrl = `/courses/${lesson.module.course.slug}/learn?lesson=${lesson.id}`;
    const returned = data.status === "RETURNED";
    await createTransactionalNotification({
      userId: sub.userId,
      title: returned ? "Bài của bạn cần chỉnh sửa" : "Bài của bạn đã được chấm",
      body: returned
        ? `Giáo viên đã trả lại bài tập "${lesson.title}" để bạn chỉnh sửa.`
        : `Bài tập "${lesson.title}" đã được chấm điểm.`,
      ctaUrl,
      icon: "GradeOutlined",
      data: { lessonId: lesson.id, submissionId: id },
      createdBy: ctx.user?.id ?? null,
    });

    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/submissions/[id]");
  }
}

export const GET = withTenant(GET$route);
export const PATCH = withTenant(PATCH$route);
