import "server-only";
import { FEATURES } from "@/configs/features";
import { hasFeatureForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";

export type ThemePreference = { themePreset: string | null; canSelect: boolean };

type MinimalUser = {
  role?: string | null;
  tier?: string | null;
  tierExpiresAt?: Date | null;
  themePreset?: string | null;
} | null;

/**
 * Seed for the client provider (D-175): the user's stored preset + whether they
 * may pick one. `canSelect` is teacher/admin AND has the customize_appearance
 * feature on their effective tier. Students never select a theme.
 */
export async function getThemePreference(user: MinimalUser): Promise<ThemePreference> {
  if (!user) return { themePreset: null, canSelect: false };
  const isStaff = user.role === "teacher" || user.role === "admin";
  const tier = effectiveTier(user.tier, user.tierExpiresAt ?? null, new Date());
  const canSelect = isStaff && (await hasFeatureForTier(tier, FEATURES.CUSTOMIZE_APPEARANCE));
  return { themePreset: user.themePreset ?? null, canSelect };
}
