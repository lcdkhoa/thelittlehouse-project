import "server-only";
import { FEATURES } from "@/configs/features";
import { resolveLockWrite } from "@/lib/access-lock-write";
import {
  CLASS_OVERRIDE_SELECT,
  collectOverrides,
  planShift,
  type ShiftTarget,
} from "@/lib/class-schedule-core";
import { DomainError } from "@/lib/domain-error";
import { requireFeatureForTier } from "@/lib/entitlements";
import type { LockScope } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";

export type OverrideMode = "inherit" | "none" | "set";

export interface OverrideInput {
  window?: { mode: OverrideMode; availableFrom?: Date | null; availableUntil?: Date | null };
  due?: { mode: OverrideMode; dueAt?: Date | null };
  password?: { mode: OverrideMode; password?: string };
}

export interface ScheduleRow {
  scope: LockScope;
  id: string;
  title: string;
  depth: 0 | 1 | 2;
  isAssignment: boolean;
  course: {
    availableFrom: Date | null;
    availableUntil: Date | null;
    dueAt: Date | null;
    hasPassword: boolean;
  };
  override: {
    windowSet: boolean;
    availableFrom: Date | null;
    availableUntil: Date | null;
    dueSet: boolean;
    dueAt: Date | null;
    passwordSet: boolean;
    hasPassword: boolean;
  } | null;
}

export interface ClassScheduleTree {
  classId: string;
  kind: string;
  status: string;
  title: string | null;
  rows: ScheduleRow[];
}

function targetColumn(scope: LockScope, id: string) {
  return scope === "module"
    ? { moduleId: id }
    : scope === "section"
      ? { sectionId: id }
      : { lessonId: id };
}

/** Writes need a running MANAGED class; the owner's tier decides the lock gate (D-219). */
async function loadWritableClass(
  classId: string,
): Promise<{ courseId: string; ownerTier: string }> {
  const row = await prisma.class.findUnique({
    where: { id: classId },
    select: {
      kind: true,
      status: true,
      courseId: true,
      course: { select: { owner: { select: { tier: true, tierExpiresAt: true } } } },
    },
  });
  if (!row) throw new DomainError("CLASS_NOT_FOUND", 404);
  if (row.kind === "OPEN") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
  if (row.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);
  return {
    courseId: row.courseId,
    ownerTier: effectiveTier(row.course.owner?.tier, row.course.owner?.tierExpiresAt, new Date()),
  };
}

interface TargetBase {
  availableFrom: Date | null;
  availableUntil: Date | null;
  hasAssignment: boolean;
}

/** Course values of one target, or null when the target is not in `courseId` (S4). */
async function loadTarget(
  scope: LockScope,
  id: string,
  courseId: string,
): Promise<TargetBase | null> {
  if (scope === "module") {
    const m = await prisma.module.findUnique({
      where: { id },
      select: { courseId: true, availableFrom: true, availableUntil: true },
    });
    return m && m.courseId === courseId
      ? { availableFrom: m.availableFrom, availableUntil: m.availableUntil, hasAssignment: false }
      : null;
  }
  if (scope === "section") {
    const s = await prisma.section.findUnique({
      where: { id },
      select: { availableFrom: true, availableUntil: true, module: { select: { courseId: true } } },
    });
    return s && s.module.courseId === courseId
      ? { availableFrom: s.availableFrom, availableUntil: s.availableUntil, hasAssignment: false }
      : null;
  }
  const l = await prisma.lesson.findUnique({
    where: { id },
    select: {
      availableFrom: true,
      availableUntil: true,
      module: { select: { courseId: true } },
      assignment: { select: { dueAt: true } },
    },
  });
  return l && l.module.courseId === courseId
    ? {
        availableFrom: l.availableFrom,
        availableUntil: l.availableUntil,
        hasAssignment: l.assignment != null,
      }
    : null;
}

