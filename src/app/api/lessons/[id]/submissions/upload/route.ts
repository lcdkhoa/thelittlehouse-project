import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, requireAuth } from "@/lib/auth";
import { hasManagedMembership } from "@/lib/class-roster";
import { resolveDueAt } from "@/lib/class-schedule-core";
import { getLessonGate } from "@/lib/course-access";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { submissionFileKey, uploadSubmissionFile } from "@/utils/submission-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Allowed attachment types: documents, images, archives — no executables/scripts.
const ALLOWED_MIME = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "application/zip",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

// ─── POST /api/lessons/[id]/submissions/upload ────────────────────────────────
// Authenticated direct upload of one assignment attachment to R2 — SAME guards as
// submit (D-150/Đ9/§5.9): learner-only role, a per-user rate limit, view access
// on an unlocked module, an EXISTING enrollment, and MANAGED-class membership
// (only managed-class members may attach files — they cost the owner's storage).
// The assignment must accept files. Enforces the per-assignment size limit + a
// mime allowlist server-side. Returns the { key, name, size, mime } descriptor
// the submit call stores.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "submission-upload", limit: 20, windowSec: 60 });
    // Teachers author, they don't learn (D-150) — mirrors the submit route.
    // Admins pass: assertLearner only rejects the teacher role.
    assertLearner(user);
    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const assignment = await prisma.assignment.findUnique({ where: { lessonId: id } });
    if (!assignment) return jsonError(404, "Assignment not found");
    if (!assignment.submissionTypes.includes("FILE")) {
      return jsonError(400, "This assignment does not accept file attachments");
    }

    // Uploading requires an EXISTING enrollment (D-151) — same gate as submit.
    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId: gate.courseId } },
      select: { id: true },
    });
    if (!enrollment) throw new AuthError(403, "Enroll in this course to submit");

    // Đ9/§5.9 — only members of a MANAGED class may attach files: attachments
    // cost the owner's storage and only make sense when someone will grade them.
    if (!(await hasManagedMembership(user.id, gate.courseId))) {
      throw new DomainError("FREE_LEARNER_NO_ATTACHMENTS", 403);
    }

    const dueAt = resolveDueAt(assignment.dueAt, gate.lessonOverride);
    if (dueAt && !assignment.allowLate && new Date() > dueAt) {
      return jsonError(403, "The due date has passed");
    }

    const existing = await prisma.submission.findUnique({
      where: { assignmentId_userId: { assignmentId: assignment.id, userId: user.id } },
      select: { id: true, status: true },
    });
    if (existing?.status === "GRADED") {
      return jsonError(409, "This submission has already been graded");
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError(400, "No file provided");
    if (!ALLOWED_MIME.has(file.type)) return jsonError(400, "File type not allowed");
    if (file.size > assignment.maxFileSizeMB * 1024 * 1024) {
      return jsonError(400, `File too large (max ${assignment.maxFileSizeMB}MB)`);
    }

    const key = submissionFileKey(gate.courseId, assignment.id, user.id, file.name);
    await uploadSubmissionFile(key, Buffer.from(await file.arrayBuffer()), file.type);
    return jsonOk({ key, name: file.name, size: file.size, mime: file.type });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/submissions/upload", req);
  }
}
