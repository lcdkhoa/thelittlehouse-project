import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getLessonContext } from "@/lib/course-access";
import { FEATURES } from "@/configs/features";
import { withFeature } from "@/lib/with-feature";
import { parseJsonQuiz, readJsonUpload } from "@/lib/json-quiz-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/import-json ──────────────────────────────────
// Owner/admin upload a JSON question file; the server parses it into a
// reviewable draft (report + wire-shaped questions) and returns it. It does NOT
// persist — the teacher reviews it in the editor and saves through PUT …/quiz,
// which is where quiz_media is enforced on the course OWNER's tier. Mirrors the
// .docx import, except JSON carries one media attachment per question.
export const POST = withFeature(
  FEATURES.QUIZ_IMPORT_DOCX,
  async (req: NextRequest, { params }: Params) => {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "quiz", { courseId: ctx.courseId });

    const text = await readJsonUpload(await req.formData());
    const report = parseJsonQuiz(text);

    return jsonOk({
      total: report.total,
      validCount: report.questions.length,
      usesMedia: report.questions.some((q) => q.mediaUrl !== null),
      errors: report.errors,
      warnings: report.warnings,
      // Wire shape — `mapWireQuestion` in QuizEditor consumes it unchanged, so
      // the media travels into the editor draft without a bespoke mapper.
      questions: report.questions.map((q) => ({
        prompt: q.prompt,
        type: q.type,
        points: q.points,
        explanation: q.explanation,
        mediaUrl: q.mediaUrl,
        mediaKind: q.mediaKind,
        options: q.options,
      })),
    });
  },
);
