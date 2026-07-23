import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { discussionMessageSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const AUTHOR_SELECT = { select: { id: true, name: true, image: true, role: true } } as const;

function shape(m: {
  id: string;
  body: string;
  imageUrl: string | null;
  parentId: string | null;
  createdAt: Date;
  userId: string | null;
  user: { id: string; name: string; image: string | null; role: string | null } | null;
}) {
  return {
    id: m.id,
    body: m.body,
    imageUrl: m.imageUrl,
    parentId: m.parentId,
    createdAt: m.createdAt,
    userId: m.userId,
    author: m.user ? { name: m.user.name, image: m.user.image, role: m.user.role } : null,
  };
}

// ─── GET /api/lessons/[id]/discussion ─────────────────────────────────────────
// Thread for a lesson (gated like its content). Flat list; the client nests by parentId.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const gate = await getLessonGate(id, ctx.user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const messages = await getTenantDb().discussionMessage.findMany({
      where: { lessonId: id },
      orderBy: { createdAt: "asc" },
      include: { user: AUTHOR_SELECT },
    });
    return jsonOk(messages.map(shape));
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/discussion");
  }
}

// ─── POST /api/lessons/[id]/discussion ────────────────────────────────────────
// Any authenticated user may post (gated). `parentId` makes a one-level reply.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const { body, imageUrl, parentId } = discussionMessageSchema.parse(await req.json());
    // A reply must point at a top-level message in the same lesson.
    if (parentId) {
      const parent = await getTenantDb().discussionMessage.findUnique({
        where: { id: parentId },
        select: { lessonId: true, parentId: true },
      });
      if (!parent || parent.lessonId !== id || parent.parentId)
        return jsonError(400, "Invalid parent message");
    }

    const message = await getTenantDb().discussionMessage.create({
      data: {
        lessonId: id,
        userId: user.id,
        body,
        imageUrl: imageUrl ?? null,
        parentId: parentId ?? null,
      },
      include: { user: AUTHOR_SELECT },
    });
    return jsonOk(shape(message), 201);
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/discussion");
  }
}

export const GET = withTenant(GET$route);
export const POST = withTenant(POST$route);
