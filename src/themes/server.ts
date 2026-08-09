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
 * Seed for the client provider (D-181, updated D-356 Phase 3 Decision A1):
 * the user's stored preset + whether they may pick one. `canSelect` is true
 * for all authenticated users across all roles and tiers.
 */
export async function getThemePreference(user: MinimalUser): Promise<ThemePreference> {
  if (!user) return { themePreset: null, canSelect: false };
  return { themePreset: user.themePreset ?? null, canSelect: true };
}
