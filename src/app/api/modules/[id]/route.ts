import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { resolveLockWrite } from "@/lib/access-lock-write";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getCourseViewAccess, getModuleContext } from "@/lib/course-access";
import { loadViewerOverrides } from "@/lib/class-schedule";
import { applyLockOverride } from "@/lib/class-schedule-core";
import { computeAccessLock, computeModuleLock, lessonLockTiers } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";
import { changedFields, isReorderOnly, recordCourseEdit } from "@/lib/course-edit-log";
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
    const user = await requireAuth(req);

    const viewerId = user.id;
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
    const access = await getCourseViewAccess(mod.courseId, user);
    if (!access?.canViewContent) return jsonError(404, "Module not found");

    // Server-enforce module gating: strip lesson videoUrl when the module is
    // locked for this non-privileged viewer. `access.isOwnerOrAdmin` is
    // team-aware (owner/admin/co-teacher — Phase 13b). Mirrors get-course.ts.
    const isOwnerOrAdmin = access?.isOwnerOrAdmin ?? false;
    const overrides = await loadViewerOverrides(user.id, mod.courseId, {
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
      const shouldHideMedia = lessonLock.locked;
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

    const perm = await requirePermission(req, "update", "module", { courseId: ctx.courseId });
    const parsed = moduleUpdateSchema.parse(await req.json());
    const { password, availableFrom, availableUntil, ...rest } = parsed;

    const reorder = isReorderOnly(parsed as Record<string, unknown>);
    const diffKeys = reorder
      ? []
      : Object.keys(parsed).filter(
          (k) => k !== "password" && parsed[k as keyof typeof parsed] !== undefined,
        );
    const existingForDiff =
      diffKeys.length > 0
        ? await prisma.module.findUnique({
            where: { id },
            select: Object.fromEntries(diffKeys.map((k) => [k, true])),
          })
        : null;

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
    if (perm?.user) {
      if (reorder) {
        const course = await prisma.course.findUnique({
          where: { id: ctx.courseId },
          select: { title: true },
        });
        try {
          await recordCourseEdit({
            courseId: ctx.courseId,
            actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
            targetType: "COURSE",
            targetId: ctx.courseId,
            targetLabel: course?.title ?? "",
            action: "REORDER",
            fields: [],
          });
        } catch {
          /* best-effort */
        }
      } else {
        const fields = changedFields(
          (existingForDiff ?? {}) as Record<string, unknown>,
          parsed as Record<string, unknown>,
        );
        if (password !== undefined && !fields.includes("password")) {
          fields.push("password");
        }
        if (fields.length > 0) {
          try {
            await recordCourseEdit({
              courseId: ctx.courseId,
              actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
              targetType: "MODULE",
              targetId: id,
              targetLabel: updated.title,
              action: "UPDATE",
              fields,
            });
          } catch {
            /* best-effort */
          }
        }
      }
    }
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

    const perm = await requirePermission(req, "delete", "module", { courseId: ctx.courseId });

    const mod = await prisma.module.findUnique({ where: { id }, select: { title: true } });
    const lessons = await prisma.lesson.findMany({ where: { moduleId: id }, select: { id: true } });
    await prisma.module.delete({ where: { id } });

    if (perm?.user) {
      try {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "MODULE",
          targetId: id,
          targetLabel: mod?.title ?? "",
          action: "DELETE",
        });
      } catch {
        /* best-effort */
      }
    }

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
