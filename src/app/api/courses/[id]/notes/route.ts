import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/notes ──────────────────────────────────────────────
// All of the requesting user's notes/highlights across a course, for the
// player's "My notes" pane. Strictly own-notes (userId from the session), so no
// course-level gate is needed: rows only exist for lessons the user could view
// when they created them, and an empty list leaks nothing. No pagination in
// v1 — the 500-notes-per-course cap bounds the payload.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);

    const notes = await prisma.lessonNote.findMany({
      where: { courseId, userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        lesson: { select: { id: true, title: true, type: true, moduleId: true } },
      },
    });
    return jsonOk(notes);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/notes", req);
  }
}
