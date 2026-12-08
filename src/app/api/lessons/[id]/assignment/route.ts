import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { parseQuestions, questionPointsSum, stripQuestionHints } from "@/lib/assignment-questions";
import { requireAuth, requirePermission } from "@/lib/auth";
import { resolveDueAt } from "@/lib/class-schedule-core";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { assignmentSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/assignment ─────────────────────────────────────────
// Assignment config for a lesson. Config (incl. the rubric) is shown to learners
// too — knowing the grading criteria up front is intentional. Gated on module
// unlock for non-owners. Returns null when no assignment exists yet.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const assignment = await prisma.assignment.findUnique({ where: { lessonId: id } });
    if (!assignment) return jsonOk(null);
    // The config (rubric included) is deliberately visible to learners — but the
    // per-question answer key is NOT, and this route hands back the whole row, so
    // it has to be stripped right here (D-256). Sample answers travel by their own
    // route instead: GET /api/lessons/[id]/assignment/hints.
    if (gate.isOwnerOrAdmin) return jsonOk(assignment);
    return jsonOk({
      ...assignment,
      dueAt: resolveDueAt(assignment.dueAt, gate.lessonOverride),
      questions: stripQuestionHints(parseQuestions(assignment.questions)),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/assignment", req);
  }
}

// ─── PUT /api/lessons/[id]/assignment ─────────────────────────────────────────
// Owner/admin create/update the assignment config. A non-null rubric is plan-
// gated (grading_rubric); clearing it is never gated. Rubric criteria points
// must sum to maxPoints.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    const perm = await requirePermission(req, "update", "assignment", { courseId: ctx.courseId });
    const data = assignmentSchema.parse(await req.json());

    if (data.rubric) {
      // Attaching a rubric is a premium+ capability, resolved on the course
      // OWNER's tier — an ACCEPTED co-teacher passes requirePermission, and the
      // owner's plan decides what their course may contain (D-203).
      await requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC);
      const sum = data.rubric.criteria.reduce((acc, c) => acc + c.maxPoints, 0);
      if (sum !== data.maxPoints) {
        return jsonError(400, "Rubric criteria points must sum to the assignment's max points");
      }
    }

    const questions = data.questions?.length ? data.questions : null;
    if (questions) {
      // The questions ARE the grading criteria (D-256) — two competing point
      // breakdowns on one assignment can only disagree, so they are exclusive.
      if (data.rubric) {
        return jsonError(400, "An assignment cannot have both questions and a rubric");
      }
      const sum = questionPointsSum(questions);
      if (sum !== data.maxPoints) {
        return jsonError(400, "Question points must sum to the assignment's max points");
      }
      const ids = questions.map((q) => q.id);
      if (new Set(ids).size !== ids.length) {
        // Duplicate ids would make two questions overwrite each other's answer
        // body in R2 and each other's score.
        return jsonError(400, "Question ids must be unique");
      }
    }

    const rubric = data.rubric ? (data.rubric as Prisma.InputJsonValue) : Prisma.JsonNull;
    const values = {
      maxPoints: data.maxPoints,
      dueAt: data.dueAt ?? null,
      allowLate: data.allowLate,
      ...(data.askRevisionReason !== undefined
        ? { askRevisionReason: data.askRevisionReason }
        : {}),
      submissionTypes: data.submissionTypes,
      maxFileSizeMB: data.maxFileSizeMB,
      maxFiles: data.maxFiles,
      rubric,
      questions: questions ? (questions as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
    };
    const assignment = await prisma.assignment.upsert({
      where: { lessonId: id },
      update: values,
      create: { lessonId: id, ...values },
    });
    if (perm?.user) {
      const lesson = await prisma.lesson.findUnique({ where: { id }, select: { title: true } });
      try {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "ASSIGNMENT",
          targetId: id,
          targetLabel: lesson?.title ?? "",
          action: "UPDATE",
          fields: [],
          lessonId: id,
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk(assignment);
  } catch (error) {
    return handleApiError(error, "PUT /api/lessons/[id]/assignment", req);
  }
}

// ─── DELETE /api/lessons/[id]/assignment ──────────────────────────────────────
// Owner/admin remove the assignment config. Submissions cascade via the FK.
// Idempotent.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    const perm = await requirePermission(req, "update", "assignment", { courseId: ctx.courseId });
    await prisma.assignment.deleteMany({ where: { lessonId: id } });
    if (perm?.user) {
      const lesson = await prisma.lesson.findUnique({ where: { id }, select: { title: true } });
      try {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "ASSIGNMENT",
          targetId: id,
          targetLabel: lesson?.title ?? "",
          action: "DELETE",
          lessonId: id,
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/lessons/[id]/assignment", req);
  }
}
