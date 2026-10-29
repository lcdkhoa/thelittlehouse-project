import "server-only";
import { applyLockOverride, type ClassOverrideMap } from "./class-schedule-core";

/**
 * Gating engine (pure; module / section / lesson). Computes whether a module is locked for a viewer
 * from its schedule window + password + that viewer's unlock state. Gating is
 * SERVER-ENFORCED — the API never returns gated bodies to a locked viewer; the
 * client only renders the lock UI. See docs/learning-platform-redesign.md §5.
 */

export type LockReason = "schedule_before" | "schedule_after" | "password";

export interface ModuleLock {
  locked: boolean;
  reasons: LockReason[];
  hasPassword: boolean;
  availableFrom: Date | null;
  availableUntil: Date | null;
}

export function computeModuleLock(opts: {
  passwordHash: string | null;
  availableFrom: Date | null;
  availableUntil: Date | null;
  /** A ModuleUnlock row exists for this (module, user). */
  isUnlocked: boolean;
  /** Owners and admins bypass all gating (for preview/authoring). */
  isOwnerOrAdmin: boolean;
  now?: Date;
}): ModuleLock {
  const now = opts.now ?? new Date();
  const hasPassword = opts.passwordHash != null;
  const base = {
    hasPassword,
    availableFrom: opts.availableFrom,
    availableUntil: opts.availableUntil,
  };

  if (opts.isOwnerOrAdmin) {
    return { locked: false, reasons: [], ...base };
  }

  const reasons: LockReason[] = [];
  if (opts.availableFrom && now < opts.availableFrom) reasons.push("schedule_before");
  if (opts.availableUntil && now > opts.availableUntil) reasons.push("schedule_after");
  if (hasPassword && !opts.isUnlocked) reasons.push("password");

  return { locked: reasons.length > 0, reasons, ...base };
}

// ─── Khoá gộp 3 tầng: chương → nhóm → bài (D-410) ─────────────────────────────

export type LockScope = "module" | "section" | "lesson";

/** Ba cột khoá, như một hàng Prisma đã select. `undefined` được coi là null. */
export interface LockColumns {
  passwordHash?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}

export interface LockTier {
  scope: LockScope;
  id: string;
  passwordHash: string | null;
  availableFrom: Date | null;
  availableUntil: Date | null;
}

/**
 * Khoá hiệu lực của một BÀI: chính là `ModuleLock` của tầng chặn, cộng tầng nào
 * (`scope`) và id của tầng đó (`targetId`) — UI dùng cặp này để biết gọi route mở
 * khoá nào. Là siêu tập của `ModuleLock`, nên chỗ nào đọc `lock.locked` không đổi.
 */
export interface AccessLock extends ModuleLock {
  scope: LockScope | null;
  targetId: string | null;
}

export const OPEN_ACCESS_LOCK: AccessLock = {
  locked: false,
  reasons: [],
  hasPassword: false,
  availableFrom: null,
  availableUntil: null,
  scope: null,
  targetId: null,
};

function toTier(scope: LockScope, row: { id: string } & LockColumns): LockTier {
  return {
    scope,
    id: row.id,
    passwordHash: row.passwordHash ?? null,
    availableFrom: row.availableFrom ?? null,
    availableUntil: row.availableUntil ?? null,
  };
}

/**
 * Các tầng chứa một bài, theo thứ tự NGOÀI → TRONG. Bài không thuộc nhóm có hai tầng.
 * `overrides` is REQUIRED on purpose: every caller must decide which class schedule
 * applies (pass `NO_OVERRIDES` for staff, guests and self-paced learners).
 */
export function lessonLockTiers(
  input: {
    module: { id: string } & LockColumns;
    section: ({ id: string } & LockColumns) | null;
    lesson: { id: string } & LockColumns;
  },
  overrides: ClassOverrideMap,
): LockTier[] {
  return [
    toTier("module", applyLockOverride(input.module, overrides)),
    ...(input.section ? [toTier("section", applyLockOverride(input.section, overrides))] : []),
    toTier("lesson", applyLockOverride(input.lesson, overrides)),
  ];
}

/**
 * Bài bị khoá khi BẤT KỲ tầng nào khoá (BR-2). Trả tầng ĐẦU TIÊN bị khoá — tức tầng
 * ngoài cùng (BR-3): học sinh mở tầng ngoài trước rồi mới thấy form của tầng trong.
 * `unlockedIds` chứa id đã mở bằng mật khẩu của CẢ BA loại (cuid không trùng giữa
 * các bảng), nên mở chương không bao giờ mở nhóm (BR-4).
 */
export function computeAccessLock(opts: {
  tiers: LockTier[];
  unlockedIds: ReadonlySet<string>;
  isOwnerOrAdmin: boolean;
  now?: Date;
}): AccessLock {
  const now = opts.now ?? new Date();
  for (const tier of opts.tiers) {
    const lock = computeModuleLock({
      passwordHash: tier.passwordHash,
      availableFrom: tier.availableFrom,
      availableUntil: tier.availableUntil,
      isUnlocked: opts.unlockedIds.has(tier.id),
      isOwnerOrAdmin: opts.isOwnerOrAdmin,
      now,
    });
    if (lock.locked) return { ...lock, scope: tier.scope, targetId: tier.id };
  }
  return OPEN_ACCESS_LOCK;
}
