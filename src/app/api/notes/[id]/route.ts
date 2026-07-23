import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { lessonNoteUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Notes are strictly owner-scoped: a note that isn't yours behaves as if it
// doesn't exist (404, never 403 — don't leak existence).
async function findOwnNote(id: string, userId: string) {
  const note = await getTenantDb().lessonNote.findUnique({ where: { id } });
  return note && note.userId === userId ? note : null;
}

// ─── PATCH /api/notes/[id] ────────────────────────────────────────────────────
// Edit the note text and/or highlight color. The anchor and timestamp are
// immutable in v1 (delete + re-create instead).
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const note = await findOwnNote(id, user.id);
    if (!note) return jsonError(404, "Note not found");

    const { body, color } = lessonNoteUpdateSchema.parse(await req.json());
    if (color && !note.anchor) return jsonError(400, "color requires a highlight");

    const updated = await getTenantDb().lessonNote.update({
      where: { id },
      data: {
        ...(body !== undefined ? { body } : {}),
        ...(color !== undefined ? { color } : {}),
      },
    });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/notes/[id]");
  }
}

// ─── DELETE /api/notes/[id] ───────────────────────────────────────────────────
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const note = await findOwnNote(id, user.id);
    if (!note) return jsonError(404, "Note not found");

    await getTenantDb().lessonNote.delete({ where: { id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/notes/[id]");
  }
}

export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
