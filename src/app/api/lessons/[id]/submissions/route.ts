import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import {
  answerHasContent,
  buildAnswersPayload,
  orphanAnswerIds,
  parseQuestions,
  readAnswers,
  sanitizeAnswer,
  stripQuestionHints,
} from "@/lib/assignment-questions";
import { assertLearner, AuthError, getAuthContext, requireAuth } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { resolveDueAt } from "@/lib/class-schedule-core";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";
import { DomainError } from "@/lib/domain-error";
import { getClassMemberIds, getManagedMemberIds, hasManagedMembership } from "@/lib/class-roster";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  getSubmissionFileUrl,
  isSubmissionFileKey,
  readSubmissionContent,
  writeSubmissionContent,
} from "@/utils/submission-content";
import { submissionCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
type Attachment = { key: string; name: string; size: number; mime: string };

// ─── GET /api/lessons/[id]/submissions ────────────────────────────────────────
// Teacher/owner: every submission (with the student) — for the submissions list.
// Student: only their own submission, with the R2 text body + presigned
// attachment download URLs (drives the player status card + resubmit form).
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const { user } = await getAuthContext(req);
    const shareToken = req.nextUrl?.searchParams.get("share");
    const anon = !user;

    if (anon) {
      await enforceRateLimit("guest-submissions:" + clientIp(req), {
        name: "submissions",
        limit: 60,
        windowSec: 60,
      });
    }

    const gate = await getLessonGate(id, user, { guestToken: shareToken ?? undefined });
    if (!gate) return jsonError(404, "Lesson not found");
    if (!user && !gate.canView) throw new AuthError(401, "Authentication required");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const assignment = await prisma.assignment.findUnique({ where: { lessonId: id } });
    if (!assignment)
      return jsonOk({ role: gate.isOwnerOrAdmin ? "teacher" : "student", assignment: null });

    if (anon) {
      // Nhánh khách (Guest #1, D-444): trả publicAssignment, submission: null, không ghi gì DB
      const questions = parseQuestions(assignment.questions);
      const publicAssignment = {
        ...assignment,
        dueAt: resolveDueAt(assignment.dueAt, gate.lessonOverride),
        questions: stripQuestionHints(questions),
      };
      return jsonOk({ role: "student", assignment: publicAssignment, submission: null });
    }

    if (!user) throw new AuthError(401, "Authentication required");

    if (gate.isOwnerOrAdmin) {
      // Đ9/§5.9 — free-learner submissions stay out of the grading queue. Without
      // this filter a teacher sees a row they cannot grade (no gradebook cell)
      // while the learner sees "submitted, awaiting grade" forever.
      // Lọc theo lớp: chỉ bài nộp của học viên thuộc lớp `?class=` trong khoá.
      // Lớp của khoá khác ⇒ 404, không lộ thành viên lớp lạ.
      // `?class=` rỗng ⇒ coi như không lọc.
      const classId = req.nextUrl?.searchParams.get("class") || null;
      let memberIds = await getManagedMemberIds(gate.courseId);
      if (classId) {
        const cls = await prisma.class.findFirst({
          where: { id: classId, courseId: gate.courseId },
          select: { id: true },
        });
        if (!cls) return jsonError(404, "Class not found");
        const classMembers = new Set(await getClassMemberIds(classId));
        memberIds = memberIds.filter((u) => classMembers.has(u));
      }
      const submissions = memberIds.length
        ? await prisma.submission.findMany({
            where: { assignmentId: assignment.id, userId: { in: memberIds } },
            include: { user: { select: { id: true, name: true, email: true, image: true } } },
            orderBy: { submittedAt: "asc" },
          })
        : [];
      return jsonOk({ role: "teacher", assignment, submissions });
    }

    // The learner-facing config must never carry the answer key (D-256).
    const questions = parseQuestions(assignment.questions);
    const publicAssignment = {
      ...assignment,
      dueAt: resolveDueAt(assignment.dueAt, gate.lessonOverride),
      questions: stripQuestionHints(questions),
    };
    const selfCheckOnly = !(await hasManagedMembership(user.id, gate.courseId));

    const submission = await prisma.submission.findUnique({
      where: { assignmentId_userId: { assignmentId: assignment.id, userId: user.id } },
    });
    if (!submission)
      return jsonOk({
        role: "student",
        assignment: publicAssignment,
        submission: null,
        selfCheckOnly,
      });

    const content = await readSubmissionContent(gate.courseId, assignment.id, user.id);
    const { legacyDoc, answers } = readAnswers(content);
    const attachments = await withAttachmentUrls(
      submission.attachments,
      gate.courseId,
      assignment.id,
      user.id,
    );
    return jsonOk({
      role: "student",
      assignment: publicAssignment,
      submission: {
        ...submission,
        // `content` keeps its old meaning: the single free-form body. A
        // multi-question submission reads `answers` instead.
        content: legacyDoc,
        answers,
        // Work whose question the teacher has since deleted — surfaced, never dropped.
        orphanAnswers: orphanAnswerIds(questions, answers),
        attachments,
      },
      selfCheckOnly,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/submissions", req);
  }
}

// ─── POST /api/lessons/[id]/submissions ───────────────────────────────────────
// Student submit / resubmit. Requires view access + an unlocked module; auto-
// enrolls (mirrors the quiz submit flow). Rejects a late submission when the
// assignment forbids it, and a resubmit once the work has been GRADED. Writes the
// text body to R2, upserts the row → SUBMITTED, and marks the lesson complete
// (SUBMIT_ASSIGNMENT completion rule — grading does not gate completion, D-135).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    // Teachers author, they don't learn (D-150) — no submissions from the role.
    assertLearner(user);
    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const assignment = await prisma.assignment.findUnique({ where: { lessonId: id } });
    if (!assignment) return jsonError(404, "Assignment not found");

    const data = submissionCreateSchema.parse(await req.json());

    // Due-date enforcement — the learner's class may move or drop the course due date.
    const dueAt = resolveDueAt(assignment.dueAt, gate.lessonOverride);
    if (dueAt && !assignment.allowLate && new Date() > dueAt) {
      return jsonError(403, "The due date has passed");
    }

    // Match what the teacher allows.
    const allowsText = assignment.submissionTypes.includes("TEXT");
    const allowsFile = assignment.submissionTypes.includes("FILE");
    const attachments = allowsFile ? data.attachments : [];

    // Đ9/§5.9 — free learners may submit TEXT (self-check against sample answers)
    // but MUST NOT attach files: attachments cost the owner's storage and only
    // make sense when someone will grade them.
    //
    // NỢ CÓ Ý THỨC: đường UPLOAD lên R2 vẫn mở cho học viên tự do (hành vi hiện
    // tại, không thuộc pha này) ⇒ họ vẫn tiêu được dung lượng của chủ khóa dù
    // không đính kèm được. Chặn ở đây là chặn chỗ bài nộp NHẬN file.
    const isMember = await hasManagedMembership(user.id, gate.courseId);
    if (!isMember && (attachments?.length ?? 0) > 0) {
      throw new DomainError("FREE_LEARNER_NO_ATTACHMENTS", 403);
    }

    for (const a of attachments) {
      if (!isSubmissionFileKey(a.key, gate.courseId, assignment.id, user.id)) {
        return jsonError(400, "Invalid attachment key");
      }
    }

    if (attachments.length > assignment.maxFiles) {
      return jsonError(400, `At most ${assignment.maxFiles} file(s) allowed`);
    }
    const questions = parseQuestions(assignment.questions);
    // With questions, "has text" means at least ONE question was answered (D-256).
    // Only ids that currently exist are kept (so a client cannot stuff arbitrary
    // keys into the R2 body), and every value is cleaned by sanitizeAnswer (D-420).
    let body: unknown = null;
    let hasText = false;
    if (questions) {
      const incoming = data.answers ?? {};
      const kept: Record<string, unknown> = {};
      for (const q of questions) {
        // CHOICE answers are cleaned against the CURRENT config (D-420): unknown
        // option ids drop, a second pick on a single-choice question is refused.
        // SHORT/LONG pass through exactly as before.
        const r = sanitizeAnswer(q, incoming[q.id]);
        // A translatable code + the question's field, so the learner sees the
        // message under THAT question instead of an English banner (D-424).
        if (!r.ok) throw new DomainError("ASSIGNMENT_ANSWER_INVALID", 400, `answers.${q.id}`);
        if (r.value !== undefined) kept[q.id] = r.value;
      }
      hasText = allowsText && questions.some((q) => answerHasContent(kept[q.id]));
      body = buildAnswersPayload(kept);
    } else {
      hasText = allowsText && !isEmptyContent(data.content);
      body = hasText ? data.content : null;
    }
    if (!hasText && attachments.length === 0) {
      return jsonError(400, "Provide written text or at least one file");
    }

    // A graded submission is locked — the teacher must "return for revision" first.
    const existing = await prisma.submission.findUnique({
      where: { assignmentId_userId: { assignmentId: assignment.id, userId: user.id } },
      select: { status: true },
    });
    if (existing?.status === "GRADED") {
      return jsonError(409, "This submission has already been graded");
    }

    // Persist the text body in R2 (source of truth for existence = the DB row).
    await writeSubmissionContent(gate.courseId, assignment.id, user.id, body);

    const attachmentsJson =
      attachments.length > 0 ? (attachments as unknown as Prisma.InputJsonValue) : Prisma.JsonNull;

    await prisma.$transaction(async (tx) => {
      // Submitting requires an EXISTING enrollment (D-151): auto-creating one
      // here used to bypass the capacity cap and re-enroll after unenroll.
      const { count } = await tx.enrollment.updateMany({
        where: { userId: user.id, courseId: gate.courseId },
        data: { lastLessonId: id },
      });
      if (count === 0) throw new AuthError(403, "Enroll in this course to submit");
      await tx.submission.upsert({
        where: { assignmentId_userId: { assignmentId: assignment.id, userId: user.id } },
        update: {
          status: "SUBMITTED",
          attachments: attachmentsJson,
          // Resubmitting after a RETURN clears the prior grade/feedback.
          grade: null,
          rubricScores: Prisma.JsonNull,
          feedback: null,
          gradedById: null,
          gradedAt: null,
          submittedAt: new Date(),
        },
        create: {
          assignmentId: assignment.id,
          userId: user.id,
          status: "SUBMITTED",
          attachments: attachmentsJson,
        },
      });
      // SUBMIT_ASSIGNMENT completion: the lesson is complete once a submission
      // exists (mirrors quiz submit).
      await tx.lessonProgress.upsert({
        where: { userId_lessonId: { userId: user.id, lessonId: id } },
        update: { status: "COMPLETED", completedAt: new Date() },
        create: { userId: user.id, lessonId: id, status: "COMPLETED", completedAt: new Date() },
      });
    });

    await checkAndIssueCert(user.id, gate.courseId);

    // Ping the teaching team's bell — only for managed-class members (Đ9). A
    // free-learner text submit is self-check only; no grading queue entry.
    if (isMember) {
      try {
        const [lesson, coTeachers] = await Promise.all([
          prisma.lesson.findUnique({ where: { id }, select: { title: true } }),
          prisma.courseTeacher.findMany({
            where: { courseId: gate.courseId, status: "ACCEPTED" },
            select: { userId: true },
          }),
        ]);
        const recipients = [...new Set([gate.ownerId, ...coTeachers.map((c) => c.userId)])].filter(
          (uid): uid is string => !!uid,
        );
        // `AuthUser` chỉ mang email — giống thông báo bên quiz submit.
        await Promise.all(
          recipients.map((userId) =>
            createTransactionalNotification({
              userId,
              title: "Có bài nộp mới cần chấm",
              body: `${user.email} vừa nộp bài "${lesson?.title ?? ""}".`,
              ctaUrl: `/teach/grading/${id}`,
              icon: "Assignment",
              data: { courseId: gate.courseId, lessonId: id, userId: user.id },
            }),
          ),
        );
      } catch {
        // swallowed — see above
      }
    }

    return jsonOk({ ok: true, selfCheckOnly: !isMember }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/submissions", req);
  }
}

/** A ProseMirror doc is "empty" when it has no text and no non-text nodes. */
function isEmptyContent(content: unknown): boolean {
  if (content == null) return true;
  const doc = content as { content?: { content?: unknown[]; text?: string }[] };
  if (!Array.isArray(doc.content) || doc.content.length === 0) return true;
  return doc.content.every(
    (n) => (!n.content || n.content.length === 0) && !(typeof n.text === "string" && n.text.trim()),
  );
}

/** Resolve presigned download URLs for a submission's attachment descriptors. */
async function withAttachmentUrls(
  raw: Prisma.JsonValue | null,
  courseId: string,
  assignmentId: string,
  userId: string,
): Promise<(Attachment & { url: string | null })[]> {
  const list = (Array.isArray(raw) ? raw : []) as unknown as Attachment[];
  return Promise.all(
    list.map(async (a) => {
      const valid = isSubmissionFileKey(a.key, courseId, assignmentId, userId);
      return {
        ...a,
        url: valid ? await getSubmissionFileUrl(a.key, a.name) : null,
      };
    }),
  );
}
