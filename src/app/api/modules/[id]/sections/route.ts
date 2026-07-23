import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getModuleContext } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { sectionCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/modules/[id]/sections ──────────────────────────────────────────
// Create a sub-module (lesson group) under a module. Owner/admin only.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id: moduleId } = await params;
    const ctx = await getModuleContext(moduleId);
    if (!ctx) return jsonError(404, "Module not found");

    await requirePermission(req, "create", "section", { courseId: ctx.courseId });
    const data = sectionCreateSchema.parse(await req.json());

    const created = await getTenantDb().section.create({ data: { ...data, moduleId } });
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/modules/[id]/sections");
  }
}

export const POST = withTenant(POST$route);
