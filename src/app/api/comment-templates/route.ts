import type { NextRequest } from "next/server";
import { withAdvisoryLock } from "@/lib/advisory-lock";
import { handleApiError, jsonError, jsonOk, DomainError } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { commentTemplateCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEMPLATES_PER_TEACHER = 50;

// ─── GET /api/comment-templates ───────────────────────────────────────────────
// Teacher/admin personal pool of reusable feedback comments (D-433).
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role !== "teacher" && user.role !== "admin") {
      return jsonError(403, "You do not have permission to perform this action");
    }

    const items = await prisma.commentTemplate.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: "desc" },
    });
    return jsonOk(items);
  } catch (error) {
    return handleApiError(error, "GET /api/comment-templates", req);
  }
}

// ─── POST /api/comment-templates ──────────────────────────────────────────────
// Create one comment template (teacher/admin, max 50).
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await requirePermission(req, "create", "comment_template", { ownerId: user.id });

    const data = commentTemplateCreateSchema.parse(await req.json());

    // Hai request song song cùng user phải xếp hàng: chặn tạo trùng và vượt hạn mức (D-441).
    return await withAdvisoryLock(`comment_template:${user.id}`, async (tx) => {
      const existing = await tx.commentTemplate.findFirst({
        where: { ownerId: user.id, text: data.text },
        select: { id: true, ownerId: true, text: true, createdAt: true, updatedAt: true },
      });
      if (existing) {
        return jsonOk(existing, 200);
      }

      const count = await tx.commentTemplate.count({ where: { ownerId: user.id } });
      if (count >= MAX_TEMPLATES_PER_TEACHER) {
        throw new DomainError("COMMENT_TEMPLATE_LIMIT_REACHED", 400);
      }

      const created = await tx.commentTemplate.create({
        data: {
          ownerId: user.id,
          text: data.text,
        },
      });
      return jsonOk(created, 201);
    });
  } catch (error) {
    return handleApiError(error, "POST /api/comment-templates", req);
  }
}
