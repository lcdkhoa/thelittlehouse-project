import type { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { learningUpdateSchema } from "@/lib/validation";
import { buildObjectKey, deleteObject } from "@/utils/cloudflare-bucket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LEARNING_SELECT = {
  id: true,
  title: true,
  excerpt: true,
  coverImage: true,
  slug: true,
  date: true,
  author: true,
  tags: true,
  category: true,
  featured: true,
  readTime: true,
} as const;

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/learning/[id] ───────────────────────────────────────────────────
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const item = await prisma.learning.findUnique({ where: { id }, select: LEARNING_SELECT });
    if (!item) return jsonError(404, "Learning note not found");
    return jsonOk(item);
  } catch (error) {
    return handleApiError(error, "GET /api/learning/[id]");
  }
}

// ─── PATCH /api/learning/[id] ─────────────────────────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await prisma.learning.findUnique({ where: { id }, select: { ownerId: true } });
    if (!existing) return jsonError(404, "Learning note not found");

    await requirePermission(req, "update", "learning", { ownerId: existing.ownerId });
    const data = learningUpdateSchema.parse(await req.json());

    const updated = await prisma.learning.update({ where: { id }, data, select: LEARNING_SELECT });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/learning/[id]");
  }
}

// ─── DELETE /api/learning/[id] ────────────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await prisma.learning.findUnique({ where: { id }, select: { ownerId: true } });
    if (!existing) return jsonError(404, "Learning note not found");

    await requirePermission(req, "delete", "learning", { ownerId: existing.ownerId });
    await prisma.learning.delete({ where: { id } });

    // Best-effort: remove the associated MDX file from R2 (learning/<id>.mdx).
    // A failure here must not fail the request — the DB record is already gone.
    let fileDeleted = true;
    try {
      await deleteObject(buildObjectKey("learning", `${id}.mdx`));
    } catch (err) {
      fileDeleted = false;
      console.error("[DELETE /api/learning/[id]] R2 delete failed:", err);
    }

    return jsonOk({ id, fileDeleted });
  } catch (error) {
    return handleApiError(error, "DELETE /api/learning/[id]");
  }
}
