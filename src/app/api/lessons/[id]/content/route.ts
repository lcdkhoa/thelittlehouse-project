import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { verifyShareToken } from "@/lib/share-access";
import { lessonContentSchema } from "@/lib/validation";
import { readLessonContent, writeLessonContent } from "@/utils/lesson-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/content ────────────────────────────────────────────
// Reading body (block JSON) from R2, GATED: drafts are owner/admin only, and a
// locked module (password/schedule) returns 403 — owners/admins bypass gating.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const gate = await getLessonGate(id, ctx.user);
    if (!gate) return jsonError(404, "Lesson not found");
    // Guest via share token (D-233): a valid token grants read access to a
    // shared (e.g. PRIVATE) course's bodies in place of canView.
    const shareToken = req.nextUrl.searchParams.get("share");
    const guest = !ctx.user && (await verifyShareToken(gate.courseId, shareToken));
    if (!gate.canView && !guest) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");

    const content = await readLessonContent(gate.courseId, id);
    return jsonOk({ content });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/content");
  }
}

// ─── PUT /api/lessons/[id]/content ────────────────────────────────────────────
// Owner/admin only. Stores the block JSON in R2.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "lesson", { courseId: ctx.courseId });
    const { content } = lessonContentSchema.parse(await req.json());

    await writeLessonContent(ctx.courseId, id, content);
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "PUT /api/lessons/[id]/content");
  }
}
