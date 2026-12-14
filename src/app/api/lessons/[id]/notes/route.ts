import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { lessonNoteCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Anti-abuse hard caps (the feature is free for all tiers — D-145).
const MAX_NOTES_PER_LESSON = 200;
const MAX_NOTES_PER_COURSE = 500;

// ─── GET /api/lessons/[id]/notes ──────────────────────────────────────────────
// The requesting user's own notes/highlights for a lesson (gated like its
// content). Never returns other users' notes.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const notes = await prisma.lessonNote.findMany({
      where: { lessonId: id, userId: user.id },
      orderBy: { createdAt: "asc" },
    });
    return jsonOk(notes);
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/notes", req);
  }
}

// ─── POST /api/lessons/[id]/notes ─────────────────────────────────────────────
// Create a highlight (anchor), a video note (timestampSec) or a free-standing
// lesson note. courseId is denormalized here from the gate — never from the
// client (D-145).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    // Teachers author, they don't learn (D-151) — no new notes from the role.
    // PATCH/DELETE /api/notes/[id] stay open so pre-rule teacher notes can be
    // cleaned up by their owner.
    assertLearner(user);
    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    await enforceRateLimit(user.id, { name: "notes:create", limit: 30, windowSec: 60 });

    const { body, anchor, color, timestampSec } = lessonNoteCreateSchema.parse(await req.json());

    // Anchor/timestamp must match the lesson type: highlights only exist over a
    // rendered reading body, timestamps only over a video or audio lesson (D-145, D-192).
    if (anchor && gate.type !== "READING" && gate.type !== "ASSIGNMENT")
      return jsonError(400, "Highlights are only supported on reading lessons");
    if (timestampSec != null && gate.type !== "VIDEO" && gate.type !== "AUDIO")
      return jsonError(400, "Timestamped notes are only supported on video and audio lessons");

    const [lessonCount, courseCount] = await Promise.all([
      prisma.lessonNote.count({ where: { userId: user.id, lessonId: id } }),
      prisma.lessonNote.count({ where: { userId: user.id, courseId: gate.courseId } }),
    ]);
    if (lessonCount >= MAX_NOTES_PER_LESSON || courseCount >= MAX_NOTES_PER_COURSE)
      return jsonError(400, "Note limit reached", { code: "NOTE_LIMIT" });

    const note = await prisma.lessonNote.create({
      data: {
        userId: user.id,
        lessonId: id,
        courseId: gate.courseId,
        body,
        anchor: anchor ?? undefined,
        color: anchor ? (color ?? "yellow") : null,
        timestampSec: timestampSec ?? null,
      },
    });
    return jsonOk(note, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/notes", req);
  }
}