export async function setClassOverride(
  input: {
    classId: string;
    scope: LockScope;
    targetId: string;
    actorId: string | null;
    isAdmin: boolean;
  } & OverrideInput,
): Promise<{ removed: boolean }> {
  const { courseId, ownerTier } = await loadWritableClass(input.classId);
  const base = await loadTarget(input.scope, input.targetId, courseId);
  if (!base) throw new DomainError("SCHEDULE_TARGET_NOT_FOUND", 404);
  if (input.due && !base.hasAssignment) throw new DomainError("DUE_REQUIRES_ASSIGNMENT", 400);

  const where = { classId: input.classId, ...targetColumn(input.scope, input.targetId) };
  const existing = await prisma.classScheduleOverride.findFirst({
    where,
    select: { id: true, ...CLASS_OVERRIDE_SELECT },
  });

  // Gate only what ENABLES a lock, measured against what this class sees today.
  const settingWindow = input.window?.mode === "set";
  const settingPassword = input.password?.mode === "set";
  const lockData = await resolveLockWrite(
    {
      ...(settingWindow
        ? {
            availableFrom: input.window?.availableFrom ?? null,
            availableUntil: input.window?.availableUntil ?? null,
          }
        : {}),
      ...(settingPassword ? { password: input.password?.password } : {}),
    },
    {
      ownerTier,
      isAdmin: input.isAdmin,
      loadCurrent: async () =>
        existing?.windowSet
          ? { availableFrom: existing.availableFrom, availableUntil: existing.availableUntil }
          : { availableFrom: base.availableFrom, availableUntil: base.availableUntil },
    },
  );

  const data: {
    updatedById: string | null;
    windowSet?: boolean;
    availableFrom?: Date | null;
    availableUntil?: Date | null;
    dueSet?: boolean;
    dueAt?: Date | null;
    passwordSet?: boolean;
    passwordHash?: string | null;
  } = { updatedById: input.actorId };
  if (input.window) {
    data.windowSet = input.window.mode !== "inherit";
    data.availableFrom = settingWindow ? (lockData.availableFrom ?? null) : null;
    data.availableUntil = settingWindow ? (lockData.availableUntil ?? null) : null;
  }
  if (input.due) {
    data.dueSet = input.due.mode !== "inherit";
    data.dueAt = input.due.mode === "set" ? (input.due.dueAt ?? null) : null;
  }
  if (input.password) {
    data.passwordSet = input.password.mode !== "inherit";
    data.passwordHash = settingPassword ? (lockData.passwordHash ?? null) : null;
  }

  const empty =
    !(data.windowSet ?? existing?.windowSet ?? false) &&
    !(data.dueSet ?? existing?.dueSet ?? false) &&
    !(data.passwordSet ?? existing?.passwordSet ?? false);

  return prisma.$transaction(async (tx) => {
    const current = await tx.classScheduleOverride.findFirst({ where, select: { id: true } });
    if (empty) {
      if (current) await tx.classScheduleOverride.delete({ where: { id: current.id } });
      return { removed: true };
    }
    if (current) await tx.classScheduleOverride.update({ where: { id: current.id }, data });
    else await tx.classScheduleOverride.create({ data: { ...where, ...data } });
    return { removed: false };
  });
}

export async function shiftClassSchedule(input: {
  classId: string;
  days: number;
  actorId: string | null;
  isAdmin: boolean;
}): Promise<{ updated: number }> {
  const { courseId, ownerTier } = await loadWritableClass(input.classId);
  const [modules, overrideRows] = await Promise.all([
    prisma.module.findMany({
      where: { courseId },
      select: {
        id: true,
        availableFrom: true,
        availableUntil: true,
        sections: { select: { id: true, availableFrom: true, availableUntil: true } },
        lessons: {
          select: {
            id: true,
            availableFrom: true,
            availableUntil: true,
            assignment: { select: { dueAt: true } },
          },
        },
      },
    }),
    prisma.classScheduleOverride.findMany({
      where: { classId: input.classId },
      select: CLASS_OVERRIDE_SELECT,
    }),
  ]);
  const current = collectOverrides(overrideRows);
  const target = (
    scope: ShiftTarget["scope"],
    row: { id: string; availableFrom: Date | null; availableUntil: Date | null },
    dueAt: Date | null,
  ): ShiftTarget => {
    const o = current.get(row.id);
    return {
      scope,
      id: row.id,
      availableFrom: row.availableFrom,
      availableUntil: row.availableUntil,
      dueAt,
      currentFrom: o?.windowSet ? o.availableFrom : row.availableFrom,
      currentUntil: o?.windowSet ? o.availableUntil : row.availableUntil,
    };
  };
  const targets = modules.flatMap((m) => [
    target("module", m, null),
    ...m.sections.map((s) => target("section", s, null)),
    ...m.lessons.map((l) => target("lesson", l, l.assignment?.dueAt ?? null)),
  ]);

  const { writes, enablesLock } = planShift(targets, input.days);
  if (enablesLock) {
    await requireFeatureForTier(ownerTier, FEATURES.MODULE_ACCESS_LOCK, {
      isAdmin: input.isAdmin,
    });
  }

  await prisma.$transaction(
    async (tx) => {
      for (const w of writes) {
        const where = { classId: input.classId, ...targetColumn(w.scope, w.id) };
        const data = {
          updatedById: input.actorId,
          ...(w.window
            ? {
                windowSet: true,
                availableFrom: w.window.availableFrom,
                availableUntil: w.window.availableUntil,
              }
            : {}),
          ...(w.due ? { dueSet: true, dueAt: w.due } : {}),
        };
        const existing = await tx.classScheduleOverride.findFirst({ where, select: { id: true } });
        if (existing) await tx.classScheduleOverride.update({ where: { id: existing.id }, data });
        else await tx.classScheduleOverride.create({ data: { ...where, ...data } });
      }
    },
    // One read + one write per dated item; a large course needs more than the 5 s default.
    { timeout: 30_000 },
  );
  return { updated: writes.length };
}

