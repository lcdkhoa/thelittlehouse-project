import "server-only";
import { themeOverridesSchema } from "@/lib/validation";
import { type PatternIntensity, resolvePatternIntensity } from "@/styles/page-pattern";
import type { ThemeOverrides } from "./overrides";

export type ThemePreference = {
  themePreset: string | null;
  /** Độ đậm hoa văn nền, ĐÃ giải mặc định — client không bao giờ thấy `null`. */
  patternIntensity: PatternIntensity;
  /** Personal shape & layout patch (Theme 2.0, D-505). Stored & parsed, NOT gated here. */
  themeOverrides: ThemeOverrides | null;
};

type MinimalUser = {
  role?: string | null;
  tier?: string | null;
  tierExpiresAt?: Date | null;
  themePreset?: string | null;
  patternIntensity?: string | null;
  themeOverrides?: unknown;
} | null;

/**
 * Parses `User.themeOverrides` from a JSONB object or JSON string.
 * Out-of-range or malformed values return `null` (fail-closed); unknown keys are stripped.
 * Never throws.
 */
export function parseThemeOverrides(raw: unknown): ThemeOverrides | null {
  if (raw == null) return null;
  let candidate: unknown = raw;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return null;
    }
  }
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
    return null;
  }
  const parsed = themeOverridesSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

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
 * D-360 adds the page-pattern intensity. Unlike `themePreset` it is resolved
 * here rather than passed through raw: the column is NULL for every account that
 * predates the feature, and a `null` reaching the CSS var would make
 * `opacity: var(--lh-page-pattern-opacity)` invalid — which computes to 1, i.e.
 * the LOUDEST pattern, not the default. One resolver, one place to change the
 * default later.
 *
 * Kept `async` because the root layout awaits it inside a `Promise.all` (D-355).
 */
export async function getThemePreference(user: MinimalUser): Promise<ThemePreference> {
  if (!user) {
    return {
      themePreset: null,
      patternIntensity: resolvePatternIntensity(null),
      themeOverrides: null,
    };
  }
  return {
    themePreset: user.themePreset ?? null,
    patternIntensity: resolvePatternIntensity(user.patternIntensity),
    themeOverrides: parseThemeOverrides(user.themeOverrides),
  };
}
