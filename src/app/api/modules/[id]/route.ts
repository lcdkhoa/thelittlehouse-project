import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { resolveLockWrite } from "@/lib/access-lock-write";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { getCourseViewAccess, getModuleContext } from "@/lib/course-access";
import { getTrialLesson } from "@/lib/course-trial";
import { loadViewerOverrides } from "@/lib/class-schedule";
import { applyLockOverride } from "@/lib/class-schedule-core";
import { computeAccessLock, computeModuleLock, lessonLockTiers } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyShareToken } from "@/lib/share-access";
import { moduleUpdateSchema } from "@/lib/validation";
import { serializeLockable, serializeModule } from "@/utils/get-course";
import { deleteLessonContent } from "@/utils/lesson-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/modules/[id] ────────────────────────────────────────────────────
// Module + ordered lessons (passwordHash → hasPassword). Drafts: owner/admin only.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const shareToken = req.nextUrl?.searchParams?.get("share");
    const anon = !ctx.user;

    if (anon) {
      await enforceRateLimit("guest-module:" + clientIp(req), {
        name: "module",
        limit: 60,
        windowSec: 60,
      });
    }

    const viewerId = ctx.user?.id ?? "";
    const mod = await prisma.module.findUnique({
      where: { id },
      include: {
        // Bài + nhóm kèm unlock của người xem: khoá hiệu lực 3 tầng (D-410).
        lessons: {
          orderBy: { sortOrder: "asc" },
          include: { unlocks: { where: { userId: viewerId }, select: { id: true } } },
        },
        sections: { include: { unlocks: { where: { userId: viewerId }, select: { id: true } } } },
        course: { select: { ownerId: true } },
        unlocks: { where: { userId: viewerId }, select: { id: true } },
      },
    });
    if (!mod) return jsonError(404, "Module not found");

    // Route này trả CÂY BÀI HỌC của module ⇒ gác bằng `canViewContent` (§1.4):
    // với khóa PRIVATE, một lời mời không còn đủ — phải đã ghi danh.
    const access = await getCourseViewAccess(mod.courseId, ctx.user);
    const hasValidShare =
      anon && shareToken ? await verifyShareToken(mod.courseId, shareToken) : false;
    if (!access?.canViewContent && !hasValidShare) return jsonError(404, "Module not found");

    // Server-enforce module gating: strip lesson videoUrl when the module is
    // locked for this non-privileged viewer. `access.isOwnerOrAdmin` is
    // team-aware (owner/admin/co-teacher — Phase 13b). Mirrors get-course.ts.
    const isOwnerOrAdmin = access?.isOwnerOrAdmin ?? false;
    const overrides = await loadViewerOverrides(ctx.user?.id ?? null, mod.courseId, {
      isStaff: isOwnerOrAdmin,
    });
    const modEff = applyLockOverride(mod, overrides);
    const lock = computeModuleLock({
      passwordHash: modEff.passwordHash,
      availableFrom: modEff.availableFrom,
      availableUntil: modEff.availableUntil,
      isUnlocked: mod.unlocks.length > 0,
      isOwnerOrAdmin,
    });
    const { course: _course, unlocks, sections, lessons, ...flat } = mod;
    // Bài bị khoá ở BẤT KỲ tầng nào (chương / nhóm / bài) bị giữ lại đủ bốn trường
    // như player (BR-10, D-410); không bao giờ trả passwordHash/unlocks (BR-9).
    const unlockedIds = new Set<string>();
    if (unlocks.length > 0) unlockedIds.add(flat.id);
    for (const s of sections) if (s.unlocks.length > 0) unlockedIds.add(s.id);
    for (const l of lessons) if (l.unlocks.length > 0) unlockedIds.add(l.id);
    const sectionById = new Map(sections.map((s) => [s.id, s]));

    let trialLessonId: string | null = null;
    if (anon && !hasValidShare) {
      const trial = await getTrialLesson({ id: mod.courseId });
      trialLessonId = trial?.lessonId ?? null;
    }

    const safeLessons = lessons.map(({ unlocks: _lessonUnlocks, ...l }) => {
      const lessonLock = computeAccessLock({
        tiers: lessonLockTiers(
          {
            module: flat,
            section: l.sectionId ? (sectionById.get(l.sectionId) ?? null) : null,
            lesson: l,
          },
          overrides,
        ),
        unlockedIds,
        isOwnerOrAdmin,
      });
      const safe = serializeLockable(applyLockOverride(l, overrides));
      const shouldHideMedia =
        lessonLock.locked || (anon && !hasValidShare && l.id !== trialLessonId);
      return shouldHideMedia
        ? { ...safe, videoUrl: null, bunnyVideoId: null, audioUrl: null, audioTranscript: null }
        : safe;
    });

    return jsonOk({
      ...serializeModule(applyLockOverride(flat, overrides)),
      locked: lock.locked,
      lockReasons: lock.reasons,
      lessons: safeLessons,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/modules/[id]", req);
  }
}

// ─── PATCH /api/modules/[id] ──────────────────────────────────────────────────
// `password`: undefined leaves the gate unchanged, null clears it, a string sets it.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getModuleContext(id);
    if (!ctx) return jsonError(404, "Module not found");

    await requirePermission(req, "update", "module", { courseId: ctx.courseId });
    const { password, availableFrom, availableUntil, ...rest } = moduleUpdateSchema.parse(
      await req.json(),
    );

    // Luật gác bật/gỡ khoá (module_access_lock, tier CHỦ KHOÁ): xem
    // access-lock-write.ts — tách nguyên văn từ chính route này (D-410).
    const lockData = await resolveLockWrite(
      { password, availableFrom, availableUntil },
      {
        ownerTier: ctx.ownerTier,
        loadCurrent: () =>
          prisma.module.findUnique({
            where: { id },
            select: { availableFrom: true, availableUntil: true },
          }),
      },
    );

    const updated = await prisma.module.update({
      where: { id },
      data: { ...rest, ...lockData },
    });
    return jsonOk(serializeModule(updated));
  } catch (error) {
    return handleApiError(error, "PATCH /api/modules/[id]", req);
  }
}

// ─── DELETE /api/modules/[id] ─────────────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getModuleContext(id);
    if (!ctx) return jsonError(404, "Module not found");

    await requirePermission(req, "delete", "module", { courseId: ctx.courseId });

    const lessons = await prisma.lesson.findMany({ where: { moduleId: id }, select: { id: true } });
    await prisma.module.delete({ where: { id } });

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
    return handleApiError(error, "DELETE /api/modules/[id]", req);
  }
}
