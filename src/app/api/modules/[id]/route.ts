import { Prisma } from "@prisma/client";
import { withTenant } from "@/lib/tenant/with-tenant";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { FEATURES } from "@/configs/features";
import { getCourseViewAccess, getModuleContext } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { computeModuleLock } from "@/lib/module-gating";
import { hashModulePassword } from "@/lib/module-password";
import { getTenantDb } from "@/lib/tenant/db";
import { moduleUpdateSchema } from "@/lib/validation";
import { serializeModule } from "@/utils/get-course";
import { deleteLessonContent } from "@/utils/lesson-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/modules/[id] ────────────────────────────────────────────────────
// Module + ordered lessons (passwordHash → hasPassword). Drafts: owner/admin only.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const mod = await getTenantDb().module.findUnique({
      where: { id },
      include: {
        lessons: { orderBy: { sortOrder: "asc" } },
        course: { select: { ownerId: true } },
        unlocks: { where: { userId: ctx.user?.id ?? "" }, select: { id: true } },
      },
    });
    if (!mod) return jsonError(404, "Module not found");

    const access = await getCourseViewAccess(mod.courseId, ctx.user);
    if (!access?.canView) return jsonError(404, "Module not found");

    // Server-enforce module gating: strip lesson videoUrl when the module is
    // locked for this non-privileged viewer. `access.isOwnerOrAdmin` is
    // team-aware (owner/admin/co-teacher — Phase 13b). Mirrors get-course.ts.
    const isOwnerOrAdmin = access.isOwnerOrAdmin;
    const lock = computeModuleLock({
      passwordHash: mod.passwordHash,
      availableFrom: mod.availableFrom,
      availableUntil: mod.availableUntil,
      isUnlocked: mod.unlocks.length > 0,
      isOwnerOrAdmin,
    });
    const { course: _course, unlocks: _unlocks, lessons, ...flat } = mod;
    const safeLessons = lock.locked ? lessons.map((l) => ({ ...l, videoUrl: null })) : lessons;

    return jsonOk({
      ...serializeModule(flat),
      locked: lock.locked,
      lockReasons: lock.reasons,
      lessons: safeLessons,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/modules/[id]");
  }
}

// ─── PATCH /api/modules/[id] ──────────────────────────────────────────────────
// `password`: undefined leaves the gate unchanged, null clears it, a string sets it.
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getModuleContext(id);
    if (!ctx) return jsonError(404, "Module not found");

    await requirePermission(req, "update", "module", { courseId: ctx.courseId });
    const { password, ...rest } = moduleUpdateSchema.parse(await req.json());

    // Setting (not clearing) a password or a scheduled-release window is gated by
    // module_access_lock. `password === null` clears the lock → not gated.
    //
    // For the schedule, gating on "any non-null value present in the request"
    // over-gates: the dialog resends the whole form on save, so clearing just
    // one bound (e.g. availableUntil: null) while the OTHER bound is unchanged
    // still carries its existing non-null value in the body. That is not a new
    // lock being set, so we only gate a bound that is transitioning from
    // null/unset to non-null (checked against the current row, fetched lazily
    // — only when a date field in the request is non-null).
    const settingPassword = typeof password === "string" && password.length > 0;
    const touchesFrom = rest.availableFrom !== undefined;
    const touchesUntil = rest.availableUntil !== undefined;
    let settingSchedule = false;
    if ((touchesFrom && rest.availableFrom != null) || (touchesUntil && rest.availableUntil != null)) {
      const current = await getTenantDb().module.findUnique({
        where: { id },
        select: { availableFrom: true, availableUntil: true },
      });
      const wasFromSet = (current?.availableFrom ?? null) != null;
      const wasUntilSet = (current?.availableUntil ?? null) != null;
      settingSchedule =
        (touchesFrom && rest.availableFrom != null && !wasFromSet) ||
        (touchesUntil && rest.availableUntil != null && !wasUntilSet);
    }
    if (settingPassword || settingSchedule) {
      await requireFeatureForTier(ctx.ownerTier, FEATURES.MODULE_ACCESS_LOCK);
    }

    const passwordData: Prisma.ModuleUpdateInput =
      password === undefined
        ? {}
        : { passwordHash: password === null ? null : hashModulePassword(password) };

    const updated = await getTenantDb().module.update({
      where: { id },
      data: { ...rest, ...passwordData },
    });
    return jsonOk(serializeModule(updated));
  } catch (error) {
    return handleApiError(error, "PATCH /api/modules/[id]");
  }
}

// ─── DELETE /api/modules/[id] ─────────────────────────────────────────────────
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getModuleContext(id);
    if (!ctx) return jsonError(404, "Module not found");

    await requirePermission(req, "delete", "module", { courseId: ctx.courseId });

    const lessons = await getTenantDb().lesson.findMany({ where: { moduleId: id }, select: { id: true } });
    await getTenantDb().module.delete({ where: { id } });

    let filesDeleted = true;
    for (const lesson of lessons) {
      try {
        await deleteLessonContent(ctx.courseId, lesson.id);
      } catch (err) {
        filesDeleted = false;
        console.error("[DELETE /api/modules/[id]] R2 delete failed:", lesson.id, err);
      }
    }
    return jsonOk({ id, filesDeleted });
  } catch (error) {
    return handleApiError(error, "DELETE /api/modules/[id]");
  }
}

export const GET = withTenant(GET$route);
export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
