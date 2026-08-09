import "server-only";

export type ThemePreference = { themePreset: string | null };

type MinimalUser = {
  role?: string | null;
  tier?: string | null;
  tierExpiresAt?: Date | null;
  themePreset?: string | null;
} | null;

/**
 * Seed for the client provider (D-181, un-gated by D-356 Phase 3 Decision A1):
 * the user's stored skin preset, or null for the host brand skin.
 *
 * D-357 dropped the `canSelect` companion flag. D-356 had left it in place but
 * hard-coded to `true`, so it no longer answered any question — every consumer
 * (HeaderAuth's menu, ThemeRegistry's resolver) had already stopped branching on
 * it, and a permanently-true field named "canSelect" reads like a live gate.
 * Re-gating later means restoring it here AND at the two consumers; the
 * `canUse` parameter on `resolveSkinId` is deliberately still in place for that.
 *
 * Kept `async` because the root layout awaits it inside a `Promise.all` (D-355).
 */
export async function getThemePreference(user: MinimalUser): Promise<ThemePreference> {
  if (!user) return { themePreset: null };
  return { themePreset: user.themePreset ?? null };
}