export async function getClassScheduleTree(classId: string): Promise<ClassScheduleTree> {
  const klass = await prisma.class.findUnique({
    where: { id: classId },
    select: { id: true, kind: true, status: true, title: true, courseId: true },
  });
  if (!klass) throw new DomainError("CLASS_NOT_FOUND", 404);

  const [modules, overrideRows] = await Promise.all([
    prisma.module.findMany({
      where: { courseId: klass.courseId },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        title: true,
        availableFrom: true,
        availableUntil: true,
        passwordHash: true,
        sections: {
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            title: true,
            availableFrom: true,
            availableUntil: true,
            passwordHash: true,
          },
        },
        lessons: {
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            title: true,
            sectionId: true,
            availableFrom: true,
            availableUntil: true,
            passwordHash: true,
            assignment: { select: { dueAt: true } },
          },
        },
      },
    }),
    prisma.classScheduleOverride.findMany({ where: { classId }, select: CLASS_OVERRIDE_SELECT }),
  ]);
  const overrides = collectOverrides(overrideRows);
  // Hashes stop here: the tree carries `hasPassword` only.
  const overrideView = (id: string): ScheduleRow["override"] => {
    const o = overrides.get(id);
    return o
      ? {
          windowSet: o.windowSet,
          availableFrom: o.availableFrom,
          availableUntil: o.availableUntil,
          dueSet: o.dueSet,
          dueAt: o.dueAt,
          passwordSet: o.passwordSet,
          hasPassword: o.passwordHash != null,
        }
      : null;
  };

  const rows: ScheduleRow[] = [];
  for (const m of modules) {
    rows.push({
      scope: "module",
      id: m.id,
      title: m.title,
      depth: 0,
      isAssignment: false,
      course: {
        availableFrom: m.availableFrom,
        availableUntil: m.availableUntil,
        dueAt: null,
        hasPassword: m.passwordHash != null,
      },
      override: overrideView(m.id),
    });
    const pushLesson = (l: (typeof m.lessons)[number], depth: 1 | 2) =>
      rows.push({
        scope: "lesson",
        id: l.id,
        title: l.title,
        depth,
        isAssignment: l.assignment != null,
        course: {
          availableFrom: l.availableFrom,
          availableUntil: l.availableUntil,
          dueAt: l.assignment?.dueAt ?? null,
          hasPassword: l.passwordHash != null,
        },
        override: overrideView(l.id),
      });
    // Same order as the player: ungrouped lessons first, then each section.
    m.lessons.filter((l) => l.sectionId == null).forEach((l) => pushLesson(l, 1));
    for (const s of m.sections) {
      rows.push({
        scope: "section",
        id: s.id,
        title: s.title,
        depth: 1,
        isAssignment: false,
        course: {
          availableFrom: s.availableFrom,
          availableUntil: s.availableUntil,
          dueAt: null,
          hasPassword: s.passwordHash != null,
        },
        override: overrideView(s.id),
      });
      m.lessons.filter((l) => l.sectionId === s.id).forEach((l) => pushLesson(l, 2));
    }
  }
  return { classId: klass.id, kind: klass.kind, status: klass.status, title: klass.title, rows };
}
