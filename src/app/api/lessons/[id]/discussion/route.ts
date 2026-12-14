import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { isOwnDiscussionImage } from "@/lib/discussion-image";
import { DomainError } from "@/lib/domain-error";
import {
  buildBodyFromFields,
  parseDiscussionFields,
  parseFieldValues,
  validateFieldValues,
} from "@/lib/discussion-fields";
import { prisma } from "@/lib/prisma";
import { discussionMessageSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const AUTHOR_SELECT = { select: { id: true, name: true, image: true, role: true } } as const;

function shape(m: {
  id: string;
  body: string;
  fields: unknown;
  imageUrl: string | null;
  parentId: string | null;
  createdAt: Date;
  userId: string | null;
  user: { id: string; name: string; image: string | null; role: string | null } | null;
}) {
  return {
    id: m.id,
    body: m.body,
    fields: parseFieldValues(m.fields),
    imageUrl: m.imageUrl,
    parentId: m.parentId,
    createdAt: m.createdAt,
    userId: m.userId,
    author: m.user ? { name: m.user.name, image: m.user.image, role: m.user.role } : null,
  };
}

// ─── GET /api/lessons/[id]/discussion ─────────────────────────────────────────
// Thread for a lesson (gated like its content). Flat list; the client nests by parentId.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const messages = await prisma.discussionMessage.findMany({
      where: { lessonId: id },
      orderBy: { createdAt: "asc" },
      include: { user: AUTHOR_SELECT },
    });
    const lesson = await prisma.lesson.findUnique({
      where: { id },
      select: { discussionFields: true },
    });
    return jsonOk({
      messages: messages.map((m) => shape(m)),
      fields: parseDiscussionFields(lesson?.discussionFields),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/discussion", req);
  }
}

// ─── POST /api/lessons/[id]/discussion ────────────────────────────────────────
// Any authenticated user may post (gated). `parentId` makes a one-level reply.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const { body, imageUrl, parentId, fields } = discussionMessageSchema.parse(await req.json());
    if (imageUrl && !isOwnDiscussionImage(imageUrl, user.id)) {
      throw new DomainError("errors.field.discussionImageInvalid", 400, "imageUrl");
    }
    // A reply must point at a top-level message in the same lesson.
    if (parentId) {
      const parent = await prisma.discussionMessage.findUnique({
        where: { id: parentId },
        select: { lessonId: true, parentId: true },
      });
      if (!parent || parent.lessonId !== id || parent.parentId)
        return jsonError(400, "Invalid parent message");
    }

    // Trường tuỳ biến của bài THẢO LUẬN (spec 2026-11-23 §7): chỉ tin gốc của học
    // sinh mới phải điền ô; giáo viên/admin và reply luôn là chữ tự do.
    const lesson = await prisma.lesson.findUnique({
      where: { id },
      select: { discussionFields: true },
    });
    const declared = parseDiscussionFields(lesson?.discussionFields);
    const structured =
      declared.length > 0 && !parentId && !gate.isOwnerOrAdmin && user.role !== "admin";

    if (structured) {
      const r = validateFieldValues(declared, fields);
      if (!r.ok) throw new DomainError(r.error, 400, r.fieldId);
      const message = await prisma.discussionMessage.create({
        data: {
          lessonId: id,
          userId: user.id,
          body: buildBodyFromFields(declared, r.values),
          fields: r.values as Prisma.InputJsonValue,
          imageUrl: imageUrl ?? null,
          parentId: null,
        },
        include: { user: AUTHOR_SELECT },
      });
      return jsonOk(shape(message), 201);
    }

    // Chữ tự do: `fields` từ body bị bỏ qua, không bao giờ lưu.
    if (!body && !imageUrl) return jsonError(400, "message or image is required");
    const message = await prisma.discussionMessage.create({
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
    return handleApiError(error, "POST /api/lessons/[id]/discussion", req);
  }
}
