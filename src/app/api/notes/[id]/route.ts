import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { lessonNoteUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Notes are strictly owner-scoped: a note that isn't yours behaves as if it
// doesn't exist (404, never 403 — don't leak existence).
async function findOwnNote(id: string, userId: string) {
  const note = await prisma.lessonNote.findUnique({ where: { id } });
  return note && note.userId === userId ? note : null;
}

// ─── PATCH /api/notes/[id] ────────────────────────────────────────────────────
// Edit the note text and/or highlight color. The anchor and timestamp are
// immutable in v1 (delete + re-create instead).
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const note = await findOwnNote(id, user.id);
    if (!note) return jsonError(404, "Note not found");

    const { body, color } = lessonNoteUpdateSchema.parse(await req.json());
    if (color && !note.anchor) return jsonError(400, "color requires a highlight");

    const updated = await prisma.lessonNote.update({
      where: { id },
      data: {
        ...(body !== undefined ? { body } : {}),
        ...(color !== undefined ? { color } : {}),
      },
    });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/notes/[id]", req);
  }
}

// ─── DELETE /api/notes/[id] ───────────────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const note = await findOwnNote(id, user.id);
    if (!note) return jsonError(404, "Note not found");

    await prisma.lessonNote.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/notes/[id]", req);
  }
}
