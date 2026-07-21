import "server-only";

import { getRequestBrand } from "@/brands/server";
import { FEATURES } from "@/configs/features";
import {
  courseDefaultsFromOwner,
  type CourseSettings,
  DEFAULT_COURSE_SETTINGS,
  normalizeCourseSettings,
} from "@/lib/course-settings";
import { hasFeatureForTier } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";
import { resolveSkinId } from "@/themes/registry";

/**
 * The chrome props `PlayerShell` + `SkinThemeProvider` need, resolved once and
 * shared by both course-player surfaces: `/learn` (lesson player) and `/home`
 * (Coursera-style material browser, D-222). Both must render identical chrome —
 * same viewing settings, same owner-tier skin, same background-customization
 * gate — so the resolution lives here rather than duplicated per page.
 */
export type PlayerChrome = {
  skinId: string;
  initialSettings: CourseSettings;
  resetDefaults: CourseSettings;
  canCustomizeBg: boolean;
};

/**
 * Viewing settings resolution (see the inline notes on each step):
 *  - The course "default look" = the owner's own saved settings (appearance
 *    only), inherited by any learner who hasn't customized anything.
 *  - A learner with a personal row uses it; the owner edits the course default
 *    directly (their row IS it).
 *  - Content-background customization is unlocked per COURSE by the owner's plan
 *    (customize_appearance, D-152); admins always see it.
 *  - The owner-tier theme skin (D-181) follows the course, not the viewer (no
 *    admin bypass on the skin).
 */
export async function resolvePlayerChrome(
  courseId: string,
  ownerId: string | null,
  user: { id: string; role: string } | null,
): Promise<PlayerChrome> {
  const isCourseOwner = !!user && user.id === ownerId;

  const viewerRow = user
    ? await prisma.courseSetting.findUnique({
        where: { userId_courseId: { userId: user.id, courseId } },
      })
    : null;
  const ownerRow = ownerId
    ? isCourseOwner
      ? viewerRow
      : await prisma.courseSetting.findUnique({
          where: { userId_courseId: { userId: ownerId, courseId } },
        })
    : null;
  const courseDefaults = courseDefaultsFromOwner(normalizeCourseSettings(ownerRow));
  const initialSettings = viewerRow ? normalizeCourseSettings(viewerRow) : courseDefaults;

  const owner = ownerId
    ? await prisma.user.findUnique({
        where: { id: ownerId },
        select: { tier: true, tierExpiresAt: true, themePreset: true },
      })
    : null;
  const ownerThemeCanUse = await hasFeatureForTier(
    effectiveTier(owner?.tier, owner?.tierExpiresAt, new Date()),
    FEATURES.CUSTOMIZE_APPEARANCE,
  );
  const canCustomizeBg = user?.role === "admin" || ownerThemeCanUse;

  const brand = await getRequestBrand();
  const skinId = resolveSkinId({
    themePreset: owner?.themePreset ?? null,
    canUse: ownerThemeCanUse,
    hostBrandId: brand.id,
  });
  // "Reset" restores the inherited course default for learners; the owner resets
  // to the system default (they define the course default).
  const resetDefaults = isCourseOwner ? DEFAULT_COURSE_SETTINGS : courseDefaults;

  return { skinId, initialSettings, resetDefaults, canCustomizeBg };
}
