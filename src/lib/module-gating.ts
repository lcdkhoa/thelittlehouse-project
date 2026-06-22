import "server-only";

/**
 * Module gating engine (pure). Computes whether a module is locked for a viewer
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
