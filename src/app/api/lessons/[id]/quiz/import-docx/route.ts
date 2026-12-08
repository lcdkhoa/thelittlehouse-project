import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getLessonContext } from "@/lib/course-access";
import { FEATURES } from "@/configs/features";
import { withFeature } from "@/lib/with-feature";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { parseDocxQuiz } from "@/lib/docx-quiz-parser";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Hard cap on the uploaded file. A quiz doc is a few KB of XML; 5 MB is generous
// while bounding decompression work (a proportionate zip-bomb guard for this
// authenticated, owner-only endpoint).
const MAX_BYTES = 5 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// ─── POST /api/lessons/[id]/quiz/import-docx ──────────────────────────────────
// Owner/admin upload a .docx test; the server parses it into a reviewable quiz
// draft (questions + options + warnings) and returns it. It does NOT persist —
// the teacher reviews the result in the editor and saves through PUT …/quiz.
// Gated by withFeature: the plan check runs first; errors funnel to handleApiError.
export const POST = withFeature(
  FEATURES.QUIZ_IMPORT_DOCX,
  async (req: NextRequest, { params }: Params) => {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    const perm = await requirePermission(req, "update", "quiz", { courseId: ctx.courseId });

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError(400, "Missing 'file' field");

    if (file.size === 0) return jsonError(400, "The uploaded file is empty");
    if (file.size > MAX_BYTES) return jsonError(413, "File is too large (max 5 MB)");

    // Accept only .docx by extension AND magic bytes — never trust the
    // client-declared MIME alone.
    const isDocxName = file.name.toLowerCase().endsWith(".docx");
    const isDocxMime = file.type === DOCX_MIME || file.type === "";
    if (!isDocxName || !isDocxMime) {
      return jsonError(415, "Only .docx files are supported");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    // .docx is a ZIP container → must start with the local-file-header signature
    // "PK\x03\x04". Rejects renamed/old .doc or non-Office files up front.
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      return jsonError(415, "The file is not a valid .docx document");
    }

    let parsed;
    try {
      parsed = await parseDocxQuiz(buffer);
    } catch {
      // Corrupt/unreadable archive — don't leak parser internals.
      return jsonError(422, "Could not read this .docx file");
    }

    if (parsed.questions.length === 0) {
      return jsonError(422, "No questions were found in this document");
    }

    if (perm?.user) {
      const lesson = await prisma.lesson.findUnique({ where: { id }, select: { title: true } });
      try {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "QUIZ",
          targetId: id,
          targetLabel: lesson?.title ?? "",
          action: "IMPORT",
          lessonId: id,
        });
      } catch {
        /* best-effort */
      }
    }

    return jsonOk(parsed);
  },
);
