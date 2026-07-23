import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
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
// Authenticated direct upload of one assignment attachment to R2. The student
// must have view access + an unlocked module and the assignment must accept
// files. Enforces the per-assignment size limit + a mime allowlist server-side.
// Returns the { key, name, size, mime } descriptor the submit call stores.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const assignment = await getTenantDb().assignment.findUnique({ where: { lessonId: id } });
    if (!assignment) return jsonError(404, "Assignment not found");
    if (!assignment.submissionTypes.includes("FILE")) {
      return jsonError(400, "This assignment does not accept file attachments");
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
    return handleApiError(error, "POST /api/lessons/[id]/submissions/upload");
  }
}

export const POST = withTenant(POST$route);
