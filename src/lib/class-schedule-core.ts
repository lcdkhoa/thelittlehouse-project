/**
 * Per-class schedule overrides (class phase 3, P3-2 / P3-3). Pure: no Prisma client
 * and no `server-only`, so server code and tests share it.
 *
 * Each field group carries its own `*Set` flag: false = follow the course; true with a
 * value = the class's own value; true with null = the class drops it.
 */

export interface ClassOverride {
  windowSet: boolean;
  availableFrom: Date | null;
  availableUntil: Date | null;
  dueSet: boolean;
  dueAt: Date | null;
  passwordSet: boolean;
  passwordHash: string | null;
}

export interface ClassOverrideRow extends ClassOverride {
  moduleId: string | null;
  sectionId: string | null;
  lessonId: string | null;
}

/** Overrides of ONE class keyed by module / section / lesson id (cuids never collide across tables). */
export type ClassOverrideMap = ReadonlyMap<string, ClassOverride>;

export const NO_OVERRIDES: ClassOverrideMap = new Map();

export const CLASS_OVERRIDE_SELECT = {
  moduleId: true,
  sectionId: true,
  lessonId: true,
  windowSet: true,
  availableFrom: true,
  availableUntil: true,
  dueSet: true,
  dueAt: true,
  passwordSet: true,
  passwordHash: true,
} as const;

/**
 * Accepts several lists because a nested select yields one list per tier, and a lesson
 * outside any section has no section list at all.
 */
export function collectOverrides(
  ...lists: (readonly ClassOverrideRow[] | null | undefined)[]
): ClassOverrideMap {
  const map = new Map<string, ClassOverride>();
  for (const list of lists) {
    for (const r of list ?? []) {
      const key = r.moduleId ?? r.sectionId ?? r.lessonId;
      if (key) map.set(key, r);
    }
  }
  return map;
}

interface Lockable {
  id: string;
  passwordHash?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}

/** The row as the class sees it: window and password replaced where the class set its own. */
export function applyLockOverride<T extends Lockable>(row: T, overrides: ClassOverrideMap): T {
  const o = overrides.get(row.id);
  if (!o || (!o.windowSet && !o.passwordSet)) return row;
  return {
    ...row,
    ...(o.windowSet ? { availableFrom: o.availableFrom, availableUntil: o.availableUntil } : {}),
    ...(o.passwordSet ? { passwordHash: o.passwordHash } : {}),
  };
}

export function resolveDueAt(
  base: Date | null,
  override: ClassOverride | null | undefined,
): Date | null {
  return override?.dueSet ? override.dueAt : base;
}

const DAY_MS = 86_400_000;

/** Vietnam has no DST, so one day is always 24 h. */
export function shiftDate(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export interface ShiftTarget {
  scope: "module" | "section" | "lesson";
  id: string;
  /** Course values — the shift is always computed from these. */
  availableFrom: Date | null;
  availableUntil: Date | null;
  /** Course due date; only a lesson that carries an assignment has one. */
  dueAt: Date | null;
  /** Window the class sees now (its override if set, else the course) — decides the plan gate. */
  currentFrom: Date | null;
  currentUntil: Date | null;
}

export interface ShiftWrite {
  scope: ShiftTarget["scope"];
  id: string;
  window?: { availableFrom: Date | null; availableUntil: Date | null };
  due?: Date;
}

/**
 * Class dates = course dates + `days`, for every target that has a course date.
 * Passwords and class-only dates are never touched (spec §4.5).
 */
export function planShift(
  targets: readonly ShiftTarget[],
  days: number,
): { writes: ShiftWrite[]; enablesLock: boolean } {
  const writes: ShiftWrite[] = [];
  let enablesLock = false;
  for (const t of targets) {
    const hasWindow = t.availableFrom != null || t.availableUntil != null;
    if (!hasWindow && t.dueAt == null) continue;
    const write: ShiftWrite = { scope: t.scope, id: t.id };
    if (hasWindow) {
      const availableFrom = t.availableFrom ? shiftDate(t.availableFrom, days) : null;
      const availableUntil = t.availableUntil ? shiftDate(t.availableUntil, days) : null;
      write.window = { availableFrom, availableUntil };
      if ((availableFrom && !t.currentFrom) || (availableUntil && !t.currentUntil)) {
        enablesLock = true;
      }
    }
    if (t.dueAt) write.due = shiftDate(t.dueAt, days);
    writes.push(write);
  }
  return { writes, enablesLock };
}
