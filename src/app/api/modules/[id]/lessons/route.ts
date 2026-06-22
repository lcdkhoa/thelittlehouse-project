import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getModuleContext } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { lessonCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/modules/[id]/lessons ───────────────────────────────────────────
// Create a lesson under a module. Owner/admin only. Reading bodies are written
// separately via PUT /api/lessons/[id]/content.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: moduleId } = await params;
    const ctx = await getModuleContext(moduleId);
    if (!ctx) return jsonError(404, "Module not found");

    await requirePermission(req, "create", "lesson", { ownerId: ctx.ownerId });
    const data = lessonCreateSchema.parse(await req.json());

    const created = await prisma.lesson.create({ data: { ...data, moduleId } });
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/modules/[id]/lessons");
  }
}
