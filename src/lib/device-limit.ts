import "server-only";

/**
 * Active-device (session) limits per subscription tier. Enforced in the Better
 * Auth `session.create.after` hook (src/lib/auth-server.ts): when a new session
 * pushes a user over their limit, the oldest sessions are evicted. Tier is set
 * manually for now (no billing). See docs/learning-platform-redesign.md (Phase 6).
 */
export const DEVICE_LIMITS: Record<string, number> = { free: 2, premium: 5, ultra: 10 };

export function deviceLimitForTier(tier: string | null | undefined): number {
  return DEVICE_LIMITS[tier ?? "free"] ?? DEVICE_LIMITS.free;
}
