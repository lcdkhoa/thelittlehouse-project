import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { parseQuestions } from "@/lib/assignment-questions";
import { isCourseTeacher, requireAuth, requirePermission } from "@/lib/auth";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { mirrorGradeToLatestVersion } from "@/lib/submission-versions";
import {
  getSubmissionFileUrl,
  isSubmissionFileKey,
  readSubmissionContent,
} from "@/utils/submission-content";
import { submissionGradeSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
type Attachment = { key: string; name: string; size: number; mime: string };

/** Load a submission + the context needed for authz, grading and notifications. */
async function loadSubmission(id: string) {
  return prisma.submission.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, image: true } },
      assignment: {
        select: {
          id: true,
          maxPoints: true,
          rubric: true,
          questions: true,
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
export async function GET(req: NextRequest, { params }: Params) {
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
      list.map(async (a) => {
        const valid = isSubmissionFileKey(a.key, courseId, sub.assignment.id, sub.userId);
        return {
          ...a,
          url: valid ? await getSubmissionFileUrl(a.key, a.name) : null,
        };
      }),
    );
    return jsonOk({ ...sub, content, attachments });
  } catch (error) {
    return handleApiError(error, "GET /api/submissions/[id]", req);
  }
}

// ─── PATCH /api/submissions/[id] ──────────────────────────────────────────────
// Teacher/owner grades the submission: grade (≤ maxPoints), optional rubric
// scores (must sum to the grade when a rubric is set), feedback, and status
// (GRADED or RETURNED for revision). Notifies the student.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const sub = await loadSubmission(id);
    if (!sub) return jsonError(404, "Submission not found");

    const ctx = await requirePermission(req, "update", "submission", {
      courseId: sub.assignment.lesson.module.courseId,
    });

    const data = submissionGradeSchema.parse(await req.json());
    const returned = data.status === "RETURNED";
    let storedGrade: number | null = null;
    let rubricScores: Prisma.InputJsonValue | typeof Prisma.JsonNull = Prisma.JsonNull;

    if (!returned) {
      const grade = data.grade!;
      if (grade > sub.assignment.maxPoints) {
        return jsonError(400, `Grade cannot exceed ${sub.assignment.maxPoints}`);
      }
      storedGrade = grade;

      // Per-item scores must sum to the grade. This column also carries the
      // per-QUESTION scores of a writing assignment (D-256), whose `rubric` is
      // always null — gating the write on `hasRubric` alone would have swallowed
      // every per-question score without a word.
      const hasRubric = sub.assignment.rubric != null;
      const questions = parseQuestions(sub.assignment.questions);
      const hasQuestions = !!questions?.length;
      if ((hasRubric || hasQuestions) && data.rubricScores) {
        if (hasRubric) {
          // Every criterion score must name a criterion in the rubric and stay
          // within that criterion's own maximum (D-439): the sum check alone
          // would accept 9/5 on a criterion worth 5, or a criterion that isn't
          // in the rubric at all.
          const stored = sub.assignment.rubric as unknown as {
            criteria?: { title: string; maxPoints: number }[];
          } | null;
          const criteria = stored && Array.isArray(stored.criteria) ? stored.criteria : [];
          const byTitle = new Map<string, number>(
            criteria.map((c) => [c.title.trim(), c.maxPoints] as const),
          );
          // Hai tiêu chí cùng tên (sau trim) sẽ làm điểm bị cộng dồn sai.
          const seenCriterionTitles = new Set<string>();
          for (let i = 0; i < data.rubricScores.length; i++) {
            const criterionTitle = data.rubricScores[i].title.trim();
            if (seenCriterionTitles.has(criterionTitle)) {
              throw new DomainError("errors.rubric.duplicateCriterion", 400, `rubricScores.${i}`);
            }
            seenCriterionTitles.add(criterionTitle);
          }
          for (let i = 0; i < data.rubricScores.length; i++) {
            const r = data.rubricScores[i];
            const max = byTitle.get(r.title.trim());
            if (max === undefined) {
              throw new DomainError("errors.rubric.unknownCriterion", 400, `rubricScores.${i}`);
            }
            if (r.score > max) {
              throw new DomainError("errors.rubric.scoreTooHigh", 400, `rubricScores.${i}`);
            }
          }
        }
        const sum = data.rubricScores.reduce((acc, r) => acc + r.score, 0);
        if (sum !== grade) {
          return jsonError(400, "Rubric scores must sum to the total grade");
        }
        if (hasQuestions) {
          // Refuse a score for an unknown question, and refuse one above that
          // question's own maximum — either would push the total past maxPoints.
          const byId = new Map(questions.map((q) => [q.id, q]));
          for (const r of data.rubricScores) {
            const q = r.questionId ? byId.get(r.questionId) : undefined;
            if (!q) return jsonError(400, "Unknown questionId in scores");
            if (r.score > q.maxPoints) {
              return jsonError(400, "Score exceeds the question's max points");
            }
          }
        }
        rubricScores = data.rubricScores as unknown as Prisma.InputJsonValue;
      }
    }

    // Chấm điểm + sao chép điểm lên bản mới nhất trong CÙNG một transaction
    // (spec 2026-11-24 §6.3) — lệch nhau sẽ khiến bản mới nhất sai điểm.
    const gradedAt = new Date();
    const gradeSnapshot = {
      grade: storedGrade,
      rubricScores,
      feedback: data.feedback ?? null,
      gradedAt,
      gradedById: ctx.user?.id ?? null,
    };
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.submission.update({
        where: { id },
        data: { ...gradeSnapshot, status: data.status },
      });
      await mirrorGradeToLatestVersion(tx, id, gradeSnapshot);
      return row;
    });

    // Notify the student (transactional). CTA opens the lesson in the player.
    const lesson = sub.assignment.lesson;
    const ctaUrl = `/courses/${lesson.module.course.slug}/learn?lesson=${lesson.id}`;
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
    return handleApiError(error, "PATCH /api/submissions/[id]", req);
  }
}
